// Kommunesiderne i det nye design (Asger 22/12-2026 fra iPhone: "Hvis man trykker vis, så kan man ikke se mere af siden")
// og knappernes farve ("Den blå skridtfarve ser ud til at være out of place": Safaris standardfarve på knapper).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { FORSIDE_FIL, KDIR } from "../kontakt.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const AABNE = JSON.parse(laes("kommune/aabne.json")), KOMMUNER = JSON.parse(laes("avis/kommuner.json"));
const CSS = laes("assets/samlet.css"), FORSIDE = laes(FORSIDE_FIL);

test("hver kommune med sager har en side i det nye design med kommunens navn og kun dens egne sager", () => {
  const { aabne } = JSON.parse(laes("avis/aabning.json")); if (aabne === "alle") assert.ok(AABNE.length >= 90); else assert.deepEqual(AABNE.map((k) => k.slug).sort(), [...aabne].sort());
  for (const a of AABNE) {
    const sti = `${KDIR}/${a.slug}.html`;
    assert.ok(existsSync(new URL(`../../${sti}`, import.meta.url)), `${sti} mangler`);
    const h = laes(sti);
    assert.match(h, new RegExp(`<h1>${a.navn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</h1>`), a.slug);
    assert.equal((h.match(/<h1/g) || []).length, 1, `${a.slug}: én overskrift`);
    assert.match(h, /href="\.\.\/assets\/samlet\.css/, `${a.slug} bruger ikke det nye stilark`);
    assert.doesNotMatch(h, /avisforside\.css|avis\.css/, `${a.slug} bruger det gamle stilark`);
    const sager = [...h.matchAll(/class="(?:stor-kort|kort)" href="\.\.\/(sag\/[^"]+)"/g)].map((m) => m[1]);
    if (!sager.length) { assert.match(h, /class="tom"/, `${a.slug}: hverken sager eller besked om, at der ingen er`); continue; }
    assert.ok(sager.length <= 24, a.slug);
    assert.equal(new Set(sager).size, sager.length, `${a.slug}: samme sag står to gange`);
    const forstavelse = a.slug === "koebenhavn" ? "sag/kk-" : `sag/${a.slug}-`;
    for (const s of sager) assert.ok(s.startsWith(forstavelse), `${a.slug} viser en sag fra en anden kommune: ${s}`);
    // Billederne peger op af mappen, og de første seks kort er synlige; resten ligger under Læs mere
    assert.doesNotMatch(h, /<img[^>]* src="assets\//, `${a.slug}: et billede peger ikke op af mappen`);
    if (sager.length > 6) assert.match(h, /<button class="vis-flere" type="button" data-flere>Læs mere<\/button>/, a.slug);
  }
});

test("sagerne på tre kommunesider findes som sider", () => {
  for (const slug of ["koebenhavn", "taarnby", "aarhus"].filter((s) => AABNE.some((k) => k.slug === s))) {
    const h = laes(`${KDIR}/${slug}.html`);
    for (const m of h.matchAll(/class="(?:stor-kort|kort)" href="\.\.\/(sag\/[^"]+)"/g)) assert.ok(existsSync(new URL(`../../${m[1]}`, import.meta.url)), `${slug}: ${m[1]} findes ikke`);
  }
});

// Feltet er fra 22/12-2026 ét søgefelt til gade og kommune (assets/gadesoeg.js)
test("en kommune i søgefeltet på forsiden fører til kommunesiden i det nye design, og kommuner uden sager til tilmeldingen", () => {
  assert.match(FORSIDE, new RegExp(`<form class="felt-form"[^>]* data-gadesoeg [^>]*data-kommune-side="${KDIR}/\\{slug\\}\\.html"`));
  assert.match(laes("assets/gadesoeg.js"), /\(\(!v\.ny && form\.dataset\.kommuneSide\) \|\| rod \+ "kommune\/\{slug\}\.html"\)\.replace\("\{slug\}", v\.slug\)/);
  const nyk = JSON.parse(FORSIDE.match(/NYK=(\{[^}]*\})/)[1]);
  assert.deepEqual(Object.keys(nyk).sort(), AABNE.map((a) => a.slug).sort());
  // Kommunerne uden sager er mærket i forslagene, så de ikke fører til en side, der ikke findes
  const uden = JSON.parse(laes("assets/gader.json")).k.filter((k) => k[2] === 0).map((k) => k[0]).sort();
  assert.deepEqual(uden, KOMMUNER.filter((k) => !nyk[k.slug]).map((k) => k.slug).sort());
  for (const slug of uden) assert.ok(existsSync(new URL(`../../kommune/${slug}.html`, import.meta.url)), `${slug} har ingen side at lande på`);
});

test("knapper og felter arver farve og skrift, så ingen knap får browserens blå standardfarve på iPhone", () => {
  const regel = CSS.indexOf("button,input,select,textarea{color:inherit;font:inherit;letter-spacing:inherit}");
  assert.ok(regel > 0, "grundreglen mangler");
  // Grundreglen står før alle regler, der selv styler en knap, så de stadig vinder
  const foerste = CSS.search(/[.#][\w-]+[^{}]*\bbutton\b[^{}]*\{/);
  assert.ok(regel < foerste, "grundreglen skal stå før de enkelte knappers regler");
});
