// Bygger app-ikonet og favicon i udgaven "Mødet" (Asger 8/12-2026): mærket i Kalk midt på en diagonal overgang
// fra rød nederst til venstre til blå øverst til højre, blandet i oklab med lidt ekstra farve i midten, så den ikke bliver grå.
//
// Alt bygges fra én SVG: overgangen regnes om til faste farvestop, så den ser ens ud i alle browsere og i PNG.
// Mærket centreres efter sine synlige pixels (ikke efter kurvernes kontrolpunkter), så der er lige meget luft på alle sider.
// Skriver til web/ og kopierer ikonerne til roden af site/ (to mapper op), som byg_ikon_nat.py gjorde.
//
// Kør fra site/:  node identitet/logo/byg_ikon_moedet.mjs   (kræver Playwright, som testene bruger)
import { chromium } from "playwright";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HER = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(HER, "web");
const SITE = path.resolve(HER, "..", "..");

const KALK = "#E6DFD3";
const ROED = "#D2323C", BLAA = "#3448B0";
const MIDTE = { l: 0.50, c: 0.125, h: 315 }; // oklch; samme tone som en ren oklab-blanding, men med mere farve
const STOP = [[0.20, ROED], [0.50, MIDTE], [0.80, BLAA]];

// ---- farveregning: sRGB <-> oklab (Björn Ottosson) ----
const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const gam = (u) => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);
function hexTilLab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labTilHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return "#" + rgb.map((u) => Math.round(Math.min(1, Math.max(0, gam(u))) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
const tilLab = (f) => (typeof f === "string" ? hexTilLab(f) : [f.l, f.c * Math.cos((f.h * Math.PI) / 180), f.c * Math.sin((f.h * Math.PI) / 180)]);
const stopLab = STOP.map(([t, f]) => [t, tilLab(f)]);
function farveVed(t) {
  if (t <= stopLab[0][0]) return labTilHex(stopLab[0][1]);
  for (let i = 1; i < stopLab.length; i++) {
    const [t0, a] = stopLab[i - 1], [t1, b] = stopLab[i];
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return labTilHex(a.map((v, j) => v + (b[j] - v) * k)); }
  }
  return labTilHex(stopLab.at(-1)[1]);
}
// 45 grader på et kvadrat går fra hjørne til hjørne: nederst til venstre (rød) til øverst til højre (blå)
const overgang = (id) => `<linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0">${
  Array.from({ length: 21 }, (_, i) => i / 20).map((t) => `<stop offset="${t.toFixed(2)}" stop-color="${farveVed(t)}"/>`).join("")}</linearGradient>`;

// ---- mærket ----
const sym = readFileSync(path.join(HER, "svg", "sagsvagt-symbol-kalk.svg"), "utf8");
const [IW, IH] = sym.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
const KROP = sym.match(/<\/title>([\s\S]*)<\/svg>/)[1];
const T = 6; // en streg i samme farve gør mærket lidt federe, så spidserne ikke bliver hårtynde i små størrelser
const fedKrop = (streg) => KROP.replace(/fill="#E6DFD3"/g, `fill="${KALK}"${streg ? ` stroke="${KALK}" stroke-width="${T}" stroke-linejoin="round"` : ""}`);

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });

// Mærkets synlige ramme i viewBox-enheder: tegn det stort (lyst på sort) og find de lyse pixels
async function synligRamme(streg) {
  const K = 4; // 4 px pr. enhed
  await p.setViewportSize({ width: Math.ceil(IW * K) + 80, height: Math.ceil(IH * K) + 80 });
  await p.setContent(`<style>*{margin:0}body{background:#000}</style><svg width="${IW * K + 80}" height="${IH * K + 80}" viewBox="-10 -10 ${IW + 20} ${IH + 20}" overflow="visible">${fedKrop(streg)}</svg>`);
  const png = await p.screenshot();
  const r = await p.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d"); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, i.width, i.height).data; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = 0; y < i.height; y++) for (let x = 0; x < i.width; x++) if (d[(y * i.width + x) * 4] > 100) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { x0, x1: x1 + 1, y0, y1: y1 + 1, w: i.width, h: i.height };
  }, "data:image/png;base64," + png.toString("base64"));
  const k = (IW + 20) / r.w; // enheder pr. pixel
  return { x: -10 + r.x0 * k, y: -10 + r.y0 * k, w: (r.x1 - r.x0) * k, h: (r.y1 - r.y0) * k };
}
const R = await synligRamme(true);

// Én flise: S = sidelængde, fyld = mærkets højde som andel af siden, rx = hjørneradius (0 = platformen runder)
function flise(S, fyld, { rx = 0, skygge = true, id = "m" } = {}) {
  const k = (fyld * S) / R.h;
  const tx = (S - R.w * k) / 2 - R.x * k, ty = (S - R.h * k) / 2 - R.y * k;
  const filter = skygge ? `<filter id="${id}s" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${(S * 0.0137).toFixed(2)}" stdDeviation="${(S * 0.0146).toFixed(2)}" flood-color="#0E0F14" flood-opacity=".25"/></filter>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img"><title>Sagsvagt</title>` +
    `<defs>${overgang(id + "g")}${filter}</defs><rect width="${S}" height="${S}"${rx ? ` rx="${rx}"` : ""} fill="url(#${id}g)"/>` +
    `<g${skygge ? ` filter="url(#${id}s)"` : ""}><g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(5)})">${fedKrop(true)}</g></g></svg>\n`;
}

async function png(svg, z, fil) {
  await p.setViewportSize({ width: z, height: z });
  await p.setContent(`<style>*{margin:0}html,body{background:transparent}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${z}" height="${z}" style="display:block">`);
  await p.waitForFunction(() => document.images[0].complete);
  const buf = await p.screenshot({ omitBackground: true });
  if (fil) writeFileSync(path.join(WEB, fil), buf);
  return buf;
}

// favicon.ico med PNG-billeder indeni (16, 32, 48)
function ico(billeder) {
  const hoved = Buffer.alloc(6 + 16 * billeder.length); hoved.writeUInt16LE(0, 0); hoved.writeUInt16LE(1, 2); hoved.writeUInt16LE(billeder.length, 4);
  let ofs = hoved.length;
  billeder.forEach(([z, buf], i) => { const o = 6 + 16 * i; hoved[o] = z; hoved[o + 1] = z; hoved.writeUInt16LE(1, o + 4); hoved.writeUInt16LE(32, o + 6); hoved.writeUInt32LE(buf.length, o + 8); hoved.writeUInt32LE(ofs, o + 12); ofs += buf.length; });
  return Buffer.concat([hoved, ...billeder.map(([, buf]) => buf)]);
}

const ikon = flise(1024, 0.684);                                     // fuld flade; platformen runder (højde 700 af 1024 som prøven)
const maskable = flise(1024, 0.56, { id: "k" });                     // mærket inden for den sikre cirkel (80 %)
const fav = flise(256, 0.80, { rx: 56, skygge: false, id: "f" });    // afrundet flise, større mærke og ingen skygge i fanen
writeFileSync(path.join(WEB, "sagsvagt-app-icon.svg"), ikon);
writeFileSync(path.join(WEB, "favicon.svg"), fav);
for (const [z, src, navn] of [[180, ikon, "apple-touch-icon"], [192, ikon, "icon-192"], [512, ikon, "icon-512"], [512, maskable, "maskable-512"]]) await png(src, z, navn + ".png");
const smaa = [];
for (const z of [16, 32, 48]) smaa.push([z, await png(fav, z, `favicon-${z}.png`)]);
writeFileSync(path.join(WEB, "favicon.ico"), ico(smaa));
await b.close();

for (const f of ["favicon.svg", "favicon.ico", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "maskable-512.png"]) copyFileSync(path.join(WEB, f), path.join(SITE, f));
console.log("Mødet-ikonet er bygget i web/ og kopieret til site/. Synlig ramme:", Object.fromEntries(Object.entries(R).map(([k, v]) => [k, +v.toFixed(2)])));
