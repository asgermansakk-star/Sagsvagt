import { test } from "node:test";
import assert from "node:assert/strict";
import { forside, fristTekst, nytISag, resten, sat, toppen } from "../../assets/avisen.js";
import { hovedstemmer, laes, stemmerneOm } from "../../avis/udfaldlaes.mjs";
import { lille, samme } from "../../avis/avisen.mjs";

const IDAG = "2026-12-27", D = { idag: IDAG, emner: { trafik: "Trafik og cykler" }, videre: "M0 0" };
const sag = (i, m = {}) => ({ i, w: `sag/${i}.html`, t: `Sag ${i}`, u: "Borgerrepræsentationen", d: "2026-12-17", s: "besluttet", o: "Vedtaget", E: ["trafik"], T: [], v: 0, n: i, ...m });

test("toppen er den vægtigste, og de næste er helst fra et andet udvalg", () => {
  const f = forside([sag("a", { v: 5 }), sag("b", { v: 4 }), sag("c", { v: 1, u: "Socialudvalget" }), sag("d", { v: 3 })], [], null, IDAG);
  assert.equal(f.top.i, "a"); assert.deepEqual(f.naeste.map((s) => s.i), ["c", "b", "d"]);
});
test("den samme sag står kun én gang, og ældre end fire uger er ikke med", () => {
  const f = forside([sag("ny", { n: "x" }), sag("gl", { n: "x", d: "2026-12-08" }), sag("mgl", { d: "2026-10-01" })], [], null, IDAG);
  assert.deepEqual([f.top.i, ...f.naeste.map((s) => s.i), ...f.besluttet.map((s) => s.i)], ["ny"]);
});
test("er der intet nyt, bruges det nyeste, vi har", () => assert.equal(forside([sag("a", { d: "2026-08-01" })], [], null, IDAG).top.i, "a"));
test("Her var de uenige: mindst hver tiende imod", () => {
  const l = [sag("t", { v: 9 }), ...["1", "2", "3"].map((i) => sag(i, { v: 8, u: "A" })), sag("ja", { h: [30, 20, "for"] }), sag("nej", { h: [50, 4, "for"] })];
  assert.deepEqual(forside(l, [], null, IDAG).uenige.map((s) => s.i), ["ja"]);
});
test("egne emner, ord og udvalg", () => {
  const l = [sag("a", { E: ["bolig"] }), sag("b", { t: "Ny plads til cykler", E: [] }), sag("c", { E: [], u: "Socialudvalget" })];
  assert.equal(forside(l, [], { emner: ["bolig"] }, IDAG).top.i, "a"); assert.equal(forside(l, [], { ord: ["cykler"] }, IDAG).top.i, "b"); assert.equal(forside(l, [], { udvalg: ["Socialudvalget"] }, IDAG).top.i, "c");
  assert.ok(forside(l, [], { emner: ["kultur"] }, IDAG).erTom);
});
test("en gemt sag med et senere trin", () => assert.equal(nytISag({ i: "a", d: "2026-11-01", n: "x" }, [sag("b", { n: "x" }), sag("c")]).i, "b"));
test("stemmerne læses kun, når sætningen handler om sagen selv", () => {
  assert.deepEqual(stemmerneOm(laes("Indstillingen blev godkendt med 43 stemmer mod 11.", "x")), [43, 11]);
  assert.deepEqual(stemmerneOm(laes("Medlemsforslaget blev herefter forkastet med 32 stemmer mod 23.", "Medlemsforslag om x")), [23, 32]);
  for (const t of ["Det af SF fremsatte ændringsforslag blev forkastet med 5 stemmer mod 50.", "Indstillingens første at-punkt blev godkendt med 40 stemmer mod 10.", "Sagen blev udsat."]) assert.equal(stemmerneOm(laes(t, "x")), null, t);
  assert.deepEqual(hovedstemmer({ st: "besluttet", t: "Gratis parkering bliver ikke genindført", ud: "Indstillingen blev godkendt med 43 stemmer mod 11.", tal: { for: 43, imod: 11 } }), [43, 11, "bag beslutningen"]);
  assert.equal(hovedstemmer({ st: "besluttet", t: "x", ud: "Indstillingen blev godkendt med 43 stemmer mod 11.", tal: { for: 5, imod: 50 } }), null, "tallet i filen er om et ændringsforslag");
});
test("en udsat sag er ikke besluttet", () => { const s = lille({ id: "a", url: "u", t: "T", u: "U", dato: IDAG, st: "besluttet", ud: "Sagen blev udsat." }); assert.equal(s.o, "Udsat"); assert.equal(s.s, "behandlet"); });
test("korte titler er ikke den samme sag", () => { assert.equal(samme({ id: "a", t: "Budget 2027" }), "a"); assert.equal(samme({ id: "a", kt: "Forlængelse af metro M4, høring", t: "x" }), samme({ id: "b", kt: "Forlængelse af Metro M4 - høring", t: "y" })); });
test("frister og tekst sættes som i appen", () => {
  assert.equal(fristTekst("2026-12-27", IDAG), "Svar senest i dag"); assert.equal(fristTekst("2026-12-28", IDAG), "Svar senest i morgen"); assert.equal(fristTekst("2027-01-03", IDAG), "Svar senest 3.\u00a0januar"); assert.equal(fristTekst("2027-03-01", IDAG), "Svar senest 1.\u00a0marts");
  assert.equal(sat("Kommunen giver støtte til 24 ejendomme og 3 mio. kr. til en"), "Kommunen giver støtte til 24 ejendomme og 3\u00a0mio.\u00a0kr. til\u00a0en");
});
test("tekst fra sagerne kan ikke blive til kode", () => { const f = forside([sag("a", { t: '<img src=x onerror="a">', u: "<b>U</b>" })], [], null, IDAG); assert.doesNotMatch(toppen(f, D) + resten(f, D), /<img src=x|<b>U/); });

test("avisens egne tegninger er skarpe øverst på forsiden; andre billeder findes kun i én størrelse", () => {
  const f = (B) => toppen(forside([sag("a", { v: 5, B })], [], null, IDAG), D);
  assert.match(f("assets/tegninger/tudse-960.jpg"), /src="assets\/tegninger\/tudse-960\.jpg" srcset="assets\/tegninger\/tudse-960\.jpg 960w, assets\/tegninger\/tudse-1920\.jpg 1920w" sizes=/);
  assert.doesNotMatch(f("assets/stedkort/nat/101-levantkaj.jpg"), /srcset/);
});
