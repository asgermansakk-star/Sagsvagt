// Stilarkene og de byggede sider tjekkes i tests/integration/tema.test.mjs, hvor hele repoet er hentet.
// Lys er det normale på hjemmesiden; mørk er kun læserens eget valg (Asger 27/12-2026)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { TEMA, TEMA_KNAP } from "../../avis/tema.mjs";
const ROD = join(import.meta.dirname, "../.."), laes = (f) => readFileSync(join(ROD, f), "utf8");
const koer = (valg) => {
  const meta = { content: "#F4F0E9" }, d = { documentElement: { dataset: {} }, querySelector: () => meta };
  vm.runInNewContext(TEMA.match(/<script>(.*)<\/script>/)[1], { document: d, localStorage: { getItem: () => valg } });
  return [d.documentElement.dataset.tema, meta.content];
};
test("uden eget valg er siden lys, og kun Nattilstand gør den mørk", () => {
  assert.deepEqual(koer(null), [undefined, "#F4F0E9"]);
  assert.deepEqual(koer("dag"), [undefined, "#F4F0E9"]);
  assert.deepEqual(koer("nat"), ["nat", "#0E0F14"]);
});
test("knappen Nattilstand skifter begge veje og husker valget", () => {
  const gemt = {}, meta = {}, r = { dataset: {} }, n = { setAttribute(k, v) { this[k] = String(v); }, getAttribute(k) { return this[k]; } };
  vm.runInNewContext(TEMA_KNAP, { r, n, document: { querySelector: () => meta }, localStorage: { setItem: (k, v) => { gemt[k] = v; } } });
  assert.equal(n["aria-pressed"], "false");
  n.onclick(); assert.deepEqual([r.dataset.tema, gemt["sv-tema"], meta.content, n["aria-pressed"]], ["nat", "nat", "#0E0F14", "true"]);
  n.onclick(); assert.deepEqual([r.dataset.tema, gemt["sv-tema"], meta.content, n["aria-pressed"]], ["dag", "dag", "#F4F0E9", "false"]);
});
test("med solnedgangen (assets/doegn.js) gemmes valget med det samme, og siden skifter først midt i den", () => {
  const gemt = {}, r = { dataset: {} }, n = { setAttribute(k, v) { this[k] = String(v); }, getAttribute(k) { return this[k]; } }; let kald;
  vm.runInNewContext(TEMA_KNAP, { r, n, svDoegn: (...a) => { kald = a; }, document: { querySelector: () => null }, localStorage: { setItem: (k, v) => { gemt[k] = v; } } });
  n.onclick(); assert.equal(gemt["sv-tema"], "nat"); assert.equal(r.dataset.tema, undefined); assert.equal(kald[0], n); assert.equal(kald[1], true);
  kald[2](true); assert.equal(r.dataset.tema, "nat");
});
test("de håndskrevne sider har samme linje i toppen som resten af siden", () => { for (const f of ["min/index.html", "priser.html", "privatliv.html", "salgsbetingelser.html", "avis/erhverv-salg.html"]) assert.ok(laes(f).includes(TEMA), f); });
