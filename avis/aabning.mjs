// Hvilke kommuner avisen er åben i. Asger 24/12-2026: "Jeg vil gerne skrumpe avisen ned igen til kun København. Teste den
// igennem i København. Dernæst kan den spredes igen." Styres ét sted, avis/aabning.json:
//   "aabne": ["koebenhavn", "roskilde"]  → åbn en kommune igen ved at skrive dens navn (slug fra avis/kommuner.json)
//   "aabne": "alle"                      → som før 24/12-2026 (tag også "!kommune/*" ud af de to første bidder i workflowet)
// En lukket kommune hentes ikke, får ingen AI-tekster og står ikke i kommune/aabne.json (som søgningen, tilmeldingen, Min avis,
// mandagsmailen, Erhverv og appen læser). Dens forside er en undskyldning (avis/kommuner.mjs), og .htaccess sender dens sager og
// undersider derhen med 302 (midlertidigt). De gamle sider bygges og ligger stadig på serveren: at slette ~40.000 filer og lægge
// dem op igen tager over 10 timer hver vej.
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const AABNING = JSON.parse(readFileSync(join(import.meta.dirname, "aabning.json"), "utf8"));
export const alleAabne = (a = AABNING) => a.aabne === "alle";
export const erAaben = (slug, a = AABNING) => alleAabne(a) || a.aabne.includes(slug);
const SLUGS = Object.fromEntries(JSON.parse(readFileSync(join(import.meta.dirname, "kommuner.json"), "utf8")).map((k) => [k.navn, k.slug]));
// Sagerne kender kommunens navn; Københavns egne sager (data/kk.json) har intet
export const sagErAaben = (s, a = AABNING) => erAaben(s.kommune ? SLUGS[s.kommune] || s.kommune : "koebenhavn", a);

// Den kommune, læseren har valgt, huskes i browseren (svKommune). Er den lukket, vises den ikke på forsiden og i linket "Gå til din
// kommune", men valget slettes ikke, så det gælder igen, når kommunen åbner. Er alle åbne, er begge tomme og siderne som før.
// aabneHtml: del/aabne.html, som vagt.html tager ind før sine scripts. kunAabne: betingelsen i avisforsidernes script (v er valget).
export const aabneHtml = (a = AABNING) => (alleAabne(a) ? "" : `<script>window.SV_AABNE=${JSON.stringify(a.aabne)}</script>`) + "\n";
export const kunAabne = (a = AABNING) => (alleAabne(a) ? "" : `&&${JSON.stringify(a.aabne)}.includes(v.s)`);

// Reglerne i .htaccess mellem "LUKKET start" og "LUKKET slut". Sagerne hedder <slug>-<dato>-…, Københavns kk-<dato>-…
// JSON-filerne bliver liggende åbne: ingen ser dem som sider.
export function htaccessRegler(a = AABNING) {
  if (alleAabne(a)) return "";
  const sag = a.aabne.map((s) => (s === "koebenhavn" ? "kk" : s)).join("|"), kommune = [...new Set(["koebenhavn", ...a.aabne])].join("|");
  return `  RewriteRule ^sag/(?!(?:${sag})-\\d{4}-)([a-z-]+?)-\\d{4}-\\d\\d-\\d\\d-(?!.*\\.json$) /kommune/$1 [R=302,L]
  RewriteRule ^kommune/(?!(?:${kommune})/)([a-z-]+)/(?!.*\\.json$) /kommune/$1 [R=302,L]
`;
}
const BLOK = /(  # LUKKET start[^\n]*\n)[\s\S]*?(  # LUKKET slut)/;
export function medRegler(htaccess, a = AABNING) {
  if (!BLOK.test(htaccess)) throw new Error("LUKKET start/slut mangler i .htaccess");
  return htaccess.replace(BLOK, (_, start, slut) => start + htaccessRegler(a) + slut);
}
// .htaccess og api/_aabning.json, så serveren følger samme liste
export async function skrivHtaccess(rod) {
  const fil = join(rod, ".htaccess"), foer = await readFile(fil, "utf8"), efter = medRegler(foer);
  if (efter !== foer) await writeFile(fil, efter);
  await writeFile(join(rod, "api", "_aabning.json"), JSON.stringify({ ...AABNING, kommuner: Object.fromEntries(Object.entries(SLUGS).map(([navn, slug]) => [slug, navn])) }) + "\n"); // mandagsmailen, pausemailen og Plus/Pro (kan ikke hentes udefra)
}
