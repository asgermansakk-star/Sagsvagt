// Kommunernes udbud fra TED (avis/udbud.mjs): fristen og navnet. Intet hentes
import { test } from "node:test";
import assert from "node:assert/strict";
import { naesteFrist, rensTitel } from "../../avis/udbud.mjs";

test("fristen er den næste, også når udbuddet er delt op", () => {
  assert.equal(naesteFrist(["2027-01-25+01:00"], "2026-12-25"), "2027-01-25");
  assert.equal(naesteFrist(["2027-02-01+01:00", "2026-12-01+01:00", "2027-01-25+01:00"], "2026-12-25"), "2027-01-25");
  assert.equal(naesteFrist(["2026-11-05+01:00", "2026-11-12+01:00"], "2026-12-25"), "2026-11-12", "alle er gået");
  assert.equal(naesteFrist(undefined), null); assert.equal(naesteFrist([]), null);
});

test("navnet uden sagsnummer og udbudsform", () => {
  for (const [foer, efter] of [["Udbud med forhandling: 100268 – Tuborgvej, udskiftning af vejbro over S-banen", "Tuborgvej, udskiftning af vejbro over S-banen"], ["100226 Grønne byrum i Sigurdsgade", "Grønne byrum i Sigurdsgade"],
    ["Offentligt udbud - Rammeaftale: Evalueringer af cykelprojekter", "Rammeaftale: Evalueringer af cykelprojekter"], ["Udbud af rammeaftale for bygherrerådgivning 2026-2030", "Rammeaftale for bygherrerådgivning 2026-2030"],
    ["- Hovedentreprise", "Hovedentreprise"], ["Totalrådgivning PQ - Mimersgade 71-73, Botilbud", "Totalrådgivning PQ - Mimersgade 71-73, Botilbud"], ["2300 København S, ny skole", "2300 København S, ny skole"]]) assert.equal(rensTitel(foer), efter);
});
