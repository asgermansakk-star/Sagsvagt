// Pæne adresser uden .html (Asger 16/12-2026: "ja, byg det", efter prøven i adresseprove/ 10.-12/12).
// Serveren (.htaccess) viser sag/x.html på /sag/x og sender /sag/x.html videre dertil med 301. Siderne i repoet beholder
// .html, så de kan åbnes lokalt og i testene uden Apache. Først i _deploy/, lige før uploaden, skrives links, kanoniske
// adresser og sitemaps om til den pæne form (workflowet: "Pæne adresser i de offentlige filer").
//
// Kør: node avis/rene-adresser.mjs _deploy
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";

const SITE_URL = (process.env.SITE_URL || "https://sagsvagt.dk/").replace(/\/?$/, "/");

// Sider, der beholder .html: forsiden (/ er vagt.html, avisen er /index.html), offline-siden (service workeren gemmer
// den under det navn), fejlsiden og den gamle Københavnside (viderestilles til /index.html i .htaccess). Samme liste
// som i .htaccess.
export const BEHOLD = new Set(["index.html", "start.html", "vagt.html", "offline.html", "404.html", "kommune/koebenhavn.html"]);
const UDENFOR = /^(api|adresseprove)\//;

// Én adresse: den pæne form, eller adressen uændret. fil er sidens sti i forhold til roden (fx "sag/x.html").
// Sider med samme navn som en mappe (kommune/vejle.html og kommune/vejle/) får også den pæne adresse: .htaccess slår
// DirectorySlash fra for dem (prøve 3 i adresseprove/ virkede hos Simply 16/12-2026). Adresser med andet end ASCII
// (æ, ø, å eller %-koder) beholder .html, ligesom i .htaccess.
export function renAdresse(url, fil = "index.html") {
  const m = /^([^?#]*)([?#].*)?$/.exec(url);
  let sti = m[1];
  const rest = m[2] || "";
  if (!sti.endsWith(".html") || /[^\x21-\x7e]|%/.test(sti)) return url;
  let fuld; // stien fra roden
  if (sti.startsWith(SITE_URL)) fuld = sti.slice(SITE_URL.length);
  else if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(sti)) return url; // andre sider og mailto: osv.
  else if (sti.startsWith("/")) fuld = sti.slice(1);
  else fuld = posix.normalize(posix.join(posix.dirname(fil), sti));
  if (fuld.startsWith("../") || BEHOLD.has(fuld) || UDENFOR.test(fuld)) return url;
  if (posix.basename(fuld) === "index.html") {
    // En undermappes forside: udvalg/index.html → udvalg/ (og "index.html" inde i mappen → "./")
    sti = sti.slice(0, -"index.html".length);
    return (sti === "" ? "./" : sti) + rest;
  }
  return sti.slice(0, -".html".length) + rest;
}

const ABS = SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ABS_RE = new RegExp(`${ABS}[^\\s"'<>?#]*\\.html(?=[?#"'<\\s])`, "g");
const ENC = encodeURIComponent(SITE_URL).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ENC_RE = new RegExp(`${ENC}[A-Za-z0-9%._~-]*?\\.html(?=%3F|%23|&|"|'|$)`, "g");

// En HTML-side: href-attributter (alle former), og ellers kun fulde adresser på sitet (kanonisk, og:url, JSON-LD,
// delelinks). Relative adresser i scripts røres ikke; dem sender serveren videre.
export function renHtml(html, fil) {
  return html
    .replace(/(\shref=)(["'])([^"']*)\2/g, (_, a, q, u) => a + q + renAdresse(u, fil) + q)
    .replace(ABS_RE, (u) => renAdresse(u, fil))
    .replace(ENC_RE, (u) => encodeURIComponent(renAdresse(decodeURIComponent(u), fil)));
}

// Sitemaps og llms.txt: kun fulde adresser på sitet
export const renTekst = (t) => t.replace(ABS_RE, (u) => renAdresse(u));

// Stilarkene uden kommentarer og indrykning (22/12-2026): avis.css fylder 27 KB pakket med vores noter og 19 KB uden, og den skal
// hentes, før siden kan tegnes. Noterne bliver i repoet; kun kopien i _deploy/ renses. Tekst i anførselstegn og url() røres ikke.
export const renCss = (css) => css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\))|\/\*[\s\S]*?\*\//g, (_, behold) => behold || "")
  .replace(/^[ \t]+/gm, "").replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n").trimStart();
const ER_CSS = (f) => /^assets\/(?!leaflet\/)[^/]+\.css$/.test(f);

async function filer(rod, dir = "", ud = []) {
  for (const e of await readdir(join(rod, dir), { withFileTypes: true })) {
    const sti = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!UDENFOR.test(`${sti}/`)) await filer(rod, sti, ud); }
    else ud.push(sti);
  }
  return ud;
}

async function main() {
  const rod = process.argv[2];
  if (!rod) throw new Error("Brug: node avis/rene-adresser.mjs <mappe>");
  let set = 0, aendret = 0, sparet = 0;
  for (const f of await filer(rod)) {
    if (ER_CSS(f)) { const foer = await readFile(join(rod, f), "utf8"), efter = renCss(foer); if (efter !== foer) { sparet += foer.length - efter.length; await writeFile(join(rod, f), efter); } continue; }
    const html = f.endsWith(".html"), tekst = /^sitemap[^/]*\.xml$|^llms\.txt$/.test(f);
    if (!html && !tekst) continue;
    const foer = await readFile(join(rod, f), "utf8");
    // Forsidens stilark står direkte i siden (del/vagt-stil-*.html, avis/byg.mjs)
    const efter = html ? renHtml(/^del\/vagt-stil-/.test(f) ? renCss(foer) : foer, f) : renTekst(foer);
    set++;
    if (efter !== foer) { aendret++; await writeFile(join(rod, f), efter); }
  }
  console.log(`Pæne adresser: ${aendret} af ${set} filer skrevet om. Stilark: ${Math.round(sparet / 1024)} KB kommentarer og indrykning fjernet.`);
}

if (process.argv[1] === import.meta.filename) main().catch((e) => { console.error(e.message); process.exit(1); });
