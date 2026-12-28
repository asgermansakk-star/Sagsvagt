// Stedkort (800×450 JPEG): et lille kort med en nål (eller gaden som tyk vinrød streg) til sager med et stedsnavn.
// Stednavnene kommer fra avis/steder.mjs (stederFor). Sagen får det første sted, der kan placeres i sagens kommune.
// Geokodning: Danmarks Adresser (DAWA) på Dataforsyningen svarer nu 410 Gone, så vi bruger OpenStreetMap Nominatim
// (max 1 forespørgsel i sekundet, User-Agent, kun Danmark, kun resultater i sagens kommune). Alle svar, også huller,
// gemmes i avis/steder-koordinater.json (nøgle "<kommunekode>|<navn>"), så et sted kun slås op én gang.
// Ét kort pr. sted (ikke pr. sag) i assets/stedkort/<kommunekode>-<slug>.jpg. Kortdata: OpenStreetMap (ODbL).
// MAKS_STEDKORT (standard 30) nye kort og MAKS_GEOKODER (standard 60) nye opslag pr. kørsel. STEDKORT=0 slår det fra.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { UA, px, xml, vent, C, KORTKILDE, TONE_DEFS, hentFliser, indlaesSkrift, svgTilJpeg } from "./kortbase.mjs";

const W = 800, H = 450;
const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const CREDIT = "Kort: © OpenStreetMap-bidragydere · Sagsvagt";

const slugNavn = (n) => n.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sted";
const kodeFor = (s, KOMMUNE) => (!s.kommune || s.kommune === "København") ? 101 : KOMMUNE[s.kommune]?.kode;
const afstandKm = (a, b) => Math.hypot((a[0] - b[0]) * 62, (a[1] - b[1]) * 111);
const afrund = (v) => Math.round(v * 1e5) / 1e5;

// Mindre geometri i cachen: højst n punkter pr. linje/ring
const tynd = (pkt, n) => { if (pkt.length <= n) return pkt; const t = []; for (let i = 0; i < n; i++) t.push(pkt[Math.round(i * (pkt.length - 1) / (n - 1))]); return t; };

// ---------- geokodning ----------
let sidsteOpslag = 0;
async function nominatim(navn, kommuneTekst) {
  const vent_ = 1100 - (Date.now() - sidsteOpslag);
  if (vent_ > 0) await vent(vent_);
  sidsteOpslag = Date.now();
  const q = new URLSearchParams({ q: `${navn}, ${kommuneTekst}`, countrycodes: "dk", format: "jsonv2", polygon_geojson: "1", limit: "10", "accept-language": "da" });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${NOMINATIM}?${q}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) throw new Error(String(r.status));
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { if (i === 2) return null; await vent(3000 * (i + 1)); sidsteOpslag = Date.now(); }
  }
}

// Vælger det bedste resultat i kommunen med samme navn; gader samles af alle stykker nær det første
function vaelg(navn, resultater, kommune) {
  const norm = (t) => (t || "").toLowerCase();
  const ok = resultater.filter((r) => {
    const d = r.display_name || "";
    const iKommune = d.includes(kommune.kommune) || d.includes(`${kommune.navn} Kommune`) || d.includes(`${kommune.navn}s Kommune`);
    return iKommune && norm(r.name) === norm(navn);
  });
  if (!ok.length) return null;
  const foerst = ok[0], punkt = [+foerst.lon, +foerst.lat];
  if (foerst.category === "highway") {
    const stykker = ok.filter((r) => r.category === "highway" && r.geojson?.type === "LineString" && afstandKm([+r.lon, +r.lat], punkt) < 3).map((r) => r.geojson.coordinates);
    if (stykker.length) {
      const alle = stykker.flat(), mid = stykker.flat()[Math.floor(alle.length / 2)];
      return { lat: afrund(mid[1]), lon: afrund(mid[0]), type: "vej", linjer: stykker.map((l) => tynd(l, 60).map(([lo, la]) => [afrund(lo), afrund(la)])) };
    }
  }
  const g = foerst.geojson;
  const ud = { lat: afrund(+foerst.lat), lon: afrund(+foerst.lon), type: foerst.type };
  if (g?.type === "Polygon" && g.coordinates[0]) ud.omrids = tynd(g.coordinates[0], 80).map(([lo, la]) => [afrund(lo), afrund(la)]);
  return ud;
}

// ---------- tegning ----------
// Natstil (Asger 6/12-2026: "Hvis der skal bruges kort, så skal det være væsentlig bedre grafik"): samme mørke kort som
// mandagsmailens natkort og Dagens sag (avis/plankort.mjs, tegnNat): fliserne i gråtoner vendt om, Mødets blå lys oppe til
// venstre og røde nede til højre. Stedet lyser rosa (en glød med ringe, gaden som en lysende streg, området som en flade),
// og navnet står direkte på kortet nederst til venstre over en mørk toning, uden kasse. Kilden står diskret i hjørnet.
const NAT_DEFS = `<defs>
  <filter id="nat" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>
    <feFuncR type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.06 0.07 0.09 0.17 0.66"/><feFuncG type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.065 0.075 0.095 0.18 0.68"/><feFuncB type="table" tableValues="0.07 0.07 0.07 0.07 0.07 0.08 0.09 0.11 0.14 0.25 0.82"/></feComponentTransfer></filter>
  <radialGradient id="bla" cx="0" cy="0" r="1" fx="0" fy="0" gradientTransform="scale(0.9 1.6)"><stop offset="0" stop-color="#5D6BA8" stop-opacity=".55"/><stop offset=".45" stop-color="#28377A" stop-opacity=".32"/><stop offset="1" stop-color="#0C1430" stop-opacity="0"/></radialGradient>
  <radialGradient id="rod" cx="1" cy="1" r="0.8" fx="1" fy="1" gradientTransform="translate(1 1) scale(0.9 1.7) translate(-1 -1)"><stop offset="0" stop-color="#B04A50" stop-opacity=".62"/><stop offset=".45" stop-color="#8A2430" stop-opacity=".4"/><stop offset="1" stop-color="#3E0E14" stop-opacity="0"/></radialGradient>
  <linearGradient id="bund" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#0E0F14" stop-opacity="0"/><stop offset="1" stop-color="#0E0F14" stop-opacity=".78"/></linearGradient>
  <filter id="gloed" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>`;
const ROSA = "#DCA9A5";
function prik(x, y) {
  return `<circle cx="${x}" cy="${y}" r="58" fill="${C.rubin}" fill-opacity=".55" filter="url(#gloed)"/>
  <circle cx="${x}" cy="${y}" r="44" fill="none" stroke="${ROSA}" stroke-opacity=".22" stroke-width="1.5"/>
  <circle cx="${x}" cy="${y}" r="26" fill="${ROSA}" fill-opacity=".14" stroke="${ROSA}" stroke-opacity=".45" stroke-width="1.5"/>
  <circle cx="${x}" cy="${y}" r="9" fill="${C.kalkLys}" stroke="${C.rubin}" stroke-width="4"/>`;
}

async function tegn(k, navn, kommuneNavn, maal) {
  const pkt = [...(k.linjer || []).flat(), ...(k.omrids || [])];
  if (!pkt.length) pkt.push([k.lon, k.lat]);
  const lons = pkt.map((p) => p[0]), lats = pkt.map((p) => p[1]);
  const [minLo, maxLo, minLa, maxLa] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const harFlade = !!(k.linjer || k.omrids);
  let z = 17;
  if (harFlade) for (; z > 12; z--) { const [x0, y1] = px(minLo, minLa, z), [x1, y0] = px(maxLo, maxLa, z); if (x1 - x0 <= W * 0.55 && y1 - y0 <= H * 0.5) break; }
  else z = 16;
  const [cx, cy] = harFlade && k.linjer ? px((minLo + maxLo) / 2, (minLa + maxLa) / 2, z) : px(k.lon, k.lat, z);
  const PX = Math.round(W * 0.62), PY = Math.round(H * 0.42);       // stedet til højre for midten, så navnet nederst til venstre står frit
  const ox = cx - PX, oy = cy - PY;
  const fliser = await hentFliser(z, ox, oy, W, H);
  const til = ([lo, la]) => { const [x, y] = px(lo, la, z); return `${(x - ox).toFixed(1)} ${(y - oy).toFixed(1)}`; };
  let figur = "";
  if (k.linjer) {
    const d = k.linjer.map((l) => "M" + l.map(til).join("L")).join("");
    figur = `<path d="${d}" fill="none" stroke="${C.rubin}" stroke-width="30" stroke-opacity=".6" stroke-linecap="round" stroke-linejoin="round" filter="url(#gloed)"/>
  <path d="${d}" fill="none" stroke="${ROSA}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else {
    if (k.omrids) { const d = "M" + k.omrids.map(til).join("L") + "Z"; figur += `<path d="${d}" fill="none" stroke="${C.rubin}" stroke-width="26" stroke-opacity=".55" filter="url(#gloed)"/>
  <path d="${d}" fill="${C.rubin}" fill-opacity=".3" stroke="${C.kalkLys}" stroke-width="3" stroke-linejoin="round"/>`; }
    const [nx, ny] = px(k.lon, k.lat, z);
    figur += prik(Math.round(nx - ox), Math.round(ny - oy));
  }
  let str = 40;
  const maxB = W * 0.62;
  while (maal(navn, str, 700) > maxB && str > 22) str--;
  const kb = maal(CREDIT, 12, 500);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${NAT_DEFS}
  <rect width="${W}" height="${H}" fill="${C.nat}"/>
  <g filter="url(#nat)">${fliser.join("")}</g>
  <rect width="${W}" height="${H}" fill="url(#bla)"/><rect width="${W}" height="${H}" fill="url(#rod)"/>
  ${figur}
  <rect width="${W}" height="${H}" fill="url(#bund)"/>
  <text x="38" y="${H - 34 - 26 - str * 0.95}" font-family="Montserrat" font-weight="700" font-size="12" letter-spacing="1.6" fill="${ROSA}">STED</text>
  <text x="36" y="${H - 34 - 26}" font-family="Montserrat" font-weight="700" font-size="${str}" letter-spacing="-0.4" fill="${C.kalkLys}">${xml(navn)}</text>
  <text x="38" y="${H - 34}" font-family="Montserrat" font-weight="500" font-size="15" fill="${C.lyng}">${xml(kommuneNavn)}</text>
  <text x="${(W - kb - 22).toFixed(0)}" y="${H - 18}" font-family="Montserrat" font-weight="500" font-size="12" fill="${C.kalk}" fill-opacity=".55">${xml(CREDIT)}</text>
</svg>`;
}

// ---------- byg ----------
// Returnerer Map(sagsId → { fil, sted, lat, lon, kommune }). fil er null, hvis kortet endnu ikke er tegnet (loftet nåede).
export async function bygStedkort(sager, h, KOMMUNE, stederFor) {
  const ud = new Map();
  if (process.env.STEDKORT === "0") return ud;
  const mappe = join(h.ROD, "assets", "stedkort", "nat"); // natstil fra 6/12-2026; de gamle lyse kort i assets/stedkort/ bruges ikke mere
  await mkdir(mappe, { recursive: true });
  const koordSti = join(h.ROD, "avis", "steder-koordinater.json");
  const koord = existsSync(koordSti) ? JSON.parse(await readFile(koordSti, "utf8")) : {};
  const { maal, fontFiles } = await indlaesSkrift(h.ROD);
  const MAKS_K = +(process.env.MAKS_STEDKORT || 30), MAKS_G = +(process.env.MAKS_GEOKODER || 60);
  let nyeKort = 0, nyeOpslag = 0, fejl = 0;
  const sorteret = [...sager].sort((a, b) => (b.dato || "").localeCompare(a.dato || ""));   // nyeste sager først
  const kommuneFor = (s) => (!s.kommune || s.kommune === "København") ? KOMMUNE["København"] : KOMMUNE[s.kommune];

  for (const s of sorteret) {
    const kommune = kommuneFor(s), kode = kodeFor(s, KOMMUNE);
    if (!kommune || !kode) continue;
    let valgt = null;
    for (const navn of stederFor(s) || []) {
      const nøgle = `${kode}|${navn}`;
      if (!(nøgle in koord)) {
        if (nyeOpslag >= MAKS_G) continue;                             // resten kommer ved næste kørsel
        nyeOpslag++;
        const r = await nominatim(navn, kommune.kommune);
        if (r === null) { continue; }                                   // netfejl: gem ikke et hul
        koord[nøgle] = vaelg(navn, r, kommune) || { hul: true };
      }
      if (!koord[nøgle].hul) { valgt = { navn, k: koord[nøgle] }; break; }
    }
    if (!valgt) continue;
    const fil = `${kode}-${slugNavn(valgt.navn)}.jpg`, sti = join(mappe, fil);
    if (!existsSync(sti) && nyeKort < MAKS_K) {
      try {
        await writeFile(sti, svgTilJpeg(await tegn(valgt.k, valgt.navn, kommune.kommune, maal), fontFiles));
        nyeKort++;
      } catch (e) { fejl++; console.warn(`Stedkort: ${valgt.navn} fejlede: ${e.message}`); }
    }
    ud.set(s.id, { fil: existsSync(sti) ? `assets/stedkort/nat/${fil}` : null, sted: valgt.navn, lat: valgt.k.lat, lon: valgt.k.lon, kommune: kommune.navn });
  }
  const sorteretKoord = Object.fromEntries(Object.entries(koord).sort(([a], [b]) => a.localeCompare(b, "da")));
  await writeFile(koordSti, JSON.stringify(sorteretKoord));
  const hul = Object.values(koord).filter((v) => v.hul).length;
  console.log(`Stedkort: ${[...ud.values()].filter((v) => v.fil).length} af ${ud.size} sager med koordinat har kort (${nyeKort} nye, ${nyeOpslag} nye opslag, ${fejl} fejl; ${Object.keys(koord).length} steder i cachen, ${hul} uden fund).`);
  return ud;
}

// Figuren på sagssiden (rod: "../" fra sag/ og min/)
export function stedkortFigur(s, kort, rod, esc) {
  const k = kort.get(s.id);
  if (!k?.fil) return "";
  // Københavns tegnede kort (avis/sagskort.mjs) har også en stor udgave
  if (k.stor) return `<figure class="tegning">
          <img src="${rod}${k.fil}" srcset="${rod}${k.fil} 960w, ${rod}${k.stor} 1600w" sizes="(max-width:760px) calc(100vw - 40px), 500px" width="1600" height="900" fetchpriority="high" alt="Tegnet kort over ${esc(k.sted)}">
          <figcaption>${esc(k.sted)}. Tegning: Sagsvagt. ${esc(KORTKILDE)}</figcaption>
        </figure>`;
  return `<figure class="stedkort">
          <img src="${rod}${k.fil}" width="800" height="450" loading="lazy" alt="Kort over ${esc(k.sted)}">
          <figcaption>${esc(k.sted)} på kortet. ${esc(KORTKILDE)} · Sagsvagt</figcaption>
        </figure>`;
}
