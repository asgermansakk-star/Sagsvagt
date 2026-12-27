// Frie billeder til sager, som Asgers egne fotos ikke passer til (Asger 21/12-2026: "søg først online om der er noget du
// kan bruge der er gratis at benytte sig af"). Køres med hånden, aldrig af robotten:
//   node avis/hent-frie-billeder.mjs                 søg billeder til de nye steder på billedlisten (identitet/billedliste.json)
//   node avis/hent-frie-billeder.mjs --godkend <nøgle> [n] ["fotograf"]   gem kandidat n (standard 0) i assets/fotos/fri/ og brug
//        den; fotografens navn skal angives, når Commons ikke har et rent navn (læs det på billedets side)
//   node avis/hent-frie-billeder.mjs --afvis <nøgle>         ingen af kandidaterne kan bruges: sagen beholder kortet
// Kilde: Wikimedia Commons (API'et, ingen skrabning). Kun CC0, public domain, CC BY og CC BY-SA. Billedet skal ligge tæt på
// stedet (geotag) eller nævne stedet i titlen eller kategorierne, og billeder i kategorier med mennesker og biler springes
// over. En kandidat bruges først, når den er set igennem for tydelige ansigter og nummerplader og godkendt (status
// "godkendt"). Svarene gemmes i identitet/billeder-sager.json, også når intet blev fundet, så et sted kun søges én gang
// (SOEG_IGEN=1 søger igen). Robotten (avis/byg.mjs → avis/billedvalg.mjs) læser kun cachen.
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { UA, vent } from "./kortbase.mjs";

const ROD = join(import.meta.dirname, "..");
const CACHE = join(ROD, "identitet", "billeder-sager.json");
const LISTE = join(ROD, "identitet", "billedliste.json");
const API = "https://commons.wikimedia.org/w/api.php";
const KANDIDATER = process.env.KANDIDATER || join(ROD, "..", "frie-kandidater"); // til gennemsyn, uden for repoet
const W = 1200, H = 674;

const LICENS = /^(CC0|Public domain|PD|CC BY(-SA)? \d(\.\d)?( \w+)?)$/i;
const MENNESKER = /\b(people|persons?|men|women|children|portraits?|faces?|crowds?|demonstrat|protest|events?|concerts?|festival|automobiles?|cars?|buses|bus|trucks?|vehicles?|license plates?|motorcycles?|taxis?)\b/i;
const slugFil = (n) => n.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const uden = (t = "") => t.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const norm = (t = "") => t.toLowerCase().replace(/_/g, " ");
const afstandM = (a, b) => Math.hypot((a.lon - b.lon) * 62000, (a.lat - b.lat) * 111000);

let sidst = 0;
async function api(params) {
  const v = 800 - (Date.now() - sidst);
  if (v > 0) await vent(v);
  sidst = Date.now();
  const q = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${API}?${q}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) throw new Error(String(r.status));
      if (!r.ok) return null;
      const d = await r.json();
      if (/busy|ratelimit|maxlag/i.test(d?.error?.code || "")) throw new Error(d.error.code); // Commons' søgning er travl: vent og prøv igen
      return d;
    } catch { await vent(3000 * (i + 1)); }
  }
  return null;
}

const FELTER = { prop: "imageinfo|categories|coordinates", iiprop: "url|extmetadata|size|mime", iiurlwidth: String(W), cllimit: "max", clshow: "!hidden", colimit: "max" };

// Kandidater fra Commons, billigste opslag først: rådhusets kategori eller geotaggede filer omkring stedet; tekstsøgningen
// (CirrusSearch, som tit svarer "too busy") kun, når de ikke gav noget
async function kandidater(x) {
  const sider = new Map();
  let fejl = false;
  const tag = (d) => { if (!d || d.error) fejl = true; for (const p of d?.query?.pages || []) if (!sider.has(p.title)) sider.set(p.title, p); };
  const by = x.kommune;
  const navn = x.soeg === "raadhus" ? `${by} Rådhus` : x.sted;
  const navnRe = new RegExp(norm(navn).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ rådhus$/, "s? ?(r[aå]dhus|city ?hall|town ?hall)"), "i");
  const byRe = new RegExp(norm(by).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const filtrer = () => {
    const ud = [];
    for (const p of sider.values()) {
      const ii = p.imageinfo?.[0], m = ii?.extmetadata || {};
      if (!ii || ii.mime !== "image/jpeg" || ii.width < 1000 || ii.width / ii.height < 1.25 || ii.width / ii.height > 2.4) continue;
      const licens = uden(m.LicenseShortName?.value);
      if (!LICENS.test(licens) || /NC|ND/.test(licens)) continue;
      const kat = (p.categories || []).map((c) => c.title.replace(/^Category:/, ""));
      const tekst = [p.title, ...kat, uden(m.ImageDescription?.value).slice(0, 300)].join(" | ");
      if (MENNESKER.test(kat.join(" | ")) || MENNESKER.test(p.title)) continue;
      const navnFundet = navnRe.test(norm(p.title)) || kat.some((k) => navnRe.test(norm(k)));
      const koord = p.coordinates?.[0], afst = koord && x.lat ? afstandM(x, koord) : null;
      // Billedet skal handle om stedet: navnet i titlen eller kategorierne, og ligge tæt på (eller i den rigtige by)
      if (!navnFundet) continue;
      if (afst != null ? afst > 1500 : !byRe.test(norm(tekst)) && x.soeg !== "raadhus") continue;
      if (x.soeg === "raadhus" && !/r[aå]dhus|town hall|city hall/i.test(tekst)) continue;
      const aar = +(uden(m.DateTimeOriginal?.value).match(/(19|20)\d\d/)?.[0] || 0);
      ud.push({
        titel: p.title, kilde: ii.descriptionurl, thumb: ii.thumburl, bredde: ii.width, hoejde: ii.height,
        fotograf: uden(m.Artist?.value).slice(0, 80) || "ukendt fotograf", licens, licensUrl: m.LicenseUrl?.value || "", aar: aar || null,
        afstand: afst == null ? null : Math.round(afst),
        point: (navnRe.test(norm(p.title)) ? 3 : 1) + (afst != null ? Math.max(0, 2 - afst / 400) : 0) + (aar >= 2015 ? 1 : 0) + Math.min(1, ii.width / 3000),
      });
    }
    return ud.sort((a, b) => b.point - a.point).slice(0, 4);
  };

  if (x.soeg === "raadhus") {
    // Commons har en kategori til mange af rådhusene ("Kolding Rådhus", "Odense City Hall")
    for (const kat of [`${by} Rådhus`, `${by} City Hall`, `${by} Town Hall`]) {
      const d = await api({ action: "query", generator: "categorymembers", gcmtitle: `Category:${kat}`, gcmtype: "file", gcmlimit: "40", ...FELTER });
      tag(d);
      if (d?.query?.pages?.length) break;
    }
  } else if (x.lat) tag(await api({ action: "query", generator: "geosearch", ggscoord: `${x.lat}|${x.lon}`, ggsradius: "400", ggsnamespace: "6", ggslimit: "40", ...FELTER }));
  if (filtrer().length >= 2) return filtrer();
  tag(await api({ action: "query", generator: "search", gsrnamespace: "6", gsrsearch: x.soeg === "raadhus" ? navn : `${navn} ${by}`, gsrlimit: "30", ...FELTER }));
  const ud = filtrer();
  if (!ud.length && fejl) return null; // netfejl: gem ikke "ingen", søg igen næste gang
  return ud;
}

async function hentBillede(url, sti) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await writeFile(sti, Buffer.from(await r.arrayBuffer()));
}

// 1200×674, beskåret om midten (sips findes på macOS; jpeg-js koder igen med kvalitet 74 som de andre fotos)
async function beskaer(fra, til) {
  const tmp = `${til}.tmp.jpg`;
  execFileSync("sips", ["-s", "format", "jpeg", "--resampleWidth", String(W), fra, "--out", tmp], { stdio: "ignore" });
  const h = +execFileSync("sips", ["-g", "pixelHeight", tmp]).toString().match(/pixelHeight: (\d+)/)[1];
  if (h < H) execFileSync("sips", ["--resampleHeight", String(H), tmp], { stdio: "ignore" });
  execFileSync("sips", ["-c", String(H), String(W), tmp], { stdio: "ignore" });
  const jpeg = (await import("jpeg-js")).default;
  const b = jpeg.decode(await readFile(tmp), { useTArray: true });
  await writeFile(til, jpeg.encode(b, 74).data);
  await rm(tmp, { force: true });
}

async function main() {
  const cache = existsSync(CACHE) ? JSON.parse(await readFile(CACHE, "utf8")) : {};
  cache._om ||= "Frie billeder (Wikimedia Commons) til sager, som Asgers egne fotos ikke passer til. Laves af avis/hent-frie-billeder.mjs. status: kandidat (ikke set igennem endnu), godkendt (set igennem: ingen tydelige ansigter eller nummerplader; bruges), afvist eller ingen (sagen beholder kortet).";
  cache.steder ||= {};
  const [, , cmd, noegle, n] = process.argv;
  const gem = async () => {
    cache.steder = Object.fromEntries(Object.entries(cache.steder).sort(([a], [b]) => a.localeCompare(b, "da")));
    await writeFile(CACHE, JSON.stringify(cache, null, 1) + "\n");
  };

  if (cmd === "--godkend" || cmd === "--afvis") {
    const x = cache.steder[noegle];
    if (!x) throw new Error(`Ukendt nøgle: ${noegle}`);
    if (cmd === "--afvis") { x.status = "afvist"; delete x.fil; await gem(); return console.log(`Afvist: ${noegle}`); }
    const k = x.kandidater?.[+(n || 0)];
    if (!k) throw new Error(`Ingen kandidat ${n || 0} til ${noegle}`);
    const fotograf = process.argv[5] || k.fotograf;
    if (!fotograf || /ukendt|unknown|this file|credited|[<>]/i.test(fotograf) || fotograf.length > 60)
      throw new Error(`Fotografen er ikke et rent navn ("${fotograf}"). Læs navnet på ${k.kilde} og giv det med: --godkend "${noegle}" ${+(n || 0)} "Navn"`);
    await mkdir(join(ROD, "assets", "fotos", "fri"), { recursive: true });
    const fil = `assets/fotos/fri/${slugFil(noegle.replace("|", "-"))}.jpg`, raa = join(KANDIDATER, `${slugFil(noegle)}-${+(n || 0)}.jpg`);
    await mkdir(KANDIDATER, { recursive: true });
    await hentBillede(k.thumb, raa); // altid frisk, så billedet passer til kandidatens kreditering
    await beskaer(raa, join(ROD, fil));
    Object.assign(x, { status: "godkendt", fil, titel: k.titel, kilde: k.kilde, fotograf, licens: k.licens, licensUrl: k.licensUrl, beskaaret: true, godkendt: new Date().toISOString().slice(0, 10) });
    await gem();
    return console.log(`Godkendt: ${noegle} → ${fil}`);
  }

  const liste = JSON.parse(await readFile(LISTE, "utf8"));
  await mkdir(KANDIDATER, { recursive: true });
  let nye = 0, fundet = 0;
  for (const x of liste) {
    const gl = cache.steder[x.noegle];
    if (gl && !process.env.SOEG_IGEN) continue;
    if (gl?.status === "godkendt") continue;
    const k = await kandidater(x);
    nye++;
    if (!k) { console.warn(`Netfejl: ${x.noegle}`); continue; }
    if (k.length) fundet++;
    cache.steder[x.noegle] = { sted: x.sted, kommune: x.kommune, soegt: new Date().toISOString().slice(0, 10), status: k.length ? "kandidat" : "ingen", kandidater: k };
    for (const [i, c] of k.entries()) {
      const sti = join(KANDIDATER, `${slugFil(x.noegle)}-${i}.jpg`);
      if (!existsSync(sti)) try { await hentBillede(c.thumb, sti); } catch (e) { console.warn(e.message); }
    }
    if (nye % 20 === 0) { await gem(); console.log(`${nye} søgt, ${fundet} med kandidater`); }
  }
  await gem();
  console.log(`Frie billeder: ${nye} steder søgt, ${fundet} med kandidater (til gennemsyn i ${KANDIDATER})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
