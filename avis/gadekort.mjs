// København tegnet af sine egne gader (25/12-2026): rene linjer fra OpenStreetMap uden navne, så kortet er skarpt på både nettet og tryk.
// Bruges af landingssiden, Erhvervs side og flyerne. Kortene laves i hånden, når udsnittet skal skiftes; robotten bruger de færdige filer.
// Gaderne hentes med avis/gadekort-hent.sh til en fil uden for repoet (15 MB). Kør: GADER=/sti/kbh.json RESVG=… node avis/gadekort.mjs
// kort({lat,lon,km,W,H}) → { indhold (svg-indhold uden lys), p(lat,lon) }. Kilde på siden: © OpenStreetMap
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const E = process.env.GADER ? JSON.parse(readFileSync(process.env.GADER)).elements : [], M = Math;
const my = (lat) => M.log(M.tan(M.PI / 4 + lat * M.PI / 360)), R = 180 / M.PI;
export function kort({ lat, lon, km, W, H, streg = 1, hav = "#07080E", land = "#14151F", farve = "#8C93C8", kraft = 1 }) {
  const k = W / (km / (111.32 * M.cos(lat / R))) , p = (a, o) => [(o - lon) * k + W / 2, H / 2 - (my(a) - my(lat)) * R * k];
  const f = (x) => x.toFixed(1), inde = (l) => l.some(([x, y]) => x > -40 && x < W + 40 && y > -40 && y < H + 40);
  const tynd = (l) => { const u = [l[0]]; for (let i = 1; i < l.length - 1; i++) { const q = u.at(-1); if (M.hypot(l[i][0] - q[0], l[i][1] - q[1]) > 0.8) u.push(l[i]); } u.push(l.at(-1)); return u; };
  const sti = (l) => "M" + tynd(l).map(([x, y]) => `${f(x)} ${f(y)}`).join("L");
  // Kysten: land ligger til venstre for linjen. Kæderne samles, og de åbne lukkes uden om kortet
  let kyst = E.filter((e) => e.tags.natural === "coastline").map((e) => e.geometry.map((g) => p(g.lat, g.lon))), n = (q) => q.map(f).join();
  for (let igen = true; igen;) { igen = false; const st = new Map(kyst.map((l, i) => [n(l[0]), i]));
    for (let i = 0; i < kyst.length; i++) { const j = st.get(n(kyst[i].at(-1))); if (j != null && j !== i) { kyst[i] = kyst[i].concat(kyst[j].slice(1)); kyst.splice(j, 1); igen = true; break; } } }
  const lukkede = kyst.filter((l) => n(l[0]) === n(l.at(-1))), aabne = kyst.filter((l) => n(l[0]) !== n(l.at(-1)));
  const v = ([x, y]) => (M.atan2(-(y - H / 2), x - W / 2) + 2 * M.PI) % (2 * M.PI), fjern = M.max(W, H) * 6, rund = (a) => [W / 2 + fjern * M.cos(a), H / 2 - fjern * M.sin(a)];
  const landet = []; const rest = new Set(aabne);
  while (rest.size) { let l = [...rest][0], ring = [], foerst = l; do { rest.delete(l); ring.push(...l); const a = v(l.at(-1)); let b = null, bd = 9; for (const q of new Set([...rest, foerst])) { const d = (v(q[0]) - a + 2 * M.PI) % (2 * M.PI); if (d < bd) { bd = d; b = q; } }
    for (let t = 0; t <= 8; t++) ring.push(rund(a + bd * t / 8)); l = b; } while (l !== foerst); landet.push(ring); }
  const flade = (l) => sti(l) + "Z";
  const veje = (typer) => E.filter((e) => typer.includes(e.tags.highway)).map((e) => e.geometry.map((g) => p(g.lat, g.lon))).filter(inde).map(sti).join("");
  const vand = E.filter((e) => e.tags.natural === "water" && e.geometry.length > 3).map((e) => e.geometry.map((g) => p(g.lat, g.lon))).filter(inde).map(flade).join("");
  const s = streg * M.max(0.6, 12 / km), lag = (d, w, o) => `<path d="${d}" fill="none" stroke="${farve}" stroke-width="${f(w * s)}" stroke-opacity="${M.min(1, o * kraft).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const jern = E.filter((e) => e.tags.railway).map((e) => e.geometry.map((g) => p(g.lat, g.lon))).filter(inde).map(sti).join("");
  return { p, indhold: `<rect width="${W}" height="${H}" fill="${hav}"/><path d="${[...landet, ...lukkede].map(flade).join("")}" fill="${land}"/><path d="${vand}" fill="${hav}"/>`
    + lag(jern, .5, .2) + lag(veje(["residential", "living_street", "pedestrian", "unclassified"]), .55, .3) + lag(veje(["tertiary"]), .95, .46) + lag(veje(["secondary", "primary"]), 1.6, .62) + lag(veje(["motorway", "trunk"]), 2, .7) };
}
// Mærkets lys over kortet: rød nederst til venstre, blå øverst til højre
export const lys = (W, H, o = 1) => `<defs><radialGradient id="kr" cx="0" cy="1" r="1"><stop offset="0" stop-color="#A32A3A" stop-opacity="${.62 * o}"/><stop offset="1" stop-color="#8F2733" stop-opacity="0"/></radialGradient><radialGradient id="kb" cx="1" cy="0" r="1.05"><stop offset="0" stop-color="#3650B8" stop-opacity="${.62 * o}"/><stop offset="1" stop-color="#25347A" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#kr)"/><rect width="${W}" height="${H}" fill="url(#kb)"/>`;

// De færdige billeder. Udsnittet står i assets/erhverv/projekter.json og avis/landing.mjs, så prikkerne rammer
export const UDSNIT = {
  erhverv: { lat: 55.6835, lon: 12.565, km: 16.5, W: 1800, H: 1240 },
  naer: { lat: 55.6905, lon: 12.561, km: 3.4, W: 1600, H: 1000 },
};
/** Et steds plads i udsnittet i procent */
export const plads = (u, lat, lon) => { const k = u.W / (u.km / (111.32 * M.cos(u.lat / R))); return [((lon - u.lon) * k + u.W / 2) / u.W * 100, (u.H / 2 - (my(lat) - my(u.lat)) * R * k) / u.H * 100].map((x) => +x.toFixed(2)); };
if (process.argv[1] === import.meta.filename) {
  // Billederne pakkes som WebP i Chromium (Playwright er i forvejen med til testene)
  const { Resvg } = await import("@resvg/resvg-js"), { chromium } = await import("@playwright/test"), ROD = join(import.meta.dirname, ".."), b = await chromium.launch(), side = await b.newPage();
  const gem = async (fil, u, valg, oven = "") => { const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${u.W} ${u.H}" width="${u.W}" height="${u.H}">${kort({ ...u, ...valg }).indhold}${oven}</svg>`;
    const webp = await side.evaluate(async (png) => { const i = new Image(); i.src = png; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }); c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/webp", 0.82).split(",")[1]; }, "data:image/png;base64," + new Resvg(s).render().asPng().toString("base64"));
    writeFileSync(join(ROD, fil), Buffer.from(webp, "base64")); };
  await gem("assets/erhverv/gader-nat.webp", UDSNIT.erhverv, { kraft: 1.5, streg: 1.25 }, lys(UDSNIT.erhverv.W, UDSNIT.erhverv.H));
  await gem("assets/landing/naer-lys.webp", UDSNIT.naer, { hav: "#C6CFD3", land: "#E9E2D6", farve: "#FBF8F2", kraft: 3, streg: 1.5 });
  await gem("assets/landing/naer-moerk.webp", UDSNIT.naer, { hav: "#0B0C11", land: "#1C1D25", farve: "#4A4C5A", kraft: 2, streg: 1.5 });
  await b.close();
}
