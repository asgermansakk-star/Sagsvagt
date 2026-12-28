// Partier og stemmetal skal passe sammen (avis/stemmetjek.mjs, Asger 28/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afstemninger, deltagere, stemmetal } from "../../avis/beriget.mjs";
import { MANDATER, passerPartier, tjekkede } from "../../avis/stemmetjek.mjs";

const BR = "Borgerrepræsentationen";
// Referatet 17/12-2026, punkt 25: den sidste afstemning har partierne fra den første
const SOENDAG = `Det af Det Konservative Folkeparti genfremsatte ændringsforslag (ÆF1) blev forkastet med 46 stemmer mod 8. Ingen medlemmer undlod at stemme.
For stemte: C og Q
Imod stemte: Ø, F, A, B, V, I, Å og O
Det af Det Konservative Folkeparti genfremsatte ændringsforslag (ÆF2) blev forkastet med 41 stemmer mod 13. Ingen medlemmer undlod at stemme.
For stemte: C, V, O og Q
Imod stemte: Ø, F, A, B, I og Å
Indstillingen blev herefter godkendt med 43 stemmer mod 11. Ingen medlemmer undlod at stemme.
For stemte: C og Q
Imod stemte: Ø, F, A, B, V, I, Å og O`;

test("søndagsparkeringen: partierne ved den sidste afstemning vises ikke, men de to første passer", () => {
  const l = tjekkede(afstemninger(SOENDAG), stemmetal, BR);
  assert.deepEqual(l.map((a) => !!a.tvivl), [false, false, true]);
  assert.deepEqual([l[2].for, l[2].imod], [[], []]); assert.equal(l[0].for.map((p) => p.b).join(), "C,Q");
});
test("byrådet har 55 mandater, og et enkelt medlem må stemme anderledes end sit parti", () => {
  assert.equal(Object.values(MANDATER).reduce((a, b) => a + b), 55);
  const p = (t) => deltagere(t);
  assert.ok(passerPartier({ for: p("C, B, V, I og O"), imod: p("Ø, F, A, Å og Q") }, { for: 19, imod: 35 }, BR));
  assert.ok(!passerPartier({ for: p("Ø, A, B, Å og Q"), imod: p("C, V, I og O") }, { for: 39, imod: 15 }, BR), "SF mangler i referatet 17/9-2026");
  assert.ok(passerPartier({ for: p("Ø, F, A, C, B og V"), imod: [] }, { for: 12, imod: 0 }, "Økonomiudvalget"));
  assert.ok(!passerPartier({ for: p("C, V"), imod: p("A") }, { for: 1, imod: 1 }, "Økonomiudvalget"), "to partier kan ikke give én stemme");
});
test("mandater i parentes og en streg for ingen læses rigtigt", () => {
  assert.deepEqual(deltagere("Ø (13), F (10) og O").map((x) => x.b), ["Ø", "F", "O"]); assert.deepEqual(deltagere("-"), []);
});
test("ingen sag i Københavns avis viser partier, der ikke passer med stemmetallet", () => {
  for (const s of JSON.parse(readFileSync(join(import.meta.dirname, "../../assets/sager.json"), "utf8")).sager) if (s.sm && s.tal) {
    assert.ok(passerPartier({ for: deltagere(s.sm.for || ""), imod: deltagere(s.sm.imod || "") }, s.tal, s.u), `${s.id}: ${s.tal.for}-${s.tal.imod} for ${s.sm.for} imod ${s.sm.imod}`);
  }
});
