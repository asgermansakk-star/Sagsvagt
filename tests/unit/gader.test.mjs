// "Søg din gade" (avis/gader.mjs og assets/gadesoeg.js, 22/12-2026): gadenavnene i sagernes tekst, og søgningen i browseren.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { gaderI, samlGader, noegle } from "../../avis/gader.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const navne = (t) => gaderI(t).map(([, n]) => n);

test("gader med vejendelse, navne i flere ord og forkortelser findes i teksten", () => {
  assert.deepEqual(navne("Cykelsti på Frederikssundsvej og Gl. Kongevej."), ["Frederikssundsvej", "Gl. Kongevej"]);
  assert.deepEqual(navne("Børnehuset på Poul Martin Møllers Vej, 8000 Aarhus"), ["Poul Martin Møllers Vej"]);
  assert.deepEqual(navne("H.C. Andersens Boulevard og Østre Ringgade"), ["H.C. Andersens Boulevard", "Østre Ringgade"]);
  assert.deepEqual(navne("Frederikssundsvejs beboere"), ["Frederikssundsvej"], "ejefalds-s er ikke en del af navnet");
  assert.deepEqual(navne("Beslutningstema\nAlle medlemmer deltog"), [], "et linjeskift skiller");
  assert.deepEqual(navne("vejen, gaden og pladsen"), [], "almindelige ord med småt er ikke gader");
});

const saml = (tekster, smaa = new Map(), almindelige = new Set()) => [...samlGader(tekster.map((tekst, i) => ({ id: `s${i}`, tekst })), smaa, almindelige).values()].map((o) => [o.navn, o.ids.size]);

test("ord foran, der hører til navnet, kommer med, og institutioner og småord gør ikke", () => {
  assert.deepEqual(saml(["Lys på Valby Langgade", "Træer på Valby Langgade"]), [["Valby Langgade", 2]]);
  assert.deepEqual(saml(["Plejehjemmet Tycho Brahes Vej"]), [["Tycho Brahes Vej", 1]]);
  assert.deepEqual(saml(["På Borups Plads skal der være torv"]), [["Borups Plads", 1]]);
});

test("legepladser, adgangsveje og andre almindelige ord bliver ikke til gader", () => {
  assert.deepEqual(saml(["Legepladsen lukkes. Adgangsvejen flyttes. Genbrugsplads på Industrivej"]), [["Industrivej", 1]]);
  assert.deepEqual(saml(["Festskoven Udsigtsparken"], new Map([["udsigtsparken", 9]])), [], "står ordet oftest med småt, er det ikke et navn");
});

test("samme gade skrevet på flere måder er én gade", () => {
  assert.equal(noegle("Gl. Kongevej"), noegle("Gammel Kongevej"));
  assert.equal(noegle("Skt. Pauls Plads"), noegle("Sankt Pauls Plads"));
  assert.equal(noegle("Vollsmose Alle"), noegle("Vollsmose Allé"));
});

// Browserens søgning, kørt i en tom side
const vindue = {}; vm.runInNewContext(readFileSync(join(ROD, "assets", "gadesoeg.js"), "utf8"), { window: vindue, document: { querySelectorAll: () => [] }, localStorage: { getItem: () => null }, JSON, String, Math, encodeURIComponent });
const G = vindue.svGade;
const data = G.forbered({ k: [["koebenhavn", "København"], ["aarhus", "Aarhus"], ["vejle", "Vejle"]], g: [["Vestergade", 1, 5], ["Vestergade", 2, 9], ["Vesterbrogade", 0, 7], ["Gl. Kongevej", 0, 3], ["Nørre Allé", 1, 13]] });
const fund = (q, egen) => Array.from(G.soeg(data, q, egen), (v) => (v.type === "kommune" ? v.navn : `${v.navn}, ${v.kommune}`));

test("søgningen forstår kommune, husnummer, postnummer og stavemåder", () => {
  assert.equal(fund("vestergade")[0], "Vestergade, Vejle", "flest sager først");
  assert.equal(fund("vestergade", "aarhus")[0], "Vestergade, Aarhus", "ens egen kommune først");
  assert.deepEqual(fund("Vestergade 12, 2. tv, 8000 Aarhus C"), ["Vestergade, Aarhus"]);
  assert.deepEqual(fund("gammel kongevej"), ["Gl. Kongevej, København"]);
  assert.deepEqual(fund("nørre alle århus"), ["Nørre Allé, Aarhus"]);
  assert.equal(fund("vejle")[0], "Vejle", "en kommune kan også vælges");
  assert.deepEqual(fund("hittegade"), []);
});

test("et emne er noget andet end en gade: cykelsti kan søges i sagerne, Findesikkevej kan ikke", () => {
  for (const q of ["cykelsti", "vindmøller", "skole og SFO", "Risskov", "solceller"]) assert.equal(G.erEmne(q), true, q);
  for (const q of ["Findesikkevej", "Vestergade 12", "Nørre Allé", "sk", ""]) assert.equal(G.erEmne(q), false, q);
});

test("byerne i avis/byer.json hører til en rigtig kommune, og kommunens dobbeltnavn tæller ikke som byen", async () => {
  const { samlSteder } = await import("../../avis/gader.mjs");
  const byer = JSON.parse(readFileSync(join(ROD, "avis", "byer.json"), "utf8")), slugs = new Set(JSON.parse(readFileSync(join(ROD, "avis", "kommuner.json"), "utf8")).map((k) => k.slug));
  for (const [slug, l] of Object.entries(byer)) if (slug !== "om") { assert.ok(slugs.has(slug), slug); assert.equal(new Set(l).size, l.length, `dubletter i ${slug}`); }
  const sager = [{ id: "1", kort: "Ny skole i Faaborg" }, { id: "2", kort: "Budget for Faaborg-Midtfyn Kommune" }];
  assert.deepEqual([...samlSteder(sager, ["Faaborg"], "Faaborg-Midtfyn").values()].map((o) => [o.navn, [...o.ids]]), [["Faaborg", ["1"]]]);
});
