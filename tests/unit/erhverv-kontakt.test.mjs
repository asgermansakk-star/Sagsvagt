import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ERHVERV_AABEN, LUKKET_SIDE, llmsTekst, medKontakt } from "../../avis/erhverv-kontakt.mjs";

// Filerne nævnes her med join(ROD, …), så tests/unit/sparse.test.mjs ser, om de står på listen i .github/workflows/test.yml
const ROD = join(import.meta.dirname, "..", "..");
const FILER = { "vagt.html": join(ROD, "vagt.html"), "min/index.html": join(ROD, "min", "index.html"), "priser.html": join(ROD, "priser.html"), "salgsbetingelser.html": join(ROD, "salgsbetingelser.html"), "privatliv.html": join(ROD, "privatliv.html"), "avis/samlet.mjs": join(ROD, "avis", "samlet.mjs"), "erhverv.html": join(ROD, "erhverv.html"), "llms.txt": join(ROD, "llms.txt"), "avis/erhverv-salg.html": join(ROD, "avis", "erhverv-salg.html"), "api/_erhverv-aaben.json": join(ROD, "api", "_erhverv-aaben.json") };
const laes = (f) => readFileSync(FILER[f], "utf8");
const synlig = (t) => t.replace(/<!--[\s\S]*?-->/g, "");

test("lukket: siden har ingen priser, prøve, booking, tal eller løfter, og Google må ikke gemme den", () => {
  const tekst = LUKKET_SIDE.replace(/<style>[\s\S]*?<\/style>|<head>[\s\S]*?<\/head>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert.equal(tekst, "Erhverv er lukket for nu Skriv til mansa@sagsvagt.dk");
  assert.match(LUKKET_SIDE, /<meta name="robots" content="noindex">/); assert.doesNotMatch(LUKKET_SIDE, /<form|<script/);
});
test("kontakten kan slås til igen, og alt kommer tilbage, som det var", () => {
  for (const f of ["vagt.html", "priser.html", "salgsbetingelser.html", "privatliv.html"]) {
    const lukket = medKontakt(laes(f), false), aaben = medKontakt(lukket, true);
    assert.doesNotMatch(synlig(lukket), /href="erhverv\.html">(?:Sagsvagt )?Erhverv<\/a>/, f); assert.match(synlig(aaben), /href="erhverv\.html">(?:Sagsvagt )?Erhverv<\/a>/, f);
    assert.equal(medKontakt(aaben, false), lukket, f); assert.equal(medKontakt(lukket, false), lukket, f);
  }
  // Min avis og de nye sider får menu og fod af avis/samlet.mjs, som selv følger kontakten
  if (!ERHVERV_AABEN) assert.doesNotMatch(synlig(laes("min/index.html")), /href="[^"]*erhverv\.html/);
  assert.equal(laes("avis/samlet.mjs").match(/ERHVERV_AABEN \? \[/g).length, 2);
  const l = llmsTekst(laes("llms.txt"), false), a = llmsTekst(l, true);
  assert.doesNotMatch(l, /Erhverv/); assert.match(a, /## For virksomheder/); assert.equal(llmsTekst(a, false), l); assert.equal(llmsTekst(a, true), a);
  assert.match(laes("avis/erhverv-salg.html"), /<title>Sagsvagt Erhverv/);
});
test("filerne og serveren følger kontakten", () => {
  assert.equal(JSON.parse(laes("api/_erhverv-aaben.json")).aaben, ERHVERV_AABEN);
  if (!ERHVERV_AABEN) { assert.equal(laes("erhverv.html"), LUKKET_SIDE); assert.doesNotMatch(laes("llms.txt"), /Erhverv/); }
});
