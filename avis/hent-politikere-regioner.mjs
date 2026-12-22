// Henter medlemmerne af de fire regionsråd (valgt november 2025, perioden 2026-2029) fra regionernes egne sider
// og gemmer dem i data/politikere/regioner.json, nøglet efter regionens slug fra avis/regioner.json.
//   Nordjylland:  rn.dk/Politik/De-regionale-politikere + hvert medlems side ("Medlem af")
//   Midtjylland:  rm.dk/.../regionsradets-medlemmer + hvert medlems profil ("Jeg er udpeget af Region Midtjylland til")
//   Syddanmark:   regionsyddanmark.dk/politik/regionsradet/regionsradets-medlemmer + hvert medlems side ("Medlem af")
//   Østdanmark:   regionoest.dk/politik/politiske-udvalg/regionsraadet/regionsraadets-medlemmer (flyttet 16/12-2026) (ingen medlemssider); udvalgsposterne
//                 læses af siderne for forretningsudvalget, udvalget for regional udvikling og de tre underudvalg.
// Alle fire robots.txt tillader stierne (13/12-2026). Vi spørger høfligt: én forespørgsel ad gangen med pause imellem.
// Kan en regions liste ikke hentes eller læses, får regionen medlemmer: [] og en fejl; der opfindes ingen medlemmer.
//
// Kald: node avis/hent-politikere-regioner.mjs [region-nordjylland] [region-midtjylland] ...   (uden argumenter: alle)
//       node avis/hent-politikere-regioner.mjs --tjek   (læser kun filen og skriver antal pr. region)
import * as cheerio from "cheerio";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { hentSvar } from "./moedekilder.mjs";

const UD = join(import.meta.dirname, "..", "data", "politikere");
const FIL = join(UD, "regioner.json");
const PAUSE_MS = Number(process.env.PAUSE_MS || 800);
const UA = "SagsvagtBot/0.1 (+https://sagsvagt.dk/om.html)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hent(url) {
  await sleep(PAUSE_MS);
  const res = await hentSvar(url, { headers: { "User-Agent": UA, "Accept-Language": "da" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return cheerio.load(await res.text());
}

const ren = (s) => (s || "").replace(/[ ​]/g, " ").replace(/\s+/g, " ").trim();
const absolut = (href, base) => (href ? new URL(href, base).href : "");

// ---------- Partier ----------
// Partiets fulde navn og listebogstav. Rækkefølgen tæller: Radikale Venstre før Venstre, SF før Dansk Folkeparti.
const PARTIER = [
  [/socialdemokrat/i, "A", "Socialdemokratiet"],
  [/radikale/i, "B", "Radikale Venstre"],
  [/konservative/i, "C", "Det Konservative Folkeparti"],
  [/socialistisk folkeparti|^sf\b/i, "F", "SF - Socialistisk Folkeparti"],
  [/borgernes parti/i, "H", "Borgernes Parti"],
  [/liberal alliance/i, "I", "Liberal Alliance"],
  [/moderaterne/i, "M", "Moderaterne"],
  [/dansk folkeparti/i, "O", "Dansk Folkeparti"],
  [/^venstre\b/i, "V", "Venstre, Danmarks Liberale Parti"],
  [/enhedslisten/i, "Ø", "Enhedslisten - De Rød-Grønne"],
  [/danmarksdemokraterne/i, "Æ", "Danmarksdemokraterne"],
  [/alternativet/i, "Å", "Alternativet"],
];
// Lokale lister og løsgængere beholder sidens navn. Et bogstav, siden selv angiver (fx "P. Psykiatri-Listen" i
// Midtjylland), bruges; ellers står bogstav tomt.
function parti(tekst, sidensBogstav = "") {
  const t = ren(tekst).replace(/\s*\([^)]*\)\s*$/, "");
  const p = PARTIER.find(([re]) => re.test(t));
  if (p) return { parti: p[2], bogstav: p[1] };
  return { parti: t, bogstav: /løsgænger/i.test(t) ? "" : sidensBogstav };
}

// ---------- Roller ----------
// Rollen i selve regionsrådet: "Regionsrådsformand", "(1. næstformand)", "Regionsrådets 2. næstformand" osv.
function raadsRolle(s) {
  const t = ren(s).replace(/^\(|\)$/g, "");
  if (!t || /^regionsrådsmedlem$/i.test(t)) return null;
  if (/^(regionsråds)?formand$/i.test(t)) return "Formand for regionsrådet";
  const n = t.match(/(\d)\.\s*næstformand/i);
  if (n) return `${n[1]}. næstformand for regionsrådet`;
  if (/^barsel$/i.test(t)) return "På barsel";
  return t[0].toUpperCase() + t.slice(1);
}
// Et udvalg med evt. post: "Forretningsudvalget (næstformand)" -> "Næstformand for Forretningsudvalget",
// "Samarbejdsudvalg for almen praksis, formand" -> "Formand for Samarbejdsudvalg for almen praksis",
// "Sundhedsråd Kronjylland (formand) (orlov)" -> "Formand for Sundhedsråd Kronjylland (orlov)",
// "Udvalg for Miljø" -> "Medlem af Udvalg for Miljø"
const LEDER = /^(formand|næstformand|\d\. næstformand)$/i;
function udvalgsRolle(s, post = "") {
  let navn = ren(s);
  const poster = post ? [ren(post)] : [];
  for (let m; (m = navn.match(/^(.*?)\s*\(([^()]*)\)$/)); ) { navn = m[1]; poster.unshift(ren(m[2])); }
  const k = navn.match(/^(.*?),\s*(formand|næstformand)$/i);
  if (k) { navn = k[1]; poster.unshift(k[2]); }
  const leder = poster.find((x) => LEDER.test(x));
  // Forkortelser ("KEU") beholder de store bogstaver
  const smaa = (x) => (/^\p{Lu}\p{Ll}/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
  const resten = poster.filter((x) => x && x !== leder && !/^medlem$/i.test(x)).map((x) => `(${smaa(x)})`);
  // Et hverv, der selv er en post ("Retsmedlem til Vestre Landsretskreds"), får ikke "Medlem af" foran
  const start = leder ? `${leder[0].toUpperCase()}${leder.slice(1).toLowerCase()} for` : /^(retsmedlem|medlem|repræsentant|formand|næstformand)\b/i.test(navn) ? "" : "Medlem af";
  return [start, navn, ...resten].filter(Boolean).join(" ");
}
// Punkterne under en overskrift, til næste overskrift: <li> i en liste, et <p> pr. punkt eller linjer delt med <br>
const punkter = ($, h, stop) => h.nextUntil(stop).toArray()
  .flatMap((el) => (/^[uo]l$/.test(el.tagName) ? $(el).find("li").toArray() : el.tagName === "p" ? [el] : []))
  .flatMap((el) => ($(el).html() || "").split(/<br\s*\/?>/i).map((x) => ren(cheerio.load(x).text())))
  .filter(Boolean);
const unik = (xs) => [...new Set(xs.filter(Boolean))];

// ---------- Region Nordjylland ----------
const KILDE = {
  "region-nordjylland": "https://rn.dk/Politik/De-regionale-politikere",
  "region-midtjylland": "https://www.rm.dk/politik/udvalg-og-modefora/politiske-udvalg/regionsradet/regionsradets-medlemmer/",
  "region-syddanmark": "https://regionsyddanmark.dk/politik/regionsradet/regionsradets-medlemmer",
  "region-oestdanmark": "https://www.regionoest.dk/politik/politiske-udvalg/regionsraadet/regionsraadets-medlemmer",
};

async function nordjylland() {
  const kilde = KILDE["region-nordjylland"];
  const $ = await hent(kilde);
  const kort = $("a.list-overview-module__box[href*='De-regionale-politikere/']").toArray();
  const medlemmer = [];
  for (const a of kort) {
    const navn = ren($(a).find("h2").first().text());
    // "Parti: …" og posten står i ét <p> med <br> eller i hvert sit <p>; billedet står af og til i sit eget <p>
    const linjer = $(a).find("p").toArray().flatMap((p) => ($(p).html() || "").split(/<br\s*\/?>/i))
      .map((x) => ren(cheerio.load(x).text())).filter(Boolean);
    const partiLinje = linjer.find((l) => /^Parti:/i.test(l)) || "";
    const roller = linjer.filter((l) => !/^Parti:/i.test(l)).map(raadsRolle);
    if (/\(barsel\)/i.test(partiLinje)) roller.push("På barsel");
    medlemmer.push({ navn, ...parti(partiLinje.replace(/^Parti:\s*/i, "")), roller, url: absolut($(a).attr("href"), kilde) });
  }
  for (const m of medlemmer) {
    try {
      const $m = await hent(m.url);
      const h = $m("h2").filter((_, el) => /^Medlem af:?$/i.test(ren($m(el).text()))).first();
      const udvalg = h.length ? punkter($m, h, "h1, h2, h3").map((u) => udvalgsRolle(u)) : [];
      m.roller = unik([...m.roller, ...udvalg]);
    } catch (e) {
      console.warn(`  Nordjylland: kunne ikke læse ${m.url} (${e.message})`);
      m.roller = unik(m.roller);
    }
  }
  return { kilde, medlemmer };
}

// ---------- Region Midtjylland ----------
async function midtjylland() {
  const kilde = KILDE["region-midtjylland"];
  const $ = await hent(kilde);
  const medlemmer = [];
  // Hver partigruppe er en sektion med overskriften "A. Socialdemokratiet"; formandsskabet øverst springes over
  $("section.column-container").each((_, sek) => {
    const ov = ren($(sek).find("h2").first().text()).match(/^([A-ZÆØÅ])\.\s+(.+)$/);
    if (!ov) return;
    $(sek).find(".text-box__content").each((_, k) => {
      const navn = ren($(k).find("h3").first().text());
      if (!navn) return;
      const profil = $(k).find("a[href*='regionsradets-medlemmer/']").attr("href");
      medlemmer.push({ navn, ...parti(ov[2], ov[1]), roller: [raadsRolle($(k).find("h4").first().text())], url: absolut(profil, kilde) });
    });
  });
  for (const m of medlemmer) {
    if (!m.url) { m.roller = unik(m.roller); continue; }
    try {
      const $m = await hent(m.url);
      const h = $m("h3").filter((_, el) => /^Jeg er udpeget af Region Midtjylland til:?$/i.test(ren($m(el).text()))).first();
      const udvalg = h.length ? punkter($m, h, "h1, h2, h3").map((u) => udvalgsRolle(u)) : [];
      m.roller = unik([...m.roller, ...udvalg]);
    } catch (e) {
      console.warn(`  Midtjylland: kunne ikke læse ${m.url} (${e.message})`);
      m.roller = unik(m.roller);
    }
  }
  return { kilde, medlemmer };
}

// ---------- Region Syddanmark ----------
async function syddanmark() {
  const kilde = KILDE["region-syddanmark"];
  const $ = await hent(kilde);
  const medlemmer = [];
  // Kortene: overskrift med navnet og teksten "Regionsrådsformand, Venstre. Se, hvilke udvalg ..."
  $("a[href*='/regionsradets-medlemmer/']").has(".m-card__heading").each((_, a) => {
    const navn = ren($(a).find(".m-card__heading").text());
    const tekst = ren($(a).find(".m-card__paragraph").text()).replace(/\.\s*Se, hvilke.*$/i, "");
    const [rolle, ...rest] = tekst.split(",");
    medlemmer.push({ navn, ...parti(rest.join(",")), roller: [raadsRolle(rolle)], url: absolut($(a).attr("href"), kilde) });
  });
  for (const m of medlemmer) {
    try {
      const $m = await hent(m.url);
      // Kontaktboksen begynder med posten ("Regionsrådsformand<br>Bo Libergren")
      const k = $m("h2").filter((_, el) => /^Kontaktinformation$/i.test(ren($m(el).text()))).first();
      const post = ren(($m(k).nextAll("p").first().html() || "").split(/<br\s*\/?>/i)[0].replace(/<[^>]+>/g, ""));
      const raad = post && !post.includes(m.navn) ? raadsRolle(cheerio.load(post).text()) : null;
      const h = $m("h2").filter((_, el) => /^Medlem af$/i.test(ren($m(el).text()))).first();
      const udvalg = h.length ? punkter($m, h, "h1, h2, h3").map((u) => udvalgsRolle(u)) : [];
      m.roller = unik([...m.roller, raad, ...udvalg]);
    } catch (e) {
      console.warn(`  Syddanmark: kunne ikke læse ${m.url} (${e.message})`);
      m.roller = unik(m.roller);
    }
  }
  return { kilde, medlemmer };
}

// ---------- Region Østdanmark ----------
const OEST = "https://www.regionoest.dk/politik/politiske-udvalg"; // regionen flyttede sine politiksider herned 16/12-2026
const navnNoegle = (s) => ren(s).toLowerCase().replace(/[\s\-–.]/g, "");
function afstand(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Udvalgssiderne staver af og til navnene anderledes end medlemslisten ("Willum"/"Villum", "Nana Harring Calvert",
// "Torben Hollmann"): samme parti og højst to bogstavers forskel, det ene navn er begyndelsen af det andet, eller samme
// fornavn og efternavn. Kun et entydigt match bruges.
const yder = (s) => { const d = ren(s).toLowerCase().split(" "); return `${d[0]} ${d.at(-1)}`; };
function find(medlemmer, navn, bogstav = "") {
  const n = navnNoegle(navn);
  const eksakt = medlemmer.filter((m) => navnNoegle(m.navn) === n);
  if (eksakt.length === 1) return eksakt[0];
  const naer = medlemmer.filter((m) => (!bogstav || !m.bogstav || m.bogstav === bogstav) &&
    (afstand(navnNoegle(m.navn), n) <= 2 || n.startsWith(navnNoegle(m.navn)) || navnNoegle(m.navn).startsWith(n) || yder(m.navn) === yder(navn)));
  return naer.length === 1 ? naer[0] : null;
}
// Kortene på medlemssiden og forretningsudvalgets side: navn i <h3>, derefter "Rolle, Parti (A)"
function oestKort($) {
  const ud = [];
  // Siden har hver gruppe to gange (computer og mobil); kun computerudgaven læses
  $("[class*='PrioritizedContent___desktop']").find("[class*='ContentCard_ContentCard__']").each((_, k) => {
    const navn = ren($(k).find("h3").first().text());
    const linje = ren($(k).find("p").first().text());
    const m = linje.match(/^(.*),\s*([^,]+?)\s*\(([A-ZÆØÅ])\)\s*(.*)$/);
    if (navn) ud.push({ navn, rolle: m ? m[1] : linje, partiTekst: m ? m[2] : "", bogstav: m ? m[3] : "", rest: m ? m[4] : "" });
  });
  return ud;
}
async function oestdanmark() {
  const kilde = KILDE["region-oestdanmark"];
  const $ = await hent(kilde);
  const medlemmer = [];
  for (const k of oestKort($)) {
    if (medlemmer.some((m) => m.navn === k.navn)) continue;
    const p = parti(k.partiTekst, k.bogstav);
    medlemmer.push({ navn: k.navn, parti: p.parti, bogstav: p.bogstav || k.bogstav, roller: [raadsRolle(k.rolle)], url: "" });
  }
  const ukendte = [];
  // Forretningsudvalget: kort som på medlemssiden ("Formand for forretningsudvalget, Socialdemokratiet (A)")
  try {
    const $f = await hent(`${OEST}/forretningsudvalget`);
    for (const k of oestKort($f)) {
      const m = find(medlemmer, k.navn, k.bogstav);
      if (!m) { ukendte.push(`${k.navn} (Forretningsudvalget)`); continue; }
      let r = k.rolle.replace(/forretningsudvalget/i, "Forretningsudvalget");
      if (!/forretningsudvalget/i.test(r)) r = `Medlem af Forretningsudvalget (${r[0].toLowerCase()}${r.slice(1)})`;
      const sted = k.rest.match(/\((stedfortræder for [^)]+)\)/i);
      m.roller.push(sted ? `${r} (${sted[1]})` : r);
    }
  } catch (e) { console.warn(`  Østdanmark: forretningsudvalget kunne ikke læses (${e.message})`); }
  // Udvalg og sundhedsråd med en punktliste: "Line Ervolder (C), formand". Sundhedsrådenes kommunale medlemmer
  // ("Sine Heltberg, Frederiksberg (A)") har kommunen efter et komma og springes over.
  for (const sti of ["staaende-udvalg/udvalget-for-regional-udvikling", "underudvalg/underudvalg-for-sundhedsplanlaegning",
    "underudvalg/underudvalg-for-psykiatri-og-sociale-indsatser", "underudvalg/underudvalg-for-forebyggelse",
    ...["midt-og-vestsjaelland", "oestsjaelland-og-oeerne", "nordsjaelland", "koebenhavns-omegn-nord", "amager-og-vestegnen", "hovedstaden"]
      .map((x) => `sundhedsraadene/sundhedsraad-${x}`)]) {
    try {
      const $u = await hent(`${OEST}/${sti}`);
      const udvalg = ren($u("h1").first().text());
      // Listen under "Kommunale medlemmer:" springes helt over
      $u("main li").filter((_, li) => !/kommunale medlemmer/i.test(ren($u(li).parent().prev().text()))).each((_, li) => {
        const l = ren($u(li).text()).match(/^(.+?)\s*\(([A-ZÆØÅ])\)\s*(?:,\s*(.+))?$/);
        if (!l || !udvalg || l[1].includes(",")) return;
        const m = find(medlemmer, l[1], l[2]);
        if (!m) { ukendte.push(`${l[1]} (${udvalg})`); return; }
        m.roller.push(udvalgsRolle(udvalg, l[3] || ""));
      });
    } catch (e) { console.warn(`  Østdanmark: ${sti} kunne ikke læses (${e.message})`); }
  }
  if (ukendte.length) console.warn(`  Østdanmark: ${ukendte.length} udvalgsmedlemmer står ikke på medlemslisten: ${ukendte.join("; ")}`);
  for (const m of medlemmer) m.roller = unik(m.roller);
  return { kilde, medlemmer };
}

const HENT = { "region-nordjylland": nordjylland, "region-midtjylland": midtjylland, "region-syddanmark": syddanmark, "region-oestdanmark": oestdanmark };

// ---------- Tjek ----------
function tjek(data) {
  console.log(`Hentet ${data.hentet}`);
  for (const [slug, r] of Object.entries(data.regioner)) {
    const uden = r.medlemmer.filter((m) => !m.bogstav).length;
    const partier = Object.entries(r.medlemmer.reduce((t, m) => ((t[m.bogstav || m.parti] = (t[m.bogstav || m.parti] || 0) + 1), t), {}))
      .map(([p, n]) => `${p}:${n}`).join(" ");
    console.log(`  ${slug.padEnd(20)} ${String(r.medlemmer.length).padStart(3)} medlemmer${r.fejl ? `  FEJL: ${r.fejl}` : ""}  ${partier}${uden ? ` (${uden} uden bogstav)` : ""}`);
  }
}

// Når en region ikke kan hentes (fx timeout), beholdes den sidste gode liste med fejlen noteret. 22/12-2026 gav
// regionsyddanmark.dk timeout, listen blev gemt tom, og avisen slettede Region Syddanmarks 28 politikersider.
export const efterFejl = (gammel, navn, kilde, fejl) =>
  gammel?.medlemmer?.length ? { ...gammel, fejl } : { navn, kilde, medlemmer: [], fejl };

if (!process.argv[1]?.endsWith("hent-politikere-regioner.mjs")) {
  // importeret (fx af testene): kør ikke hentningen
} else if (process.argv.includes("--tjek")) {
  tjek(JSON.parse(await readFile(FIL, "utf8")));
} else {
  const regioner = JSON.parse(await readFile(join(import.meta.dirname, "regioner.json"), "utf8"));
  const valgte = process.argv.slice(2).filter((x) => HENT[x]);
  let gammel = { regioner: {} };
  try { gammel = JSON.parse(await readFile(FIL, "utf8")); } catch {}
  const ud = { hentet: new Date().toISOString(), regioner: {} };
  for (const r of regioner) {
    if (!HENT[r.slug]) continue;
    if (valgte.length && !valgte.includes(r.slug)) { if (gammel.regioner[r.slug]) ud.regioner[r.slug] = gammel.regioner[r.slug]; continue; }
    console.log(`${r.kommune} ...`);
    try {
      const { kilde, medlemmer } = await HENT[r.slug]();
      if (medlemmer.length < 15) throw new Error(`kun ${medlemmer.length} medlemmer fundet på ${kilde}: siden er nok lavet om`);
      ud.regioner[r.slug] = { navn: r.kommune, kilde, medlemmer };
    } catch (e) {
      console.warn(`  ${r.kommune}: ${e.message}`);
      ud.regioner[r.slug] = efterFejl(gammel.regioner[r.slug], r.kommune, KILDE[r.slug], e.message);
    }
  }
  await mkdir(UD, { recursive: true });
  await writeFile(FIL, JSON.stringify(ud, null, 1));
  console.log("Skrev data/politikere/regioner.json");
  tjek(ud);
}
