// Stemmerne i de andre kommuners referater (avis/stemmer.mjs og afstemningerne i avis/udfald.mjs). Navnene er opdigtede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stemmelinje, indlejret, stemmetalAf } from "../../avis/stemmer.mjs";
import { laesUdfald, hovedafstemning } from "../../avis/udfald.mjs";

const kort = (l) => { const r = stemmelinje(l); return r && [r.side, r.antal, r.hvem.map((x) => (x.b || x.navn) + (x.medlemmer ? `×${x.medlemmer.length}` : "")).join(" ")]; };
const tal = (t, o = {}) => { const h = hovedafstemning(laesUdfald(t), o); return h?.tal ? `${h.tal.for}-${h.tal.imod}` : null; };

test("tallet læses, når det står der, i stedet for at tælle punkter på listen", () => {
  assert.deepEqual(kort("For stemte: 29"), ["for", 29, ""]);
  assert.deepEqual(kort("Imod: 13 (A, B, C, E, F, Q, T)"), ["imod", 13, "A B C E F Q T"]);
  assert.deepEqual(kort("For stemte: A, B, C, F, S og Ø, i alt 15"), ["for", 15, "A B C F S Ø"]);
  assert.deepEqual(kort("16 stemte imod: A, B, F, Ø"), ["imod", 16, "A B F Ø"]);
  assert.deepEqual(kort("For: A, B, C, F, M, NG, O, Ø (19)"), ["for", 19, "A B C F M NG O Ø"]);
  assert.deepEqual(kort("For stemte Gruppe C (9 stemmer), Gruppe A (1 stemme) og Gruppe Ø (1 stemme), i alt 11 stemmer."), ["for", 11, "C A Ø"]);
  assert.deepEqual(kort("For stemte: (24): V, A, O, F, L, B, Ø og Marie Lund løsgænger"), ["for", 24, "V A O F L B Ø Marie Lund løsgænger"]);
  assert.deepEqual(kort("Imod indstillingen stemte: 7 (Socialistisk Folkeparti, Enhedslisten og Liberal Alliance)"), ["imod", 7, "F Ø I"]);
  assert.deepEqual(kort("Imod stemte: Ingen"), ["imod", 0, ""]);
});

test("navngivne politikere tælles og samles pr. parti; en liste med partier uden tal tælles ikke", () => {
  assert.deepEqual(kort("For stemte: Anna Holm (V), Bo W. Lund (V) og Carla Friis (A)."), ["for", 3, "V×2 A×1"]);
  assert.deepEqual(kort("For: Gruppe F, C og Liste L."), ["for", null, "F C L"]);
  assert.deepEqual(kort("Anna Holm, Bo Lund og Carla Friis kan ikke godkende indstillingen."), ["imod", 3, "Anna Holm Bo Lund Carla Friis"]);
});

test("almindelige sætninger er ikke stemmer", () => {
  for (const l of ["Fordelingen er godkendt", "For at bidrage til kommunernes samlede ramme flyttes 5 mio. kr.", "Et flertal i udvalget kan godkende indstillingen.", "Forslaget blev forkastet."]) assert.equal(stemmelinje(l), null, l);
});

test("tal i selve afgørelsen, uanset rækkefølgen", () => {
  const t = (l, v) => { const r = indlejret(l, v); return r && `${r.for.antal}-${r.imod.antal}`; };
  assert.equal(t("vedtaget med 19 stemmer for og 2 stemmer imod.", "for"), "19-2");
  assert.equal(t("Forkastet med 18 stemmer imod (A, C, F) og 1 stemme for (I).", "imod"), "1-18");
  assert.equal(t("blev forkastet med 23 stemmer mod 2.", "imod"), "2-23");
  assert.equal(t("Indstillingen tiltrædes med 13 stemmer (A, B, Ø og F) imod 6 stemmer (C og O).", "for"), "13-6");
});

test("mangler det ene tal, er der ingen tal, medmindre referatet giver summen", () => {
  assert.equal(stemmetalAf({ for: { antal: 5 }, imod: { antal: null } }), null);
  assert.equal(stemmetalAf({ imod: { antal: 7 } }), null);
  assert.deepEqual(stemmetalAf({ imod: { antal: 7 }, undlod: { antal: 0 }, ialt: { antal: 45 } }), { for: 38, imod: 7, undlod: 0 });
  assert.deepEqual(stemmetalAf({ for: { antal: 4 }, undlod: { antal: 1 } }), { for: 4, imod: 0, undlod: 1 });
});

test("listen hører til den afgørelse, den står ved", () => {
  // Først ændringsforslaget (1 mod 7), så indstillingen uden afstemning: sagen har ingen tal
  assert.equal(tal("Ole Bang (O) fremsatte følgende ændringsforslag:\nAt udgiften betales af centrale midler.\nFor stemte: Ole Bang (O).\nImod stemte: Anna Holm (B), Bo Lund (A) og Carla Friis (F)\nHerefter godkendte udvalget administrationens indstilling."), null);
  // Udfaldet før listen (Næstved) og efter (de fleste)
  assert.equal(tal("Godkendt.\nFor stemte: Anna Holm (A), Bo Lund (V) og Carla Friis (C).\nImod stemte: Dan Krog (Ø)."), "3-1");
  assert.equal(tal("Indstillingen blev sat til afstemning:\nFor: 4 (C, O, I)\nImod: 21 (A, V, F, Ø, B, L)\nForkastet."), "4-21");
  // Punkterne har hver sit tal, så ingen af dem er sagens
  assert.equal(tal("Ad 1: Tiltrådt med 18 stemmer for og 1 stemme imod.\nAd 2: Tiltrådt med 12 stemmer for og 7 stemmer imod."), null);
});

test("et brudt navn og en liste på næste linje samles, før der tælles", () => {
  assert.equal(tal("Afstemning om indstillingen:\nFor stemte:\nAnna Holm (A), Bo Lund (A), Carla Friis (C), Dan Krog (F), Eva Bach (I), Finn W.\nDahl (V)\nImod stemte:\nGerda Juhl (Ø)\nGodkendt."), "6-1");
});
