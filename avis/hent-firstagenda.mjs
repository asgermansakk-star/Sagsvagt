// Henter dagsordener og referater fra kommuner, der bruger FirstAgenda Publication (dagsordener.<kommune>.dk),
// og gemmer hvert dagsordenspunkt i data/<kommune>.json i samme format som data/kk.json.
//
// Vi holder os til det, robots.txt tillader: sitemappet (/sitemap.xml og /Sitemap/ForCommittee) og PDF'en for
// hele mødet (/pdf/GetDagsorden/<id>). FirstAgendas JSON-API (/api) er frabedt for robotter og bruges IKKE.
// Teksten læses ud af PDF'en med pdftotext (poppler-utils). Én forespørgsel ad gangen med pause imellem.
//
// Kør: node avis/hent-firstagenda.mjs            (alle aktive kommuner i avis/firstagenda.json)
//      node avis/hent-firstagenda.mjs viborg     (kun én)
//      node avis/hent-firstagenda.mjs --regioner (de fire regionsråd i avis/regioner.json → data/regioner/)
// Miljø: DAGE (hvor langt tilbage første gang, standard 75), PAUSE_MS (standard 1500), PDFTOTEXT (sti til programmet)
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { hentSvar } from "./moedekilder.mjs";
import { erAaben } from "./aabning.mjs";

const ROD = join(import.meta.dirname, "..");
const UA = "SagsvagtBot/0.1 (+https://sagsvagt.dk/om.html)";
const PAUSE_MS = Number(process.env.PAUSE_MS || 1500);
const DAGE = Number(process.env.DAGE || 75);
const PDFTOTEXT = process.env.PDFTOTEXT || "pdftotext";
// Parserens version. Møder, der er læst med en ældre version, læses igen (højst GENLAES_MAKS pr. kommune pr. kørsel,
// tomme møder og de nyeste først). PARSER hæves kun, når en rettelse kan gælde alle kommuner, for så skal op mod 8.900
// PDF'er hentes igen. Gælder rettelsen kun nogle kommuner, hæves deres tal i PARSER_KOMMUNE i stedet.
const PARSER = 3;
// 4 (december 2026): Aarhus' "BESLUTNINGER", Allerøds "Punkttype", Skives og Vardes "1. (Offentlig)/(Åben)",
// Vordingborgs afkortede titler og Esbjergs og Fanøs punkter uden titel i teksten
const PARSER_KOMMUNE = { aarhus: 4, alleroed: 4, skive: 4, varde: 4, vordingborg: 4, esbjerg: 4, fanoe: 4 };
export const parserFor = (kommune) => Math.max(PARSER, PARSER_KOMMUNE[kommune] || 0);
const GENLAES_MAKS = Number(process.env.GENLAES_MAKS ?? 40);
// Under så mange tegn i PDF'en regnes et møde uden punkter for "ikke fyldt ud endnu" og prøves igen i en uge
const TOM_TEGN = 4000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------- Hentning med anonym cookie ----------
// FirstAgenda sender første besøg via /Home/AnonymousAuthentication, som sætter en anonym cookie (ikke et login).
// Tidsgrænse og genforsøg ved netværksfejl, 429 og serverfejl: se hentSvar i moedekilder.mjs.
export function klient(base, { pauseMs = PAUSE_MS, ...valg } = {}) {
  const cookies = new Map();
  async function hent(sti, { binaer = false } = {}) {
    let url = new URL(sti, base).href;
    for (let hop = 0; hop < 8; hop++) {
      await sleep(pauseMs);
      const res = await hentSvar(url, { redirect: "manual", headers: { "User-Agent": UA, "Accept-Language": "da", Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") } }, valg);
      for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(";"); const i = kv.indexOf("="); cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1)); }
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { url = new URL(res.headers.get("location"), url).href; continue; }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return binaer ? Buffer.from(await res.arrayBuffer()) : res.text();
    }
    throw new Error(`For mange omdirigeringer: ${url}`);
  }
  return hent;
}

// ---------- PDF → tekst → punkter ----------
export async function pdfTilTekst(buf) {
  const fil = join(tmpdir(), `sagsvagt-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  await writeFile(fil, buf);
  try { return (await promisify(execFile)(PDFTOTEXT, ["-enc", "UTF-8", "-nopgbrk", fil, "-"], { maxBuffer: 64 * 1024 * 1024 })).stdout; }
  finally { await rm(fil, { force: true }); }
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Valgperioden står forskelligt: "(2026-2029)", "2026-2029", "2026 - 2029" eller "2026 2029"
const udenPeriode = (u) => u.replace(/\s*[-–]?\s*\(?\d{4}\s*[-–]?\s*\d{4}\)?\s*$/, "").trim();
const norm = (u) => udenPeriode(u).toUpperCase().replace(/\s+/g, " ");
const dato = (d, m, y) => `${y}-${m}-${d}`;
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const datoTekst = (iso) => `${+iso.slice(8)}. ${MDR[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

// Tabeller bliver til linjer med tal; dem springer vi over i den løbende tekst
const tabellinje = (l) => { const b = (l.match(/[a-zæøåA-ZÆØÅ]/g) || []).length; return l.trim().length > 0 && b / l.trim().length < 0.35; };
const renTekst = (t) => t.split("\n").filter((l) => !tabellinje(l)).join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

// Et udvalgs navn, når det står uden "i" foran (Esbjerg og Fanø): "Børn & Skoleudvalget", "Byrådet", "Kommunalbestyrelsen"
const ORGAN = "(?=[A-ZÆØÅ])[^\\n]{0,80}?(?:udvalg(?:et)?|[Bb]yråd(?:et)?|[Kk]ommunalbestyrelsen|[Mm]agistraten)";
// "Beslutning i <udvalg> den 30. september 2026" på en linje for sig (Vordingborg)
const SKREVET = new RegExp(`(?<=^|\\n)[ \\t]*Beslutning(?:er)? i ([^\\n]+?) den (\\d{1,2})\\. (${MDR.join("|")}) (\\d{4})(?=[ \\t]*(?:\\n|$))`, "g");

// Deler mødets tekst i punkter ved sidetællerne nederst på hver side. Hvert punkt har sin egen tæller ("1/3", "2/3",
// "3/3"), så et punkt slutter, hvor tælleren når sit sidste tal. Bruges kun, når punkternes titler ikke står i teksten
// (Esbjerg og Fanø). Delene får titlerne fra indholdsfortegnelsen i rækkefølge, men kun når alt passer:
// - tællerne går 1, 2, …, n og forfra, uden huller (ellers er en "1/2" måske en brøk i en tabel),
// - der er lige så mange dele som titler, eller som åbne titler (lukkede punkter har ikke altid en side),
// - en side, der begynder med "Punkt 14: Lukket: …", hører til et lukket punkt,
// - intet punkt har flere sider end afstanden til næste titels sidetal i indholdsfortegnelsen (færre kan det have, for
//   nogle sider har ingen sidetæller).
// Passer noget ikke, gives en tom liste, og mødet gemmes uden punkter som før.
const LUKKET_SIDE = /^(?:Punkt|Sak)[ \t]+\d+:[ \t]*Lukket\b/i;
export function delVedSidetaeller(t, fra, titler) {
  let dele = [];
  // Sidefoden står normalt på en linje for sig, men pdftotext hænger den nogle gange på sidste linje i teksten
  // ("… kan rumme op til1/4"). En fod på en linje for sig skal passe; en, der hænger på en linje, bruges kun, når den
  // passer (ellers er det en brøk i teksten, fx "ca. 1/2").
  const fod = /(\n[ \t]*)?(?<![\d/])(\d{1,3})\/(\d{1,3})[ \t]*(?=\n|$)/g;
  fod.lastIndex = fra;
  let start = fra, naeste = 1, ialt = 0;
  for (let x; (x = fod.exec(t)); ) {
    const side = +x[2], af = +x[3];
    const passer = side === naeste && side <= af && (side === 1 || af === ialt);
    if (!passer) { if (x[1] != null) return []; continue; }
    ialt = af;
    if (side === af) { dele.push({ start, slut: fod.lastIndex, sider: af }); start = fod.lastIndex; naeste = 1; } else naeste++;
  }
  // Tekst efter sidste sidefod (mere end en kort rest) betyder, at vi ikke har forstået sidetællerne
  if (!dele.length || naeste !== 1 || (t.slice(start).match(/[A-Za-zÆØÅæøå]/g) || []).length > 200) return [];
  // Et lukket punkts side har nogle gange ingen sidetæller og hænger så sammen med næste punkt (Fanø). Den deles ved
  // næste punkts første overskrift
  dele = dele.flatMap((d) => {
    const tekst = t.slice(d.start, d.slut);
    if (!LUKKET_SIDE.test(tekst.trim())) return [d];
    const o = /\n(?:Resum[eé]|Indstilling|Sagsfremstilling)[ \t]*\n/.exec(tekst);
    return o ? [{ start: d.start, slut: d.start + o.index, sider: 1, lukket: true }, { start: d.start + o.index, slut: d.slut, sider: d.sider }] : [{ ...d, lukket: true }];
  });
  const lukket = (x) => /^Lukket\b/i.test(x.titel);
  const valgte = dele.length === titler.length ? titler : dele.length === titler.filter((x) => !lukket(x)).length ? titler.filter((x) => !lukket(x)) : null;
  if (!valgte || valgte.some((x, j) => dele[j].lukket && !lukket(x))) return [];
  // Sidetallene i indholdsfortegnelsen: et punkt fylder fra sin egen side til næste titel med et højere sidetal
  if (titler.every((x) => x.side > 0)) {
    for (let j = 0; j < valgte.length - 1; j++) {
      const efter = titler.find((x) => x.side > valgte[j].side);
      if (!efter || dele[j].sider > efter.side - valgte[j].side) return [];
    }
  }
  return valgte.map((x, j) => ({ titel: x.titel, nr: titler.indexOf(x) + 1, idx: dele[j].start, start: dele[j].start, slut: dele[j].slut }))
    .filter((x) => !lukket(x));
}

export function parsePdf(tekst, kendteUdvalg = new Map()) {
  // Gentofte skriver "Beslutninger: Økonomiudvalget den 19. oktober 2026" og tidligere behandlinger som
  // "Udvalg: Byplanudvalget Dato: 05-10-2026"; Morsø, Kerteminde, Nyborg, Nordfyn og Ærø skriver "Aktuel beslutning på
  // Byrådet 21-10-2026" og tidligere behandlinger som "Beslutning på Direktionen 28-09-2026". Alle omskrives til den
  // almindelige form "BESLUTNING I … DEN dd-mm-åååå". Vordingborg skriver "Beslutning i Økonomiudvalget den 30. september 2026"
  // på en linje for sig inde i indstillingen; den omskrives også.
  const to = (n) => String(n).padStart(2, "0");
  const t = tekst.replace(/\r/g, "").replace(/\f/g, "\n")
    .replace(new RegExp(`Beslutninger:\\s*(.+?) den (\\d{1,2})\\. (${MDR.join("|")}) (\\d{4})`, "g"), (_, u, d, m, y) => `BESLUTNING I ${u} DEN ${to(d)}-${to(MDR.indexOf(m) + 1)}-${y}`)
    .replace(/(?:Tidligere beslutninger:\s*)?Udvalg:\s*(.+?)\s+Dato:\s*(\d{2}-\d{2}-\d{4})/g, "BESLUTNING I $1 DEN $2")
    .replace(/(?<=^|\n)(?:Aktuel b|B)eslutning på ([^\n]+?) (\d{2}-\d{2}-\d{4})(?=[ \t]*\n)/g, "BESLUTNING I $1 DEN $2")
    .replace(SKREVET, (_, u, d, m, y) => `BESLUTNING I ${u} DEN ${to(d)}-${to(MDR.indexOf(m) + 1)}-${y}`)
    // Allerød har feltet "Punkttype" med værdien på linjen under ("Punkttype\nBeslutning"). Værdien må ikke læses som
    // overskriften "Beslutning", så den sættes på samme linje som feltnavnet
    .replace(/(?<=^|\n)(Punkttype)[ \t]*\n[ \t]*(Beslutning|Orientering|Drøftelse|Godkendelse)\.?[ \t]*(?=\n)/g, "$1: $2")
    // Esbjerg skriver "Beslutning Byrådet 23.11.2026" og tidligere udvalgs beslutninger som "Beslutning Børn &
    // Skoleudvalget 24.11.2026 Punkt 7"; Fanø har tidligere behandlinger under "Beslutningshistorik" som
    // "Teknikudvalget 2026-2029, 26.10.2026, Punkt 6". Også de omskrives til "BESLUTNING I … DEN dd-mm-åååå"
    .replace(new RegExp(`(?<=^|\\n)Beslutning[ \\t]*\\n?[ \\t]*(${ORGAN}) (\\d{2})\\.(\\d{2})\\.(\\d{4})(?:,? Punkt \\d+)?(?=[ \\t]*\\n)`, "g"), "BESLUTNING I $1 DEN $2-$3-$4")
    .replace(new RegExp(`(?<=^|\\n)(${ORGAN})(?: \\d{4}-\\d{4})?, (\\d{2})\\.(\\d{2})\\.(\\d{4}), Punkt \\d+(?=[ \\t]*\\n)`, "g"), "BESLUTNING I $1 DEN $2-$3-$4")
    // Skive skriver udvalget med versaler og klokkeslæt under "Beslutning" og "Tidligere beslutninger":
    // "BYRÅDET DEN 24-11-2026 17:00"
    .replace(/(?<=^|\n)(?!BESLUTNING)([A-ZÆØÅ][A-ZÆØÅ ,&-]{2,80}) DEN (\d{2}-\d{2}-\d{4})(?: \d{2}[:.]\d{2})?(?=[ \t]*\n)/g, "BESLUTNING I $1 DEN $2");
  // Datoen kan mangle en bindestreg ("2210-2026", "17-092026"), så de er valgfrie
  // Lange udvalgsnavne brydes over to linjer ("DAGSORDEN Kultur-, Fritids- &\nFolkesundhedsudvalget d. 26-10-2026")
  const hoved = t.match(/^\s*(DAGSORDEN|REFERAT)\s+([^\n]+?(?:\n[^\n]+?)?)\s+d\.\s*(\d{2})-?(\d{2})-?(\d{4})/m);
  if (hoved) hoved[2] = hoved[2].replace(/\s+/g, " ");
  if (!hoved) throw new Error("Kan ikke læse mødets overskrift");
  const type = hoved[1] === "REFERAT" ? "referat" : "dagsorden";
  const udvalg = udenPeriode(hoved[2]);
  const moededato = dato(hoved[3], hoved[4], hoved[5]);
  kendteUdvalg.set(norm(udvalg), udvalg);

  // Indholdsfortegnelsen: "Titel.......... 3 Titel........ 9" (kan stå på én eller flere linjer)
  // (Guldborgsund staver den "Innholdsfortegnelse")
  const mIndhold = t.match(/In[dn]holdsfortegnelse/);
  if (!mIndhold) throw new Error("Ingen indholdsfortegnelse");
  const reIndhold = /(\S[^\n]*?)\s*\.{4,}\s*(\d+)(?![.\d])\s*/gy;
  reIndhold.lastIndex = mIndhold.index + mIndhold[0].length;
  while (/\s/.test(t[reIndhold.lastIndex])) reIndhold.lastIndex++;
  const titler = []; let m, slut = reIndhold.lastIndex;
  while ((m = reIndhold.exec(t))) { titler.push({ titel: m[1].trim(), side: +m[2] }); slut = reIndhold.lastIndex; }
  // Nogle PDF'er (Herning, Ballerup, Albertslund m.fl.) har sidetallene i en kolonne for sig: først alle titler med
  // prikker, så sidetallene på hver sin linje bagefter. Lange titler kan være brudt over flere linjer før prikkerne.
  if (!titler.length) {
    const linjer = t.slice(mIndhold.index + mIndhold[0].length).split("\n");
    let pos = mIndhold.index + mIndhold[0].length, i = 0, start = "", efterTitel = pos;
    const tal = [];
    for (; i < linjer.length; i++) {
      const l = linjer[i].trim();
      pos += linjer[i].length + 1;
      if (!l) continue;
      const p = l.match(/^(.*?)\s*\.{4,}\s*$/);
      if (p) { titler.push({ titel: `${start} ${p[1]}`.trim(), side: 0 }); start = ""; efterTitel = pos; continue; }
      // Gentofte: én titel uden prikker (afkortet, hvis den er lang) og sidetallet på linjen under
      if (/^\d{1,3}$/.test(l) && !titler.length && start) { titler.push({ titel: start, side: +l, afkortet: true }); tal.push(+l); slut = pos; start = ""; continue; }
      if (/^\d{1,3}$/.test(l) && titler.length) { tal.push(+l); slut = pos; if (tal.length >= titler.length) break; continue; }
      if (tal.length || (titler.length && start.length > 300)) break;
      start = `${start} ${l}`.trim();
      if (start.length > 300) break;
    }
    if (!tal.length) slut = efterTitel;
    titler.forEach((x, j) => { x.side = tal[j] ?? (tal.at(-1) || 0) + j; });
    // Vordingborg, Esbjerg, Skive m.fl. skærer lange titler af uden prikker ("… rådighedsbeløb til parkering Vordin"), så
    // løkken ovenfor klistrer dem sammen med den næste titel. Er der præcis ét sidetal pr. linje i titelkolonnen, er hver
    // linje sin egen titel, og en linje uden prikker er en afkortet titel. Ellers (titler brudt over flere linjer) som før.
    const raa = [], talKolonne = [];
    let pos2 = mIndhold.index + mIndhold[0].length, slut2 = pos2;
    for (const linje of linjer) {
      pos2 += linje.length + 1;
      const l = linje.trim();
      if (!l) continue;
      if (/^\d{1,3}$/.test(l)) { if (!raa.length) break; talKolonne.push(+l); slut2 = pos2; continue; }
      if (talKolonne.length || raa.length > 300) break;
      raa.push(l);
    }
    const stigende = talKolonne.every((x, j) => !j || x >= talKolonne[j - 1]);
    if (raa.length > titler.length && talKolonne.length === raa.length && stigende) {
      titler.splice(0, titler.length, ...raa.map((l, j) => {
        const p = l.match(/^(.*?)\s*\.{4,}\s*$/);
        return p ? { titel: p[1], side: talKolonne[j] } : { titel: l.replace(/\.+$/, ""), side: talKolonne[j], afkortet: true };
      }));
      slut = slut2;
    }
  }
  // lastIndex nulstilles, når exec fejler, så slutningen gemmes undervejs. Markøren sættes på linjeskiftet før første
  // punkt, så punktsøgningen ikke rammer selve indholdsfortegnelsen (Gentoftes afkortede første titel gjorde det)
  let markoer = Math.max(0, t.lastIndexOf("\n", slut - 1));
  const broedtekst = markoer;

  // Find hvert punkt i rækkefølge; lange titler kan være brudt over flere linjer i selve teksten.
  // Nogle kommuner skriver titlen med versaler og løbenummer foran ("188.ORIENTERINGSSAG: …")
  // En afkortet titel er kun begyndelsen af overskriften; så bruger vi hele linjen fra teksten som titel.
  // Et punktum sidst i titlen forsvinder i indholdsfortegnelsens prikker ("lejekontrakt......" for "lejekontrakt."),
  // og i teksten mister pdftotext nogle gange bindestregen mellem årstal ("20272029").
  const NUMMER = "\\d+\\.[ \\t]*(?:[\\(\\[](?:Åben|Lukket|Offentlig)[\\)\\]][ \\t]*)?|\\d+[ \\t]+[\\(\\[](?:Åben|Lukket|Offentlig)[\\)\\]][ \\t]*|Punkt[ \\t]+\\d+:[ \\t]*";
  const findTitel = (titel, fra, afkortet = false) => {
    const ord = titel.split(/\s+/).map(reEsc).join("\\s+").replace(/(\d)-(?=\d)/g, "$1-?");
    // Gentofte nummererer punkterne "1 (Åben) Titel", Varde "1. (Åben) Titel" og Skive "1. (Offentlig) Titel".
    // Gentofte har nogle gange "Sags ID: …" på samme linje som titlen
    const re = new RegExp(`(^|\\n)(?:${NUMMER})?(${ord}${afkortet ? "[^\\n]*?" : ""})\\.?[ \\t]*(?:\\n|(?=Sags ID:))`, "gi");
    re.lastIndex = fra;
    const f = re.exec(t);
    return f && { titel: afkortet ? f[2].trim() : titel, idx: f.index, start: f.index + f[0].length };
  };
  // En titel, der er for lang til linjen i indholdsfortegnelsen, afkortes uden prikker og flyder sammen med den næste:
  // "… i hørin 10 MNBU/ØU/KB - Næste titel...... 13". Findes det hele ikke, deler vi ved et sidetal mellem forrige og
  // denne titels side, hvis begge dele står i teksten.
  const findDele = (titel, fra, fraSide, tilSide) => {
    const f = findTitel(titel, fra);
    if (f) return [f];
    for (const d of titel.matchAll(/\s(\d{1,3})\s+/g)) {
      if (+d[1] < fraSide || +d[1] > tilSide) continue;
      const a = findTitel(titel.slice(0, d.index).replace(/\.+$/, ""), fra, true); // "… i Herning.. 3" (for få prikker)
      const b = a && findDele(titel.slice(d.index + d[0].length), a.start, +d[1], tilSide);
      if (b) return [a, ...b];
    }
    return null;
  };
  // null = titlen blev ikke fundet; så kender vi ikke slutningen på punktet før.
  // Lukkede punkter står kun i indholdsfortegnelsen, så dem tæller vi bare med i nummereringen.
  const fund = []; let side = 0, nr = 0;
  for (const { titel, side: s, afkortet } of titler) {
    const f = afkortet ? [findTitel(titel, markoer, true)].filter(Boolean) : findDele(titel, markoer, side, s);
    if (f && !f.length) { nr++; fund.push({ mangler: true, titel }); side = s; continue; }
    if (f) { for (const x of f) fund.push({ ...x, nr: ++nr }); markoer = f.at(-1).start; }
    else { nr++; if (!/^Lukket\b/i.test(titel)) fund.push({ mangler: true, titel }); }
    side = s;
  }
  // Esbjerg og Fanø har ingen titler i selve teksten (punktet begynder direkte med "Resumé" eller "Beslutning"). Blev
  // under halvdelen af de åbne titler fundet, prøver vi at dele teksten ved punkternes egne sidetællere ("1/3" … "3/3").
  const aabne = titler.filter((x) => !/^Lukket\b/i.test(x.titel)).length;
  if (aabne && fund.filter((f) => !f.mangler).length < aabne / 2) {
    const delt = delVedSidetaeller(t, broedtekst, titler);
    if (delt.length) fund.splice(0, fund.length, ...delt);
  }

  // Afsnitsoverskrifter: kommunerne bruger forskellige navne, med versaler midt i teksten ("RESUME Økonomi- og …")
  // eller som en linje for sig ("Sagsfremstilling"). Beslutninger: "BESLUTNING I <UDVALG> DEN|den dd-mm-åååå".
  // Aarhus skriver beslutningen under "BESLUTNINGER" og indstillingen under "BESLUTNINGSPUNKTER". De lange navne står
  // først, så "TIDLIGERE BESLUTNINGER" ikke læses som "BESLUTNINGER"
  const OVERSKRIFTER = ["SAMMENHÆNG TIL POLITISKE STRATEGIER", "PERSONALEMÆSSIGE KONSEKVENSER", "ØKONOMISKE KONSEKVENSER", "BESKRIVELSE AF SAGEN",
    "TIDLIGERE BESLUTNINGER", "BESLUTNINGSPUNKTER", "BESLUTNINGSKOMPETENCE", "TIDLIGERE BESLUTNING", "BESLUTNINGER", "SAGSFREMSTILLING", "STRATEGISK RAMME", "SAGSBESKRIVELSE", "PROBLEMSTILLING", "BORGERPERSPEKTIV",
    "SAGENS FORLØB", "KOMMUNIKATION", "VIDERE PROCES", "SAGSRESUMÉ", "SAGSRESUME", "INDSTILLING", "LOVGRUNDLAG", "LØSNINGER", "BESLUTNING", "VURDERING",
    "HISTORIK", "SAGSGANG", "LØSNING", "ØKONOMI", "RESUMÉ", "RESUME", "BILAG"];
  // Allerød: "Tema" er sagens resumé, og "Kompetence" siger, hvem der beslutter
  // Esbjerg og Fanø: "Beslutningshistorik" og Skive og Varde: "Tidligere beslutninger" er tidligere behandlinger (de får
  // ikke ordet beslutning i navnet, så avisen ikke forveksler dem med mødets egen). Skive og Frederiksberg: "Anledning"
  const LINJE = ["Sagsfremstilling", "Sagsbeskrivelse", "Baggrund", "Sagsresumé", "Problemstilling", "Videre proces", "Indstilling", "Beslutning", "Kompetence", "Vurdering", "Økonomi", "Resumé", "Resume", "Bilag", "Tema",
    "Beslutningshistorik", "Tidligere beslutninger", "Anledning", "Forventet sagsgang"];
  const MARK = new RegExp(`((?:BESLUTNING(?:ER)?|(?<=^|\\n)Beslutning(?:er)?)(?: [Ii])? (.+?) (?:DEN|[Dd]en) (\\d{2})-?(\\d{2})-?(\\d{4})|(?<![A-ZÆØÅa-zæøå])(${OVERSKRIFTER.join("|")})(?![A-ZÆØÅa-zæøå])|(?<=^|\\n)(${LINJE.join("|")})(?=[ \\t]*\\n|\\s+[A-ZÆØÅ][a-zæøå]))`, "g");
  const NAVN = { BESLUTNINGER: "Beslutning", BESLUTNINGSPUNKTER: "Indstilling", Tema: "Resumé", Anledning: "Resumé", Beslutningshistorik: "Tidligere behandling", "Tidligere beslutninger": "Tidligere behandling", RESUME: "Resumé", "RESUMÉ": "Resumé", SAGSRESUME: "Resumé", "SAGSRESUMÉ": "Resumé", Resume: "Resumé", "Sagsresumé": "Resumé",
    SAGSFREMSTILLING: "Sagsfremstilling", SAGSBESKRIVELSE: "Sagsfremstilling", "BESKRIVELSE AF SAGEN": "Sagsfremstilling", Sagsbeskrivelse: "Sagsfremstilling" };
  const afsnitNavn = (h) => NAVN[h] || h.charAt(0).toUpperCase() + h.slice(1).toLowerCase();
  const punkter = [];
  fund.forEach((p, i) => {
    if (p.mangler || /^(Lukket\b|Underskrift(sark)?\.?$)/i.test(p.titel)) return; // ikke fx "Underskrift på skøder …"
    // Mangler næste punkts overskrift (stavet lidt anderledes i teksten), leder vi efter dens første ord på en linje for
    // sig. Er det manglende punkt lukket, har det ingen tekst, så vi stopper ved det næste punkt, vi fandt. Er det åbent,
    // står dets tekst et sted imellem, og så springes punktet over i stedet for at få det næste punkts tekst med.
    let slutIdx = p.slut ?? fund[i + 1]?.idx ?? t.length;
    if (p.slut == null && fund[i + 1]?.mangler) {
      const ord = fund[i + 1].titel.replace(/\.+$/, "").split(/\s+/).slice(0, 4).map(reEsc).join("\\s+");
      const r = new RegExp(`\\n(?:${NUMMER})?${ord}`, "i"), f = r.exec(t.slice(p.start));
      const naeste = fund.slice(i + 1).find((x) => !x.mangler);
      if (f) slutIdx = p.start + f.index;
      else if (naeste && /^Lukket\b/i.test(fund[i + 1].titel)) slutIdx = naeste.idx;
      else if (naeste) return;
      // Sidste punkt mangler (typisk "Godkendelse af beslutningsprotokol" uden overskrift): tag resten med, men
      // stop ved en sidefod som "3/3", hvor det næste punkts side begynder
      else { const fod = /\n\d+\/(\d+)\n/g; let x; while ((x = fod.exec(t.slice(p.start)))) if (x[0].trim().split("/")[0] === x[1]) { slutIdx = p.start + x.index; break; } }
    }
    const krop = t.slice(p.start, slutIdx);
    const dele = [...krop.matchAll(MARK)];
    const afsnit = [];
    dele.forEach((d, j) => {
      const tekst = renTekst(krop.slice(d.index + d[0].length, j + 1 < dele.length ? dele[j + 1].index : krop.length));
      if (!tekst) return;
      if (d[2]) {
        // Beslutninger: dette møde → "Beslutning"; tidligere udvalg → "Behandling i …" (ikke ordet beslutning,
        // så avisen ikke forveksler dem med mødets egen afgørelse)
        const navn = kendteUdvalg.get(norm(d[2])) || udenPeriode(d[2]).charAt(0) + udenPeriode(d[2]).slice(1).toLowerCase();
        const dd = dato(d[3], d[4], d[5]);
        // Samme udvalg på en tidligere dato (fx "Udsat" sidste måned) er en tidligere behandling, ikke dette mødes beslutning
        if (norm(d[2]) === norm(udvalg) && dd === moededato) afsnit.push({ titel: "Beslutning", tekst });
        else afsnit.push({ titel: `Behandling i ${navn} ${datoTekst(dd)}`, tekst });
      } else {
        // En overskrift, der står flere gange i samme punkt, lægges sammen
        const navn = afsnitNavn(d[6] || d[7]);
        const forrige = afsnit.find((a) => a.titel === navn);
        if (forrige) forrige.tekst += `\n\n${tekst}`; else afsnit.push({ titel: navn, tekst });
      }
    });
    if (!dele.length && renTekst(krop)) afsnit.push({ titel: "Sagsfremstilling", tekst: renTekst(krop) });
    const bilagAfsnit = afsnit.find((a) => a.titel === "Bilag");
    punkter.push({
      nr: p.nr, titel: p.titel.replace(/\s+/g, " "),
      afsnit: afsnit.filter((a) => a !== bilagAfsnit),
      bilag: bilagAfsnit ? bilagAfsnit.tekst.split("\n").map((l) => l.trim()).filter(Boolean).map((navn) => ({ navn, url: null })) : [],
    });
  });
  return { type, udvalg, dato: moededato, punkter };
}

// Gentofte skriver "Beslutninger: Godkendt." sidst i indstillingen, Lyngby-Taarbæk "Beslutning Anbefalet." sidst i
// økonomiafsnittet. Har et referat intet afsnit med beslutningen, flyttes sådan en hale ud i sit eget afsnit.
// "Beslutning om …" (lille bogstav efter) og "Beslutningskompetence" rammes ikke. Kan køres igen uden at ændre noget.
function udskilBeslutning(s) {
  const afsnit = s.afsnit || [];
  if (s.type !== "referat" || !afsnit.length || afsnit.some((a) => /^(Beslutning|Behandling)/.test(a.titel))) return afsnit;
  const sidst = afsnit.at(-1);
  const re = /(?<![A-Za-zÆØÅæøå])Beslutning(?:er)?:?[ \t]*\n?[ \t]*(?=[A-ZÆØÅ0-9])/g;
  let m, fund = null;
  while ((m = re.exec(sidst.tekst))) fund = m;
  if (!fund || sidst.tekst.length - fund.index > 1500) return afsnit;
  const tekst = sidst.tekst.slice(fund.index + fund[0].length).trim();
  const foer = sidst.tekst.slice(0, fund.index).replace(/\s*Tidligere beslutninger:?\s*$/, "").trim();
  if (!tekst) return afsnit;
  return [...afsnit.slice(0, -1), ...(foer ? [{ ...sidst, tekst: foer }] : []), { titel: "Beslutning", tekst }];
}

// Sager hentet, før parsePdf kendte Vordingborgs form, har beslutningen liggende inde i indstillingen. Her deles den ud
// i "Beslutning" (dette møde) og "Behandling i …" (andre udvalg eller datoer), ligesom parsePdf gør. Kan køres igen uden
// at ændre noget, for sager med et afsnit om beslutning eller behandling røres ikke.
export function udskilSkrevneBeslutninger(s) {
  const afsnit = s.afsnit || [];
  if (s.type !== "referat" || afsnit.some((a) => /^(Beslutning|Behandling)/.test(a.titel))) return afsnit;
  const to = (n) => String(n).padStart(2, "0");
  const egen = (m) => norm(m[1]) === norm(s.udvalg) && dato(to(m[2]), to(MDR.indexOf(m[3]) + 1), m[4]) === s.dato;
  // Står mødets egen beslutning mere end én gang, er flere punkter klistret sammen i én sag; så ved vi ikke, hvilken
  // beslutning der hører til, og sagen lades være
  if (afsnit.flatMap((a) => [...a.tekst.matchAll(SKREVET)]).filter(egen).length !== 1) return afsnit;
  const ud = [];
  const laeg = (titel, tekst) => { const f = ud.find((a) => a.titel === titel); if (f) f.tekst += `\n\n${tekst}`; else ud.push({ titel, tekst }); };
  for (const a of afsnit) {
    const fund = [...a.tekst.matchAll(SKREVET)];
    if (!fund.length) { ud.push(a); continue; }
    const foer = a.tekst.slice(0, fund[0].index).trim();
    if (foer) ud.push({ ...a, tekst: foer });
    fund.forEach((m, j) => {
      const tekst = a.tekst.slice(m.index + m[0].length, j + 1 < fund.length ? fund[j + 1].index : a.tekst.length).trim();
      if (!tekst) return;
      const dd = dato(to(m[2]), to(MDR.indexOf(m[3]) + 1), m[4]);
      laeg(egen(m) ? "Beslutning" : `Behandling i ${udenPeriode(m[1])} ${datoTekst(dd)}`, tekst);
    });
  }
  return ud;
}

// Udvalg i mødeoversigten, der ikke holder møder, men er dokumenter (fx "Politikerhåndbogen")
export const ikkeMoede = (udvalg) => /h[åa]ndbog/i.test(udvalg || "");

// ---------- Én kommune ----------
// rod, hent og tilTekst kan skiftes ud i testene (tests/unit/hent-firstagenda.test.mjs), så de kører uden net og pdftotext
export async function hentKommune(k, { rod = ROD, hent = klient(k.base), tilTekst = pdfTilTekst } = {}) {
  // Regionerne (avis/regioner.json) gemmes i data/regioner/, så avisen ikke bygger dem som kommuner
  const MAPPE = k.niveau === "region" ? join(rod, "data", "regioner") : join(rod, "data");
  const DATA = join(MAPPE, `${k.slug}.json`);
  const gemt = await readFile(DATA, "utf8").then(JSON.parse).catch(() => ({ dokumenter: {}, sager: {} }));
  const fra = new Date(Date.now() - DAGE * 864e5).toISOString().slice(0, 10);

  // Sitemap: et indeks med ét sitemap pr. udvalg; hvert møde står som /vis?id=<id> med lastmod (udgivelsesdato)
  const indeks = await hent("/sitemap.xml");
  const udvalgSitemaps = [...indeks.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1].replace(/&amp;/g, "&"));
  // Gamle udvalg (fx fra tidligere valgperioder) har ingen møder det seneste år; dem tjekker vi kun én gang om måneden
  const idag = new Date().toISOString().slice(0, 10);
  const etAar = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), enMaaned = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  gemt.sitemaps ||= {};
  const dok = new Map();
  for (const u of udvalgSitemaps) {
    const sm = gemt.sitemaps[u];
    if (sm && sm.senest < etAar && sm.tjekket > enMaaned) continue;
    // Et enkelt udvalgs sitemap kan give serverfejl; så springer vi det over og tager resten
    let xml;
    try { xml = await hent(u); } catch (e) { console.warn(`  Sitemap sprunget over (${e.message.slice(0, 60)})`); continue; }
    let senest = "";
    for (const x of xml.matchAll(/<url>\s*<loc>[^<]*\/vis\?id=([0-9a-f-]{36})<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/gi)) {
      const lm = x[2].slice(0, 10);
      if (lm > senest) senest = lm;
      if (lm >= fra) dok.set(x[1], lm);
    }
    gemt.sitemaps[u] = { senest, tjekket: idag };
  }
  // Nye eller ændrede møder, og møder der gav nul punkter: kommunen lægger nogle gange mødet op, før dagsordenen er
  // fyldt ud, uden at lastmod ændrer sig bagefter. Dem prøver vi igen i en uge fra første tomme hentning.
  // Møder hentet før tomFra fandtes, prøves kun igen, hvis selve mødet er højst en uge gammelt.
  // Kun en kort PDF (under TOM_TEGN tegn) tyder på en dagsorden, der ikke er fyldt ud endnu. En lang PDF med nul punkter
  // er en parserfejl; den hentes først igen, når parseren hæves, ellers koster den en PDF pr. møde ved hver kørsel.
  const enUge = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const P = parserFor(k.slug);
  const nye = [...dok].filter(([id, lastmod]) => {
    const d = gemt.dokumenter[id];
    return d?.lastmod !== lastmod
      || (d.punkter === 0 && (d.tegn == null || d.tegn < TOM_TEGN) && (d.tomFra || ((d.dato || "") >= enUge ? idag : "")) >= enUge);
  });
  // Møder læst med en ældre parser end kommunens læses igen, så rettelsen også når sager, der allerede er udgivet.
  // Højst GENLAES_MAKS pr. kørsel, så hverken kommunens server eller kørslen belastes; resten tages de næste gange.
  // Tomme møder først (dem mangler vi helt), derefter de nyeste.
  const gammelParser = (d) => d && (d.parser ?? gemt.parser ?? 1) < P;
  const iNye = new Set(nye.map(([id]) => id));
  const foraeldede = [...dok].filter(([id]) => !iNye.has(id) && gammelParser(gemt.dokumenter[id]));
  const genlaes = foraeldede
    .sort(([a], [b]) => (gemt.dokumenter[a].punkter === 0 ? 0 : 1) - (gemt.dokumenter[b].punkter === 0 ? 0 : 1) || (gemt.dokumenter[b].dato || "").localeCompare(gemt.dokumenter[a].dato || ""))
    .slice(0, GENLAES_MAKS);
  console.log(`${k.kommune}: ${udvalgSitemaps.length} udvalg, ${dok.size} møder siden ${fra}, ${nye.length} nye eller ændrede` +
    (foraeldede.length ? `, ${genlaes.length} af ${foraeldede.length} læses igen med parser ${P}` : ""));

  const kendte = new Map(Object.values(gemt.dokumenter).filter((d) => d.udvalg).map((d) => [norm(d.udvalg), d.udvalg]));
  let antal = 0;
  let fejlGemt = 0;
  // Teksten fra møder, der ikke kunne læses, gemmes i data/fejl/<kommune>/ (kommer ikke på webhotellet), så parseren
  // kan rettes ud fra den rigtige PDF-tekst. Højst 5 pr. kommune pr. kørsel.
  const gemFejl = async (id, tekst, grund) => {
    if (!tekst || fejlGemt >= 5) return;
    fejlGemt++;
    const dir = join(rod, "data", "fejl", k.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${id}.txt`), `# ${grund}\n# ${k.base}/vis?id=${id}\n\n${tekst.slice(0, 80000)}`);
  };
  for (const [id, lastmod] of [...nye, ...genlaes]) {
    let tekst = "";
    try {
      const pdf = await hent(`/pdf/GetDagsorden/${id}`, { binaer: true });
      tekst = await tilTekst(pdf);
      const m = parsePdf(tekst, kendte);
      if (!m.punkter.length) await gemFejl(id, tekst, "0 punkter");
      else await rm(join(rod, "data", "fejl", k.slug, `${id}.txt`), { force: true });
      const kilde = `${k.base}/vis?id=${id}`;
      const gamle = Object.keys(gemt.sager).filter((sid) => gemt.sager[sid].kilde === kilde);
      // tomFra: hvornår mødet første gang gav nul punkter, så vi kun prøver igen i en uge
      const tom = { tomFra: gemt.dokumenter[id]?.tomFra || idag, tegn: tekst.length };
      // Giver mødet nu nul punkter, men har det sager på siden fra en tidligere hentning, beholdes de: en PDF, der
      // midlertidigt er tom eller har fået en ny form, må ikke slette sager, der allerede er udgivet (og delt)
      if (!m.punkter.length && gamle.length) {
        console.warn(`::warning::${k.kommune}: ${m.dato} ${m.udvalg} (${m.type}) gav 0 punkter; de ${gamle.length} gamle sager beholdes (${kilde})`);
        gemt.dokumenter[id] = { lastmod, type: m.type, udvalg: m.udvalg, dato: m.dato, punkter: 0, beholdt: gamle.length, parser: P, ...tom };
        continue;
      }
      // Mødets gamle punkter fjernes først, så et punkt, der har skiftet nummer eller er sprunget over, ikke bliver hængende
      for (const sid of gamle) delete gemt.sager[sid];
      gemt.dokumenter[id] = { lastmod, type: m.type, udvalg: m.udvalg, dato: m.dato, punkter: m.punkter.length, parser: P, ...(m.punkter.length ? {} : tom) };
      for (const p of m.punkter) {
        const sid = `${k.slug}-${m.dato}-${slug(m.udvalg)}-${p.nr}`;
        // Et referat erstatter dagsordenen for samme punkt, men aldrig omvendt
        if (gemt.sager[sid]?.type === "referat" && m.type === "dagsorden") continue;
        gemt.sager[sid] = {
          id: sid, kommune: k.kommune, udvalg: m.udvalg, dato: m.dato, type: m.type, nr: p.nr,
          kilde: `${k.base}/vis?id=${id}`, hentet: new Date().toISOString(), titel: p.titel, afsnit: p.afsnit, bilag: p.bilag,
        };
        antal++;
      }
      console.log(`  ${m.dato} ${m.udvalg} (${m.type}): ${m.punkter.length} punkter`);
    } catch (e) {
      console.warn(`  Sprang over ${id}: ${e.message}`);
      await gemFejl(id, tekst, e.message);
      // PDF'en blev hentet, men kunne ikke læses: husk mødet som tomt, så det ikke hentes igen ved hver kørsel.
      // (Fejlede selve hentningen, er tekst tom, og mødet prøves igen næste gang.)
      if (tekst) gemt.dokumenter[id] = { ...(gemt.dokumenter[id]?.type ? { type: gemt.dokumenter[id].type, udvalg: gemt.dokumenter[id].udvalg, dato: gemt.dokumenter[id].dato } : {}), lastmod, punkter: 0, parser: P, tomFra: gemt.dokumenter[id]?.tomFra || idag, tegn: tekst.length, fejl: e.message.slice(0, 100) };
    }
  }
  // Nogle kommuner bruger et "møde" med en pladsholderdato som beholder (Albertslunds budgetspørgsmål, udgivet 11/9,
  // dateret 24/12). Et rigtigt møde lægges ikke ud måneder før; står mødet over 60 dage efter udgivelsen, er det ikke et møde.
  // Omvendt lægger nogle kommuner gamle referater op igen (Guldborgsund genudgav møder fra 2024 i august 2026);
  // et møde, der er over et år ældre end udgivelsen, er arkiv og ikke en nyhed.
  const pladsholder = (dato, lastmod) => Date.parse(dato) - Date.parse(lastmod) > 60 * 864e5 || Date.parse(lastmod) - Date.parse(dato) > 365 * 864e5;
  // Nogle kommuner lægger håndbøger ud som et "udvalg" i mødeoversigten (Skanderborgs Politikerhåndbogen, dateret 1/1).
  // Kapitlerne er ikke sager og skal hverken have egne sider eller resuméer.
  for (const [sid, s] of Object.entries(gemt.sager)) {
    const d = gemt.dokumenter[s.kilde.split("id=")[1]];
    if (ikkeMoede(s.udvalg) || (d && pladsholder(s.dato, d.lastmod))) delete gemt.sager[sid];
  }
  // Beslutningen står i nogle kommuner inde i sidste afsnit i stedet for under sin egen overskrift
  for (const s of Object.values(gemt.sager)) { s.afsnit = udskilSkrevneBeslutninger(s); s.afsnit = udskilBeslutning(s); }
  // Udvalgsnavne i "Behandling i …" står med versaler i PDF'en; brug stavningen fra udvalgets egne møder, når vi kender den
  for (const s of Object.values(gemt.sager)) for (const a of s.afsnit) {
    const b = a.titel.match(/^Behandling i (.+?) (\d+\. \S+ \d{4})$/);
    if (b && kendte.has(norm(b[1]))) a.titel = `Behandling i ${kendte.get(norm(b[1]))} ${b[2]}`;
  }
  // gemt.parser er den version, alle kommunens møder i vinduet er læst med
  const mangler = [...dok].filter(([id]) => gammelParser(gemt.dokumenter[id])).length;
  if (mangler) console.log(`${k.kommune}: ${mangler} møder mangler stadig at blive læst med parser ${P}`);
  else gemt.parser = P;
  gemt.opdateret = new Date().toISOString();
  gemt.kommune = k.kommune;
  await mkdir(MAPPE, { recursive: true });
  await writeFile(DATA, JSON.stringify(gemt, null, 1));
  console.log(`${k.kommune}: ${antal} punkter gemt, ${Object.keys(gemt.sager).length} i alt`);
}

// Køres som script (ikke når parsePdf importeres i en test)
if (process.argv[1]?.endsWith("hent-firstagenda.mjs")) {
  // --regioner: de fire regionsråd fra avis/regioner.json i stedet for kommunerne
  const regioner = process.argv.includes("--regioner"), valgt = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const kommuner = JSON.parse(await readFile(join(import.meta.dirname, regioner ? "regioner.json" : "firstagenda.json"), "utf8"))
    // Kommuner med "system" (fx "aabendagsorden") har deres egen hentning
    .filter((k) => (regioner || (k.aktiv && erAaben(k.slug))) && !k.system && (!valgt || k.slug === valgt));
  // Kommunerne ligger på hver sin server, så vi henter flere kommuner ad gangen. Hver server får stadig
  // kun én forespørgsel ad gangen med pause imellem (klient() ovenfor). SAMTIDIG styrer hvor mange.
  const SAMTIDIG = Math.max(1, Number(process.env.SAMTIDIG || 10));
  const koe = [...kommuner];
  await Promise.all(Array.from({ length: Math.min(SAMTIDIG, koe.length) }, async () => {
    for (let k; (k = koe.shift()); ) {
      try { await hentKommune(k); } catch (e) { console.error(`${k.kommune}: ${e.message}`); process.exitCode = 1; }
    }
  }));
}
