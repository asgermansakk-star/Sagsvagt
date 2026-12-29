// Landingssiden lukkede ned på iPhone (Asger 29/12-2026): otte skrå telefoner af otte 3D-lag hver fyldte over 1 GB, og så lukker browseren siden.
// Målt i simulatoren: 2.048 MB flader før, 250 MB efter. Testen holder øje med de to ting, der gjorde det.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../assets/telefon.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("telefonerne på landingssiden er ét lag hver, ikke en stak af 3D-lag", () => {
  assert.doesNotMatch(css, /preserve-3d|translateZ|translate3d|scale3d|will-change/);
  assert.match(css, /\.k>\.lag3\{display:none\}/);
});

test("drejningen ved rul er kun til mus, ikke til telefoner", () => {
  const foer = css.slice(0, css.indexOf("animation:tel-drej"));
  const medie = foer.slice(foer.lastIndexOf("@media"));
  assert.match(medie, /hover:hover/);
  assert.match(medie, /pointer:fine/);
});
