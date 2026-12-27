// Kommunernes titler uden deres egen orden (22/12-2026): punktnumre, faste bogstavkoder, klokkeslæt og "Beslutning." foran. Det,
// der er en del af titlen, bliver stående: "1. behandling", "2. budgetopfølgning" og et partibogstav efter et navn.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.BYG_SOM_MODUL = "1";
const { kommuneTitel, titelRegler } = await import("../../avis/byg.mjs");

const gentag = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test("faste koder sidst i titlen skæres fra i de kommuner, der bruger dem", () => {
  const slagelse = titelRegler([...gentag(60, (i) => `Sag nummer ${i} (B)`), ...gentag(20, (i) => `Emne ${i} (D)`), ...gentag(20, (i) => `Andet ${i}`)]);
  assert.deepEqual([...slagelse.koder].sort(), ["B", "D"]);
  assert.equal(kommuneTitel("Takster på botilbudsområdet 2027 (B)", false, "", slagelse), "Takster på botilbudsområdet 2027");
  assert.equal(kommuneTitel("Status på strategien (D)", false, "", slagelse), "Status på strategien");
  // (F) er ikke en fast kode her, men et parti
  assert.equal(kommuneTitel("Omkonstituering i Socialistisk Folkeparti (F)", false, "", slagelse), "Omkonstituering i Socialistisk Folkeparti (F)");
  // En kommune med få koder rører vi ikke
  const kolding = titelRegler([...gentag(300, (i) => `Sag ${i}`), "Udtræden af udvalget, Jens Jensen (A)", "Forslag fra (A)"]);
  assert.equal(kolding.koder.size, 0);
  assert.equal(kommuneTitel("Forslag fra Jens Jensen (A)", false, "", kolding), "Forslag fra Jens Jensen (A)");
});

test("punktnumre skæres fra, men rækkefølgen i en sag bliver stående", () => {
  const silkeborg = titelRegler([...gentag(40, (i) => `${i + 2}. Orientering om sag ${i}`), ...gentag(60, (i) => `Sag ${i}`)]);
  assert.equal(silkeborg.punktnumre, true);
  assert.equal(kommuneTitel("5. Orientering om forprojekt om skoletilhør", false, "", silkeborg), "Orientering om forprojekt om skoletilhør");
  for (const t of ["1. behandling af budget 2027-2030", "2. budgetopfølgning 2026", "3. kvartal 2026", "1. og 2. behandling af lokalplan 12", "1. maj i Fælledparken"])
    assert.equal(kommuneTitel(t, false, "", silkeborg), t);
  // Uden faste numre i kommunen: kun når tallet er sagens eget punktnummer
  const uden = titelRegler(gentag(100, (i) => `Sag ${i}`));
  assert.equal(kommuneTitel("7. Integration i Ry", false, "", { ...uden, punkt: 7 }), "Integration i Ry");
  assert.equal(kommuneTitel("7. Integration i Ry", false, "", { ...uden, punkt: 3 }), "7. Integration i Ry");
});

test("klokkeslæt, 'Beslutning.' og en overklippet parentes hører ikke med", () => {
  assert.equal(kommuneTitel("17.05 - 17.25 Handicappolitik: Godkendelse af organisering", false, ""), "Handicappolitik: Godkendelse af organisering");
  assert.equal(kommuneTitel("17.40 - 17.55: Udbud af diabetesprodukter 2027", false, ""), "Udbud af diabetesprodukter 2027");
  assert.equal(kommuneTitel("Kl. 10.30 - Status på arbejdet med specialskolen", false, ""), "Status på arbejdet med specialskolen");
  assert.equal(kommuneTitel("Beslutning. Maglebjergskolens fysiske rammer", false, ""), "Maglebjergskolens fysiske rammer");
  assert.equal(kommuneTitel("Sagsbehandlingstider i Center for Handicap (B9", false, ""), "Sagsbehandlingstider i Center for Handicap");
  assert.equal(kommuneTitel("800.000 kr. fra kunst skal gå til letbanen", false, ""), "800.000 kr. fra kunst skal gå til letbanen");
});

test("sagens vej gennem udvalgene sidst i titlen skæres fra, men forkortelser, titlen selv forklarer, bliver stående", () => {
  const samsoe = titelRegler([...gentag(6, (i) => `Sag ${i} - TU`), ...gentag(20, (i) => `Emne ${i}`)]);
  assert.equal(kommuneTitel("Ansøgning om Marin Naturnationalpark - TU-ØU-KB", false, "", samsoe), "Ansøgning om Marin Naturnationalpark");
  assert.equal(kommuneTitel("Tredje budgetopfølgning 2026 - TU - ØU", false, "", samsoe), "Tredje budgetopfølgning 2026");
  assert.equal(kommuneTitel("Udbud af den kollektive trafik - TU", false, "", samsoe), "Udbud af den kollektive trafik");
  assert.equal(kommuneTitel("Budget og takster for dagplejen (BU - ØK - BY)", false, ""), "Budget og takster for dagplejen");
  for (const t of ["Særligt Tilrettelagt Ungdomsuddannelse (STU)", "Kortlægning af grundvandet (BNBO)", "Besøg på MOSS", "Samarbejde med Pædagogisk Psykologisk Rådgivning (PPR)"]) assert.equal(kommuneTitel(t, false, "", samsoe), t);
});

test("sagstypen bagest, dagsordenens tidsplan og stjerner er ikke en del af titlen", () => {
  assert.equal(kommuneTitel("Lokale udbygningsmuligheder i Ledøje - beslutning", false, ""), "Lokale udbygningsmuligheder i Ledøje");
  assert.equal(kommuneTitel("UNESCO - orientering", false, ""), "UNESCO - orientering", "ellers er der ikke nok tilbage");
  assert.equal(kommuneTitel("Handicaprådets møder 2027 (kl. 17.25-17.45)", false, ""), "Handicaprådets møder 2027");
  assert.equal(kommuneTitel("Status på planen (20 min. kl. 13.35-13.55)", false, ""), "Status på planen");
  assert.equal(kommuneTitel("Princip for madkultur (30 min.)", false, ""), "Princip for madkultur");
  assert.equal(kommuneTitel("Nærsundhedsplan: næste skridt #", false, ""), "Nærsundhedsplan: næste skridt");
  assert.equal(kommuneTitel("Genoptagelse: Beslutning – Sag om ny skaterpark Genoptagelse", false, ""), "Sag om ny skaterpark");
  assert.equal(kommuneTitel("Budget 2027-2030", false, ""), "Budget 2027-2030");
  // En side, der er udgivet, må ikke forsvinde, fordi titlen uden tilføjelsen ligner mødeteknik
  assert.equal(kommuneTitel("Orientering (ÆOS)", false, "", { udvalg: new Set(["ÆOS"]) }), "Orientering (ÆOS)");
  assert.equal(kommuneTitel("Evt. - kl. 16:20-16:30", false, ""), "Evt. - kl. 16:20-16:30");
});
