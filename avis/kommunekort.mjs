// Kommunekort: et natkort over hele kommunen med kommunegrænsen, til toppen af mandagsmailen (Asger 30/11: "Kortet må
// selvfølgelig gerne være et kort over den kommune, du er i"). Natkortene (avis/natkort.mjs) viser kun et udsnit af hovedbyen.
// assets/mail/kommunekort/<kommune>.jpg, 1200×440. Grænsen kommer fra OpenStreetMap via Nominatim (højst ét opslag i sekundet),
// fliserne fra OpenStreetMap, tonet i Mødet-farverne. Uden for kommunen er kortet mørkere. Navnet står nederst til venstre og
// kilden nederst til højre. Laver kun de kort, der mangler. Fejl stopper aldrig robotten.
// Kør: node avis/kommunekort.mjs            (kun nogle: node avis/kommunekort.mjs koebenhavn middelfart)
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join } from "node:path";
import { hentFliser, px, svgTilJpeg, indlaesSkrift, vent, xml } from "./kortbase.mjs";

const ROD = join(import.meta.dirname, "..");
const MAPPE = join(ROD, "assets/mail/kommunekort");
const W = 1200, H = 440, LUFT = 46, KVALITET = 70;
const UA = "Sagsvagt/1.0 (+https://sagsvagt.dk; mansa@sagsvagt.dk)";
const findes = (f) => access(f).then(() => true, () => false);

// Kommunegrænsen fra Nominatim. Navnet i OpenStreetMap er fx "Middelfart Kommune", "Københavns Kommune" eller
// "Bornholms Regionskommune", så vi prøver de tre og tager det første af de fem bedste svar, der er en kommune.
async function graense(navn) {
  for (const q of [`${navn} Kommune`, `${navn}s Kommune`, `${navn}s Regionskommune`]) {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=dk&polygon_geojson=1&polygon_threshold=0.0003&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
    await vent(1100); // Nominatim: højst ét opslag i sekundet
    const j = r.ok ? await r.json() : [];
    // Brøndby står i OpenStreetMap som "suburb", så en administrativ grænse med præcis det navn tæller også
    const x = j.find((y) => /Polygon/.test(y.geojson?.type || "") && (y.addresstype === "municipality" || (y.class === "boundary" && y.type === "administrative" && (y.display_name || "").startsWith(q + ","))));
    if (x) return x.geojson.type === "Polygon" ? [x.geojson.coordinates] : x.geojson.coordinates;
  }
  throw new Error(`fandt ikke grænsen for ${navn}`);
}

// Det største zoomniveau, hvor hele kommunen kan være i billedet med luft om sig
function udsnit(polygoner) {
  const pkt = polygoner.flat(2);
  for (let z = 13; z >= 6; z--) {
    const xy = pkt.map(([lon, lat]) => px(lon, lat, z));
    const x0 = Math.min(...xy.map((p) => p[0])), x1 = Math.max(...xy.map((p) => p[0])), y0 = Math.min(...xy.map((p) => p[1])), y1 = Math.max(...xy.map((p) => p[1]));
    if (x1 - x0 <= W - 2 * LUFT && y1 - y0 <= H - 2 * LUFT - 30) return { z, ox: (x0 + x1) / 2 - W / 2, oy: (y0 + y1) / 2 - (H - 30) / 2 };
  }
  throw new Error("kommunen er for stor til kortet");
}

const sti = (polygoner, z, ox, oy) => polygoner.map((poly) => poly.map((ring) => "M" + ring.map(([lon, lat]) => { const [x, y] = px(lon, lat, z); return `${(x - ox).toFixed(1)} ${(y - oy).toFixed(1)}`; }).join("L") + "Z").join("")).join("");

// Fliserne i gråtoner, vendt om, så vejene lyser (som natkortene); Mødets blå og røde lys; mørkere uden for kommunen;
// grænsen i kalk; navn og kilde
const svg = (fliser, d, navn) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
  <filter id="nat" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>
    <feFuncR type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.06 0.07 0.09 0.17 0.66"/><feFuncG type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.065 0.075 0.095 0.18 0.68"/><feFuncB type="table" tableValues="0.07 0.07 0.07 0.07 0.07 0.08 0.09 0.11 0.14 0.25 0.82"/></feComponentTransfer></filter>
  <radialGradient id="bla" cx="0" cy="0" r="1" fx="0" fy="0" gradientTransform="scale(0.9 1.6)"><stop offset="0" stop-color="#5D6BA8" stop-opacity=".55"/><stop offset=".45" stop-color="#28377A" stop-opacity=".3"/><stop offset="1" stop-color="#0C1430" stop-opacity="0"/></radialGradient>
  <radialGradient id="rod" cx="1" cy="1" r="0.8" fx="1" fy="1" gradientTransform="translate(1 1) scale(0.9 1.7) translate(-1 -1)"><stop offset="0" stop-color="#B04A50" stop-opacity=".7"/><stop offset=".45" stop-color="#8A2430" stop-opacity=".45"/><stop offset="1" stop-color="#3E0E14" stop-opacity="0"/></radialGradient>
  <filter id="lys" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="6"/></filter>
</defs><rect width="${W}" height="${H}" fill="#0E0F14"/><g filter="url(#nat)">${fliser.join("")}</g>
<rect width="${W}" height="${H}" fill="url(#bla)"/><rect width="${W}" height="${H}" fill="url(#rod)"/>
<path d="M0 0H${W}V${H}H0Z${d}" fill="#0E0F14" fill-opacity=".62" fill-rule="evenodd"/>
<path d="${d}" fill="none" stroke="#E6DFD3" stroke-opacity=".35" stroke-width="10" filter="url(#lys)"/>
<path d="${d}" fill="none" stroke="#E6DFD3" stroke-width="3" stroke-linejoin="round"/>
<text x="${LUFT}" y="${H - 34}" font-family="Montserrat" font-weight="700" font-size="34" fill="#E6DFD3">${xml(navn)}</text>
<text x="${W - 24}" y="${H - 20}" text-anchor="end" font-family="Montserrat" font-weight="500" font-size="18" fill="#E6DFD3" fill-opacity=".6">Kort og grænse: © OpenStreetMap-bidragydere</text>
</svg>`;

async function main() {
  const aabne = JSON.parse(await readFile(join(ROD, "kommune", "aabne.json"), "utf8"));
  const kun = process.argv.slice(2);
  const { fontFiles } = await indlaesSkrift(ROD);
  await mkdir(MAPPE, { recursive: true });
  let nye = 0, fejl = 0;
  for (const k of aabne) {
    if (kun.length && !kun.includes(k.slug)) continue;
    const fil = join(MAPPE, `${k.slug}.jpg`);
    if (await findes(fil)) continue;
    try {
      const polygoner = await graense(k.navn);
      const { z, ox, oy } = udsnit(polygoner);
      const fliser = await hentFliser(z, ox, oy, W, H);
      await writeFile(fil, svgTilJpeg(svg(fliser, sti(polygoner, z, ox, oy), k.navn), fontFiles, KVALITET));
      nye++;
    } catch (e) { fejl++; console.warn(`Kommunekort til ${k.navn} mislykkedes: ${e.message}`); }
  }
  console.log(`Kommunekort: ${nye} nye, ${fejl} fejl, ${aabne.length} åbne kommuner.`);
}

main().catch((e) => { console.warn("Kommunekort sprunget over:", e.message); });
