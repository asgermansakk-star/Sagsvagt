// Faste adresser (skoleplanen, Del 1, trin 3, godkendt af Asger 15/12-2026): et link til en sag på sagsvagt.dk må ikke
// give fejl 404, når sagen skifter id eller forsvinder fra kommunens data. Skoler, Sæt Dagsordenens lektioner og
// mandagsmails linker direkte til sag/<id>.html.
//
// Målt 15/12-2026: 89 af 31.564 sagssider fra midten af november var væk en måned efter. De fleste, fordi referatet havde
// kortere tekst end dagsordenen (Ærø, Vordingborg), så sagen ikke længere var "publicerbar"; nogle, fordi kommunen
// nummererede punkterne om eller fjernede punktet. Derfor:
//   1. En sag, der har haft en side, får altid en side igen (tidligereUdgivet i byg.mjs springer længdekravet over).
//   2. Får sagen et nyt id i samme møde (samme kommune, dato og udvalg og samme titel), sender den gamle adresse videre.
//   3. Er sagen helt væk, står der en kort side med sagens titel og linket til kommunen, i stedet for fejl 404.
// Sider fra 2. og 3. bliver ved med at blive skrevet (de genkendes på FLYTTET), og kortet over gamle id'er står i
// assets/adresser.json: { "gammelt id": "nyt id" eller null, når sagen er væk }.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const FLYTTET = "sagsvagt-flyttet";
const esc = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const afkod = (t = "") => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const ren = (t = "") => afkod(t).toLowerCase();

// Navnene (uden .html) på sagssiderne fra sidste kørsel
export async function tidligereSider(mappe) {
  try { return new Set((await readdir(mappe)).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5))); } catch { return new Set(); }
}

// Indholdet af de sider, der ikke kommer igen, læses, før mappen tømmes
export async function gemForsvundne(mappe, tidligere, nye) {
  const ud = new Map();
  for (const navn of tidligere) if (!nye.has(navn)) ud.set(navn, await readFile(join(mappe, `${navn}.html`), "utf8").catch(() => ""));
  return ud;
}

// Titel og kilde fra en gammel sagsside (h1 og linket "hos kommunen" med rel="nofollow")
export function fraSide(html) {
  const titel = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "") || "";
  const kilde = html.match(/<a [^>]*href="(https?:[^"]+)"[^>]*rel="nofollow"/)?.[1] || html.match(/rel="nofollow"[^>]*href="(https?:[^"]+)"/)?.[1] || "";
  const til = html.match(new RegExp(`<meta name="${FLYTTET}" content="([^"]*)"`))?.[1];
  return { titel: ren(titel), visTitel: afkod(titel), kilde: afkod(kilde), til: til === undefined ? undefined : afkod(til) };
}

// Den nye sag til en forsvundet side: samme møde (id uden punktnummeret) og samme titel (kommunens eller avisens)
export function findNy(navn, titel, nyeSager, slug) {
  const moede = navn.replace(/-\d+$/, "");
  if (!titel || moede === navn) return null;
  return nyeSager.find((s) => { const n = slug(s.id); return n !== navn && n.replace(/-\d+$/, "") === moede && [s.titel, s.kommunensTitel].some((t) => t && ren(t) === titel); }) || null;
}

const SITE_URL = (process.env.SITE_URL || "https://sagsvagt.dk/").replace(/\/?$/, "/");

export function flyttetSide({ titel, til, kilde, rod = "../" }) {
  const hvor = til ? `${rod}${til}` : "";
  const kanonisk = til ? SITE_URL + til : ""; // absolut, så Google ikke skal regne den relative sti ud
  return `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="${FLYTTET}" content="${esc(til || "")}">
<meta name="robots" content="noindex">
${hvor ? `<link rel="canonical" href="${esc(kanonisk)}"><meta http-equiv="refresh" content="0; url=${esc(hvor)}">` : ""}
<title>${esc(titel || "Sagen er flyttet")} – Sagsvagt</title>
<style>body{font:18px/1.5 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem}</style></head>
<body><h1>${esc(titel || "Sagen findes ikke længere")}</h1>
${hvor ? `<p>Sagen har fået en ny adresse: <a href="${esc(hvor)}">gå til sagen</a>.</p>`
    : `<p>Kommunen har fjernet sagen fra sin dagsorden, eller den har skiftet nummer. ${kilde ? `<a href="${esc(kilde)}" rel="nofollow">Se mødet hos kommunen</a> eller ` : ""}<a href="${rod}soeg.html">søg efter sagen på Sagsvagt</a>.</p>`}
</body></html>`;
}

// Skriver siderne for forsvundne sager og returnerer kortet { gammelt navn: nyt navn | null }
export async function skrivForsvundne(mappe, forsvundne, nyeSager, { slug, mappeNavn = "sag" }) {
  const kort = {};
  for (const [navn, html] of forsvundne) {
    const gammel = fraSide(html);
    let til;
    if (gammel.til !== undefined) til = gammel.til || null; // allerede en flyttet-side: skriv den igen
    else { const ny = findNy(navn, gammel.titel, nyeSager, slug); til = ny ? `${mappeNavn}/${slug(ny.id)}.html` : null; }
    await writeFile(join(mappe, `${navn}.html`), flyttetSide({ titel: gammel.visTitel, til, kilde: gammel.kilde }));
    kort[navn] = til ? til.replace(/^.*\//, "").replace(/\.html$/, "") : null;
  }
  return kort;
}
