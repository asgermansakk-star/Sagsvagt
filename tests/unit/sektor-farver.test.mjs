// Sektorkortenes farver (avis/sektor-farver.json, Asger 21/12-2026): hver sektor sin egen overgang, kontrast mindst 4,5:1
// for teksten også over fotoets lyseste pixel, og ingen ren rød eller grøn (ligner kurs op/ned).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const SF = JSON.parse(readFileSync(new URL("../../avis/sektor-farver.json", import.meta.url)));
const SEK = JSON.parse(readFileSync(new URL("../../avis/bjarvik-sektorer.json", import.meta.url))).sektorer;
const CSS = readFileSync(new URL("../../assets/samlet.css", import.meta.url), "utf8");
const h = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const kon = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));

test("alle 17 sektorer har deres egen farve", () => {
  assert.equal(SEK.length, 17);
  const set = new Set();
  const set2 = new Set();
  for (const s of SEK) { const c = SF.sektorer[s.slug]; assert.ok(c, s.slug); set.add(c.top + c.midte + c.bund); set2.add(c.forloeb.maettet); }
  assert.equal(set.size, 17);
  assert.equal(set2.size, 17);
});

// Sektorkortene (Asger 22/12-2026: "Kombiner A3 og C3" og "sektorerne altid løber ned i sort istedet for at nattilstand er
// sort og lys er hvid"): kortet har sektorens farve, det grå foto er ganget ind i farven, og et slør lader kortet løbe ned
// i sort. Teksten (90 % hvid) skal have mindst 4,5:1 hele vejen ned, både hvor fotoet er helt hvidt (så ses farven rent)
// og hvor det er sort, og pilleknappen nederst skal stå mindst 7:1 mod bunden.
import { kortFarver, kortStil } from "../../avis/sektorkort.mjs";
const SLOER = (() => {
  const m = CSS.match(/\.ak a::before\{[^}]*background:linear-gradient\(180deg,([^}]*)\)\}/);
  assert.ok(m, "intet slør på kortene");
  return m[1].match(/(rgba\([^)]*\)|#[0-9A-F]{6}) \d+%/g).map((x) => {
    const r = x.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\) (\d+)%/);
    return r ? { c: [+r[1], +r[2], +r[3]], a: +r[4], t: r[5] / 100 } : { c: h(x.slice(0, 7)), a: 1, t: parseInt(x.slice(8), 10) / 100 };
  });
})();
// Kortets farve ved højden t (0 øverst, 1 nederst), når fotoet dér har lysstyrken foto (0 sort, 1 hvidt)
const kortVed = (c, t, foto) => {
  let i = 0; while (i < SLOER.length - 2 && t > SLOER[i + 1].t) i++;
  const u = Math.min(1, Math.max(0, (t - SLOER[i].t) / (SLOER[i + 1].t - SLOER[i].t))), a = SLOER[i + 1].a * u + SLOER[i].a * (1 - u);
  return mix(mix(SLOER[i + 1].c, SLOER[i].c, u), h(c.forloeb.maettet).map((v) => v * foto), a);
};
test("kortene har sektorens farve med fotoet ganget ind, løber altid ned i sort, og teksten har mindst 4,5:1 hele vejen ned", () => {
  assert.match(CSS, new RegExp(`\\.ak-foto\\{[^}]*filter:grayscale\\(1\\) contrast\\([\\d.]+\\) brightness\\(${String(SF.foto_lys).replace(".", "\\.")}\\);mix-blend-mode:multiply\\}`));
  assert.match(CSS, /\.ak a\{background-color:var\(--ak-f,#[0-9A-F]{6}\)\}/);
  // Sektorsidens topbillede bruger samme foto, men uden at gange det ind
  assert.match(CSS, /\.s-foto img\{[^}]*mix-blend-mode:normal\}/);
  // Ét slør til begge tilstande: ingen særregel for mørk eller lys
  assert.equal(CSS.match(/\.ak a::before/g).length, 1);
  assert.doesNotMatch(CSS, /--akf/);
  assert.deepEqual(SLOER[SLOER.length - 1], { c: h(SF.forloeb_bund), a: 1, t: 1 });
  assert.ok(L(h(SF.forloeb_bund)) < 0.01, "bunden skal være sort");
  const hvid = [246, 241, 232], pille = h("#EEE8DE");
  for (const [s, c] of Object.entries(SF.sektorer)) {
    assert.ok(c.forloeb?.maettet, `${s} mangler forloeb`);
    for (const foto of [1, 0.5, 0]) {
      for (let t = 0; t <= 1.00001; t += 0.02) { const bg = kortVed(c, t, foto); assert.ok(kon(mix(hvid, bg, 0.9), bg) >= 4.5, `${s} ved ${Math.round(t * 100)} %`); }
      assert.ok(kon(pille, kortVed(c, 1, foto)) >= 7, `${s}: knappen mod den sorte bund`);
      assert.ok(L(kortVed(c, 1, foto)) < 0.012, `${s}: bunden skal være sort, også hvor fotoet er hvidt`);
    }
    const [top, midt, bund] = [0, 0.34, 1].map((t) => L(kortVed(c, t, 1)));
    assert.ok(top < midt && bund < midt && bund < top, `${s}: kortet skal gå fra lidt mørkere over farven ned i sort`);
  }
});

// Ringen om Bjarviks snit (C3): fyldt så langt som tallet ud af 100, i sektorens farve blandet med hvid. Som grafik skal den
// have mindst 3:1 mod kortet, også hvor fotoet er helt hvidt.
test("ringen om tallet er sektorens farve gjort lys, fyldes efter tallet og kan ses mod kortet", () => {
  assert.match(CSS, /\.ak-tal\.snit::before\{[^}]*background:conic-gradient\(var\(--ak-ring,#[0-9A-F]{6}\) calc\(var\(--v,0\)\*1%\),rgba\(246,241,232,\.16\) 0\)/);
  for (const x of SEK) {
    const c = SF.sektorer[x.slug], k = kortFarver(c, SF);
    assert.equal(kortStil(c, SF, x.snit), `--ak-f:${c.forloeb.maettet};--ak-ring:${k.ring};--ak-scene:${k.scene};--v:${x.snit}`);
    assert.doesNotMatch(kortStil(c, SF, null), /--v:/, "uden snit ingen ring");
    assert.ok(x.snit >= 0 && x.snit <= 100, `${x.slug}: snittet skal ligge mellem 0 og 100`);
    for (const t of [0.4, 0.5, 0.62]) assert.ok(kon(h(k.ring), kortVed(c, t, 1)) >= 3, `${x.slug}: ringen mod kortet ved ${t}`);
    // Samme farvetone som kortet: den kanal, der er størst i kortets farve, er også størst i ringen
    const f = h(c.forloeb.maettet), r = h(k.ring);
    assert.equal(r.indexOf(Math.max(...r)), f.indexOf(Math.max(...f)), `${x.slug}: ringen skal have kortets farvetone`);
  }
  assert.throws(() => kortFarver({}, SF), /mangler forloeb/);
});

// Fladen bag sektorerne på forsiden (A: baggrunden følger kortet): næsten sort med en smule af farven fra det kort, der er
// i fokus. Den lyse tekst og noten skal kunne læses på alle 17 flader.
test("fladen bag sektorerne er næsten sort med et skær af kortets farve, og teksten kan læses på dem alle", () => {
  assert.match(CSS, /\.analyser\{[^}]*background:var\(--scene,#0B0C10\);[^}]*transition:background-color/);
  assert.doesNotMatch(CSS, /\.analyser\{[^}]*linear-gradient/);
  assert.match(CSS, /@media \(prefers-reduced-motion:reduce\)\{\.analyser,\.ak-prik i\{transition:none\}\}/);
  const sete = new Set();
  for (const [s, c] of Object.entries(SF.sektorer)) {
    const sc = h(kortFarver(c, SF).scene), f = h(c.forloeb.maettet);
    sete.add(sc.join());
    assert.ok(L(sc) < 0.02, `${s}: fladen skal være næsten sort`);
    assert.ok(L(sc) > L(h(SF.scene_bund)), `${s}: fladen skal have et skær af farven`);
    // Skæret (fladen minus den sorte bund) har kortets farvetone: kortets stærkeste kanal er også skærets, med plads til afrunding
    const skaer = sc.map((v, i) => v - h(SF.scene_bund)[i] * (1 - SF.scene_andel));
    assert.ok(Math.max(...skaer) - skaer[f.indexOf(Math.max(...f))] <= 1, `${s}: skæret skal have kortets farvetone`);
    assert.ok(kon(h("#EEE8DE"), sc) >= 4.5, "overskriften");
    assert.ok(kon(mix(h("#EEE8DE"), sc, 0.85), sc) >= 4.5, "noten");
    assert.ok(kon(mix(h("#EEE8DE"), sc, 0.28), sc) >= 1.5, "prikkerne skal kunne anes");
  }
  assert.ok(sete.size >= 12, "fladen skal skifte fra kort til kort");
});

// Asger 25/12-2026: de røde og blå flader på forsiden er væk (ophæver 22/12-2026, hvor sidens glød og stregen under
// sidehovedet gik fra rød til blå). Bunden er ren, og sidehovedet har ingen farvet streg.
test("forsiden har ingen rød og blå glød og ingen farvet streg under sidehovedet", () => {
  assert.doesNotMatch(CSS, /--(gloed|roed|blaa|streg-midte)\b/);
  assert.match(CSS, /(^|\n)body\{[^}]*background:var\(--bund\);/);
  assert.doesNotMatch(CSS, /\.sh::(before|after)\{[^}]*gradient/);
});

test("ingen sektor er ren rød eller ren grøn", () => {
  for (const [s, c] of Object.entries(SF.sektorer)) for (const x of [c.top, c.midte, c.forloeb.maettet]) {
    const [r, g, b] = h(x);
    assert.ok(!(r > 1.6 * g && r > 1.6 * b), `${s} er rød: ${x}`);
    assert.ok(!(g > 1.6 * r && g > 1.6 * b), `${s} er grøn: ${x}`);
  }
});
