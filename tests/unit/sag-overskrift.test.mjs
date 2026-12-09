// Kommunernes interne mærker foran overskriften (udenPraefiks() og berig() i avis/byg.mjs). Titlerne er rigtige titler
// fra data/ (9/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig, udenPraefiks } = await import("../../avis/byg.mjs");

test("sagstypen foran titlen skæres fra, også med bindestreg og ikke kun med kolon", () => {
  assert.equal(udenPraefiks("Beslutningssag - Udkast til Masterplan for bymidten i Vordingborg"), "Udkast til Masterplan for bymidten i Vordingborg");
  assert.equal(udenPraefiks("Orienteringssag - Børnesagsbarometeret 2026"), "Børnesagsbarometeret 2026");
  assert.equal(udenPraefiks("Beslutningssag - partnerskabsaftale med Fonden destination Møns Klint om Dark Sky Møn"), "Partnerskabsaftale med Fonden destination Møns Klint om Dark Sky Møn");
  assert.equal(udenPraefiks("Orientering - Status på udmøntningsplan 2026-2029"), "Status på udmøntningsplan 2026-2029");
  assert.equal(udenPraefiks("Orientering – Igangsættelsen af prøvehandlingen Tværfagligt Forum"), "Igangsættelsen af prøvehandlingen Tværfagligt Forum");
  assert.equal(udenPraefiks("Orientering: Marin Naturnationalpark Øresund"), "Marin Naturnationalpark Øresund");
  assert.equal(udenPraefiks("Temadrøftelse: Frivilligcenter Odsherred"), "Frivilligcenter Odsherred");
  assert.equal(udenPraefiks("Godkendelse - Nordjysk Socialaftale 2027-2028"), "Nordjysk Socialaftale 2027-2028");
  assert.equal(udenPraefiks("Prøvehandlinger fra Velfærdsaftalen (Orienteringssag)"), "Prøvehandlinger fra Velfærdsaftalen");
});

test("udvalgets forkortelse skæres fra, når kommunen bruger den som mærke", () => {
  const lejre = new Set(["TMB", "BU", "KB", "SSÆ", "KF", "JAI", "EKLT", "FOU"]);
  assert.equal(udenPraefiks("KB - Orientering november 2026", lejre), "Orientering november 2026");
  assert.equal(udenPraefiks("TMB – Ændring af varmeplan for Nørre Hvalsø", lejre), "Ændring af varmeplan for Nørre Hvalsø");
  assert.equal(udenPraefiks("BU - Ny økonomisk tildelingsmodel til SFO", lejre), "Ny økonomisk tildelingsmodel til SFO");
  assert.equal(udenPraefiks("SSÆ - Godkendelse af dagsorden", lejre), "Godkendelse af dagsorden");
});

test("rigtige ord og navne bliver stående", () => {
  // Forkortelser, kommunen kun bruger en enkelt gang, er navne og ikke udvalgets mærke
  assert.equal(udenPraefiks("DI - undersøgelse af kommunernes erhvervsklima 2026", new Set(["FIBU"])), "DI - undersøgelse af kommunernes erhvervsklima 2026");
  assert.equal(udenPraefiks("DTU - anmodning om fritagelse fra grundskyld"), "DTU - anmodning om fritagelse fra grundskyld");
  assert.equal(udenPraefiks("HOFOR – oprettelse af et indkøbsfællesskab for biomasse"), "HOFOR – oprettelse af et indkøbsfællesskab for biomasse");
  // Ord, der begynder som en sagstype, og sagstypen uden mærke bagefter
  assert.equal(udenPraefiks("Orienteringssager"), "Orienteringssager");
  assert.equal(udenPraefiks("Orientering om vintertjenesten"), "Orientering om vintertjenesten");
  assert.equal(udenPraefiks("Godkendelse af budget til gennemførsel af projektet"), "Godkendelse af budget til gennemførsel af projektet");
  assert.equal(udenPraefiks("Høring - Kvalitetsstandard og serviceinformation for 2027"), "Høring - Kvalitetsstandard og serviceinformation for 2027");
  assert.equal(udenPraefiks("Temadag - Studietur til Handicaporganisationernes Hus"), "Temadag - Studietur til Handicaporganisationernes Hus");
  assert.equal(udenPraefiks("Tilsyn - Borgerteam 12 - Ahl/Øer Øst"), "Tilsyn - Borgerteam 12 - Ahl/Øer Øst");
  assert.equal(udenPraefiks("Budget 2027-2030 - 2. behandling af budgettet"), "Budget 2027-2030 - 2. behandling af budgettet");
});

test("berig() bruger den rensede overskrift", () => {
  const s = berig({ id: "vordingborg-1", nr: 1, type: "referat", dato: "2026-12-02", kommune: "Vordingborg", udvalg: "Økonomiudvalget", bilag: [],
    titel: "Beslutningssag - Kommuneplanstrategi 2026", afsnit: [{ titel: "Beslutning", tekst: "Godkendt." }] });
  assert.equal(s.titel, "Kommuneplanstrategi 2026");
});
