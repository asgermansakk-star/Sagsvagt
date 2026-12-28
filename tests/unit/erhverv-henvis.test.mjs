import { test } from "node:test";
import assert from "node:assert/strict";
import { erhvervHenvis, erhvervRelevant } from "../../avis/erhverv-henvis.mjs";

// Linjen om Erhverv på sagssiderne (loop #6)
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const sag = (mere) => ({ titel: "Sag", emner: [], kommune: "Vejle", ...mere });
const linje = (s, aaben = true) => erhvervHenvis(s, { rod: "../", kommune: "vejle", navn: "Vejle", esc, aaben });

test("kun sager om byggeri, boliger og energi er relevante", () => {
  assert.ok(erhvervRelevant(sag({ emner: ["byggeri"] })));
  assert.ok(erhvervRelevant(sag({ emner: ["skole", "bolig"] })));
  assert.ok(erhvervRelevant(sag({ titel: "Ny solcellepark ved Hedensted" })));
  assert.ok(erhvervRelevant(sag({ titel: "Varmeplan for fjernvarme i Børkop" })));
  assert.ok(!erhvervRelevant(sag({ emner: ["skole"], titel: "Skolestruktur 2027" })));
  assert.ok(!erhvervRelevant(sag({ titel: "Ansøgning om solskin i haven" })));
});

test("linjen fører til prøven med kommunen udfyldt", () => {
  const h = linje(sag({ emner: ["byggeri"] }));
  assert.match(h, /^<p class="erhverv-henvis">Arbejder du med byggeri eller energi i Vejle\? <a href="\.\.\/erhverv\.html\?kommune=vejle#proeve">Prøv Sagsvagt Erhverv gratis i 30 dage<\/a><\/p>$/);
});

test("ingen linje, når Erhverv er lukket, på andre emner, på regionernes sager eller uden kommune", () => {
  assert.equal(linje(sag({ emner: ["byggeri"] }), false), "");
  assert.equal(linje(sag({ emner: ["kultur"] })), "");
  assert.equal(linje(sag({ emner: ["byggeri"], kommune: "Region Syddanmark" })), "");
  assert.equal(erhvervHenvis(sag({ emner: ["byggeri"] }), { kommune: undefined, navn: "Vejle", esc, aaben: true }), "");
});
