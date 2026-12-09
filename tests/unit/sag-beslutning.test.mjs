// Hvilket afsnit der er mødets beslutning (berig() i avis/byg.mjs). Eksemplerne er rigtige sager fra data/ (9/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig } = await import("../../avis/byg.mjs");

const sag = (mere) => ({ id: "x-1", nr: 1, type: "referat", dato: "2026-10-01", udvalg: "Økonomiudvalget", titel: "Budget 2027-2030", afsnit: [], bilag: [], ...mere });

test("'Beslutning' går forud for 'Beslutningskompetence', også når kompetencen står først (Halsnæs)", () => {
  const s = berig(sag({ kommune: "Halsnæs", titel: "Budget 2027-2030 - 2. behandling af budgettet", afsnit: [
    { titel: "Indstilling", tekst: "Direktionen indstiller, at Økonomi- og Erhvervsudvalget anbefaler 2.\nbehandlingsbudgettet overfor byrådet." },
    { titel: "Beslutningskompetence", tekst: "Byrådet" },
    { titel: "Beslutning", tekst: "Direktionens indstilling anbefales" },
  ] }));
  assert.equal(s.beslutning, "Direktionens indstilling anbefales");
  assert.equal(s.status, "besluttet");
});

test("Lyngby-Taarbæk: kompetencen ('Økonomiudvalget anbefaler. Kommunalbestyrelsen beslutter.') er ikke beslutningen", () => {
  const s = berig(sag({ kommune: "Lyngby-Taarbæk", afsnit: [
    { titel: "Beslutningskompetence", tekst: "Økonomiudvalget anbefaler.\nKommunalbestyrelsen beslutter." },
    { titel: "Beslutning", tekst: "Ad 1-5) Anbefalet." },
  ] }));
  assert.equal(s.beslutning, "Ad 1-5) Anbefalet.");
});

test("København: 'Tidligere beslutninger' før 'Beslutning' giver mødets egen beslutning", () => {
  const s = berig(sag({ kommune: "København", udvalg: "Indre By Lokaludvalg", titel: "Ændring i lokaludvalgets forretningsorden (2. behandling)", afsnit: [
    { titel: "Tidligere beslutninger", tekst: "Ved førstebehandlingen i mødet den 16. april 2026 godkendte lokaludvalget den hidtil gældende forretningsorden." },
    { titel: "Indstilling", tekst: "om,\n\n• at Indre By Lokaludvalg godkender forretningsordenen, som ses i bilaget." },
    { titel: "Beslutning", tekst: "Lokaludvalget godkendte forretningsordenen, som ses i bilaget." },
  ] }));
  assert.equal(s.beslutning, "Lokaludvalget godkendte forretningsordenen, som ses i bilaget.");
});

test("kun 'Tidligere beslutninger' er ikke en beslutning: sagen står som behandlet, ikke besluttet", () => {
  const s = berig(sag({ kommune: "København", udvalg: "Københavns musikudvalg", afsnit: [
    { titel: "Tidligere beslutninger", tekst: "Musikudvalget bevilgede i 2024 en underskudsgaranti på 15.000 kr." },
  ] }));
  assert.equal(s.beslutning, "");
  assert.equal(s.status, "behandlet");
});

test("'BESLUTNINGER' (Aarhus) og 'Indstilling og beslutning' tæller stadig som beslutningen", () => {
  assert.equal(berig(sag({ kommune: "Aarhus", afsnit: [{ titel: "BESLUTNINGER", tekst: "Godkendt." }] })).beslutning, "Godkendt.");
  assert.equal(berig(sag({ kommune: "Furesø", afsnit: [{ titel: "Indstilling og beslutning", tekst: "Godkendt." }] })).beslutning, "Godkendt.");
});
