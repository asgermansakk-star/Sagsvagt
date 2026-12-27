// Det, søgemaskiner og AI skal have rigtigt om Sagsvagt: hvor avisen er åben (Asger 26/12-2026, efter et opslag om Google og ChatGPT).
// llms.txt og den strukturerede data på forsiden (vagt.html) sagde "Danmark", efter at avisen 25/12 blev skrumpet til København.
// Nu skrives stedet ved hver bygning ud fra avis/aabning.json, så teksten retter sig selv, når en kommune åbner igen.
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AABNING, alleAabne } from "./aabning.mjs";

const NAVNE = Object.fromEntries(JSON.parse(readFileSync(join(import.meta.dirname, "kommuner.json"), "utf8")).map((k) => [k.slug, k.navn]));
const navne = (a) => a.aabne.map((s) => { if (!NAVNE[s]) throw new Error(`avis/aabning.json: ukendt kommune ${s}`); return NAVNE[s]; });
const og = (l) => l.join(", ").replace(/, ([^,]*)$/, " og $1");

/** Én sætning om, hvor avisen er åben. Tom, når alle er åbne; er der mange, står antallet */
export function stedtekst(a = AABNING) {
  if (alleAabne(a)) return "";
  const l = navne(a); return `Lige nu er avisen kun åben i ${l.length > 8 ? `${l.length} kommuner` : og(l)}. De andre kommuner åbner igen senere.`;
}
/** areaServed i schema.org: landet eller de åbne kommuner */
export function omraade(a = AABNING) {
  if (alleAabne(a)) return { "@type": "Country", name: "Danmark" };
  const l = navne(a).map((name) => ({ "@type": "AdministrativeArea", name: name === "København" ? "Københavns Kommune" : `${name} Kommune` }));
  return l.length === 1 ? l[0] : l;
}
const BASIS = "Sagsvagt læser de dagsordener og referater, kommunerne selv offentliggør, og gør sagerne lette at finde og forstå. Partineutral.";
/** Organisationen i forsidens strukturerede data */
export function medOmraade(html, a = AABNING) {
  let ramt = 0;
  const ud = html.replace(/(<script type="application\/ld\+json">)(.*?)(<\/script>)/gs, (hel, foer, kode, efter) => {
    const d = JSON.parse(kode), o = (d["@graph"] || [d]).find((x) => x["@id"] === "https://sagsvagt.dk/#organisation" && x.areaServed);
    if (!o) return hel;
    ramt++; o.areaServed = omraade(a); o.description = [BASIS, stedtekst(a)].filter(Boolean).join(" ");
    return foer + JSON.stringify(d).replace(/</g, "\\u003c") + efter;
  });
  if (ramt !== 1) throw new Error(`Organisationen står ${ramt} gange i siden`);
  return ud;
}
/** llms.txt: et afsnit lige efter, hvem der står bag */
export function medDaekning(t, a = AABNING) {
  const uden = t.replace(/^Dækning: .*\n\n/m, ""), sted = stedtekst(a), MAERKE = /^(Sagsvagt drives af .*\n\n)/m;
  if (!MAERKE.test(uden)) throw new Error("llms.txt mangler afsnittet om, hvem der står bag");
  return sted ? uden.replace(MAERKE, (m) => `${m}Dækning: ${sted}\n\n`) : uden;
}
export async function skrivFakta(rod, a = AABNING) {
  for (const [f, lav] of [["llms.txt", medDaekning], ["vagt.html", medOmraade]]) {
    const foer = await readFile(join(rod, f), "utf8"), efter = lav(foer, a); if (efter !== foer) await writeFile(join(rod, f), efter);
  }
}
if (process.argv[1] === import.meta.filename) await skrivFakta(join(import.meta.dirname, ".."));
