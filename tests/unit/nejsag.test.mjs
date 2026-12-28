import { test } from "node:test";
import assert from "node:assert/strict";
import { erNej } from "../../avis/nejsag.mjs";
import { perspektivBokse } from "../../avis/perspektiv.mjs";
const sag = (tekst) => ({ afsnit: [{ titel: "Indstilling", tekst }] });
test("en stemme for er et nej, når indstillingens ene punkt er at afvise noget", () => {
  assert.ok(erNej(sag("om,\n\n• at gratis parkering, i det foreslåede tidsrum Ældrerådet har foreslået, ikke genindføres.\n\nDet forudsættes, at eventuelle merudgifter")));
  assert.ok(erNej(sag("• at der meddeles afslag på dispensation fra naturbeskyttelseslovens §§ 16 og 18 til det ansøgte projekt.")));
});
test("et ja, et forbehold eller flere punkter er ikke et nej", () => {
  assert.ok(!erNej(sag("• at planen godkendes.")));
  assert.ok(!erNej(sag("• at orienteringen om, at budgettet ikke overskrides, tages til efterretning.")));
  assert.ok(!erNej(sag("• at projektet godkendes,\n• at ansøgningen ikke imødekommes.")));
  assert.ok(!erNej(sag("• at udvalget godkender uddeling af legater til 10 ansøgere og meddeler afslag til de øvrige 38 ansøgere.")));
  assert.ok(!erNej(sag("• at udvalget tager de administrative afslag til efterretning.")));
  assert.ok(!erNej({}));
});
test("For og imod siger, hvad det handler om, når sagen er et nej", () => {
  const a = { tekst: "Giver færre udgifter.", grundlag: "sagen", kilde: "" }, esc = (x) => x, s = { id: "x", type: "referat" };
  assert.match(perspektivBokse(s, { x: { type: "referat", emne: "gratis søndagsparkering", for: [a], imod: [a] } }, esc, "forImod"), /<h2 id="fi-h">For og imod gratis søndagsparkering<\/h2>/);
  assert.match(perspektivBokse(s, { x: { type: "referat", for: [a], imod: [a] } }, esc, "forImod"), /<h2 id="fi-h">For og imod<\/h2>/);
});
