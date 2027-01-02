// Erhverv-siderne efter gennemgangen 22/12-2026 (axe og Playwright i 375 og 1280 px): landmærke, overskrifter i rækkefølge,
// ingen tekst under 12 px, billeder med mål og delebillede. Testen læser kilden, så fejlene ikke kommer tilbage ubemærket;
// trykflader og kontrast kan kun måles i en browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const ROD = new URL("../../", import.meta.url);
const laes = (sti) => readFileSync(new URL(sti, ROD), "utf8");
// Salgssiden ligger i avis/erhverv-salg.html og bliver til erhverv.html, når Erhverv er åben (avis/erhverv-kontakt.mjs)
const SIDER = ["avis/erhverv-salg.html", "erhverv/overblik.html", "erhverv/sager.html", "erhverv/eksempel.html", "erhverv/rapport.html"];
const MED_CSS = ["avis/erhverv-salg.html", "erhverv/overblik.html", "erhverv/sager.html", "assets/erhverv-apple.css"];

test("erhverv: hver side har ét <main>, beskrivelse, canonical og delebillede", () => {
  for (const s of SIDER) {
    const h = laes(s);
    assert.equal((h.match(/<main[\s>]/g) || []).length, 1, s + ": præcis ét <main>");
    assert.match(h, /<meta name="description" content="[^"]{20,}"/, s + ": description");
    assert.match(h, /<link rel="canonical" href="https:\/\/sagsvagt\.dk\/[^"]+"/, s + ": canonical");
    assert.match(h, /<meta property="og:image" content="https:\/\/sagsvagt\.dk\/assets\/erhverv\/og-erhverv-b1\.jpg"/, s + ": og:image");
  }
  const og = statSync(new URL("assets/erhverv/og-erhverv-b1.jpg", ROD));
  assert.ok(og.size > 20000 && og.size < 400000, "delebilledet findes og er under 400 KB");
});

test("erhverv: alle <img> i kilden har width og height", () => {
  for (const s of SIDER) {
    for (const img of laes(s).match(/<img\b[^>]*>/g) || []) {
      assert.match(img, /\swidth="\d+"/, s + ": " + img.slice(0, 90));
      assert.match(img, /\sheight="\d+"/, s + ": " + img.slice(0, 90));
    }
  }
});

test("erhverv: ingen skriftstørrelse under 12 px", () => {
  for (const s of MED_CSS) {
    const t = laes(s);
    const fund = [];
    // font-size: 11px / .7rem, og kortformen font: 700 11px/1.2 var(--sans)
    for (const m of t.matchAll(/font-size\s*:\s*(\.?\d[\d.]*)(px|rem)/g)) fund.push([m[0], +m[1] * (m[2] === "rem" ? 16 : 1)]);
    for (const m of t.matchAll(/font\s*:\s*[^;{}"']*?(\.?\d[\d.]*)(px|rem)\s*(?:\/|\s)/g)) fund.push([m[0], +m[1] * (m[2] === "rem" ? 16 : 1)]);
    const smaa = fund.filter(([, px]) => px < 12).map(([kilde]) => kilde);
    assert.deepEqual(smaa, [], s + ": " + smaa.join(" | "));
  }
});

test("erhverv: overskrifterne springer ikke et niveau i kortets pop op og i sagslisten", () => {
  const o = laes("erhverv/overblik.html");
  assert.doesNotMatch(o, /<h3[^>]*id="moede-h"/, "mødekortets overskrift er h2");
  assert.doesNotMatch(o, /\.pop h3|\.moede h3/, "ingen h3-regler tilbage for pop op og mødekort");
  const s = laes("erhverv/sager.html");
  assert.doesNotMatch(s, /<h3 class="c-titel"|c-sag[^<]*<h3/, "sagsrækkens titel er h2");
});

test("erhverv: felterne på sagslisten er 16 px på telefon, så iPhone ikke zoomer ind", () => {
  const s = laes("erhverv/sager.html");
  assert.match(s, /@media \(pointer:coarse\)\{[^}]*\.felt input,\.filtre select,\.sortering,select\.pl,\.plkort textarea,\.plkort input\{font-size:16px\}/);
});

// Asger 23/12-2026: hjælpeteksterne på Erhverv skal væk, og salgssiden skriver "96 kommuner i arkivet".
test("erhverv: ingen hjælpetekster, der forklarer, hvad man kan trykke på", () => {
  const o = laes("erhverv/overblik.html"), s = laes("erhverv/sager.html");
  assert.doesNotMatch(o, /Tryk på en uge|Tryk på et emne|de sidste 12 uger/);
  assert.doesNotMatch(o, /<div class="kort-h"><div><h2[^>]*>[^<]*<\/h2><p>/, "ingen undertekst under kortenes overskrifter");
  assert.doesNotMatch(s, /Tryk på en linje|"Overblik over "|"Jeres pipeline: "/);
  // Oplysningen om, hvad der gemmes, bliver: den står under tavlen, hvor man redigerer
  assert.match(s, /class="gemmes">Status, note og ansvarlig gemmes /);
});

test("erhverv: kommunetallet på salgssiden er antallet af kommuner med sager, også uden JavaScript", () => {
  const h = laes("avis/erhverv-salg.html"), aabne = JSON.parse(laes("kommune/aabne.json"));
  const m = h.match(/<b class="n-aabne">(\d+)<\/b><span>kommuner i arkivet<\/span>/);
  assert.ok(m, "tallet står i kilden med teksten 'kommuner i arkivet'");
  assert.equal(+m[1], aabne.length, "tallet i kilden er antallet i kommune/aabne.json");
  assert.match(h, /fetch\("kommune\/aabne\.json"\)/, "scriptet henter samme kilde");
  assert.doesNotMatch(h, /læst hver dag|aktive-kommuner\.json/);
});
