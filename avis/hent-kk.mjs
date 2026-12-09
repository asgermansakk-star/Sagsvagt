// Henter dagsordener og referater fra Københavns Kommune (kk.dk) og gemmer
// hvert dagsordenspunkt i data/kk.json. kk.dk's robots.txt tillader stien.
// Vi spørger høfligt: én forespørgsel ad gangen med pause imellem.
import * as cheerio from "cheerio";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { hentSvar, harBeslutning } from "./moedekilder.mjs";

const BASE = "https://www.kk.dk";
const LISTE = `${BASE}/dagsordener-og-referater`;
const DATA = join(import.meta.dirname, "..", "data", "kk.json");
const SIDER = Number(process.env.SIDER || 2);        // hvor mange oversigtssider tilbage
const PAUSE_MS = Number(process.env.PAUSE_MS || 800);
const UA = "SagsvagtBot/0.1 (+https://sagsvagt.dk/om.html)";
// Læserens version. Referater uden beslutning, der er læst med en ældre version, hentes igen én gang (se GENHENT)
const LAESER = 2;
// Højst så mange referater uden beslutning hentes igen pr. kørsel (ca. 2 minutter med pausen), så kk.dk ikke belastes;
// resten tages de næste gange. Et referat, der stadig mangler beslutningen, prøves igen hver anden dag i 60 dage.
const GENHENT = Number(process.env.KK_GENHENT ?? 150);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tidsgrænse og genforsøg ved netværksfejl, 429 og serverfejl: se hentSvar i moedekilder.mjs
async function hent(url) {
  await sleep(PAUSE_MS);
  const res = await hentSvar(url, { headers: { "User-Agent": UA, "Accept-Language": "da" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return cheerio.load(await res.text());
}

const ren = (s) => s.replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

// Kommunens mødesystem viser af og til et testudvalg ("Z ESDH testudvalg"); det er ikke et rigtigt udvalg
const erTestudvalg = (u) => /\btest/i.test(u || "");

// "/dagsordener-og-referater/<udvalg>/møde-DDMMYYYY/<type>"
function parseMoedeUrl(href) {
  const m = decodeURIComponent(href).match(/^\/dagsordener-og-referater\/([^/]+)\/møde-(\d{2})(\d{2})(\d{4})\/(dagsorden|referat)$/);
  if (!m) return null;
  return { udvalg: m[1], dato: `${m[4]}-${m[3]}-${m[2]}`, type: m[5], url: BASE + href };
}

// Deler et punkts tekst op i afsnit efter overskrifterne (Indstilling, Problemstilling ...). kk.dk lægger hvert afsnit i
// sit eget element (.paragraph--type--agenda-element-case) med overskriften i en <h2> og teksten i <p>, <li> eller som ren
// tekst direkte i elementet, fx "<strong>…beslutning i mødet den …</strong><br><br>Indstillingen blev godkendt." Ren
// tekst og <br> tages derfor med, ikke kun <p> og <li> (indtil december 2026 forsvandt beslutningen i ca. 730 sager).
export function afsnit($, root) {
  const ud = [];
  let cur = { titel: "Resumé", tekst: [] };
  let linje = "";
  // Sagens underskrift ("Søren Hansen / Nicolai Petersen") står som ren tekst i sit eget element; den er ikke sagens tekst
  const underskrift = (t) => /^[A-ZÆØÅ][^\n/]{2,60}(?: \/ [A-ZÆØÅ][^\n/]{2,60})+$/.test(t);
  const skyl = () => { const t = ren(linje); if (t && !underskrift(t)) cur.tekst.push(t); linje = ""; };
  const BLOK = /^(p|div|ul|ol|table|thead|tbody|tfoot|tr|td|th|section|article|blockquote|figure|h1|h4|h5|h6|dl|dt|dd)$/;
  const gaa = (el) => {
    for (const n of $(el).contents().toArray()) {
      if (n.type === "text") { linje += n.data.replace(/\s+/g, " "); continue; }
      if (n.type !== "tag") continue;
      const tag = n.tagName.toLowerCase();
      if (tag === "script" || tag === "style") continue;
      if (tag === "br") { linje += "\n"; continue; }
      if (tag === "h2" || tag === "h3") {
        const t = ren($(n).text());
        if (!t || /^bilag$/i.test(t)) continue;
        skyl();
        if (cur.tekst.length) ud.push(cur);
        cur = { titel: t, tekst: [] };
        continue;
      }
      if (tag === "li") { skyl(); linje = `• ${$(n).text().replace(/\s+/g, " ")}`; skyl(); continue; }
      if (BLOK.test(tag)) { skyl(); gaa(n); skyl(); continue; }
      gaa(n); // <strong>, <span>, <a> osv. hører til linjen
    }
  };
  root.each((_, el) => { gaa(el); skyl(); });
  if (cur.tekst.length) ud.push(cur);
  // Fjern gentagne overskrifter i starten af teksten ("Indstilling Klima-...")
  return ud.map((a) => ({ titel: a.titel, tekst: a.tekst.join("\n\n").replace(new RegExp("^" + a.titel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*"), "") }));
}

// Sider uden kk.dk's afsnitselementer: kun overskrifter, <p> og <li> i <main> (så menuer og sidefod ikke kommer med)
function afsnitFraMain($, main) {
  const ud = [];
  let cur = { titel: "Resumé", tekst: [] };
  main.find("h2, h3, p, li").each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const t = ren($(el).text());
    if (!t) return;
    if (tag === "h2" || tag === "h3") {
      if (/^bilag$/i.test(t)) return;
      if (cur.tekst.length) ud.push(cur);
      cur = { titel: t, tekst: [] };
    } else if (!$(el).parents("li").length || tag === "li") {
      cur.tekst.push(tag === "li" ? "• " + t : t);
    }
  });
  if (cur.tekst.length) ud.push(cur);
  return ud.map((a) => ({ titel: a.titel, tekst: a.tekst.join("\n\n").replace(new RegExp("^" + a.titel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*"), "") }));
}

// Kun almindelige webadresser (et javascript:-link fra kommunens side må aldrig ende som link på Sagsvagt)
function webadresse(href) {
  try { const u = new URL(href, BASE); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; }
}

export function laesPunkt($) {
  const titel = ren($("h1.page-title").text());
  const root = $(".paragraph--type--agenda-element-case").parent();
  const dele = root.length ? afsnit($, root) : afsnitFraMain($, $("main"));
  const bilag = $(".file-link").map((_, e) => {
    // På kk.dk ligger linket inden i .file-link (.file-link-text a), ikke uden om
    let a = $(e).is("a") ? $(e) : $(e).closest("a");
    if (!a.length) a = $(e).find("a[href]").first();
    return { navn: ren($(e).find(".file-link-text").text() || $(e).text()), url: webadresse(a.attr("href")) };
  }).get().filter((b) => b.navn);
  return { titel, afsnit: dele, bilag };
}

async function hentPunkt(url) {
  return laesPunkt(await hent(url));
}

// Referater, der skal hentes igen, fordi beslutningen mangler: én gang, hvis de er læst med en ældre læser, og ellers
// hver anden dag i 60 dage efter mødet (kk.dk lægger nogle gange beslutningen ud senere). Nyeste først, højst maks.
export function skalGenhentes(sager, idag, maks = GENHENT) {
  const dag = (n) => new Date(Date.parse(idag) - n * 864e5).toISOString().slice(0, 10);
  return Object.values(sager)
    .filter((s) => s.type === "referat" && !harBeslutning(s)
      && ((s.laeser || 1) < LAESER || (s.dato >= dag(60) && (s.beslutningTjekket || "") <= dag(2))))
    .sort((a, b) => b.dato.localeCompare(a.dato) || a.id.localeCompare(b.id))
    .slice(0, maks);
}

async function main() {
  await mkdir(join(import.meta.dirname, "..", "data"), { recursive: true });
  const gammel = JSON.parse(await readFile(DATA, "utf8").catch(() => '{"sager":{}}'));
  const sager = gammel.sager;

  // 1. Find møder på oversigtssiderne. Fejler en side (efter genforsøg), bruger vi dem, vi har; fejler den første, er
  // der intet at hente
  const moeder = new Map();
  for (let side = 0; side < SIDER; side++) {
    let $;
    try { $ = await hent(`${LISTE}?page=${side}`); } catch (e) { if (!side) throw e; console.warn(`Oversigtsside ${side} sprunget over: ${e.message}`); break; }
    $('a[href^="/dagsordener-og-referater/"]').each((_, a) => {
      const m = parseMoedeUrl($(a).attr("href"));
      if (!m || erTestudvalg(m.udvalg)) return;
      const key = `${m.udvalg}|${m.dato}`;
      // Et referat erstatter dagsordenen for samme møde
      if (!moeder.has(key) || m.type === "referat") moeder.set(key, m);
    });
  }
  console.log(`Fandt ${moeder.size} møder`);

  // 2. Hent punkterne for hvert møde
  let nye = 0, opdateret = 0;
  for (const m of moeder.values()) {
    let $;
    try { $ = await hent(m.url); } catch (e) { console.warn("Spring over:", e.message); continue; }
    const punkter = $('a[href*="/punkt-"]').map((_, a) => $(a).attr("href")).get()
      .filter((h) => decodeURIComponent(h).includes(`/møde-${m.dato.slice(8, 10)}${m.dato.slice(5, 7)}${m.dato.slice(0, 4)}/${m.type}/punkt-`));
    for (const href of [...new Set(punkter)]) {
      const nr = Number(href.match(/punkt-(\d+)/)[1]);
      const id = `kk-${m.dato}-${m.udvalg}-${nr}`.toLowerCase().replace(/[^a-z0-9æøå-]+/g, "-");
      const findes = sager[id];
      if (findes && (findes.type === "referat" || findes.type === m.type)) continue;
      try {
        const p = await hentPunkt(BASE + href);
        if (!p.titel || /^lukket/i.test(p.titel)) continue;
        sager[id] = {
          id, kommune: "København", udvalg: m.udvalg, dato: m.dato, type: m.type, nr,
          kilde: BASE + href, hentet: new Date().toISOString(), laeser: LAESER, ...p,
        };
        findes ? opdateret++ : nye++;
        console.log(`${findes ? "Opdateret" : "Ny"}: ${m.udvalg} ${m.dato} pkt. ${nr}: ${p.titel}`);
      } catch (e) { console.warn("Fejl:", e.message); }
    }
  }

  // Testudvalg ud af data, hvis de er kommet ind før
  for (const [id, s] of Object.entries(sager)) if (erTestudvalg(s.udvalg)) delete sager[id];

  // Referater uden beslutning hentes igen (se skalGenhentes). Teksten skiftes kun ud, hvis den nye hentning har indhold.
  // Resuméer skrevet uden beslutningen ("Referatet viser ikke …") skrives om af resume-lav.mjs, når den er kommet.
  const idag = new Date().toISOString().slice(0, 10);
  const genhent = skalGenhentes(sager, idag);
  let fundet = 0;
  for (const s of genhent) {
    try {
      const p = await hentPunkt(s.kilde);
      if (p.afsnit.length) { s.afsnit = p.afsnit; if (p.bilag.length) s.bilag = p.bilag; }
      s.laeser = LAESER;
      if (harBeslutning(s)) { fundet++; delete s.beslutningTjekket; } else s.beslutningTjekket = idag;
    } catch (e) { console.warn("Genhentning:", e.message); }
  }
  if (genhent.length) console.log(`Referater uden beslutning hentet igen: ${genhent.length}, beslutningen fundet i ${fundet}`);

  // Bilag, der blev gemt uden link (fejl i hentningen indtil 18/11-2026), hentes igen, nyeste først
  const uden = Object.values(sager)
    .filter((s) => (s.bilag || []).some((b) => !b.url || /\/undefined$/.test(b.url)))
    // Udvalgets oversigter over naboorienteringer først (dem bruger radaren i Min avis, avis/naerhed.mjs), så de nyeste
    .map((s) => ({ s, f: (s.bilag || []).some((b) => /naboorient|dispensation/i.test(b.navn || "")) ? 1 : 0 }))
    .sort((a, b) => b.f - a.f || b.s.dato.localeCompare(a.s.dato)).map((x) => x.s).slice(0, Number(process.env.BILAG_GENHENT ?? 150));
  let rettet = 0;
  for (const s of uden) {
    try { const p = await hentPunkt(s.kilde); if (p.bilag.length) { s.bilag = p.bilag; rettet++; } }
    catch (e) { console.warn("Bilag:", e.message); }
  }
  if (uden.length) console.log(`Bilagslinks rettet i ${rettet} af ${uden.length} sager`);

  await writeFile(DATA, JSON.stringify({ opdateret: new Date().toISOString(), sager }, null, 1));
  console.log(`Færdig: ${nye} nye, ${opdateret} opdaterede, ${Object.keys(sager).length} i alt`);
}

// Køres som script (ikke når funktionerne importeres i en test)
if (process.argv[1]?.endsWith("hent-kk.mjs")) main().catch((e) => { console.error(e); process.exit(1); });
