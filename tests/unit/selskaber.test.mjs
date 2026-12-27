// Bjarvik: pengene bag byen (avis/selskaber.mjs). Asger 24/12-2026: listen skal selv finde nye selskaber i kommunens sager.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { findSelskaber, hold, saetningerI, kanStaaAlene } from "../../avis/selskaber.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const D = JSON.parse(laes("avis/selskaber.json"));
const sag = (id, tekst, mere = {}) => ({ id, titel: "Forslag til lokalplan", dato: "2026-12-01", udvalg: "Økonomiudvalget", url: `sag/${id}.html`, afsnit: [{ tekst }], ...mere });
const navne = (l) => findSelskaber(l, D).map((x) => x.navn);

test("et nyt selskab findes på A/S og P/S, uden at det står på nogen liste", () => {
  const [x] = findSelskaber([sag("a", "Bygherre Nordlyst Boliger A/S ønsker at opføre 200 almene boliger på grunden ved havnen.")], D);
  assert.deepEqual([x.navn, x.sag, x.url], ["Nordlyst Boliger", "a", "sag/a.html"]);
  assert.equal(x.tekst, "Bygherre Nordlyst Boliger A/S ønsker at opføre 200 almene boliger på grunden ved havnen.");
});
test("fonde, bydele, haller og kommunens egne selskaber er ikke selskaber", () => {
  for (const t of ["Projektet er finansieret af Novo Nordisk Fonden og skal løbe i to år fra januar.", "Forvaltningen er i dialog med Carlsberg Byen om mulige projekter på private fællesveje.",
    "Udvalget har været til møde i Hafnia-hallen, og der blev talt om idrætsbyen i Valby.", "HOFOR Fjernvarme A/S har søgt om en ny ledning gennem parken til næste sommer.",
    "Lokalplan Carlsberg II er udpeget som principiel sag, og den har givet mange høringssvar."]) assert.deepEqual(navne([sag("a", t)]), [], t);
});
test("borgeres breve, rutinesager og ufuldstændige sætninger bruges ikke", () => {
  const t = "Selskabet Støjberg Byg A/S har larmet hver nat, og naboerne er meget trætte af det.";
  assert.deepEqual(navne([sag("a", t, { titel: "Henvendelser til lokaludvalget" })]), []);
  assert.deepEqual(navne([sag("a", t, { rutine: true })]), []);
  for (const s of ["• Tilskud til Nordlyst A/S", "Nordlyst A/S, Sydlyst A/S og andre", "Det har Nordlyst A/S sagt ja til, og derfor kan arbejdet begynde til foråret."]) assert.equal(kanStaaAlene(s), false, s);
});
test("hvert selskab står der én gang med sin nyeste sag, og en sag giver ét selskab", () => {
  const l = findSelskaber([sag("gammel", "Jeudan ønsker at bygge flere boliger på grunden bag hospitalet.", { dato: "2026-03-01" }), sag("ny", "Jeudan søger om at rive den gamle bygning ned og bygge en ny.", { dato: "2026-11-01" }),
    sag("to", "Skanska og Nordlyst A/S har udarbejdet en samlet plan for det store område.", { dato: "2026-12-02" })], D);
  assert.deepEqual(l.map((x) => [x.navn, x.sag]), [["Skanska", "to"], ["Jeudan", "ny"]]);
});
test("sager ældre end grænsen er ikke med", () => assert.equal(findSelskaber([sag("a", "Jeudan ønsker at bygge flere boliger på grunden bag hospitalet.")], D, { siden: "2026-12-02" }).length, 0));
test("en linje, der er knækket i referatet, samles", () => assert.deepEqual(saetningerI("Overskrift\nBy &\nHavn og Skanska har lavet\nen plan. Den er ny."), ["Overskrift", "By & Havn og Skanska har lavet en plan.", "Den er ny."]));

test("et tal og dets enhed, og A/S og P/S, knækker ikke over to linjer", () => {
  assert.equal(hold("Harbour P/S bygger mellem 25 m og 120 m, ca. 62.500 m², for 3 mio. kr. og 5 pct. mere"), "Harbour P/\u2060S bygger mellem 25\u00a0m og 120\u00a0m, ca. 62.500\u00a0m², for 3\u00a0mio.\u00a0kr. og 5\u00a0pct. mere");
  assert.equal(hold("I 2027 mødes 12 mennesker, og de kræver 40 meter."), "I 2027 mødes 12 mennesker, og de kræver 40 meter.");
});

test("den byggede liste har hele sætninger fra sager, der findes, og ingen kurser eller råd", { skip: !existsSync(new URL("../../assets/selskaber.json", import.meta.url)) }, () => {
  const { selskaber } = JSON.parse(laes("assets/selskaber.json")), side = laes("bjarvik.html"), fri = new Set(Object.values(D.tekster).map(hold));
  assert.ok(selskaber.length >= 5);
  for (const x of selskaber) {
    assert.ok(existsSync(new URL(`../../${x.url}`, import.meta.url)), x.url);
    assert.ok(fri.has(x.tekst) || kanStaaAlene(x.tekst), x.tekst);
    assert.doesNotMatch(x.tekst, /\bkurs(en|mål)\b|\bpoint\b|\baktien\b/i);
    assert.ok(side.includes(`href="${x.url}"`), x.navn);
  }
  assert.match(side, /ikke råd om at købe eller sælge aktier/);
  assert.match(laes("index.html"), /id="bjarvik"/);
});
