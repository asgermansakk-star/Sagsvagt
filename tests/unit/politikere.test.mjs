// Politikere, man kan følge (avis/politikere.mjs): partimærket og at en politiker kun er "nævnt" uden for deltagerlisterne
import { test } from "node:test";
import assert from "node:assert/strict";
import { parti, naevnt, navnSlug } from "../../avis/politikere.mjs";

test("partiet får sit listebogstav, også når kilden staver navnet langt", () => {
  assert.equal(parti("Venstre, Danmarks Liberale Parti").bogstav, "V");
  assert.equal(parti("Enhedslisten").bogstav, "Ø");
  assert.equal(parti("Socialistisk Folkeparti").bogstav, "F");
  assert.equal(parti("Danmarksdemokraterne").bogstav, "Æ");
  assert.equal(parti("Frie Grønne").bogstav, "Q");
  assert.equal(parti("Uden for folketingsgrupperne").bogstav, "", "intet bogstav: mærket viser initialerne");
  assert.equal(parti("Radikale Venstre").bogstav, "B", "Radikale Venstre er ikke Venstre");
});

test("en deltagerliste tæller ikke som at være nævnt", () => {
  const navn = "Charlotte Lund";
  const liste = { titel: "Lokalplan", afsnit: [{ tekst: "I mødet deltog:\n\nAmran Daahir Schøler (Ø), Charlotte Lund (Ø), Emma Bach (Ø), Gorm Anker Gunnarsen (Ø)" }] };
  const linjer = { titel: "Budget", afsnit: [{ tekst: "Overborgmester Sisse Marie Welling (F)\n\nCharlotte Lund (Ø)\n\nMikkel Bjørn (O)" }] };
  const rigtig = { titel: "Medlemsforslag", afsnit: [{ tekst: "Medlemsforslaget er stillet af Charlotte Lund på vegne af Enhedslisten." }] };
  assert.equal(naevnt(navn, liste), false);
  assert.equal(naevnt(navn, linjer), false);
  assert.equal(naevnt(navn, rigtig), true);
});

test("adressen er navnet uden danske bogstaver og accenter", () => {
  assert.equal(navnSlug("Karina Vestergård Madsen"), "karina-vestergaard-madsen");
  assert.equal(navnSlug("Sjúrður Skaale"), "sjurdur-skaale");
  assert.equal(navnSlug("Jens-Kristian Lütken"), "jens-kristian-lutken");
});
