// Fejl, en ny læser fandt 27/12-2026: de må ikke komme igen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afstemninger, deltagere } from "../../avis/beriget.mjs";
import { retDobbelt } from "../../avis/tekst.mjs";

const laes = (f) => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"));
test('"Imod stemte: 0" er ingen og ikke Dansk Folkeparti, men et 0 mellem bogstaverne er partiet O', () => {
  const [a] = afstemninger("Ændringsforslaget blev godkendt med 55 stemmer mod 0.\nFor stemte: Ø, A og O\nImod stemte: 0\nUndlod at stemme: 0");
  assert.deepEqual([a.for.map((x) => x.b), a.imod, a.undlod], [["Ø", "A", "O"], [], []]); assert.deepEqual(deltagere("A, 0 og V").map((x) => x.b), ["A", "O", "V"]);
});
test("intet parti står både for og imod den samme sag", () => {
  const b = (t) => new Set(deltagere(t || "").map((x) => x.b).filter(Boolean));
  assert.deepEqual(laes("assets/sager.json").sager.filter((s) => { const i = b(s.sm?.imod); return [...b(s.sm?.for)].some((x) => i.has(x)); }).map((s) => s.id), []);
});
test("et dobbelt første bogstav rettes, men navne og forkortelser røres ikke", () => {
  assert.equal(retDobbelt("Musikudvalget ssagde nej, og mmmere om llave"), "Musikudvalget sagde nej, og mere om llave"); assert.equal(retDobbelt("SSP, www.kk.dk og Aarhus"), "SSP, www.kk.dk og Aarhus");
  for (const s of laes("assets/sager.json").sager) assert.equal(retDobbelt(s.t), s.t, s.id);
});
test("en kobling mellem høring og sag er et gyldigt udtryk", () => { for (const [id, re] of Object.entries(laes("avis/hoering-sag.json"))) if (id !== "om") assert.doesNotThrow(() => new RegExp(re, "i"), id); });
