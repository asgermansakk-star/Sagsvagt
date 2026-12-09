// Testserveren til performancetesten (lighthouserc.cjs). Før Lighthouse får lov at måle, hentes hver side, der skal
// måles, én gang med alt, den selv henter fra serveren (CSS, skrift, billeder, JSON). Så er filerne læst fra disken,
// og de store tekstfiler er pakket (tests/server.mjs husker dem).
// Hvorfor: 3/12-2026 fejlede performancetesten to gange på kommune/aarhus.html med LCP 5.109 og 5.106 ms i de to
// første målinger og 3.457 og 3.682 ms i den tredje. Lighthouse regner bl.a. LCP ud fra de svartider, den ser, så en
// kold server ved første besøg gør siden langsommere, end den er. ?opvarmning i lighthouserc.cjs varmer kun Chrome og
// maskinen op, ikke filerne bag de andre sider.
// Kør: LH_SIDER='["", "index.html"]' node tests/lighthouse-server.mjs   (lighthouserc.cjs sætter LH_SIDER)
import { klar } from "./server.mjs";

const PORT = Number(process.env.PORT || 4400);
const RODURL = `http://127.0.0.1:${PORT}/`;
const sider = JSON.parse(process.env.LH_SIDER || '[""]');

// Adresser på samme server, som en side eller et stilark henter: src/href, url(...) og fetch("...") i scripts.
// Links til andre sider (<a href>) springes over; kun ressourcer, siden selv henter.
function ressourcer(tekst, base) {
  const ud = new Set();
  const tag = (u) => {
    if (!u || /^(data:|mailto:|tel:|javascript:|#)/.test(u) || u.includes("${")) return;
    let url;
    try { url = new URL(u.replace(/&amp;/g, "&"), base); } catch { return; }
    if (url.origin !== new URL(base).origin || /\.php$/.test(url.pathname)) return;
    url.hash = "";
    ud.add(url.href);
  };
  for (const [, u] of tekst.matchAll(/<(?:link|script|img|source|video|audio)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) tag(u);
  for (const [, u] of tekst.matchAll(/\ssrcset="([^"]+)"/g)) for (const del of u.split(",")) tag(del.trim().split(/\s+/)[0]);
  for (const [, , u] of tekst.matchAll(/url\((["']?)([^"')]+)\1\)/g)) tag(u);
  for (const [, , u] of tekst.matchAll(/fetch\((["'])([^"']+)\1/g)) tag(u);
  return [...ud];
}

async function hent(url) {
  // Samme kodning som Chrome, så det er den pakkede udgave, der huskes
  const svar = await fetch(url, { headers: { "accept-encoding": "br, gzip" } });
  const type = svar.headers.get("content-type") || "";
  const tekst = /text\/(html|css)/.test(type) ? await svar.text() : (await svar.arrayBuffer(), "");
  return tekst;
}

await klar;
const set = new Set(), koe = sider.map((s) => new URL(s, RODURL).href);
const start = Date.now();
while (koe.length) {
  const url = koe.shift();
  if (set.has(url)) continue;
  set.add(url);
  try {
    const tekst = await hent(url);
    for (const r of ressourcer(tekst, url)) if (!set.has(r)) koe.push(r);
  } catch (e) {
    console.warn(`Opvarmning: ${url}: ${e.message}`);
  }
}
// lighthouserc.cjs venter på præcis denne linje (startServerReadyPattern)
console.log(`Testserveren er varm: ${set.size} filer hentet på ${Date.now() - start} ms`);
