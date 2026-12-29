// Kommunernes udbud fra TED (avis/udbud.mjs): fristen og navnet. Intet hentes
import { test } from "node:test";
import assert from "node:assert/strict";
import { naesteFrist, rensTitel, heltNavn, maerkAfloest, kontakt, udenRaab } from "../../avis/udbud.mjs";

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

test("et navn, der ikke siger, hvad der bygges, får det første fra beskrivelsen med", () => {
  assert.equal(heltNavn("Hovedentreprise", "Etablering af nyt Havnebad ved Fisketorvet. Det nye anlæg er flydende."), "Hovedentreprise: etablering af nyt Havnebad ved Fisketorvet");
  assert.equal(heltNavn("Tuborgvej, udskiftning af vejbro", "Broen er gammel."), "Tuborgvej, udskiftning af vejbro");
  assert.equal(heltNavn("Hovedentreprise", ""), "Hovedentreprise");
  assert.ok(heltNavn("Totalentreprise", "Ny skole med idrætshal og ".repeat(9)).length < 110);
});

test("kun den nyeste udgave af et udbud gælder", () => {
  const u = (id, art, titel, dato, k = "koebenhavn") => ({ id, art, titel, dato, k: [k] });
  const l = maerkAfloest([u("1", "kommer", "Sundby Idrætspark - ny svømmehal", "2026-09-16"), u("2", "aaben", "Sundby Idrætspark, ny svømmehal", "2026-10-29"), u("3", "aaben", "Sundby Idrætspark ny svømmehal", "2026-11-05"),
    u("4", "kommer", "Ny skole", "2026-12-01"), u("5", "vundet", "Ny skole", "2026-08-01"), u("6", "aaben", "Ny skole", "2026-12-20", "vejle")]);
  assert.deepEqual(l.map((x) => x.er), ["3", "3", undefined, undefined, undefined, undefined]);
  // Sluttede uden vinder og kom igen samme dag; og en tildeling lukker det åbne
  assert.deepEqual(maerkAfloest([u("852929-2026", "vundet", "Evalueringer", "2026-12-08"), u("853450-2026", "aaben", "Evalueringer", "2026-12-08"), u("827116-2026", "aaben", "Evalueringer", "2026-11-27")]).map((x) => x.er), [undefined, undefined, "853450-2026"]);
  assert.deepEqual(maerkAfloest([u("9-2026", "aaben", "Bro", "2026-08-06"), u("878265-2026", "vundet", "Bro", "2026-12-17"), u("878266-2026", "vundet", "Bro", "2026-12-18")]).map((x) => x.er), ["878266-2026", undefined, undefined]);
});

test("mail og telefon, som TED skriver dem", () => {
  assert.deepEqual(kontakt({ "organisation-email-buyer": ["Udbud@example.test"], "organisation-tel-buyer": ["+45 33665600"] }), { mail: "udbud@example.test", tlf: "33 66 56 00" });
  assert.deepEqual(kontakt({ "organisation-tel-buyer": ["3366 5600", "+45 11 22 33 44"] }), { tlf: "33 66 56 00" });
  assert.equal(kontakt({ "organisation-email-buyer": ["<script>@x"], "organisation-tel-buyer": ["112"] }), null); assert.equal(kontakt({}), null);
});

test("kommunens navn uden store bogstaver", () => {
  assert.equal(udenRaab("KØBENHAVNS KOMMUNE, Klima-, Miljø- og Teknikforvaltningen"), "Københavns Kommune, Klima-, Miljø- og Teknikforvaltningen");
  assert.equal(udenRaab("AARHUS KOMMUNE"), "Aarhus Kommune"); assert.equal(udenRaab("ÆRØ KOMMUNE"), "Ærø Kommune");
  for (const t of ["Københavns Kommune - KEJD", "HOFOR A/S"]) assert.equal(udenRaab(t), t);
});
