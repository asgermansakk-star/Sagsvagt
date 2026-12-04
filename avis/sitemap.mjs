// Sitemappet (Asger 4/12-2026: "Ja byg det hele", efter et fund om synlighed i søgemaskiner og AI).
// Google og Bing læser højst 50.000 adresser pr. fil, og sitemap.xml havde 42.861 i december 2026. Derfor er sitemap.xml
// nu et indeks, der peger på flere filer: sitemap-sider.xml med alt andet end sagerne og sitemap-sager-1.xml, -2 … med
// højst MAKS sager hver. Adressen sitemap.xml er den samme, så robots.txt og Search Console skal ikke ændres.
import { writeFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";

export const MAKS = 40000; // under grænsen på 50.000, så der er luft til en dags nye sager

const urlset = (site, stier) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${stier.map((u) => `  <url><loc>${site}${u}</loc></url>`).join("\n")}\n</urlset>\n`;

// Deler listerne i filer med højst maks adresser. Returnerer [[filnavn, stier], …]
export function delSitemap({ sider, sager }, maks = MAKS) {
  const filer = [];
  const del = (navn, liste) => {
    if (liste.length <= maks) { if (liste.length) filer.push([`sitemap-${navn}.xml`, liste]); return; }
    for (let i = 0; i < liste.length; i += maks) filer.push([`sitemap-${navn}-${i / maks + 1}.xml`, liste.slice(i, i + maks)]);
  };
  del("sider", sider);
  // Sagerne har altid et nummer, så filnavnene ikke skifter, når der kommer en fil mere
  for (let i = 0; i < sager.length; i += maks) filer.push([`sitemap-sager-${i / maks + 1}.xml`, sager.slice(i, i + maks)]);
  return filer;
}

export function sitemapIndeks(site, filer, dato) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${filer.map(([navn]) => `  <sitemap><loc>${site}${navn}</loc><lastmod>${dato}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`;
}

// Skriver indekset og delfilerne i rod og sletter delfiler fra tidligere kørsler, der ikke bruges mere
export async function skrivSitemap(rod, site, lister, dato) {
  const filer = delSitemap(lister);
  const navne = new Set(filer.map(([n]) => n));
  for (const f of await readdir(rod)) if (/^sitemap-.+\.xml$/.test(f) && !navne.has(f)) await rm(join(rod, f));
  for (const [navn, stier] of filer) await writeFile(join(rod, navn), urlset(site, stier));
  await writeFile(join(rod, "sitemap.xml"), sitemapIndeks(site, filer, dato));
  return filer;
}
