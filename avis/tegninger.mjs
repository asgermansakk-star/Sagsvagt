// Avisens egne tegninger (Asger 28/12-2026: "Kunne vi begynde på at lave grafik for alle nyheder der har en grading på 3 eller mere?"
// og "Ja, byg det"). Én tegning pr. sag, i farveblyant og gouache. De tegnes uden for repoet og lægges ind i hånden.
//
// avis/tegninger.json: { sager: { "<sagens id>": { navn, alt, tekst, godkendt } } }
//   navn      filerne assets/tegninger/<navn>-960.jpg og <navn>-1920.jpg (16:9)
//   tekst     billedteksten, højst otte ord; "Tegning: Sagsvagt" sættes på her
//   godkendt  datoen, Asger sagde ja til netop den tegning. Uden dato vises den ikke, heller ikke af robotten.
//             TEGNINGER=alle viser også de andre, så de kan ses på Mac'en.
//
// Ny tegning: node avis/tegninger.mjs ind <tegning.png> <navn>     laver de to filer (kræver ffmpeg)
// Hvem mangler: node avis/tegninger.mjs mangler [mindste karakter]  sager med 3 eller mere uden tegning, vigtigste først
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const BREDDER = [960, 1920];

// Emnernes tegninger (Asger 28/12-2026 om de gamle illustrationer og emnefotos: "Denne grafik skal fjernes helt. Den skal endten erstattes af
// de nye tegninger vi har hvis den har en rating på 3 eller derover. Ellers skal den ikke have noget."). Filerne ligger i assets/emner/tegning/.
// Skiftes en tegning, skal filen have et nyt navn: browserne gemmer billeder i et år og spørger ikke igen (.htaccess).
export const MINDST = 3;
export const TEGNEDE_EMNER = new Set(["aeldre", "affald", "bolig", "budget", "byggeri", "erhverv", "klima", "kultur", "skole", "social", "trafik", "unge"]);
export const emneTegning = (id, w = 960) => `assets/emner/tegning/${id}-${w}.jpg`;
/** Emnet, en sag uden egen tegning tegnes med: det i overskriften, ellers det første. "" når den har under 3 eller intet emne */
export const tegnetEmne = (emner, karakter) => (karakter >= MINDST ? emner.find((id) => TEGNEDE_EMNER.has(id)) || "" : "");
const fil = (navn, w) => `assets/tegninger/${navn}-${w}.jpg`;

/** Tegningerne, der må vises: sagens id → { navn, fil, stor, alt, tekst } */
export function laesTegninger(ROD, { alle = process.env.TEGNINGER === "alle" } = {}) {
  let sager = {};
  try { sager = JSON.parse(readFileSync(join(ROD, "avis", "tegninger.json"), "utf8")).sager || {}; } catch (e) { if (e.code !== "ENOENT") throw e; }
  const ud = new Map();
  for (const [id, t] of Object.entries(sager)) {
    if (!t.godkendt && !alle) continue;
    // Mangler en fil, får sagen sit gamle billede i stedet for et tomt felt
    if (!BREDDER.every((w) => existsSync(join(ROD, fil(t.navn, w))))) { console.warn(`Tegning uden filer: ${t.navn} (${id})`); continue; }
    ud.set(id, { ...t, fil: fil(t.navn, 960), stor: fil(t.navn, 1920) });
  }
  return ud;
}

/** Tegningen øverst på sagen */
export function tegningFigur(s, tegninger, rod, esc) {
  const t = tegninger.get(s.id);
  if (!t) return "";
  return `<figure class="tegning">
          <img src="${rod}${esc(t.fil)}" srcset="${rod}${esc(t.fil)} 960w, ${rod}${esc(t.stor)} 1920w" sizes="(max-width:760px) calc(100vw - 40px), 500px" width="1920" height="1080" fetchpriority="high" alt="${esc(t.alt)}">
          <figcaption>${esc(t.tekst)}. Tegning: Sagsvagt</figcaption>
        </figure>`;
}

/** Emnets tegning øverst på en sag med 3 eller mere, der hverken har sin egen tegning eller et kort */
export const emneFigur = (id, navn, rod, esc) => `<figure class="tegning">
          <img src="${rod}${emneTegning(id)}" srcset="${rod}${emneTegning(id)} 960w, ${rod}${emneTegning(id, 1920)} 1920w" sizes="(max-width:760px) calc(100vw - 40px), 500px" width="1920" height="1080" fetchpriority="high" alt="Tegning til emnet ${esc(navn)}">
          <figcaption>Tegning: Sagsvagt</figcaption>
        </figure>`;

if (process.argv[1] === import.meta.filename) {
  const ROD = join(import.meta.dirname, ".."), [hvad, a, b] = process.argv.slice(2);
  if (hvad === "ind" && a && /^[a-z0-9-]+$/.test(b || "")) {
    const { execFileSync } = await import("node:child_process"), { mkdirSync } = await import("node:fs");
    mkdirSync(join(ROD, "assets", "tegninger"), { recursive: true });
    for (const w of BREDDER) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", a, "-vf", `scale=${w}:${(w * 9) / 16}:flags=lanczos`, "-q:v", "4", "-map_metadata", "-1", join(ROD, fil(b, w))]);
    console.log(BREDDER.map((w) => fil(b, w)).join("\n"));
  } else if (hvad === "mangler") {
    const { aktualitet, point, slaaSammen } = await import("./aktualitet.mjs"), har = laesTegninger(ROD, { alle: true });
    const idag = process.env.IDAG || new Date().toISOString().slice(0, 10), mindst = +(a || 3);
    const l = slaaSammen(JSON.parse(readFileSync(join(ROD, "assets", "sager.json"), "utf8")).sager.map((s) => ({ ...s, a: aktualitet(s, idag) }))).sager
      .filter((s) => s.a >= mindst && !har.has(s.id)).sort((x, y) => y.a - x.a || point(y, idag) - point(x, idag) || y.dato.localeCompare(x.dato));
    for (const s of l) console.log(`${s.a}  ${s.dato}  ${s.t}  (${s.id})`);
    console.log(`${l.length} sager med ${mindst} eller mere mangler en tegning`);
  } else { console.error("node avis/tegninger.mjs ind <tegning.png> <navn> | mangler [karakter]"); process.exit(1); }
}
