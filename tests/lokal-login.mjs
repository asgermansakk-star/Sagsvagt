// Lokalt login (Asger 6/12-2026): "Mansa@sagsvagt.dk skal altid kunne logge ind, også når den køres lokalt".
// Testserveren kører ikke PHP, så med LOKAL_LOGIN=1 svarer den selv på de få api-kald, der skal til for at være logget ind:
// login.php, mig.php, logud.php, og gemmer profilen i hukommelsen. Kun redaktionens adresse kan logge ind, og adgangskoden
// tjekkes ikke, for der er ingen database lokalt. Er LOKAL_LOGIN ikke sat (som i E2E-testene), sker der intet her.
// Start: npm run lokal   (http://127.0.0.1:4400/min/)
export const LOKAL_EMAIL = "mansa@sagsvagt.dk";
const COOKIE = "sv_lokal";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const PAKKER = { gratis: { navn: "Gratis", pris: 0, kommuner: 1 }, plus: { navn: "Plus", pris: 29, kommuner: 3 }, pro: { navn: "Pro", pris: 99, kommuner: 10, region: true } };
// Regionerne med deres åbne kommuner, som pakker_regioner() i api/_pakker.php
function regioner() {
  const rod = join(import.meta.dirname, ".."), laes = (f) => { try { return JSON.parse(readFileSync(join(rod, f), "utf8")); } catch { return null; } };
  const n = laes("assets/niveauer.json") || {}, aabne = laes("kommune/aabne.json") || [], ud = {};
  for (const r of n.regioner || []) ud[r.slug] = { navn: r.navn, kommuner: [] };
  for (const k of aabne) { const r = n.kommuner?.[k.slug]; if (r && ud[r]) ud[r].kommuner.push(k.slug); }
  return Object.fromEntries(Object.entries(ud).filter(([, r]) => r.kommuner.length));
}
const navnPaa = (slug) => { try { return JSON.parse(readFileSync(join(import.meta.dirname, "..", "kommune/aabne.json"), "utf8")).find((k) => k.slug === slug)?.navn || slug; } catch { return slug; } };
let profil = null, mails = { mandag: true, andre: false }, pakke = "gratis";

const laesKrop = (req) => new Promise((ok) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => { try { ok(JSON.parse(d || "{}")); } catch { ok({}); } }); });
const json = (res, kode, data, cookie) => {
  const krop = Buffer.from(JSON.stringify(data));
  res.writeHead(kode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": krop.length, ...(cookie ? { "Set-Cookie": cookie } : {}) });
  res.end(krop);
};

// Svarer på kaldet og giver true, eller giver false, så serveren selv tager det
export async function lokalLogin(req, res, sti) {
  if (process.env.LOKAL_LOGIN !== "1" || !sti.startsWith("/api/")) return false;
  const inde = new RegExp(`(?:^|;\\s*)${COOKIE}=1(?:;|$)`).test(req.headers.cookie || "");
  const fil = sti.slice(5);
  if (fil === "login.php" && req.method === "POST") {
    const { email } = await laesKrop(req);
    if (String(email || "").trim().toLowerCase() !== LOKAL_EMAIL) { json(res, 401, { fejl: `Lokalt kan kun ${LOKAL_EMAIL} logge ind.` }); return true; }
    json(res, 200, { ok: true }, `${COOKIE}=1; Path=/; HttpOnly; SameSite=Lax`); return true;
  }
  if (fil === "logud.php") { json(res, 200, { ok: true }, `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`); return true; }
  if (fil === "mig.php") {
    if (!inde) { json(res, 401, { fejl: "Ikke logget ind" }); return true; }
    json(res, 200, { email: LOKAL_EMAIL, bekraeftet: true, bekraeft_senest: null, profil, tilmelding: { kommuner: "København", emner: "", rolle: "" },
      mails, admin: true, pakke, fortryd_til: null, pakker: { aaben: true, liste: PAKKER, regioner: regioner() } });
    return true;
  }
  if (!inde) return false;
  if (fil === "adresse.php" && req.method === "POST") { const { svar: [kode, data] } = await adresse(await laesKrop(req)); json(res, kode, data); return true; }
  if (req.method !== "POST") return false;
  // Logget ind: svar som api/*.php på sagsvagt.dk, så knapperne i Min avis virker lokalt
  const data = await laesKrop(req);
  if (fil === "profil.php") { profil = data; json(res, 200, { ok: true }); return true; }
  if (fil === "samtykke.php") { mails = { mandag: !!data.mandag, andre: !!data.andre }; json(res, 200, { mails }); return true; }
  if (fil === "pakke.php") {
    pakke = PAKKER[data.pakke] ? data.pakke : "gratis";
    const slugs = data.region ? regioner()[data.region]?.kommuner || [] : data.kommuner || [];
    json(res, 200, { ok: true, pakke, kommuner: slugs.map(navnPaa).join(", "), fortrudt: false, fortryd_til: null }); return true;
  }
  if (fil === "slet-konto.php") { json(res, 403, { fejl: "Redaktionens konto kan ikke slettes." }); return true; }
  json(res, 200, { ok: true });
  return true;
}

// Adressesøgningen som api/adresse.php: Photon (OpenStreetMap), så forslagene også virker lokalt
async function adresse(d) {
  const q = String(d.q || "").replace(/\s+/g, " ").trim();
  if (q.length < 3 || q.length > 120) return { svar: [400, { fejl: "Skriv vejnavn, husnummer og gerne postnummer." }] };
  try {
    const u = new URL("https://photon.komoot.io/api/");
    for (const [k, v] of Object.entries({ q, limit: "8", bbox: "7.8,54.5,15.3,57.8" })) u.searchParams.set(k, v);
    u.searchParams.append("layer", "house"); u.searchParams.append("layer", "street");
    if (d.naer && Number.isFinite(+d.naer.lat) && Number.isFinite(+d.naer.lon)) { u.searchParams.set("lat", String(+d.naer.lat)); u.searchParams.set("lon", String(+d.naer.lon)); }
    const r = await fetch(u, { headers: { "User-Agent": "Sagsvagt-lokal/1.0" }, signal: AbortSignal.timeout(8000) });
    return { svar: [200, { resultater: photonTilAdresser(await r.json()), kilde: "© OpenStreetMap-bidragydere" }] };
  } catch { return { svar: [502, { fejl: "Adressesøgningen svarer ikke lige nu. Prøv igen om lidt." }] }; }
}
// Samme omregning som i api/adresse.php
export function photonTilAdresser(j) {
  const ud = [], set = new Set();
  for (const f of j?.features || []) {
    const p = f.properties || {}; if (p.countrycode !== "DK") continue;
    const vej = p.street || p.name || ""; if (!vej) continue;
    const nr = p.type === "house" ? p.housenumber || "" : "";
    const by = [p.postcode, p.city].filter(Boolean).join(" ");
    const tekst = `${vej}${nr ? " " + nr : ""}${by ? ", " + by : ""}`.slice(0, 120);
    const noegle = nr ? tekst : `${vej}|${p.city || ""}`;
    if (set.has(noegle)) continue; set.add(noegle);
    const [lon, lat] = f.geometry?.coordinates || [];
    ud.push({ tekst, vej, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, bydel: p.district || null, kommune: null, praecis: !!nr });
  }
  return ud.slice(0, 6);
}
