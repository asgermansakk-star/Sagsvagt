// Resten af appens Din avis på forsiden til loggede ind (Asger 22/12-2026: "Alt"): Fra din bydel, Det blev besluttet som
// citat, Afstemninger med for/imod-bjælke og ét bånd pr. emne. Data ligger i assets/avis-inde.json (avis/samlet.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { FORSIDE_FIL } from "../kontakt.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const findes = (f) => existsSync(new URL(`../../${f}`, import.meta.url));
const INDE = JSON.parse(laes("assets/avis-inde.json")), SAGER = JSON.parse(laes("assets/sager.json"));
const FORSIDE = laes(FORSIDE_FIL), CSS = laes("assets/samlet.css");
const SAG = Object.fromEntries(SAGER.sager.map((s) => [s.url, s]));
const alle = [...INDE.besluttet, ...INDE.afstemninger, ...Object.values(INDE.emner).flatMap((e) => e.s), ...Object.values(INDE.bydele).flatMap((b) => b.s)];

test("afsnittene står under fanens nyheder, er skjult uden login og har én overskrift hver uden forklarende tekst", () => {
  const afsnit = FORSIDE.match(/<section class="inde" data-inde[^>]*hidden>[^]*?<\/section>/)[0];
  assert.deepEqual([...afsnit.matchAll(/<h2 class="inde-h">([^<]+)/g)].map((m) => m[1]), ["Fra din bydel", "Det blev besluttet", "Afstemninger"]);
  assert.doesNotMatch(afsnit, /<p\b|<small\b/);
  assert.ok(FORSIDE.indexOf('id="p-kommunal"') < FORSIDE.indexOf("data-inde ") && FORSIDE.indexOf("data-inde ") < FORSIDE.indexOf("data-pol "));
  // Data hentes først, når man er logget ind: filen står ikke i sidens HTML ud over i scriptets fetch
  assert.equal(FORSIDE.split('fetch("assets/avis-inde.json")').length - 1, 1);
  assert.ok(!FORSIDE.includes(JSON.stringify(INDE.besluttet[0].c)), "citaterne skal ikke ligge i forsidens HTML");
  assert.ok(FORSIDE.length < 260000, "forsiden er blevet for tung");
});

test("hver sag i filen findes, har en side og er ikke et rutinepunkt", () => {
  assert.ok(alle.length > 100);
  for (const o of alle) {
    assert.ok(SAG[o.u], `${o.u} findes ikke i sager.json`);
    assert.ok(findes(o.u), `${o.u} har ingen side`);
    assert.equal(o.t, SAG[o.u].t);
    assert.ok([0, 1, 2].includes(o.s) && o.m && /^\d{1,2}\. [a-z]{3}\.?$/.test(o.d), JSON.stringify(o).slice(0, 120));
  }
});

test("Det blev besluttet: citatet er sagens udfald ord for ord, kort, og ikke en fast vending", () => {
  assert.ok(INDE.besluttet.length >= 6);
  const antal = {};
  for (const s of SAGER.sager) if (s.ud) antal[s.ud.trim()] = (antal[s.ud.trim()] || 0) + 1;
  for (const o of INDE.besluttet) {
    const s = SAG[o.u];
    assert.equal(s.st, "besluttet");
    assert.equal(o.c, s.ud.trim(), "citatet skal stå, som det står i referatet");
    assert.ok(o.c.length >= 24 && o.c.length <= 200 && /\.$/.test(o.c), o.c);
    assert.ok(antal[o.c] <= 2, `fast vending: ${o.c}`);
    assert.doesNotMatch(o.c, /^Indstillingen blev (herefter )?godkendt uden afstemning\.$|…|•/);
  }
});

test("Afstemninger: kun afstemninger om selve sagen, og stemmetallet passer med udfaldet", () => {
  assert.ok(INDE.afstemninger.length >= 6);
  for (const o of INDE.afstemninger) {
    const s = SAG[o.u], ud = s.ud || "";
    assert.deepEqual([o.f, o.i, o.ul], [s.tal.for || 0, s.tal.imod || 0, s.tal.undlod || 0]);
    assert.ok(o.f + o.i + o.ul > 0);
    assert.doesNotMatch(ud, /ÆF ?\d|ændringsforslag|udvalgshenvisning/i, `${o.t}: ${ud}`);
    // Forkastet betyder flest imod, godkendt eller vedtaget flest for: ellers ville bjælken modsige overskriften
    if (/forkastet|ikke vedtaget/.test(ud)) assert.ok(o.i > o.f, `${o.t}: ${ud} (${o.f}-${o.i})`);
    else if (/godkendt|vedtaget|tiltrådt/.test(ud)) assert.ok(o.f > o.i, `${o.t}: ${ud} (${o.f}-${o.i})`);
  }
});

test("emnebånd og bydele: alle emner og lokaludvalg er med, og sagerne hører til", () => {
  assert.deepEqual(Object.keys(INDE.emner).sort(), Object.keys(SAGER.emner).sort());
  for (const [e, d] of Object.entries(INDE.emner)) {
    assert.ok(d.s.length <= 8 && d.n >= d.s.length, e);
    for (const o of d.s) { assert.equal(SAG[o.u].e[0], e); assert.notEqual(SAG[o.u].st, "kommer"); }
    assert.ok(findes(`emne/${e}.html`) && findes(`assets/emner/kort/${e}.webp`), `${e} mangler side eller billede`);
  }
  const lokal = [...new Set(SAGER.sager.map((s) => s.u).filter((u) => /Lokaludvalg$/.test(u)))];
  assert.deepEqual(Object.keys(INDE.bydele).sort(), lokal.sort());
  for (const [u, d] of Object.entries(INDE.bydele)) {
    assert.ok(d.side && findes(d.side), `${u} mangler bydelsside`);
    assert.ok(d.s.length >= 2 && d.s.length <= 6, u);
    for (const o of d.s) { assert.equal(SAG[o.u].u, u); assert.ok(findes(o.b), `${o.b} mangler`); }
    // nyeste først
    assert.deepEqual(d.s.map((o) => SAG[o.u].dato), d.s.map((o) => SAG[o.u].dato).sort().reverse());
  }
});

// Asger 25/12-2026: rød og blå siger ikke noget om en stemme. For er fyldt, imod er åben, som på sagssiderne.
test("for er fyldt og imod er åben i bjælken, og kortene følger sidens flader i begge tilstande", () => {
  assert.match(CSS, /\.bjaelke i\{[^}]*background:var\(--tekst\)/);
  assert.match(CSS, /\.bjaelke \.imod\{background:none;box-shadow:inset 0 0 0 1\.5px var\(--tekst\)\}/);
  assert.match(CSS, /\.inde-kort\{[^}]*background:var\(--flade\)/);
  assert.match(CSS, /\.inde\{display:grid;grid-template-columns:minmax\(0,1fr\)/); // ellers skubber karrusellerne siden bredere på mobil
});
