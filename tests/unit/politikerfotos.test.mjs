import { test } from "node:test";
import assert from "node:assert/strict";
import { findFoto } from "../../avis/hent-politikerfotos.mjs";
import { foto, FOTOS } from "../../avis/politikere.mjs";

const H = { esc: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;") };

test("fotos: regionens filnavn findes trods anden stavemåde, men kun entydigt", () => {
  const f = new Map([["soren-norlander", "a"], ["joachim-hofmann", "b"], ["sara-darling", "c"], ["michael-hansen", "d"], ["mikael-hansen", "e"], ["jacob-klaerke", "f"], ["mette-hansen", "g"], ["mette-jensen", "h"]]);
  assert.equal(findFoto("soeren-norlander", f), "a");
  assert.equal(findFoto("joachim-hoffmann", f), "b");
  assert.equal(findFoto("sara-darling-joergensen", f), "c");
  assert.equal(findFoto("michael-hansen", f), "d");
  assert.equal(findFoto("mikael-hansen", f), "e");
  assert.equal(findFoto("jakob-klaerke", f), "f");
  assert.equal(findFoto("anja-lund", f), null);
  // "mette" alene er ikke nok til at vælge et foto
  assert.equal(findFoto("mette", f), null);
});

test("fotos: kreditlinje følger altid fotoet, og uden foto står partimærket", () => {
  const [id, f] = Object.entries(FOTOS)[0];
  const med = foto({ id, navn: "Test Person", parti: "Venstre, Danmarks Liberale Parti" }, "../../../", H);
  assert.match(med.billede, new RegExp(`assets/politikere/foto/${f.fil}`));
  assert.match(med.billede, /alt="Test Person"/);
  assert.match(med.kredit, /^<p class="pl-kredit">Foto: /);
  const uden = foto({ id: "findes-ikke", navn: "Test Person", parti: "Venstre, Danmarks Liberale Parti" }, "../../../", H);
  assert.equal(uden.kredit, "");
  assert.match(uden.billede, /class="pl-parti"/);
  for (const v of Object.values(FOTOS)) assert.match(v.kredit, /^Foto: \S/);
});
