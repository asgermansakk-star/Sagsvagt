// Mødeteknik er rutine (berig() i avis/byg.mjs): siden udgives, men står ikke som nyhed på forsiderne.
// Titlerne er rigtige titler fra data/ (9/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig } = await import("../../avis/byg.mjs");

const sag = (titel, kommune = "Vordingborg") => berig({ id: "x-1", nr: 1, type: "referat", dato: "2026-12-02", kommune, udvalg: "Økonomiudvalget", titel, bilag: [],
  afsnit: [{ titel: "Sagsfremstilling", tekst: "Tekst ".repeat(60) }, { titel: "Beslutning", tekst: "Godkendt." }] });

test("underskriftsside, gensidig orientering, dagsorden og mødeplan er rutine", () => {
  for (const [titel, kommune] of [
    ["Beslutningssag - Godkendelse af dagsorden", "Vordingborg"],
    ["Digital underskriftsside", "Hedensted"],
    ["Gensidig orientering (O)", "Slagelse"],
    ["Deltagelse i ekstraordinære aktiviteter", "Kolding"],
    ["Digital godkendelse af beslutningsprotokol", "Silkeborg"],
    ["Huskeliste og orientering fra administrationen", "Ringsted"],
    ["Orienteringssager", "Egedal"],
    ["Punkter til kommende møder", "Hjørring"],
    ["Mødeplan 2027", "Odense"],
    ["Orientering - Eventuelt", "Vordingborg"],
    ["SSU Gensidig orientering", "Middelfart"],
  ]) {
    assert.equal(sag(titel, kommune).rutine, true, titel);
  }
});

test("rigtige sager er ikke rutine", () => {
  for (const titel of ["Beslutningssag - Kommuneplanstrategi 2026", "Borgerforslag med underskriftsindsamling om stier ved Ulvshale", "Budget 2027-2030 - 2. behandling af budgettet", "Orientering - Nye nationale kvalitetsstandarder"]) {
    assert.equal(sag(titel).rutine, false, titel);
  }
});
