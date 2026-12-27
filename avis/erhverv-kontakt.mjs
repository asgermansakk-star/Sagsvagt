// Er Sagsvagt Erhverv åben for nye kunder? Asger 26/12-2026: "Skjul til erhverv er klar. Launcher erhverv når alle kommuner er åbne igen."
// Styres ét sted, avis/erhverv-aaben.json: "aaben": true slår alt til igen (salgssiden, links, sitemap, llms.txt, prøver og bookinger).
//   - Salgssiden ligger i avis/erhverv-salg.html (avis/ lægges ikke op). erhverv.html bygges herfra: salgssiden eller den korte besked.
//   - Links i siderne, robotten bygger, går gennem naarAaben(). I de håndskrevne sider står de mellem <!--erhverv--> og <!--/erhverv-->.
//   - Serveren læser api/_erhverv-aaben.json (er_tager_nye() i api/_erhverv.php). Kundernes login og rapport og Redaktionens Erhverv er altid åbne.
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const ERHVERV_AABEN = JSON.parse(readFileSync(join(import.meta.dirname, "erhverv-aaben.json"), "utf8")).aaben === true;
/** Et stykke HTML, der kun skal med, når Erhverv er åben */
export const naarAaben = (html, aaben = ERHVERV_AABEN) => (aaben ? html : "");

/** De håndskrevne sider: lukket ligger stykket i en kommentar, så det kan komme tilbage */
export const medKontakt = (t, aaben = ERHVERV_AABEN) => aaben
  ? t.replace(/<!--erhverv\n([\s\S]*?)\n\/erhverv-->/g, "<!--erhverv-->$1<!--/erhverv-->")
  : t.replace(/<!--erhverv-->([\s\S]*?)<!--\/erhverv-->/g, "<!--erhverv\n$1\n/erhverv-->");
/** llms.txt læses som ren tekst, også kommentarer. Derfor tages linjerne helt ud, når Erhverv er lukket */
const LLMS = { ledetekst: " Sagsvagt Erhverv er en betalt tjeneste til virksomheder i bygge- og energibranchen.", afsnit: `## For virksomheder

- [Sagsvagt Erhverv](https://sagsvagt.dk/erhverv.html): tidlige signaler fra kommunernes dagsordener og referater om lokalplaner, grunde, byggeri, infrastruktur og energi. En rapport hver uge for de kommuner, virksomheden arbejder i, med link til kommunens eget dokument. Kan prøves gratis i 30 dage.

` };
export function llmsTekst(t, aaben = ERHVERV_AABEN) {
  const uden = t.replace(LLMS.ledetekst, "").replace(LLMS.afsnit, "");
  if (!aaben) return uden;
  const med = uden.replace(/^(> .*)$/m, (m) => m + LLMS.ledetekst).replace("## Om Sagsvagt\n", LLMS.afsnit + "## Om Sagsvagt\n");
  if (!med.includes(LLMS.ledetekst) || !med.includes(LLMS.afsnit)) throw new Error("llms.txt mangler stedet til Erhverv");
  return med;
}

/** Den korte besked i appens design (samme farver og skrift som appen; stilen står her, til assets/app.css er på siden) */
export const LUKKET_SIDE = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sagsvagt Erhverv er lukket for nu</title><meta name="robots" content="noindex">
<link rel="canonical" href="https://sagsvagt.dk/erhverv.html">
<meta name="theme-color" content="#F4F0E9" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#0E0F14" media="(prefers-color-scheme:dark)">
<link rel="icon" href="favicon.ico" sizes="48x48"><link rel="icon" href="favicon.svg" type="image/svg+xml">
<style>:root{--bund:#F4F0E9;--blaek:#0E0F14;color-scheme:light dark}@media(prefers-color-scheme:dark){:root{--bund:#0E0F14;--blaek:#EEE8DE}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:var(--bund);color:var(--blaek);font:400 17px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
header,main{width:100%;max-width:1200px;margin-inline:auto;padding-inline:clamp(20px,5vw,40px)}header{padding-block:14px}header a{display:inline-flex;align-items:center;min-height:44px}header img{display:block;height:30px;width:auto}.m{display:none}@media(prefers-color-scheme:dark){.l{display:none!important}.m{display:block!important}}
main{flex:1;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding-bottom:16vh}h1{margin:0 0 28px;max-width:14ch;font:700 clamp(38px,7vw,72px)/1.05 ui-serif,"New York","Iowan Old Style",Georgia,serif;letter-spacing:-.02em;text-wrap:balance}
.knap{display:inline-flex;align-items:center;min-height:52px;padding:0 26px;border-radius:99px;background:var(--blaek);color:var(--bund);font-weight:600;text-decoration:none}:focus-visible{outline:3px solid var(--blaek);outline-offset:3px;border-radius:6px}.knap:focus-visible{border-radius:99px}</style></head>
<body><header><a href="./" aria-label="Sagsvagt"><img class="l" src="assets/sagsvagt-vandret-nat.svg" height="30" alt=""><img class="m" src="assets/sagsvagt-vandret-kalk.svg" height="30" alt=""></a></header>
<main><h1>Erhverv er lukket for nu</h1><a class="knap" href="mailto:mansa@sagsvagt.dk">Skriv til mansa@sagsvagt.dk</a></main></body></html>
`;

const HAANDSKREVNE = ["vagt.html", "min/index.html", "priser.html", "salgsbetingelser.html", "privatliv.html"];
export async function skrivErhverv(rod, aaben = ERHVERV_AABEN) {
  const ret = async (f, lav) => { const foer = await readFile(join(rod, f), "utf8"), efter = lav(foer); if (efter !== foer) await writeFile(join(rod, f), efter); };
  await writeFile(join(rod, "erhverv.html"), aaben ? await readFile(join(rod, "avis", "erhverv-salg.html"), "utf8") : LUKKET_SIDE);
  await writeFile(join(rod, "api", "_erhverv-aaben.json"), JSON.stringify({ aaben }) + "\n");
  for (const f of HAANDSKREVNE) await ret(f, (t) => medKontakt(t, aaben));
  await ret("llms.txt", (t) => llmsTekst(t, aaben));
  console.log(`Erhverv er ${aaben ? "åben" : "lukket"} for nye kunder`);
}
if (process.argv[1] === import.meta.filename) await skrivErhverv(join(import.meta.dirname, ".."));
