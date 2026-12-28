// Plankort (1200×800 JPEG) til sager om lokalplaner: et frit grundkort med lokalplanens grænse fra Plandata.dk tegnet ovenpå.
// Billedet er vores eget (se ../../jura-billeder.md): kortdata fra OpenStreetMap (ODbL), plangrænsen er offentlig registerdata.
// Sagen kobles til en plan i Plandata.dk ud fra plannavnets ord i titlen (fx "Tillæg 2 til Lokalplan 517 På Bjerget"
// ↔ "På Bjerget tillæg 2"); et tillæg med et andet nummer kobles ikke. Kortene gemmes i assets/plankort/ og laves kun igen,
// når planen er ændret i Plandata. MAKS (standard 25) nye kort pr. kørsel, så OpenStreetMaps fliseserver kun bruges let.
// PLANKORT_FLISER kan pege på en anden fliseserver ({z}/{x}/{y}, fx egne fliser eller Dataforsyningen), PLANKORT=0 slår det fra.
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { hent, px, xml, C, KORTKILDE, TONE_DEFS, hentFliser, indlaesSkrift, svgTilJpeg } from "./kortbase.mjs";

const W = 1200, H_ = 800;
const WFS = "https://geoserver.plandata.dk/geoserver/wfs";
const MDR = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];

// ---------- kobling sag → plan ----------
const STOP = new Set(["og", "i", "på", "ved", "for", "til", "af", "nr", "lokalplan", "tillæg", "nord", "syd", "øst", "vest", "ii", "iii", "iv", "m", "fl", "mfl"]);
const ord = (t) => (t || "").toLowerCase().replace(/[‐–—-]/g, " ").replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter(Boolean);
const tillaegNr = (t) => { const m = (t || "").toLowerCase().match(/tillæg\s*(?:nr\.?\s*)?(\d+)/); return m ? +m[1] : null; };
// Kommunens egen titel: redaktionens overskrift (avis/redaktion.json) nævner ikke altid planen
const planTitel = (s) => s.kommunensTitel || s.titel || "";
const erPlansag = (s) => /lokalplan/i.test(planTitel(s));

function findPlan(sag, planer) {
  const s = { titel: planTitel(sag) };
  const titelOrd = new Set(ord(s.titel)), tT = tillaegNr(s.titel);
  const forslagIOrd = /forslag|høring|hoering/i.test(s.titel);
  let bedst = null, bedstPoint = 0;
  for (const p of planer) {
    const navnOrd = ord(p.plannavn), kerne = navnOrd.filter((o) => !STOP.has(o) && !/^\d+$/.test(o));
    if (!kerne.length || !kerne.some((o) => o.length >= 4) || !kerne.every((o) => titelOrd.has(o))) continue;
    const pT = tillaegNr(p.plannavn);
    if (tT != null && pT != null && tT !== pT) continue;            // et andet tillæg til samme plan
    if ((tT == null) !== (pT == null)) continue;                     // tillæg mod grundplan (eller omvendt)
    // en ny plan under udarbejdelse må ikke vises med den gamle, vedtagne plans grænse
    if (p.status === "V" && forslagIOrd && !/dispensation|endelig|vedtag/i.test(s.titel) && pT == null) continue;
    let point = navnOrd.filter((o) => titelOrd.has(o)).length * 10 + kerne.join("").length;
    if (pT != null && tT === pT) point += 30;
    if (p.status === "F" && forslagIOrd) point += 8;
    if (p.status === "V" && /endelig|vedtag/i.test(s.titel)) point += 8;
    point += ((p.datoforsl || p.datovedt || 0) / 1e8);               // nyeste plan vinder ved lighed
    if (point > bedstPoint) { bedst = p; bedstPoint = point; }
  }
  return bedst;
}

// Afbryder: svarer Plandata ikke, springes Plandata over i resten af kørslen. Før ventede byggeriet ~37 sek. pr. lag
// og kommune (10/12-2026 brugte E2E-jobbet sine 20 min på det). Sagerne beholder så de kort, de havde ved sidste kørsel.
let plandataNede = null;
const erNetfejl = (e) => e?.name === "TimeoutError" || e?.name === "AbortError" || /fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket|^5\d\d /i.test(e?.message || "");
function noterFejl(e) {
  if (plandataNede || !erNetfejl(e)) return;
  plandataNede = e.message;
  console.warn(`Plankort: Plandata svarer ikke (${e.message}). Plandata springes over i resten af kørslen; sagerne beholder deres gemte kort.`);
}
// Kun til test
export function nulstilPlandata() { plandataNede = null; }

async function planListe(komnr, cache) {
  if (cache.has(komnr)) return cache.get(komnr);
  if (plandataNede) return null;
  const felter = "planid,plannavn,plannr,komnr,status,datoforsl,datovedt,datoslut,doklink,datoopdt,kommunenavn";
  const ud = [];
  for (const lag of ["forslag", "vedtaget"]) {
    const q = new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: `pdk:theme_pdk_lokalplan_${lag}`,
      outputFormat: "application/json", propertyName: felter, CQL_FILTER: `komnr=${komnr}` });
    try { for (const f of (await hent(`${WFS}?${q}`)).features) ud.push(f.properties); }
    catch (e) { console.warn(`Plankort: kunne ikke hente ${lag} for kommune ${komnr}: ${e.message}`); noterFejl(e); if (plandataNede) return null; }
  }
  cache.set(komnr, ud);
  return ud;
}

async function planGeometri(p) {
  if (plandataNede) throw new Error(`Plandata springes over (${plandataNede})`);
  const lag = p.status === "F" ? "forslag" : "vedtaget";
  const q = new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: `pdk:theme_pdk_lokalplan_${lag}`,
    outputFormat: "application/json", srsName: "EPSG:4326", CQL_FILTER: `planid=${p.planid}` });
  let f;
  try { f = (await hent(`${WFS}?${q}`)).features[0]; } catch (e) { noterFejl(e); throw e; }
  if (!f) throw new Error(`ingen geometri for plan ${p.planid}`);
  return f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
}

// ---------- tegning ----------
async function tegn(p, polygoner, maal) {
  const alle = polygoner.flat(2);
  const lons = alle.map((c) => c[0]), lats = alle.map((c) => c[1]);
  const [minLo, maxLo, minLa, maxLa] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  let z = 18, x0, y0, x1, y1;
  for (; z > 10; z--) { [x0, y1] = px(minLo, minLa, z); [x1, y0] = px(maxLo, maxLa, z); if (x1 - x0 <= W * 0.64 && y1 - y0 <= H_ * 0.64) break; }
  const ox = (x0 + x1) / 2 - W / 2, oy = (y0 + y1) / 2 - H_ / 2 + 30;      // lidt ned, så mærkaten øverst ikke dækker planen
  const fliser = await hentFliser(z, ox, oy, W, H_);
  const sti = polygoner.map((poly) => poly.map((ring) => "M" + ring.map(([lo, la]) => { const [x, y] = px(lo, la, z); return `${(x - ox).toFixed(1)} ${(y - oy).toFixed(1)}`; }).join("L") + "Z").join("")).join("");
  const status = p.status === "F" ? "Lokalplanforslag" : "Lokalplan";
  const dato = (v) => { const s = String(v); return `${+s.slice(6, 8)}. ${MDR[+s.slice(4, 6) - 1]} ${s.slice(0, 4)}`; };
  const iDag = +new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const linje1 = p.plannavn, linje2 = `${p.status === "F" && p.datoslut >= iDag ? `Høring til ${dato(p.datoslut)} · ` : p.status === "V" && p.datovedt ? `Vedtaget ${dato(p.datovedt)} · ` : ""}${p.kommunenavn}`;
  const b = Math.max(maal(linje1, 40, 700), maal(linje2, 22, 500)) + 56;
  const kilde = `${KORTKILDE} · Plangrænse: Plandata.dk, ${p.kommunenavn} Kommune · Sagsvagt`, kb = maal(kilde, 15, 500);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H_}" viewBox="0 0 ${W} ${H_}">
  ${TONE_DEFS}
  <rect width="${W}" height="${H_}" fill="${C.kalk}"/>
  <g filter="url(#tone)">${fliser.join("")}</g>
  <path d="${sti}" fill="#28181c" fill-opacity="0.28" fill-rule="evenodd" filter="url(#skygge)"/>
  <path d="${sti}" fill="${C.vin}" fill-opacity="0.30" fill-rule="evenodd" stroke="${C.vin}" stroke-width="5" stroke-linejoin="round"/>
  <rect x="32" y="32" width="${b.toFixed(0)}" height="132" rx="18" fill="${C.nat}" fill-opacity="0.93"/>
  <text x="60" y="66" font-family="Montserrat" font-weight="700" font-size="15" letter-spacing="1.2" fill="${C.rubin}">${xml(status.toUpperCase())}</text>
  <text x="58" y="112" font-family="Montserrat" font-weight="700" font-size="40" fill="${C.kalk}">${xml(linje1)}</text>
  <text x="60" y="146" font-family="Montserrat" font-weight="500" font-size="22" fill="${C.lyng}">${xml(linje2)}</text>
  <rect x="${(W - kb - 28).toFixed(0)}" y="${H_ - 34}" width="${(kb + 28).toFixed(0)}" height="34" fill="${C.kalkLys}" fill-opacity="0.85"/>
  <text x="${(W - kb - 16).toFixed(0)}" y="${H_ - 12}" font-family="Montserrat" font-weight="500" font-size="15" fill="${C.muted}">${xml(kilde)}</text>
</svg>`;
  return svg;
}

// ---------- byg ----------
export async function bygPlankort(sager, h, KOMMUNE) {
  const mappe = join(h.ROD, "assets", "plankort");
  await mkdir(mappe, { recursive: true });
  const indeksSti = join(mappe, "index.json");
  const indeks = existsSync(indeksSti) ? JSON.parse(await readFile(indeksSti, "utf8")) : { planer: {} };
  const tidligere = indeks.sager || {};                              // sag-id → plan-id fra sidste kørsel
  const tilSag = new Map();
  if (process.env.PLANKORT === "0") return tilSag;

  const { maal, fontFiles } = await indlaesSkrift(h.ROD);

  const plansager = sager.filter(erPlansag).sort((a, b) => b.dato.localeCompare(a.dato));
  const lister = new Map();
  const gammeltKort = (s) => {
    const id = tidligere[s.id];
    if (id && indeks.planer[id] && existsSync(join(mappe, `${id}.jpg`))) tilSag.set(s.id, { fil: `assets/plankort/${id}.jpg`, planid: id, ...indeks.planer[id] });
  };
  let nye = 0, fejl = 0;
  const MAKS = +(process.env.MAKS_PLANKORT || 25);
  for (const s of plansager) {
    const komnr = s.kommune && s.kommune !== "København" ? KOMMUNE[s.kommune]?.kode : 101;
    if (!komnr) continue;
    const liste = await planListe(komnr, lister);
    if (!liste) { gammeltKort(s); continue; }                        // Plandata er nede: brug sidste kørsels kort
    const p = findPlan(s, liste);
    if (!p) continue;
    const id = String(p.planid), kendt = indeks.planer[id], fil = `${id}.jpg`;
    const aktuel = kendt && kendt.datoopdt === p.datoopdt && kendt.status === p.status && existsSync(join(mappe, fil));
    if (!aktuel) {
      if (nye >= MAKS) continue;                                     // resten kommer ved næste kørsel
      try {
        const svg = await tegn(p, await planGeometri(p), maal);
        await writeFile(join(mappe, fil), svgTilJpeg(svg, fontFiles));
        await rm(join(mappe, "nat", fil), { force: true });           // natkortet laves igen, næste gang forsiden skal bruge det
        indeks.planer[id] = { plannavn: p.plannavn, status: p.status, datoopdt: p.datoopdt, doklink: p.doklink, kommune: p.kommunenavn };
        nye++;
      } catch (e) { fejl++; console.warn(`Plankort: ${p.plannavn} (${id}) fejlede: ${e.message}`); if (plandataNede) gammeltKort(s); continue; }
    }
    tilSag.set(s.id, { fil: `assets/plankort/${fil}`, planid: id, ...indeks.planer[id] });
  }
  // Koblingen sag → plan gemmes, så sagerne kan beholde deres kort, når Plandata er nede. Sager, der ikke blev slået op
  // i denne kørsel (fordi Plandata var nede), beholder deres gamle kobling.
  indeks.sager = Object.fromEntries([...Object.entries(tidligere).filter(([id]) => plandataNede && !tilSag.has(id)),
    ...[...tilSag].map(([id, k]) => [id, k.planid])].sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(indeksSti, JSON.stringify(indeks, null, 1));
  console.log(`Plankort: ${tilSag.size} sager har kort (${nye} nye, ${fejl} fejl, ${plansager.length} plansager i alt).`);
  return tilSag;
}

// ---------- natkort med omrids (avisforsidens Dagens sag, 6/12-2026) ----------
// Mandagsmailens mørke kort (avis/natkort.mjs) med planens rigtige grænse: et lysende omrids i Kalk og et rødt skær.
// 1600×900 uden tekst; navnet og kilden står i HTML'en ovenpå. Laves kun for de sager, forsiden viser, og kun én gang pr. planudgave.
const NW = 1600, NH = 900;
async function tegnNat(polygoner) {
  const alle = polygoner.flat(2);
  const lons = alle.map((c) => c[0]), lats = alle.map((c) => c[1]);
  const [minLo, maxLo, minLa, maxLa] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  let z = 18, x0, y0, x1, y1;
  for (; z > 10; z--) { [x0, y1] = px(minLo, minLa, z); [x1, y0] = px(maxLo, maxLa, z); if (x1 - x0 <= NW * 0.5 && y1 - y0 <= NH * 0.55) break; }
  const ox = (x0 + x1) / 2 - NW * 0.56, oy = (y0 + y1) / 2 - NH * 0.52;   // lidt til højre og op, så mærkaten nederst til venstre ikke dækker
  const fliser = await hentFliser(z, ox, oy, NW, NH);
  const sti = polygoner.map((poly) => poly.map((ring) => "M" + ring.map(([lo, la]) => { const [x, y] = px(lo, la, z); return `${(x - ox).toFixed(1)} ${(y - oy).toFixed(1)}`; }).join("L") + "Z").join("")).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${NW}" height="${NH}" viewBox="0 0 ${NW} ${NH}"><defs>
  <filter id="nat" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>
    <feFuncR type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.06 0.07 0.09 0.17 0.66"/><feFuncG type="table" tableValues="0.05 0.05 0.05 0.05 0.05 0.055 0.065 0.075 0.095 0.18 0.68"/><feFuncB type="table" tableValues="0.07 0.07 0.07 0.07 0.07 0.08 0.09 0.11 0.14 0.25 0.82"/></feComponentTransfer></filter>
  <radialGradient id="bla" cx="0" cy="0" r="1" fx="0" fy="0" gradientTransform="scale(0.9 1.6)"><stop offset="0" stop-color="#5D6BA8" stop-opacity=".6"/><stop offset=".45" stop-color="#28377A" stop-opacity=".35"/><stop offset="1" stop-color="#0C1430" stop-opacity="0"/></radialGradient>
  <radialGradient id="rod" cx="1" cy="1" r="0.8" fx="1" fy="1" gradientTransform="translate(1 1) scale(0.9 1.7) translate(-1 -1)"><stop offset="0" stop-color="#B04A50" stop-opacity=".7"/><stop offset=".45" stop-color="#8A2430" stop-opacity=".45"/><stop offset="1" stop-color="#3E0E14" stop-opacity="0"/></radialGradient>
  <filter id="gloed" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
</defs><rect width="${NW}" height="${NH}" fill="${C.nat}"/><g filter="url(#nat)">${fliser.join("")}</g>
<rect width="${NW}" height="${NH}" fill="url(#bla)"/><rect width="${NW}" height="${NH}" fill="url(#rod)"/>
<path d="${sti}" fill="none" stroke="${C.rubin}" stroke-width="26" stroke-opacity=".55" filter="url(#gloed)"/>
<path d="${sti}" fill="${C.rubin}" fill-opacity=".30" fill-rule="evenodd" stroke="${C.kalkLys}" stroke-width="3.5" stroke-linejoin="round"/></svg>`;
}

// Stien til sagens natkort (laves, hvis det mangler), eller null, hvis sagen ikke har et plankort, eller tegningen fejler
export async function natPlankort(s, kort, h) {
  const k = kort.get(s?.id);
  if (!k || !k.planid) return null;
  const fil = `assets/plankort/nat/${k.planid}.jpg`, sti = join(h.ROD, fil);
  if (existsSync(sti)) return fil;
  if (process.env.PLANKORT === "0") return null;
  try {
    const { fontFiles } = await indlaesSkrift(h.ROD);
    await mkdir(join(h.ROD, "assets", "plankort", "nat"), { recursive: true });
    await writeFile(sti, svgTilJpeg(await tegnNat(await planGeometri({ planid: k.planid, status: k.status })), fontFiles, 74));
    return fil;
  } catch (e) { console.warn(`Natkort med omrids til ${k.plannavn} fejlede: ${e.message}`); return null; }
}

// Figuren på sagssiden (rod: "../" fra sag/ og min/)
export function plankortFigur(s, kort, rod, esc) {
  const k = kort.get(s.id);
  if (!k?.fil) return "";
  const hvad = k.status === "F" ? "lokalplanforslaget" : "lokalplanen";
  return `<figure class="plankort">
          <a href="${esc(k.doklink || "https://www.plandata.dk/")}" target="_blank" rel="noopener nofollow">
            <img src="${rod}${k.fil}" width="1200" height="800" loading="lazy" alt="Kort over området for ${esc(hvad)} ${esc(k.plannavn)}">
          </a>
          <figcaption>Det røde område er ${hvad} ${esc(k.plannavn)}. Tryk på kortet for at læse planen på Plandata.dk.<br>${esc(KORTKILDE)}. Plangrænse: Plandata.dk, ${esc(k.kommune)} Kommune.</figcaption>
        </figure>`;
}
