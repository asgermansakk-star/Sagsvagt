// Aktualitetsscoren 1–5 (avis/aktualitet.mjs, Asger 21/12-2026): grænserne, nærheden og rækkefølgen på forsiden
import { test } from "node:test";
import assert from "node:assert/strict";
import { aktualitet, point, medNaerhed, ranger } from "../../avis/aktualitet.mjs";

const IDAG = "2026-12-21";
const sag = (x = {}) => ({ t: "Kommunen bygger en ny skole i Ørestad", dato: IDAG, st: "besluttet", e: ["skole"], v: 3, ...x });

test("scoren er altid et helt tal fra 1 til 5", () => {
  const varianter = [];
  for (const v of [0, 1, 2, 3]) for (const dato of ["2026-12-21", "2026-12-14", "2026-11-25", "2026-08-01", "2025-01-01", "2027-01-30"])
    for (const e of [[], ["trafik"]]) for (const st of ["besluttet", "behandlet", "kommer"]) for (const tal of [null, { for: 30, imod: 0 }, { for: 30, imod: 20 }])
      varianter.push(sag({ v, dato, e, st, tal }));
  varianter.push({ t: "Om lovforslaget", n: "ft", ty: "Lovforslag", dato: IDAG, e: [] }, { t: "Regionsrådet", n: "region", u: "Regionsrådet", dato: IDAG, e: [] }, {});
  for (const s of varianter) { const a = aktualitet(s, IDAG); assert.ok(Number.isInteger(a) && a >= 1 && a <= 5, `${a} for ${JSON.stringify(s)}`); }
});

test("grænserne: 6,5 point giver 5, 5 giver 4, 3,5 giver 3, 2 giver 2, mindre giver 1", () => {
  // byrådet (3) + i dag (2) + emne (1) + besluttet (0,5) = 6,5
  assert.equal(point(sag(), IDAG), 6.5); assert.equal(aktualitet(sag(), IDAG), 5);
  // uden besluttet: 6 → 4
  assert.equal(aktualitet(sag({ st: "behandlet" }), IDAG), 4);
  // udvalg (2) + i dag (2) + emne (1) = 5 → 4; en dag for lidt friskhed (8 dage: 1) → 4 → 3
  assert.equal(point(sag({ v: 2, st: "behandlet" }), IDAG), 5); assert.equal(aktualitet(sag({ v: 2, st: "behandlet" }), IDAG), 4);
  assert.equal(aktualitet(sag({ v: 2, st: "behandlet", dato: "2026-12-13" }), IDAG), 3);
  // lokaludvalg (1) + 14 dage (1) + emne (1) + besluttet (0,5) = 3,5 → 3; uden emne: 1,5 → 1
  assert.equal(aktualitet(sag({ v: 1, dato: "2026-12-07" }), IDAG), 3);
  assert.equal(aktualitet(sag({ v: 1, dato: "2026-12-07", e: [] }), IDAG), 1);
  // 2 point er præcis 2
  assert.equal(point(sag({ v: 1, dato: "2026-11-25", st: "behandlet" }), IDAG), 2); assert.equal(aktualitet(sag({ v: 1, dato: "2026-11-25", st: "behandlet" }), IDAG), 2);
});

test("en splittet afstemning løfter sagen, en enig gør ikke", () => {
  const s = sag({ v: 2, st: "behandlet", dato: "2026-12-13" });
  assert.equal(aktualitet({ ...s, tal: { for: 40, imod: 0 } }, IDAG), 3);
  assert.equal(aktualitet({ ...s, tal: { for: 30, imod: 20 } }, IDAG), 4);
});

test("rutine, vægt 0 og gamle sager får 1; kommende sager tæller afstanden til mødet", () => {
  assert.equal(aktualitet(sag({ r: 1 }), IDAG), 1);
  assert.equal(aktualitet(sag({ t: "Godkendelse af dagsorden" }), IDAG), 1);
  assert.equal(aktualitet(sag({ v: 0 }), IDAG), 1);
  assert.equal(aktualitet(sag({ v: 1, dato: "2025-06-01", e: [] }), IDAG), 1);
  assert.equal(aktualitet(sag({ st: "kommer", dato: "2026-12-23" }), IDAG), 4);
  assert.equal(aktualitet(sag({ st: "kommer", dato: "2027-06-01" }), IDAG), 2);
});

test("Folketinget: lovforslag vejer mere end beslutningsforslag", () => {
  const ft = { t: "Forslag til lov om ændring af skatteloven", n: "ft", dato: IDAG, st: "besluttet", e: ["oekonomi"] };
  assert.equal(aktualitet({ ...ft, ty: "Lovforslag" }, IDAG), 5);
  assert.equal(aktualitet({ ...ft, ty: "Beslutningsforslag" }, IDAG), 4);
});

test("nærhed giver +1, men aldrig over 5", () => {
  const hjem = { kommuner: ["koebenhavn"], regioner: ["region-oestdanmark"], bydel: "" };
  for (let a = 1; a <= 5; a++) assert.equal(medNaerhed({ a, k: "koebenhavn" }, hjem), Math.min(5, a + 1));
  assert.equal(medNaerhed({ a: 5, k: "koebenhavn" }, hjem), 5);
  assert.equal(medNaerhed({ a: 5, rg: "region-oestdanmark" }, hjem), 5);
  assert.equal(medNaerhed({ a: 3, rg: "region-oestdanmark" }, hjem), 4);
  assert.equal(medNaerhed({ a: 3, rg: "region-nordjylland" }, hjem), 3);
  assert.equal(medNaerhed({ a: 3 }, hjem), 3); // Folketinget
  assert.equal(medNaerhed({ a: 3, k: "koebenhavn" }, null), 3); // logget ud
  assert.equal(medNaerhed({ a: 3, k: "koebenhavn" }, { kommuner: ["aarhus"], regioner: [], bydel: "" }), 3);
});

test("København med en valgt bydel: kun bydelens egne sager er tæt på", () => {
  const hjem = { kommuner: ["koebenhavn"], regioner: [], bydel: "Amager Vest Lokaludvalg" };
  assert.equal(medNaerhed({ a: 3, k: "koebenhavn", b: "Amager Vest Lokaludvalg" }, hjem), 4);
  assert.equal(medNaerhed({ a: 3, k: "koebenhavn", b: "Vanløse Lokaludvalg" }, hjem), 3);
  assert.equal(medNaerhed({ a: 3, k: "koebenhavn" }, hjem), 3);
  assert.equal(medNaerhed({ a: 5, k: "koebenhavn", b: "Amager Vest Lokaludvalg" }, hjem), 5);
});

test("rangeringen: 4–5 øverst, lige score efter dato, redaktionens tophistorie vinder", () => {
  const l = [{ id: "a", a: 3, dato: "2026-12-20" }, { id: "b", a: 4, dato: "2026-12-10" }, { id: "c", a: 4, dato: "2026-12-18" }, { id: "d", a: 2, dato: "2026-12-21" }];
  assert.deepEqual(ranger(l, (s) => s.a).map((s) => s.id), ["c", "b", "a", "d"]);
  assert.deepEqual(ranger(l, (s) => s.a, l[3]).map((s) => s.id), ["d", "c", "b", "a"]);
  // Ingen med 4–5: den højeste står øverst
  assert.equal(ranger(l.filter((s) => s.a < 4), (s) => s.a)[0].id, "a");
});

test("højst 2 fra samme møde: et møde med mange sager med 4–5 får kun 2 af de øverste pladser, resten rykker ned", () => {
  const br = Array.from({ length: 8 }, (_, i) => ({ id: `br${i}`, a: 5, dato: "2026-12-17", u: "Borgerrepræsentationen" }));
  const andre = [{ id: "oeu", a: 4, dato: "2026-12-15", u: "Økonomiudvalget" }, { id: "buu1", a: 3, dato: "2026-12-16", u: "Børne- og Ungdomsudvalget" },
    { id: "buu2", a: 3, dato: "2026-12-16", u: "Børne- og Ungdomsudvalget" }, { id: "buu3", a: 3, dato: "2026-12-16", u: "Børne- og Ungdomsudvalget" }];
  const moede = (s) => `${s.u}|${s.dato}`;
  const l = ranger([...br, ...andre], (s) => s.a, null, moede).map((s) => s.id);
  // De to bedste fra mødet, så de øvrige møder efter score og dato, så resten i samme rækkefølge som før
  assert.deepEqual(l, ["br0", "br1", "oeu", "buu1", "buu2", "br2", "br3", "br4", "br5", "br6", "br7", "buu3"]);
  assert.ok(l.slice(0, 5).filter((id) => id.startsWith("br")).length <= 2);
  // Ingen sager fjernes
  assert.equal(l.length, br.length + andre.length);
  // Redaktionens tophistorie tæller med i de 2
  const top = br[5];
  assert.deepEqual(ranger([...br, ...andre], (s) => s.a, top, moede).map((s) => s.id).slice(0, 3), ["br5", "br0", "oeu"]);
  // Uden mødenøgle: som før
  assert.deepEqual(ranger(br, (s) => s.a).map((s) => s.id), br.map((s) => s.id));
});

test("dubletter: samme sag i flere organer står kun én gang, som den nyeste behandling med gruppens højeste score", async () => {
  const { slaaSammen } = await import("../../avis/aktualitet.mjs");
  const kt = "Endelig vedtagelse af lokalplan Marmormolen Øst og Langelinie Nord";
  const kmt = { id: "1", t: "Udvalget anbefaler nye byggeregler for højhuse", kt, u: "Klima-, Miljø- og Teknikudvalget", dato: "2026-11-30", a: 4 };
  const oeu = { id: "2", t: "Nye byggeregler for Marmormolen og Langelinie", kt, u: "Økonomiudvalget", dato: "2026-12-08", a: 5 };
  const br = { id: "3", t: "Borgerrepræsentationen godkendte planer for Marmormolen", kt, u: "Borgerrepræsentationen", dato: "2026-12-17", a: 3 };
  const anden = { id: "4", t: "Metro M4 forlænges, og miljørapporten sendes i høring", u: "Borgerrepræsentationen", dato: "2026-12-17", a: 5 };
  const r = slaaSammen([anden, oeu, kmt, br]);
  assert.deepEqual(r.sager.map((s) => s.id), ["4", "3"]);
  assert.equal(r.sager[1].a, 5); // den højeste i gruppen
  assert.equal(r.sager[1].u, "Borgerrepræsentationen"); // kortet og linket er den nyeste behandling
  assert.equal(r.fjernet.length, 2);
  assert.equal(br.a, 3); // originalen ændres ikke
});

test("dubletter: hellere for forsigtig, så to forskellige sager aldrig slås sammen", async () => {
  const { slaaSammen } = await import("../../avis/aktualitet.mjs");
  const s = (id, u, dato, kt = "Budgetopfølgning 3. kvartal 2026 for udvalgets område") => ({ id, t: kt, kt, u, dato, a: 3 });
  // Hvert fagudvalgs egen sag med samme titel
  assert.equal(slaaSammen([s("1", "Socialudvalget", "2026-12-01"), s("2", "Kultur- og Fritidsudvalget", "2026-12-02")]).fjernet.length, 0);
  // Mere end 30 dage imellem
  assert.equal(slaaSammen([s("1", "Økonomiudvalget", "2026-09-01"), s("2", "Borgerrepræsentationen", "2026-12-17")]).fjernet.length, 0);
  // Samme organ to gange
  assert.equal(slaaSammen([s("1", "Økonomiudvalget", "2026-12-01"), s("2", "Økonomiudvalget", "2026-12-15")]).fjernet.length, 0);
  // For kort en titel
  assert.equal(slaaSammen([s("1", "Økonomiudvalget", "2026-12-01", "Budget 2027"), s("2", "Borgerrepræsentationen", "2026-12-10", "Budget 2027")]).fjernet.length, 0);
  // Samme titel i to regioner
  const rg = (id, reg, u) => ({ id: `${reg}-${id}`, n: "region", t: "Godkendelse af overførsel fra 2026 til 2027", u, dato: "2026-12-14", a: 2 });
  assert.equal(slaaSammen([rg("1", "region-nordjylland", "Regionsrådet"), rg("2", "region-syddanmark", "Forretningsudvalget")]).fjernet.length, 0);
});
