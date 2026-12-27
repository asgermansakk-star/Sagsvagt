// Aktiernes tekst til sektorsiderne (Asger 22/12-2026: aktierne skal kunne
// læses på Sagsvagt, før bjarvik.com lukker). Læser analysernes opsummeringer på dansk og skriver avis/aktie-tekster.json:
// én renset tekst pr. aktie, som avis/samlet.mjs lægger under aktiens række i sektor/<slug>.html.
//
// Brug: node avis/aktietekster.mjs <mappe med opsummeringer.json>      (i dag bjarvik-system/bjarvik/site-build)
//
// Tre ting renses ud, og hver sætning, der ikke kan renses, falder helt væk:
//  1. Kurser. Ingen kurser, kursændringer eller kursmål, før der er en licens til dem (21/12-2026), og ingen tal, der er
//     regnet ud fra kursen ("koster 90 gange overskuddet"). Vurderinger uden tal ("aktien er dyr") bliver.
//  2. Point i teksten. Teksten er skrevet, før pointene sidst blev regnet om, så tallet i teksten passer ofte ikke med
//     tallet i ringen. Ringen viser det rigtige; teksten nævner derfor ikke tallet.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Forkortelser, der ender på punktum uden at slutte sætningen
const FORK = "ca|pr|mia|mio|bl\\.a|f\\.eks|dvs|inkl|ekskl|kr|nr|m\\.v|osv|maks|min|pct|jf|evt|St|Dr|Inc|Corp|Ltd|Co|No|vs|mdr|hhv";
export const saetninger = (t) => t.replace(new RegExp(`\\b(${FORK})\\.\\s`, "g"), "$1.\u0001")
  .split(/(?<=[.!?])\s+(?=[A-ZÆØÅ"“(]|[a-z]+[A-Z])/).map((s) => s.replace(/\u0001/g, " ").trim()).filter(Boolean);

// Kurs, kursændring, kursmål eller et tal regnet ud fra kursen. "valutakurs" og "konkurs" er ikke kurser.
export const KURS = new RegExp([
  "(?<![a-zæøå])kurs(?!us)", "\\baktien\\b[^.;:]{0,70}\\b(steget|faldet|fordoblet|halveret|tredoblet|stigning|fald|steg|faldt)\\b", "\\b(stigning|fald) på [\\d,.]+ ?% (på et år|i år|siden)", "\\baktie (er|har) (steget|faldet)", "\\baktien (koster|handles til)[^;:]{0,30}\\d[\\d,.]* ?%",
  "\\bP/E\\b|\\bPEG\\b|\\bEV/", "(koster|handles til|prissat til|prises til|værdisat til|vurderet til)[^.;:]{0,40}\\d[\\d,.]* gange", "\\d[\\d,.]* gange (årets |næste års |det forventede |det ventede )?(overskud|indtjening|omsætning|salg|driftsresultat|bogført)[^.]{0,20}$",
  "markedsværdi(en)? (er|på|ligger)", "analytiker", "\\bupside\\b|\\bopside\\b", "52 uger",
].join("|"), "i");

// Et tal for aktiens point: "93 af 100", "får 93", "Scoren på 76", "74 point"
const TAL = "\\d{1,3}";
const POINT = new RegExp(`\\b${TAL}( point)? af 100\\b|\\bfår ${TAL}\\b(?! ?(%|mio|mia|pct|år|måneder|nye))|\\bscoren?( er| på)? ${TAL}\\b|\\b${TAL} point\\b|\\btopscoren? ${TAL}\\b|\\bgiver ${TAL}\\b(?! ?(%|mio|mia|pct))`, "i");
const stor = (s) => s.replace(/^[a-zæøå]/, (c) => c.toUpperCase());

// Fjerner tallet for point fra en sætning. Giver "" når sætningen kun var tallet, og null når den ikke kan reddes.
export function udenPoint(s) {
  if (!POINT.test(s)) return s;
  let t = s
    .replace(new RegExp(`^.{0,60}?\\b(får|giver|scorer|er|på|ligger på|lander på) ${TAL}( point)?( af 100)?( point)?\\s*[:–-]\\s+`, "i"), "")   // "Scoren er 74 af 100: en stor …"
    .replace(new RegExp(`^Scoren?( på)? ${TAL}( af 100)?( point)? `, "i"), "Scoren ")                                                    // "Scoren på 76 viser …"
    .replace(new RegExp(`\\s*\\(${TAL}( point)? af 100\\)`, "i"), "");                                                                    // "Scoren er høj (88 af 100)"
  if (POINT.test(t)) return /^[^,;:]{0,70}$/.test(s) ? "" : null;
  t = stor(t.trim());
  return /^[A-ZÆØÅ0-9"“]/.test(t) && t.length >= 20 ? t : null;
}

// Hele teksten renset, som en liste af sætninger
export function rens(tekst) {
  const ud = [];
  for (const s0 of saetninger(String(tekst || "").replace(/\s+/g, " "))) {
    if (KURS.test(s0)) continue;
    const s = udenPoint(s0);
    if (!s) continue;
    ud.push(s.replace(/([^.!?)”"])$/, "$1."));
  }
  return ud;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const kilde = process.argv[2];
  if (!kilde) { console.error("Brug: node avis/aktietekster.mjs <mappe med opsummeringer.json>"); process.exit(1); }
  const ROD = new URL("..", import.meta.url);
  const ops = JSON.parse(await readFile(`${kilde.replace(/\/$/, "")}/opsummeringer.json`, "utf8"));
  const sek = JSON.parse(await readFile(new URL("avis/venter/bjarvik-sektorer.json", ROD), "utf8"));
  const tekster = {}; let uden = 0;
  for (const a of sek.sektorer.flatMap((x) => x.aktier)) {
    if (!a.side || tekster[a.side]) continue;
    const l = rens(ops[a.navn]?.da);
    if (l.length) tekster[a.side] = l; else uden++;
  }
  await writeFile(new URL("avis/venter/aktie-tekster.json", ROD), JSON.stringify({ kilde: "analysernes opsummeringer på dansk, renset af avis/aktietekster.mjs", hentet: new Date().toISOString().slice(0, 10), tekster }));
  console.log(`${Object.keys(tekster).length} aktier med tekst, ${uden} uden`);
}
