// Afstandene i det samlede Sagsvagt følger 8-punkts gitteret med 4 som halvt trin (Asger 22/12-2026: "Kig efter alle
// uligheder eller hvis noget står for langt eller for tæt på hinanden. Benyt dig af en kendt spacing metode der bruges på
// hjemmesider"). Hver margin, padding og gap i assets/samlet.css skal ligge på skalaen; negative værdier er optiske
// udligninger (logoet, rullelisternes kant) og tæller ikke med.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const CSS = readFileSync(new URL("../../assets/samlet.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const SKALA = new Set([0, 1, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 72, 80, 96]);
const EGENSKAB = /(?<![\w-])((?:margin|padding)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|gap|row-gap|column-gap|scroll-margin-top|scroll-padding-inline)\s*:\s*([^;}]+)/g;

test("alle afstande ligger på 8-punkts gitteret", () => {
  const uden = [];
  let antal = 0;
  for (const [, egenskab, vaerdi] of CSS.matchAll(EGENSKAB)) {
    for (const [, minus, tal] of vaerdi.matchAll(/(-?)(?<![\w.])(\d+(?:\.\d+)?)px/g)) {
      if (minus) continue;
      antal++;
      if (!SKALA.has(Number(tal))) uden.push(`${egenskab}:${vaerdi.trim()}`);
    }
  }
  assert.ok(antal > 150, `kun ${antal} afstande fundet`);
  assert.deepEqual(uden, []);
});

test("afstanden mellem delene øverst og mellem afsnit kommer fra to faste trin", () => {
  assert.match(CSS, /--luft:clamp\(16px,2\.4vw,24px\)/);
  assert.match(CSS, /--afsnit:clamp\(48px,6vw,64px\)/);
  for (const q of ["\\.faner", "\\.baand", "\\.felt", "\\.blok"]) assert.match(CSS, new RegExp(`${q}\\{[^}]*margin:var\\(--luft\\) `), q);
  assert.match(CSS, /\.panel\{margin-top:var\(--luft\)\}/);
  for (const q of ["\\.pol", "\\.veje"]) assert.match(CSS, new RegExp(`${q}\\{margin-top:var\\(--afsnit\\)\\}`), q);
  assert.match(CSS, /\.analyser\{margin:var\(--afsnit\) /);
});
