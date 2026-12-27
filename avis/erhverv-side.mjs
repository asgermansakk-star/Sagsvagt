// Skriver appens projekter ind i erhverv.html mellem mærkerne (<!--projekter-->…<!--/projekter-->), så siden viser det samme som appen og kan
// læses uden JavaScript. Kør efter avis/erhverv-projekter.mjs, eller når linkene i avis/apps.json er sat ind: node avis/erhverv-side.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hent, projekt } from "./landing.mjs";

const ROD = join(import.meta.dirname, ".."), json = (f) => JSON.parse(readFileSync(join(ROD, f), "utf8"));
const { projekter } = json("assets/erhverv/projekter.json"), apps = json("avis/apps.json");
// Navnene er appens (Branche.swift). Kun brancher med nok projekter til, at der er noget at vise
const BRANCHER = [["arkitekt", "Tegnestue", "tegnestuer"], ["rådgiver", "Ingeniør", "rådgivende ingeniører"], ["entreprenør", "Entreprenør", "entreprenører"], ["håndværker", "Håndværker", "håndværkere"], ["developer", "Developer", "developere"]];
const m2 = (p) => +(p.m || "").replace(/\D/g, ""), brugt = new Map();
// Tre til hver: de største, helst fra tre slags opgaver, og helst ikke dem, en anden branche allerede har vist
const tre = (id) => { const l = projekter.map((p, n) => ({ p, n })).filter(({ p }) => p.til.includes(id) && p.se && (p.kr || p.m)).sort((a, b) => (brugt.get(a.n) || 0) - (brugt.get(b.n) || 0) || b.p.v - a.p.v || m2(b.p) - m2(a.p)), ud = [];
  for (const x of l) if (ud.length < 3 && !ud.some((y) => y.p.o === x.p.o)) ud.push(x); for (const x of l) if (ud.length < 3 && !ud.includes(x)) ud.push(x);
  ud.forEach((x) => brugt.set(x.n, (brugt.get(x.n) || 0) + 1)); return ud.map((x) => x.n); };
const valgt = BRANCHER[0], vis = Object.fromEntries(BRANCHER.map(([id]) => [id, tre(id)])), antal = (id) => projekter.filter((p) => p.til.includes(id)).length;
const trin = ["Idé", "Forslag", "Høring", "Til vedtagelse", "Vedtaget", "I gang"].map((navn, i) => ({ navn, n: projekter.filter((p) => p.nr === i + 1).length, tidlig: i < 4 })).filter((t) => t.n), flest = Math.max(...trin.map((t) => t.n));
const DELE = {
  hent: hent(apps, "erhverv", "", "Sagsvagt Erhverv"),
  brancher: BRANCHER.map(([id, navn, flere]) => `<button type="button" class="a-pille" aria-pressed="${id === valgt[0]}" data-b="${id}" data-flere="${flere}" data-vis="${vis[id]}">${navn}</button>`).join(""),
  antal: `${antal(valgt[0])} projekter til ${valgt[2]} i København lige nu`,
  projekter: vis[valgt[0]].map((n) => projekt(projekter[n], "")).join(""),
  prikker: projekter.map((p, n) => (p.p ? `<i data-n="${n}"${p.til.includes(valgt[0]) ? "" : ' class="svag"'} style="left:${p.p[0]}%;top:${p.p[1]}%"></i>` : "")).join(""),
  stadier: `<h2 class="a-titel">${trin.filter((t) => t.tidlig).reduce((a, t) => a + t.n, 0)} projekter er ikke besluttet endnu</h2><ul class="stadier">${trin.map((t) => `<li${t.tidlig ? ' class="tidlig"' : ""}>${t.navn}<span style="--n:${Math.round(t.n / flest * 100)}">${t.n}</span></li>`).join("")}<li class="udbud">Udbud<span>Her ser de andre det</span></li></ul>`,
};
let h = readFileSync(join(ROD, "avis", "erhverv-salg.html"), "utf8");
for (const [n, v] of Object.entries(DELE)) { const re = new RegExp(`(<!--${n}-->)[\\s\\S]*?(<!--/${n}-->)`); if (!re.test(h)) throw new Error(`mangler ${n}`); h = h.replace(re, (_, a, b) => a + v + b); }
writeFileSync(join(ROD, "avis", "erhverv-salg.html"), h);
console.log("erhverv.html:", trin.map((t) => `${t.navn} ${t.n}`).join(", "));
