// Nyhedsscoren (berig() i avis/byg.mjs): byrådet vejer mest de første dage, men en ny udvalgssag slår en byrådssag efter
// et par dage, så forsiderne har noget nyt hver dag (Asger 9/12-2026). Før stod en byrådssag øverst i 2-3 uger.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig } = await import("../../avis/byg.mjs");

const tekst = "Sagen handler om en ny cykelsti langs stationsvej og en ny busrute. ".repeat(40);
const sag = (udvalg, dato, titel = "Ny cykelsti langs Stationsvej") => berig({ id: `x-${udvalg}-${dato}`, nr: 1, type: "referat", dato, kommune: "Aalborg", udvalg, titel, bilag: [],
  afsnit: [{ titel: "Sagsfremstilling", tekst }, { titel: "Beslutning", tekst: "Godkendt." }] });

test("byrådssagen vinder over en udvalgssag fra samme eller næste dag", () => {
  assert.ok(sag("Byrådet", "2026-12-08").score > sag("Teknik- og Miljøudvalget", "2026-12-09").score);
  assert.ok(sag("Byrådet", "2026-12-09").score > sag("Teknik- og Miljøudvalget", "2026-12-09").score);
});

test("en udvalgssag fra i går slår en byrådssag, der er fire dage eller ældre", () => {
  const udvalg = sag("Teknik- og Miljøudvalget", "2026-12-08").score;
  for (const dato of ["2026-12-05", "2026-12-01", "2026-11-25", "2026-11-23"]) assert.ok(udvalg > sag("Byrådet", dato).score, dato);
});

test("scoren falder med alderen, og rutine trækker stadig ned", () => {
  const scorer = ["2026-12-09", "2026-12-06", "2026-12-02", "2026-11-25", "2026-11-18"].map((d) => sag("Byrådet", d).score);
  for (let i = 1; i < scorer.length; i++) assert.ok(scorer[i] < scorer[i - 1]);
  assert.ok(sag("Byrådet", "2026-12-09", "Godkendelse af dagsorden").score < sag("Byrådet", "2026-12-09").score - 20);
});
