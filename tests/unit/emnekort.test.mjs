// Emnekortene i Min avis' velkomst (20/12-2026): hvert emne med en tegning har et lille kortbillede i assets/emner/tegning/,
// så velkomsten ikke henter de store tegninger. En ny tegning skal have et nyt filnavn, for browserne gemmer billeder i et år.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const rod = join(import.meta.dirname, "..", "..");
const html = readFileSync(join(rod, "min/index.html"), "utf8");

test("hvert emne med en tegning har et kortbillede, og ingen er for tungt", () => {
  const ider = [...html.match(/const EMNEBILLEDER = new Set\(\[([^\]]+)\]\)/)[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  assert.ok(ider.length >= 12);
  // En rettet tegning har et nyt filnavn, og det skal være det samme i velkomsten og i avisen (avis/samlet.mjs)
  const rettet = Object.fromEntries([...html.match(/const EMNETEGNING = \{([^}]*)\}/)[1].matchAll(/(\w+): "([\w-]+)"/g)].map((m) => [m[1], m[2]]));
  const samlet = readFileSync(join(rod, "avis/samlet.mjs"), "utf8");
  for (const [id, navn] of Object.entries(rettet)) assert.ok(samlet.includes(`e==="${id}"?"${navn}"`), `${id} mangler i avis/samlet.mjs`);
  for (const id of [...ider, "generel"]) {
    const fil = join(rod, id === "generel" ? "assets/emner/kort/generel.webp" : `assets/emner/tegning/${rettet[id] || id}-640.webp`), b = readFileSync(fil);
    assert.equal(b.toString("ascii", 0, 4), "RIFF", `${id}.webp er ikke webp`);
    assert.ok(statSync(fil).size < 60_000, `${id}.webp er over 60 kB`);
  }
});

test("emnekortene er knapper med aria-pressed i en navngivet gruppe", () => {
  assert.match(html, /id="emnekort" role="group" aria-labelledby="velkommen-h"/);
  assert.match(html, /class="ek \$\{e\.f\}" data-emne="\$\{id\}" aria-pressed=/);
  assert.match(html, /\.ek:focus-visible \{ outline:/);
});
