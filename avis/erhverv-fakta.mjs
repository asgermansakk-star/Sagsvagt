// Sagsvagt Erhverv: et projektkort pr. signal, læst ud af hele sagsfremstillingen (ikke kun resuméet), så kunden ser
// hvad, hvor, hvor stort, hvornår, hvem og næste skridt uden at åbne kommunens dokument.
//
// Kortene ligger i avis/erhverv-fakta.json, ét pr. sag (id), og bliver der: et signal læses kun én gang. Uden AI giver
// regnestykket herunder stadig beløbet ("1,7 mio. kr."), som kunderne oftest spørger efter.
//
// Kør: node avis/erhverv-fakta.mjs                  nye signaler med Claude Haiku 5.5 (kræver RELEVANS_NOEGLE, se avis/claude.mjs):
//                                                   alle, når højst tre kommuner er åbne, ellers dem med relevans 3. Resten får kun beløbet
//      MAKS=50 node avis/erhverv-fakta.mjs          højst 50 signaler i denne kørsel (standard 800)
//      node avis/erhverv-fakta.mjs --udtraek vejle kolding   teksterne til de kommuners signaler uden kort
//                                                   i avis/erhverv-fakta-koe.json (til at skrive kortene i Claude Code)
//      node avis/erhverv-fakta.mjs --indlaes fil.json        læg kort skrevet i Claude Code ind (samme skema)
//      node avis/erhverv-fakta.mjs --steder [150]            slå projektkortenes steder op til kortet (OpenStreetMap)
//
// Kun virksomheder, foreninger og myndigheder nævnes som aktører, aldrig privatpersoner. Kortet er Sagsvagts læsning;
// kunden linkes altid til kommunens eget dokument.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { klient, opsaetningsfejl, pris, Anthropic } from "./claude.mjs";

const ROD = join(import.meta.dirname, "..");
const FIL = join(import.meta.dirname, "erhverv-fakta.json");
// Haiku 5.5 (Asgers ja 27/10): ca. 0,30 dollar for de første 673 kort, derefter få cent om ugen
const MODEL = process.env.ERHVERV_MODEL || "claude-haiku-5-5";
const MAKS = Number(process.env.MAKS || 800);
const SAMTIDIG = 4;

const MULIGHEDER = ["entreprenør", "håndværker", "rådgiver", "arkitekt", "developer", "investor", "mægler", "leverandør", "energi", "drift og service"];
// Hvad slags opgave det er, sagt som virksomheden selv siger det (Asger 25/12-2026: "Lad os sige jeg sad i en tegnestue, så ville jeg
// ikke forstå, hvad jeg skulle se efter")
export const OPGAVER = ["nybyggeri", "renovering", "konkurrence", "ny plan", "byrum", "vej og cykel", "skybrud og klima", "metro og bro", "energi", "drift", "andet"];
// Strukturerede output: alle felter skal være med; null, når sagen ikke siger det
const tekstEllerNull = { anyOf: [{ type: "string" }, { type: "null" }] };
const talEllerNull = { anyOf: [{ type: "number" }, { type: "null" }] };
const SKEMA = {
  type: "object",
  additionalProperties: false,
  required: ["hvad", "hvor", "beloeb_kr", "beloeb_tekst", "boliger", "areal_m2", "areal_ha", "tidsplan", "frist", "aktoerer", "naeste", "muligheder", "relevans",
    "overskrift", "opgave", "bygherre", "se_efter", "projekt", "er_projekt"],
  properties: {
    overskrift: { type: "string", description: "Overskriften til en, der sidder på en tegnestue eller hos en entreprenør og leder efter opgaver: hvad der skal tegnes, bygges eller renoveres, hvor meget og hvor. Højst 60 tegn. Begynd med det, der bygges: '134 boliger på Østerbro skal renoveres', 'Nye boliger og en skole på Levantkaj i Nordhavn', 'Ny plads mellem Hørgården og Sundholm på Amager', 'Konkurrence om en ny bydel i Nordhavn'. Skriv ikke kommunens ord (helhedsplan, tillæg, lokalplanforslag, kommuneplantillæg, frigivelse, bevilling, garanti, indstilling, høringssvar, medlemsforslag, skema B) og ikke, hvad udvalget gjorde." },
    opgave: { type: "string", enum: OPGAVER, description: "Hvad slags opgave det er. 'ny plan' er en lokalplan eller en plan for et område, hvor bygningerne ikke er tegnet endnu; 'konkurrence' er kun en arkitekt- eller masterplankonkurrence." },
    bygherre: { ...tekstEllerNull, description: "Den, der bygger eller får noget bygget, og som virksomheden skal tale med: boligselskab, developer, selskab eller forvaltning. Kort navn: 'AAB', 'fsb', 'Metroselskabet', 'Københavns Kommune'. null, hvis sagen ikke siger det. Aldrig en privatperson." },
    se_efter: { ...tekstEllerNull, description: "Det næste, virksomheden skal holde øje med, skrevet som en oplysning på højst 90 tegn, med tid, når teksten har den: 'Konkurrencen udskrives i februar 2027', 'Udbuddet af byggeriet kommer i foråret 2027', 'Høringen slutter 5. februar 2027', 'Byggeriet begynder i efteråret 2027'. null, hvis teksten ikke siger det. Gæt ikke." },
    projekt: { ...tekstEllerNull, description: "Projektets korte navn, ens i alle sager om det samme projekt: 'Jernbanebyen', 'Langebro', 'Metro M5'. null, hvis sagen ikke handler om ét projekt." },
    er_projekt: { type: "boolean", description: "Kan en virksomhed få arbejde ud af det? false, når det er et foreningsmøde, en udpegning, en orientering uden et projekt, en lille pulje eller regler." },
    hvad: { type: "string", description: "Én kort sætning (højst 25 ord) om selve projektet eller beslutningen, i almindeligt sprog." },
    hvor: { ...tekstEllerNull, description: "Adresse, vej, område eller bydel, hvis sagen nævner det." },
    beloeb_kr: { ...talEllerNull, description: "Projektets største relevante beløb i hele kroner (anlægsbevilling, budget, salgspris). 1,7 mio. kr. = 1700000." },
    beloeb_tekst: { ...tekstEllerNull, description: "Hvad beløbet er, fx 'anlægsbevilling 1,7 mio. kr.' eller 'salgspris 4,2 mio. kr.'." },
    boliger: { ...talEllerNull, description: "Antal boliger, der bygges eller renoveres i projektet. Ikke hele afdelingens, når projektet kun er et hus eller en del af den." },
    areal_m2: { ...talEllerNull, description: "Etageareal eller bebyggelse i m², hvis nævnt." },
    areal_ha: { ...talEllerNull, description: "Grund- eller planområdets størrelse i hektar, hvis nævnt." },
    tidsplan: { ...tekstEllerNull, description: "Tidsplan med datoer eller år, fx 'høring nov.–dec. 2026, byggestart 2027'." },
    frist: { ...tekstEllerNull, description: "Nærmeste frist, en virksomhed kan handle på (høringsfrist, tilbudsfrist, frist for bud), som ÅÅÅÅ-MM-DD. Ellers null." },
    aktoerer: { type: "array", items: { type: "string" }, description: "Virksomheder, foreninger, boligselskaber og myndigheder, der nævnes som bygherre, ejer, køber, rådgiver eller samarbejdspartner. Aldrig privatpersoner." },
    naeste: { ...tekstEllerNull, description: "Næste skridt i sagen, fx 'forslaget sendes i 8 ugers høring' eller 'projektet udbydes i 2027'." },
    muligheder: { type: "array", items: { type: "string", enum: MULIGHEDER }, description: "Hvilke slags virksomheder kan få forretning ud af det." },
    relevans: { type: "integer", enum: [1, 2, 3], description: "3 = konkret projekt med byggeri, salg eller udbud på vej; 2 = plan eller bevilling, der kan blive til et projekt; 1 = orientering eller lille sag." },
  },
};

const SYSTEM = `Du læser sager fra danske kommuners dagsordener og referater for Sagsvagt Erhverv. Kunderne er virksomheder (entreprenører, rådgivere, developere, energiselskaber), der vil vide, hvor der er forretning på vej.
Udfyld projektkortet ud fra sagens egen tekst. Skriv kun, hvad teksten siger; brug null, hvis noget ikke står der, og gæt ikke. Beløb skal stå i hele kroner. Nævn aldrig privatpersoner (heller ikke lodsejere eller borgere med navn); kun virksomheder, foreninger og myndigheder. Skriv på dansk, kort og neutralt.
Overskriften og "se efter" læses af en, der aldrig har set en kommunal dagsorden, fx en arkitekt på en tegnestue. Skriv, hvad der skal bygges, og hvad der sker som det næste, ikke hvad kommunen foretager sig.`;

// ---------- Tekster ----------
export async function raaSager(slug) {
  const fil = join(ROD, "data", slug === "koebenhavn" ? "kk.json" : `${slug}.json`);
  try {
    const d = JSON.parse(await readFile(fil, "utf8"));
    return new Map((Array.isArray(d.sager) ? d.sager : Object.values(d.sager || {})).map((s) => [s.id, s]));
  } catch { return new Map(); }
}
// En lang sag forkortes i midten: det, der sker som det næste, står til sidst ("Videre proces" og beslutningen), og det er dét, kunden
// skal holde øje med (12 af 33 lange sager 25/12-2026 havde mistet det)
const BEHOLD = /proces|beslut|tidsplan|økonomi|indstil/i, KORT = 2500;
export function forkort(afsnit, maks = 9000) {
  const t = afsnit.map((a) => ({ x: `## ${a.titel}\n${a.tekst}`, behold: BEHOLD.test(a.titel) }));
  if (t.reduce((n, a) => n + a.x.length + 2, 0) <= maks) return t.map((a) => a.x).join("\n\n");
  let plads = Math.max(maks / 3, maks - t.reduce((n, a) => n + (a.behold ? Math.min(a.x.length, KORT) : 0), 0));
  return t.map((a) => {
    const n = a.behold ? KORT : Math.max(0, plads); if (!a.behold) plads -= a.x.length;
    return a.x.length <= n ? a.x : n > 40 ? a.x.slice(0, n) + " …" : "";
  }).filter(Boolean).join("\n\n");
}
export function sagsTekst(sig, raa) {
  const r = raa?.get(sig.id);
  const afsnit = r?.afsnit?.length ? forkort(r.afsnit) : (sig.d || "").slice(0, 9000);
  const bilag = r?.bilag?.length ? `\n\n## Bilag (kun titler)\n${r.bilag.map((b) => `- ${b.titel || b.navn || b}`).join("\n")}` : "";
  return `Kommune: ${sig.kn}\nUdvalg: ${sig.u}\nMødedato: ${sig.dato}${sig.kom ? " (kommende møde)" : ""}\nTitel: ${sig.t}\n\n${afsnit}${bilag.slice(0, 1500)}`;
}

// Beløb uden AI: det største "x mio. kr." / "x mia. kr." / "x kr." i teksten
function beloebRegex(tekst) {
  let bedst = null;
  const rx = /(\d{1,3}(?:\.\d{3})*(?:,\d+)?)\s*(mia\.?|mio\.?|millioner|milliarder|t\.?\s?kr\.?|tusind)?\s*kr\b/gi;
  for (const m of tekst.matchAll(rx)) {
    const tal = Number(m[1].replace(/\./g, "").replace(",", "."));
    const enhed = (m[2] || "").toLowerCase();
    // "13.263.000 mio. kr." i tabeller er kroner med enheden fra kolonneoverskriften: et tal, der allerede er i millioner,
    // ganges ikke op igen. Det samme for tusinder foran "mia." og "t.kr."
    const gang = /^mia|^milliard/.test(enhed) ? (tal < 1000 ? 1e9 : 1) : /^mio|^million/.test(enhed) ? (tal < 100000 ? 1e6 : 1) : /^t|^tusind/.test(enhed) ? (tal < 1e6 ? 1e3 : 1) : 1;
    const kr = tal * gang;
    // Over 3 mia. kr. er næsten altid et landstal eller et samlet budget i teksten, ikke projektets pris
    if (kr >= 50000 && kr <= 3e9 && (!bedst || kr > bedst.kr)) bedst = { kr, tekst: m[0].replace(/\s+/g, " ") };
  }
  return bedst;
}

// ---------- Hører kortet til sagen? ----------
// Kortene ligger under sagens id, som er punktets nummer på mødet. Når en dagsorden bliver til et referat, får punkterne tit nye numre,
// og så ligger kortet under en anden sag (25/12-2026: 13 af Københavns 57 kort; letbanen på Frederikssundsvej havde Marmormolens lokalplan).
// avis/signaler.mjs viser derfor kun et kort, når beløbet og ordene i "hvad" står i sagens egen tekst, og ingen anden sag på mødet passer
// bedre. Et rigtigt kort kan falde for det (fx et beløb, AI'en har lagt sammen); hellere det end en anden sags beløb.
// sag og moedet er sager fra data/ (raaSager); moedet er dem med samme dato og udvalg.
export function kortPasser(f, sag, moedet = []) {
  if (!sag) return false;
  const egen = helTekst(sag);
  if (f.beloeb_kr && !beloebStaar(f.beloeb_kr, egen)) return false;
  if (!f.hvad) return true; // kun et beløb (uden AI)
  // De første seks bogstaver, så "lokalplanen" og "lokalplan" er samme ord
  const ord = [...new Set((f.hvad.toLowerCase().match(/[a-zæøåéü0-9]{4,}/g) || []).map((o) => o.slice(0, 6)))];
  const andel = (t) => ord.filter((o) => t.includes(o)).length / (ord.length || 1), ligner = (s, t) => andel(t) + andel(s.titel.toLowerCase());
  return andel(egen) >= 0.7 && !moedet.some((s) => s !== sag && ligner(s, helTekst(s)) > ligner(sag, egen));
}
// Står beløbet i teksten, som kommunen skriver det: "119,9 mio. kr.", "8.395 t.kr.", "3.629.000" eller som en ende af "400–417 mio. kr."?
function beloebStaar(kr, tekst) {
  const rx = /(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?(?=(?:\s*(?:[-–]|og|til)\s*\d[\d.,]*)?\s*(mia|milliard|mio|million|t\.?\s?kr|tusind)?)/g;
  return [...tekst.matchAll(rx)].some(([, hel, decimaler = "", enhed = ""]) => {
    const tal = Number((hel.replace(/\./g, "") + decimaler).replace(",", ".")), gang = /^mia|^milliard/.test(enhed) ? 1e9 : /^mi/.test(enhed) ? 1e6 : enhed ? 1e3 : 1;
    return [tal, tal * gang].some((x) => Math.round(x) === Math.round(kr));
  });
}

// ---------- Claude ----------
async function lavKort(client, sig, raa, forbrug) {
  const svar = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: { type: "json_schema", schema: SKEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: sagsTekst(sig, raa) }],
  });
  forbrug.ind += svar.usage?.input_tokens || 0; forbrug.ud += svar.usage?.output_tokens || 0;
  if (svar.stop_reason === "refusal") throw new Error(`afvist (${svar.stop_details?.category || "ukendt"})`);
  if (svar.stop_reason === "max_tokens") throw new Error("svaret blev afkortet");
  const tekst = svar.content.find((b) => b.type === "text")?.text;
  if (!tekst) throw new Error("intet svar");
  return JSON.parse(tekst);
}

// Et kort skal have de rigtige felter og typer, uanset om det kommer fra API'et eller fra en fil
function rensKort(k) {
  if (!k || typeof k !== "object" || typeof k.hvad !== "string") return null;
  const tal = (x) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : null);
  const tekst = (x, n = 200) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
  const frist = typeof k.frist === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k.frist) ? k.frist : null;
  return {
    hvad: k.hvad.trim().slice(0, 240), hvor: tekst(k.hvor, 140), beloeb_kr: tal(k.beloeb_kr), beloeb_tekst: tekst(k.beloeb_tekst, 120),
    boliger: tal(k.boliger), areal_m2: tal(k.areal_m2), areal_ha: tal(k.areal_ha), tidsplan: tekst(k.tidsplan), frist,
    aktoerer: (Array.isArray(k.aktoerer) ? k.aktoerer : []).filter((a) => typeof a === "string").map((a) => a.trim().slice(0, 80)).filter(Boolean).slice(0, 6),
    naeste: tekst(k.naeste), muligheder: (Array.isArray(k.muligheder) ? k.muligheder : []).filter((m) => MULIGHEDER.includes(m)),
    relevans: [1, 2, 3].includes(k.relevans) ? k.relevans : 1,
    overskrift: tekst(k.overskrift, 90), opgave: OPGAVER.includes(k.opgave) ? k.opgave : null, bygherre: tekst(k.bygherre, 80), se_efter: tekst(k.se_efter, 120),
    projekt: tekst(k.projekt, 60), er_projekt: k.er_projekt !== false,
  };
}
// Et tal i overskriften eller i "se efter" skal stå i sagens tekst. Ellers vises feltet ikke, og kunden ser kommunens titel
export function udenGaet(k, sag) {
  if (!k.overskrift && !k.se_efter) return k;
  const t = helTekst(sag).replace(/\s+/g, " "), kendt = (n) => t.includes(n) || t.includes(n.replace(/\./g, ""));
  const holder = (x) => !x || (x.match(/\d[\d.,]*\d|\d/g) || []).every(kendt);
  return { ...k, overskrift: holder(k.overskrift) ? k.overskrift : null, se_efter: holder(k.se_efter) ? k.se_efter : null };
}
const helTekst = (s) => [s.titel, ...(s.afsnit || []).flatMap((a) => [a.titel, a.tekst])].join("\n").toLowerCase();

// ---------- Steder til kortet ----------
// Projektkortets "hvor" slås op i OpenStreetMap (Nominatim, højst ét opslag i sekundet) og gemmes i avis/erhverv-steder.json,
// så hvert sted kun slås op én gang. Kun steder, der ligger i sagens egen kommune (inden for ca. 40 km af kommunens midte), bruges.
const STEDFIL = join(import.meta.dirname, "erhverv-steder.json");
async function stedfaest(fakta, indeks, maks = 150) {
  let steder = {};
  // Ældre udgaver af filen kan have linjeskift midt i en nøgle; JSON har ingen rå linjeskift, så de kan fjernes før læsning
  try { steder = JSON.parse((await readFile(STEDFIL, "utf8")).replace(/\n/g, "")); } catch {}
  const midte = JSON.parse(await readFile(join(import.meta.dirname, "natkort-steder.json"), "utf8"));
  const afstand = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 63);
  let n = 0;
  for (const s of indeks.signaler) {
    const hvor = s.f?.hvor || fakta[s.id]?.hvor;
    if (!hvor) continue;
    const noegle = `${s.k}|${hvor}`;
    if (noegle in steder || n >= maks) continue;
    // "hvor" er ofte flere steder ("Finlandsparken, Finlandsvej og Ellehammerparken, Vejle"): delene prøves hver for sig,
    // de mest præcise (vej, område) først og byen til sidst; kommunens navn holder opslaget i kommunen
    const dele = hvor.replace(/\(([^)]*)\)/g, ",$1").replace(/\b(bl\.a\.|bymidte|området|omkring|ved|matr\.?\s*nr\.?\s*\S+)\b/gi, ",")
      .split(/\s*(?:[,;/]|\sog\s|\s-\s)\s*/).map((x) => x.trim()).filter((x) => x.length > 2 && !/kommune/i.test(x));
    let p = null;
    try {
      for (const del of [...new Set(dele)].slice(0, 4)) {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=dk&q=${encodeURIComponent(`${del}, ${s.kn}`)}`,
          { headers: { "User-Agent": "Sagsvagt/1.0 (+https://sagsvagt.dk; mansa@sagsvagt.dk)" }, signal: AbortSignal.timeout(20000) });
        const [hit] = r.ok ? await r.json() : [];
        await new Promise((r) => setTimeout(r, 1100));
        const kand = hit && { lat: +(+hit.lat).toFixed(5), lon: +(+hit.lon).toFixed(5) };
        if (kand && midte[s.k] && afstand(kand, midte[s.k]) < 40) { p = kand; break; }
      }
    } catch { continue; }
    steder[noegle] = p;
    n++;
  }
  // Én post pr. linje. Linjeskiftene sættes mellem posterne, ikke med en erstatning af ',"', der også rammer steder med komma
  // og anførselstegn i navnet og gjorde filen ugyldig (1/12-2026)
  await writeFile(STEDFIL, "{\n" + Object.entries(steder).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
  const fundet = Object.values(steder).filter(Boolean).length;
  console.log(`Steder: ${n} nye opslag, ${fundet} af ${Object.keys(steder).length} steder fundet`);
}

async function main() {
  const args = process.argv.slice(2);
  let fakta = {};
  try { fakta = JSON.parse(await readFile(FIL, "utf8")); } catch {}
  const gem = () => writeFile(FIL, JSON.stringify(fakta, null, 0).replace(/},"/g, '},\n"') + "\n");

  if (args[0] === "--steder") {
    const indeks = JSON.parse(await readFile(join(ROD, "api", "_erhverv-signaler.json"), "utf8"));
    return stedfaest(fakta, indeks, Number(args[1] || 150));
  }
  if (args[0] === "--indlaes") {
    const nye = JSON.parse(await readFile(args[1], "utf8"));
    let n = 0;
    for (const [id, k] of Object.entries(nye)) { const r = rensKort(k); if (r) { fakta[id] = { ...r, kilde: "claude-code", lavet: new Date().toISOString().slice(0, 10) }; n++; } }
    await gem(); return console.log(`Projektkort: ${n} lagt ind`);
  }

  const indeks = JSON.parse(await readFile(join(ROD, "api", "_erhverv-signaler.json"), "utf8"));
  // Kommende møder og de nyeste først; kun signaler, der ikke allerede har et kort lavet af AI
  const mangler = indeks.signaler.filter((s) => !fakta[s.id] || fakta[s.id].kilde === "regex")
    .sort((a, b) => b.kom - a.kom || b.dato.localeCompare(a.dato));
  const raa = new Map();
  const raaFor = async (k) => { if (!raa.has(k)) raa.set(k, await raaSager(k)); return raa.get(k); };

  if (args[0] === "--udtraek") { // med --alle også de signaler, der har et kort i forvejen
    const valgte = new Set(args.slice(1).filter((a) => a !== "--alle"));
    const koe = [];
    for (const s of (args.includes("--alle") ? indeks.signaler : mangler).filter((x) => !valgte.size || valgte.has(x.k))) koe.push({ id: s.id, tekst: sagsTekst(s, await raaFor(s.k)) });
    await writeFile(join(import.meta.dirname, "erhverv-fakta-koe.json"), JSON.stringify({ skema: SKEMA, system: SYSTEM, sager: koe }, null, 1));
    return console.log(`Projektkort: ${koe.length} tekster i avis/erhverv-fakta-koe.json`);
  }

  // Kort med AI kun til signaler, Haiku har givet relevans 3 (avis/erhverv-relevans.json); alle andre får kun beløbet,
  // så rapporten stadig kan vise og sortere efter det
  let rv = {};
  try { rv = JSON.parse(await readFile(join(import.meta.dirname, "erhverv-relevans.json"), "utf8")); } catch {}
  const client = klient();
  // Er kun få kommuner åbne, er der så få nye sager om ugen, at de alle kan få et kort med en overskrift, man forstår
  const faa = indeks.kommuner.length <= 3, tilAI = client ? mangler.filter((s) => faa || rv[s.id]?.r === 3) : [];
  const ai = new Set(tilAI.map((s) => s.id));
  {
    let n = 0;
    for (const s of mangler) {
      if (ai.has(s.id)) continue;
      if (fakta[s.id]) continue;
      const b = beloebRegex(sagsTekst(s, await raaFor(s.k)));
      fakta[s.id] = { kilde: "regex", beloeb_kr: b?.kr ?? null, beloeb_tekst: b?.tekst ?? null };
      n++;
    }
    await gem();
    if (!client) return console.log(`Projektkort: ingen RELEVANS_NOEGLE, så kun beløb for ${n} nye signaler`);
  }

  const koe = tilAI.slice(0, MAKS);
  const forbrug = { ind: 0, ud: 0 };
  let ok = 0, fejl = 0;
  const arbejder = async () => {
    for (let s; (s = koe.shift()); ) {
      try {
        const r = rensKort(await lavKort(client, s, await raaFor(s.k), forbrug));
        if (!r) throw new Error("ugyldigt kort");
        fakta[s.id] = { ...r, kilde: MODEL, lavet: new Date().toISOString().slice(0, 10) };
        ok++;
      } catch (e) {
        fejl++;
        if (opsaetningsfejl(e, ok, fejl)) { if (koe.length) console.error(`Projektkort stoppet: ${e.message}`); koe.length = 0; }
        else if (e instanceof Anthropic.RateLimitError) await new Promise((r) => setTimeout(r, 20000));
        else console.error(`Projektkort ${s.id}: ${e.message}`);
      }
      if ((ok + fejl) % 25 === 0) await gem();
    }
  };
  await Promise.all(Array.from({ length: SAMTIDIG }, arbejder));
  await gem();
  console.log(`Projektkort: ${ok} nye (${MODEL}), ${fejl} fejl, ${tilAI.length - ok} mangler stadig · ${forbrug.ind} tokens ind, ${forbrug.ud} ud ≈ ${pris(MODEL, forbrug.ind, forbrug.ud).toFixed(2)} dollar`);
}

if (import.meta.filename === process.argv[1]) main().catch((e) => { console.error(`Projektkort: ${e.message}`); });
