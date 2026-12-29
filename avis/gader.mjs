// Gaderne i sagerne: hvilke gader, pladser og torve kommunernes dagsordener og referater nævner, og i hvilke sager.
// Forsiden spørger "Hvad besluttede politikerne om din gade?", og her er svaret (Asger 22/12-2026: "Tag den så langt som den
// kan komme"). Feltet på forsiden (assets/gadesoeg.js) foreslår gader fra den første fil, og gade.html viser sagerne fra den anden:
//   assets/gader.json           { d, k: [[slug, navn], …] (et 0 bagefter: ingen sager endnu), g: [[navn, kommunens plads i k, antal sager], …] }
//   assets/gader/<slug>.json    { navn, s: [[titel, adresse, dato, status, organ], …], g: { nøgle: [navn, [plads i s, …]] } }
//                               (samme sag i flere udvalg står som en liste: [3, [5, 9], 12])
//
// Navnene findes i kommunens egen tekst (overskrift, alle afsnit og bilagenes navne), så der er intet opslag hos andre, og
// alle kommuner er med. København og de kommuner, der har en liste fra OpenStreetMap (avis/steder*), får også deres parker,
// kvarterer og byer; de andre får deres byer og bydele (avis/byer.json). Rutinepunkter (dagsorden, deltagere) tæller ikke.
//
// Kaldes af avis/byg.mjs til sidst. Alene: node avis/gader.mjs
import { readFile, writeFile, readdir, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const S = "A-ZÆØÅÉ", L = "a-zæøåéüöä";
const ENDER = "vej|vejen|gade|gaden|allé|alléen|stræde|strædet|plads|pladsen|torv|torvet|boulevard|boulevarden|vænge|vænget|kaj|kajen|bakken|parken|kvarteret|promenaden";
const ALENE = "Vej|Gade|Allé|Alle|Plads|Torv|Stræde|Boulevard|Vænge|Kaj|Brygge";
// Ord, der hører til navnet, når de står foran: Gl. Kongevej, Østre Ringgade, H.C. Andersens Boulevard
const FORAN = `(?:(?:Gammel|Gamle|Gl\\.|Ny|Nye|Nordre|Søndre|Østre|Vestre|Nørre|Sønder|Øster|Vester|Store|Lille|Sankt|Sct\\.|Skt\\.|Kong|Dronning|Dronningens|Kongens|Prins|Prinsesse|Kronprins|Kronprinsesse|Dr\\.)\\s?|(?:[${S}]\\.\\s?){1,3})`;
const ORD = `[${S}][${L}]+(?:-[${S}]?[${L}]+)?`;
// Enten ét ord med vejendelse (Nørrebrogade) eller op til tre navneord og endelsen for sig selv (Poul Martin Møllers Vej).
// Ordet foran følger med, så "Valby Langgade" ikke bliver til "Langgade". Et ejefalds-s til sidst er ikke en del af navnet.
const RE = new RegExp(`(?<![\\p{L}\\p{N}\\-])(?:(${ORD}) )?(${FORAN}*(?:[${S}][${L}]{1,24}(?:${ENDER})|(?:${ORD} ){1,3}(?:${ALENE})))s?(?![\\p{L}\\-])`, "gu");
const RE_SMAA = new RegExp(`(?<![\\p{L}\\p{N}\\-])([${L}]{2,26}(?:${ENDER}))(?![\\p{L}\\-])`, "gu");

// Almindelige ord, der ligner gadenavne, når de står med stort: "Legeplads", "Genbrugsplads", "Adgangsvej"
const ALMINDELIG = new RegExp(`^(?:.*(?:lege|genbrugs|parkerings|camping|fest|losse|oplags|arbejds|kilde|flyve|aflastnings|omsorgs|begravelses|beredskabs|adgangs|motor|cykel|natur|aktivitets|erhvervs|industri|national|institutions|dagpleje|praktik|uddannelses|bolig|villa|stations?|bus|brand|lade|rund|ventesals|bytte|bygge|fælles|privat|grus|mark|stam|tilkørsels|omfarts|side|hoved|service|afklarings|skolevogns|energi|solcelle|klima|campus|sundheds|studie|handels|forsknings|ung|ude)(?:plads(?:en)?|vej(?:en)?|gade(?:n)?|park(?:en)?|kvarteret|torv(?:et)?)|gågaden?|genvej(?:en)?|udvej(?:en)?|omvej(?:en)?|undervej|parallelvej|kommunevej(?:en)?|byparken|bytorvet?|rådhusparken|idrætsparken|bondegårdsparken|skolevej(?:en)?|landsbykvarteret|midlertidige? plads|(?:hormuz|bering|gibraltar)strædet)$`, "i");
// … men de her er også rigtige gadenavne mange steder
const ALLIGEVEL = /^(?:hovedgaden?|markvej(?:en)?|stationsvej(?:en)?|stationspladsen|industrivej(?:en)?|erhvervsvej(?:en)?|sidegaden|ladegårdsvej|ladegaardsvej)$/i;

export const noegle = (navn) => navn.toLowerCase().normalize("NFC").replace(/^gl\.\s?|^gamle /, "gammel ").replace(/^s[ck]t\.\s?/, "sankt ").replace(/\balle\b/g, "allé").replace(/alleen\b/g, "alléen").replace(/\bdr\.\s?/, "dr. ").replace(/([a-zæøå]\.)\s+(?=[a-zæøå]\.)/g, "$1").replace(/\s+/g, " ").trim();

// Alle gader i en tekst: [[ordet foran eller "", navnet], …], også gentagelser
// Et linjeskift skiller, så "Beslutningstema" og "Alle medlemmer" på næste linje ikke bliver til "Beslutningstema Alle".
const ALENE_SIDST = new RegExp(` (?:${ALENE})$`), FORAN_HEL = new RegExp(`^${FORAN}$`);
export function gaderI(tekst) {
  const ud = [];
  for (const m of String(tekst || "").replace(/\s*\n\s*/g, " . ").replace(/[\s\u00a0]+/g, " ").matchAll(RE)) {
    // Poul Martin Møllers Vej og Østre Ringgade: det første ord hører til navnet, når endelsen står for sig selv, og når ordet er
    // et af dem, der står foran gadenavne
    if (m[1] && (ALENE_SIDST.test(m[2]) || FORAN_HEL.test(`${m[1]} `))) ud.push(["", `${m[1]} ${m[2]}`.trim()]); else ud.push([m[1] || "", m[2].trim()]);
  }
  return ud;
}
// Institutionen på gaden er ikke en del af navnet: "Spillestedet Stengade", "Plejehjemmet Tycho Brahes Vej"
const INSTITUTION = /(?:hus(?:et|ene)?|hjem(?:met)?|skolen?|sted(?:et)?|cent(?:ret|eret|er)|fællesskabet|hal(?:len)?|klub(?:ben)?|kirken?|haven|gården|pladsen|institution(?:en)?|bygning(?:en)?|bolig(?:er|erne)|forening(?:en)?|fonden|selskab(?:et)?|projekt(?:et)?|område(?:t)?|kvarter(?:et)?|kryds(?:et)?|hotel(?:let)?|café|station(?:en)?|parkering|renovering|udvikling|etape|matrikel)$/i;
// Forholdsord og småord med stort, fordi sætningen begynder dér: "På Borups Plads"
const SMAAORD = /^(?:På|Ved|I|Fra|Til|Om|Langs|Mellem|Omkring|Bag|Over|Under|Den|Det|De|En|Et|Og|Samt|For|Af|Hos|Både|Hele|Alle|Vedr|Vedrørende|Hjørnet|Hj|Ad|Mod|Med)$/;
const UVEDKOMMENDE = (o, almindelige) => almindelige.has(o.toLowerCase()) || INSTITUTION.test(o) || SMAAORD.test(o);
const smaaI = (tekst) => [...String(tekst || "").matchAll(RE_SMAA)].map((m) => m[1]);

// Kommunens gader ud fra sagerne: [{ id, tekst, kort }] (kort: overskrift og resumé). smaa: hvor tit hvert ord står med småt i
// alle kommuner (fra taelSmaa), så "Legepladsen" ikke bliver en gade. Giver Map: nøgle → { navn, ids: Set }.
export function samlGader(sager, smaa = new Map(), almindelige = new Set()) {
  const navne = new Map(); // nøgle → { former: Map navn → antal, ids, foran: Map ord → antal, n }
  for (const s of sager) for (const [foer, navn] of gaderI(s.tekst)) {
    const k = noegle(navn);
    const o = navne.get(k) || navne.set(k, { former: new Map(), ids: new Set(), foran: new Map(), n: 0 }).get(k);
    o.former.set(navn, (o.former.get(navn) || 0) + 1); o.ids.add(s.id); o.n++;
    if (foer && !UVEDKOMMENDE(foer, almindelige)) o.foran.set(foer, (o.foran.get(foer) || 0) + 1);
  }
  const ud = new Map();
  for (const [k, o] of navne) {
    let navn = [...o.former].sort((a, b) => b[1] - a[1])[0][0];
    // Et ord foran, som er almindeligt dansk, hører ikke til navnet: "Plejehjemmet Tycho Brahes Vej"
    const dele = navn.split(" ");
    while (dele.length > 2 && UVEDKOMMENDE(dele[0], almindelige)) dele.shift();
    navn = dele.join(" ");
    const enkelt = dele.length === 1;
    if (enkelt && ALMINDELIG.test(navn) && !ALLIGEVEL.test(navn)) continue;
    if (enkelt && (smaa.get(k) || 0) > o.n * 0.5 && !ALLIGEVEL.test(navn)) continue;
    if (dele.length === 2 && UVEDKOMMENDE(dele[0], almindelige) && !new RegExp(`^${FORAN}`).test(navn)) continue; // "Midlertidig Plads"
    // Står det samme ord foran mindst halvdelen af gangene, er det en del af navnet: Valby Langgade, Amager Strandvej
    const [foran, antal] = [...o.foran].sort((a, b) => b[1] - a[1])[0] || [];
    if (enkelt && antal >= 2 && antal >= o.n * 0.5) navn = `${foran} ${navn}`;
    const nk = noegle(navn), g = ud.get(nk);
    if (g) o.ids.forEach((id) => g.ids.add(id)); else ud.set(nk, { navn, ids: new Set(o.ids) });
  }
  return ud;
}

// Steder fra OpenStreetMap-listerne (parker, kvarterer, skoler, byer), som står i overskriften eller resuméet
// kommune: "Faaborg-Midtfyn" tæller ikke som Faaborg, for så ville alle kommunens sager handle om byen
export function samlSteder(sager, navne, kommune = "") {
  const ud = new Map();
  if (!navne?.length) return ud;
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), B = "A-Za-zÆØÅæøåÉéÜü0-9";
  const re = new RegExp(`(?<![${B}])(?:${[...navne].sort((a, b) => b.length - a.length).map(esc).join("|")})(?![${B}])`, "g");
  for (const s of sager) for (const n of new Set((kommune.includes("-") ? (s.kort || "").replaceAll(kommune, " ") : s.kort || "").match(re) || [])) {
    const k = noegle(n); (ud.get(k) || ud.set(k, { navn: n, ids: new Set() }).get(k)).ids.add(s.id);
  }
  return ud;
}

const laes = async (f, std) => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return std; } };

export async function bygGader(ROD, { idag = new Date().toISOString().slice(0, 10) } = {}) {
  const aabne = await laes(join(ROD, "kommune", "aabne.json"), []);
  const steder = { koebenhavn: (await laes(join(ROD, "avis", "steder-kk.json"), {})).navne };
  for (const f of await readdir(join(ROD, "avis", "steder")).catch(() => [])) { const j = await laes(join(ROD, "avis", "steder", f), {}); steder[f.replace(/\.json$/, "")] = [...(j.navne || []), ...(j.byer || [])]; }
  // Byerne og bydelene i alle kommuner (avis/byer.json): "Risskov" og "Nakskov" gav før intet svar, for kun otte kommuner har en liste ovenfor
  for (const [slug, l] of Object.entries(await laes(join(ROD, "avis", "byer.json"), {}))) if (Array.isArray(l)) steder[slug] = [...new Set([...(steder[slug] || []), ...l])];
  // Første gennemløb: læs sagerne, og tæl, hvor tit ordene står med småt (så er de almindelige ord og ikke navne)
  const kommuner = [], smaa = new Map(), ordtal = new Map();
  for (const { slug, navn } of aabne) {
    const off = (await laes(slug === "koebenhavn" ? join(ROD, "assets", "sager.json") : join(ROD, "kommune", slug, "sager.json"), { sager: [] })).sager;
    const raa = (await laes(join(ROD, "data", `${slug === "koebenhavn" ? "kk" : slug}.json`), { sager: {} })).sager || {};
    const sager = off.filter((s) => !s.r).map((s) => {
      const r = raa[s.id], kort = [s.t, s.kt, r?.titel, s.d].filter(Boolean).join(" . ");
      return { ...s, kort, tekst: [kort, ...(r?.afsnit || []).map((a) => a.tekst), ...(r?.bilag || []).map((b) => b.navn)].join(" . ") };
    });
    for (const s of sager) {
      for (const o of smaaI(s.tekst)) smaa.set(o, (smaa.get(o) || 0) + 1);
      for (const o of s.kort.match(/(?<![\p{L}\p{N}])[a-zæøåéü]{3,}/gu) || []) ordtal.set(o, (ordtal.get(o) || 0) + 1);
    }
    kommuner.push({ slug, navn, sager });
  }
  const almindelige = new Set([...ordtal].filter(([, n]) => n >= 4).map(([o]) => o));
  await rm(join(ROD, "assets", "gader"), { recursive: true, force: true });
  await mkdir(join(ROD, "assets", "gader"), { recursive: true });
  const k = [], g = [];
  for (const { slug, navn, sager } of kommuner) {
    const gader = samlGader(sager, smaa, almindelige);
    for (const [n, o] of samlSteder(sager, steder[slug], navn)) if (!gader.has(n) && o.navn !== navn) gader.set(n, o);
    if (!gader.size) continue;
    const ids = new Map(); // sagerne, der nævner mindst én gade, i kommunens rækkefølge (kommende først, så nyeste)
    const brugt = new Set([...gader.values()].flatMap((o) => [...o.ids]));
    const valgte = sager.filter((s) => brugt.has(s.id)).sort((a, b) => (b.st === "kommer") - (a.st === "kommer") || (a.st === "kommer" ? a.dato.localeCompare(b.dato) : b.dato.localeCompare(a.dato)));
    valgte.forEach((s, i) => ids.set(s.id, i));
    const ud = {};
    // Den samme sag i flere udvalg er én sag i listen: den nyeste behandling først, de andre bagefter ([3, [5, 9], 12])
    const ens = (i) => valgte[i].t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const [n, o] of [...gader].sort((a, b) => a[0].localeCompare(b[0], "da"))) {
      const grupper = new Map();
      for (const i of [...o.ids].map((id) => ids.get(id)).sort((a, b) => a - b)) (grupper.get(ens(i)) || grupper.set(ens(i), []).get(ens(i))).push(i);
      ud[n] = [o.navn, [...grupper.values()].map((l) => (l.length > 1 ? l : l[0]))];
    }
    await writeFile(join(ROD, "assets", "gader", `${slug}.json`), JSON.stringify({ navn, s: valgte.map((s) => [s.t, s.url, s.dato, s.st, s.u]), g: ud }));
    const nr = k.push([slug, navn]) - 1;
    for (const [, [n, l]] of Object.entries(ud)) g.push([n, nr, l.length]);
  }
  // Kommuner uden sager endnu (Billund, Ishøj) kan også vælges; deres side siger, at de er på vej
  for (const x of await laes(join(ROD, "avis", "kommuner.json"), [])) if (!k.some(([s]) => s === x.slug)) k.push([x.slug, x.navn, 0]);
  g.sort((a, b) => a[0].localeCompare(b[0], "da") || b[2] - a[2]);
  await writeFile(join(ROD, "assets", "gader.json"), JSON.stringify({ d: idag, k, g }));
  return { kommuner: kommuner.length, gader: g.length };
}

// gade.html: sagerne om én gade (?k=kommune&g=gade). Siden er den samme fil for alle gader; assets/gade.js henter kommunens fil og
// skriver overskriften, sagerne og følg-knappen. Uden ?g= er det en side til at finde sin gade. foelg: knappen fra byg.mjs.
export const gadeIndhold = ({ foelg }) => `<div class="wrap"><div class="listing gade-side">
  <h1 id="gade-h">Søg din gade</h1>
  <form class="soeg-felt gade-felt" data-gadesoeg data-rod="" data-kbh="index.html" role="search" novalidate><div class="gade-rad"><input id="gade-q" type="text" placeholder="Gade, by eller emne" aria-label="Gade, by, kommune eller emne" enterkeyhint="search" autocapitalize="words"><button type="submit">Find</button></div></form>
  <div class="gade-top"><p class="gade-antal" id="gade-antal" role="status"></p><div class="gade-foelg" id="gade-foelg" hidden>${foelg}<button class="foelg-knap" id="gade-foelg-inde" type="button" aria-pressed="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span></span></button></div></div>
  <div id="gade-sager"></div>
  <section class="naer" id="naer" aria-label="Nær dig" hidden></section>
  <section class="gade-flere" id="gade-flere" aria-labelledby="gade-flere-h" hidden><h2 class="rubrik" id="gade-flere-h"></h2><ul class="gade-chips" id="gade-flere-l"></ul></section>
</div></div>
<link rel="stylesheet" href="assets/gadesoeg.css">
<script src="assets/gadesoeg.js"></script>
<script src="assets/gade.js"></script>
<script src="assets/naer.js"></script>`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = Date.now(), r = await bygGader(join(import.meta.dirname, ".."));
  console.log(`assets/gader.json: ${r.gader} gader og steder i ${r.kommuner} kommuner (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}
