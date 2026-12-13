// Henter politikerne, man kan følge (Asger 13/12-2026): Folketingets 179 medlemmer fra Folketingets Åbne Data (oda.ft.dk)
// med parti, storkreds, udvalg og deres seneste forslag og spørgsmål, og Københavns Borgerrepræsentation fra kk.dk
// (medlemsoversigten: parti, udvalg og borgmesterposter). Regionsrådene hentes af avis/hent-politikere-regioner.mjs.
// Skriver data/politikere/ft.json og data/politikere/kbh.json. avis/politikere.mjs bygger siderne.
//
// Kald: node avis/hent-politikere.mjs [ft] [kbh]   (uden argumenter: begge)
import * as cheerio from "cheerio";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { hentSvar } from "./moedekilder.mjs";

const UD = join(import.meta.dirname, "..", "data", "politikere");
const UA = "SagsvagtBot/0.1 (+https://sagsvagt.dk/om.html)";
const PAUSE_MS = Number(process.env.PAUSE_MS || 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hvad = process.argv.slice(2);
const skal = (x) => !hvad.length || hvad.includes(x);

const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const tag = (b, t) => { const m = b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? ent(m[1]).trim() : ""; };
export const navnSlug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ð/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function json(url) {
  await sleep(PAUSE_MS);
  const r = await hentSvar(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${r.status} fra ${url}`);
  return r.json();
}

// ---------- Folketinget ----------
const ODA = "https://oda.ft.dk/api/";
const q = (sti, filter, mere = "") => `${ODA}${sti}?$format=json${filter ? `&$filter=${encodeURIComponent(filter)}` : ""}${mere}`;
// Et nuværende medlem: biografien er opdateret efter valget (24. marts 2026), har en åben storkreds ("… fra 5. juni 2019.")
// og er ikke midlertidig stedfortræder. Det giver præcis 179 (13/12-2026).
const VALG = "2026-03-24";
const TYPE = { 2: "Forespørgsel", 3: "Lovforslag", 5: "Beslutningsforslag", 10: "Spørgsmål" };
const ROLLER = ["Spørger", "Medspørger", "Forslagsstiller (priv.)", "Forespørger", "Ordfører for forslagsstillerne", "Minister"];

async function hentFt() {
  const raa = [];
  for (let skip = 0; ; skip += 100) {
    const d = (await json(q("Aktør", "typeid eq 5 and substringof('<status>1</status>', biografi)", `&$top=100&$skip=${skip}`))).value;
    if (!d.length) break;
    raa.push(...d);
  }
  const rolle = Object.fromEntries((await json(q("SagAktørRolle", "", "&$top=100"))).value.map((r) => [r.id, r.rolle]));
  const medlemmer = [];
  for (const a of raa) {
    const b = a.biografi || "";
    if (a.opdateringsdato.slice(0, 10) < "2026-11-01") continue;
    const kredse = [...(b.match(/<constituencies>([\s\S]*?)<\/constituencies>/)?.[1] || "").matchAll(/<constituency>([\s\S]*?)<\/constituency>/g)].map((m) => ent(m[1]).replace(/ /g, " ").trim());
    const nu = kredse.find((x) => /fra \d+\. \S+ \d{4}\.?$/.test(x));
    if (!nu || /Midlertidigt folketingsmedlem[^<]*fra \d+\. \S+ 2026/.test(ent(b))) continue;
    medlemmer.push({ a, b, kreds: nu.match(/ i (.+?)\s*fra \d/)?.[1] || "" });
  }
  console.log(`Folketinget: ${medlemmer.length} medlemmer`);
  const ud = [];
  for (const { a, b, kreds } of medlemmer) {
    // Udvalg, medlemmet sidder i nu (AktørAktør til et udvalg, typeid 3, uden slutdato og startet efter valget)
    const rel = (await json(q("AktørAktør", `fraaktørid eq ${a.id}`, "&$expand=TilAktør&$top=200&$orderby=startdato desc"))).value;
    const udvalg = [...new Set(rel.filter((x) => x.TilAktør?.typeid === 3 && !x.slutdato && (x.startdato || "") >= VALG).map((x) => x.TilAktør.navn))].sort((x, y) => x.localeCompare(y, "da"));
    // Seneste forslag og spørgsmål, medlemmet står på
    const sa = (await json(q("SagAktør", `aktørid eq ${a.id}`, "&$expand=Sag&$top=40&$orderby=opdateringsdato desc"))).value;
    const set = new Set();
    const seneste = sa.filter((x) => x.Sag && TYPE[x.Sag.typeid] && ROLLER.includes(rolle[x.rolleid]) && (x.Sag.opdateringsdato || "") >= VALG)
      .filter((x) => !set.has(x.Sag.id) && set.add(x.Sag.id))
      .map((x) => ({ type: TYPE[x.Sag.typeid], nr: x.Sag.nummer, titel: (x.Sag.titelkort || x.Sag.titel || "").trim(), dato: (x.Sag.opdateringsdato || "").slice(0, 10), rolle: rolle[x.rolleid], periode: x.Sag.periodeid }))
      .sort((x, y) => y.dato.localeCompare(x.dato)).slice(0, 12);
    const navn = a.navn.trim();
    ud.push({ id: `ft-${a.id}`, oda: a.id, navn, fornavn: tag(b, "firstname") || a.fornavn, slug: navnSlug(navn), parti: tag(b, "party"), kort: tag(b, "partyShortname"),
      kreds, titel: tag(b, "profession"), minister: /Minister/.test(tag(b, "formattedTitles")) && !/Tidligere minister$/.test(tag(b, "formattedTitles")), udvalg, seneste });
  }
  ud.sort((x, y) => x.navn.localeCompare(y.navn, "da"));
  await writeFile(join(UD, "ft.json"), JSON.stringify({ hentet: new Date().toISOString(), kilde: "Folketingets Åbne Data (oda.ft.dk)", medlemmer: ud }, null, 1));
  console.log(`Skrev data/politikere/ft.json: ${ud.length} medlemmer, ${ud.reduce((n, m) => n + m.udvalg.length, 0)} udvalgsposter`);
}

// ---------- København ----------
const KK = "https://www.kk.dk/politik/borgerrepraesentationen/medlemsoversigt";
// De stående udvalg i den form, referaterne (data/kk.json) bruger
const KK_UDVALG = ["Økonomiudvalget", "Børne- og Ungdomsudvalget", "Kultur-, Fritids- og Borgerserviceudvalget", "Sundheds- og Omsorgsudvalget", "Socialudvalget", "Klima-, Miljø- og Teknikudvalget", "Beskæftigelses-, Integrations- og Erhvervsudvalget"];
const rens = (s) => s.toLowerCase().replace(/[\s,\-–]/g, "");
async function hentKbh() {
  const set = new Map();
  for (let side = 0; side < 6; side++) {
    await sleep(800);
    const r = await hentSvar(`${KK}?page=${side}`, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`${r.status} fra kk.dk`);
    const $ = cheerio.load(await r.text());
    const raekker = $(".view-content .views-row");
    let nye = 0;
    raekker.each((_, el) => {
      const parti = $(el).find(".views-field-service-type").text().split("|").map((x) => x.trim()).filter((x) => x && x !== "Borgerrepræsentationen")[0] || "";
      const a = $(el).find(".views-field-title a");
      const fuld = a.text().trim(), teaser = $(el).find(".views-field-teaser").text().replace(/\s+/g, " ").trim();
      if (!fuld) return;
      const [navnDel, ...post] = fuld.split(",");
      const suppleant = /\(suppleant\)/.test(navnDel);
      const orlov = /\(orlov\)/.test(navnDel);
      const navn = navnDel.replace(/\((suppleant|orlov)\)/g, "").trim();
      if (set.has(navn)) return;
      nye++;
      // Udvalgene genkendes i teksten ("Medlem af Økonomiudvalget og Børne- og Ungdomsudvalget"). kk.dk staver dem forskelligt
      // ("Sundheds-og Omsorgsudvalget", "Kultur, Fritids-"), så der sammenlignes uden mellemrum, bindestreger og kommaer.
      const udvalg = KK_UDVALG.filter((u) => rens(teaser).includes(rens(u)));
      set.set(navn, { id: `kbh-${navnSlug(navn)}`, navn, slug: navnSlug(navn), parti, titel: post.join(",").trim(), suppleant, orlov,
        udvalg, url: a.attr("href") ? `https://www.kk.dk${a.attr("href")}` : "" });
    });
    if (!raekker.length || !nye) break;
  }
  const ud = [...set.values()].sort((x, y) => x.navn.localeCompare(y.navn, "da"));
  if (ud.length < 50) throw new Error(`Kun ${ud.length} medlemmer fra kk.dk: siden er nok lavet om`);
  await writeFile(join(UD, "kbh.json"), JSON.stringify({ hentet: new Date().toISOString(), kilde: KK, medlemmer: ud }, null, 1));
  console.log(`Skrev data/politikere/kbh.json: ${ud.length} medlemmer (${ud.filter((m) => m.suppleant).length} stedfortrædere)`);
}

await mkdir(UD, { recursive: true });
// Hver kilde for sig: fejler kk.dk, hentes Folketinget alligevel (og omvendt); den gamle fil bliver liggende
let fejl = 0;
for (const [navn, f] of [["kbh", hentKbh], ["ft", hentFt]]) {
  if (!skal(navn)) continue;
  try { await f(); } catch (e) { fejl++; console.error(`${navn}: ${e.message}`); }
}
process.exitCode = fejl ? 1 : 0;
