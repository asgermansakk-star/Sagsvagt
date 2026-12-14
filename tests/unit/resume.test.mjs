// Resuméer i almindeligt sprog: de automatiske tjek, der sender et resumé tilbage til rettelse (avis/resume-ai.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { tjek, problemer, datoerI, skrivMedTjek, falskKlient, SYSTEM } from "../../avis/resume-ai.mjs";

const kilde = (type = "referat", dato = "2026-11-25") => `Titel: Prøve (2. behandling)\n\nUdvalg: Musikudvalget\n\nDato: ${dato}\n\nType: ${type}\n\n## Beslutning\nIndstillingen blev godkendt. Der er 3 punkter.`;
const r = (x = {}) => ({ overskrift: "Udvalget sagde ja", resume: ["Udvalget sagde ja til 3 punkter."], status: "Udvalget sagde ja.", naeste: "", ...x });

test("Et godt resumé giver ingen problemer", () => {
  assert.deepEqual(problemer(r(), tjek(r(), kilde())), []);
});

test("\"Til efterretning\" og \"tiltrådte\" er fagord", () => {
  const x = r({ status: "Udvalget tog sagen til efterretning og tiltrådte forslaget." });
  const t = tjek(x, kilde());
  assert.deepEqual(t.fagord.sort(), ["efterretning", "tiltrådt"]);
});

test("Kommunens forkortelser fanges, men ikke i en parentes efter navnet eller i andre ord", () => {
  assert.deepEqual(tjek(r({ resume: ["BIU og KL godkendte det."] }), kilde()).forkortelser, ["BIU", "KL"]);
  assert.deepEqual(tjek(r({ resume: ["Teknik- og Miljøforvaltningen (TMF) og KLIMA-gruppen og HOFOR svarer."] }), kilde()).forkortelser, []);
});

test("Status på mere end to sætninger og sætninger om referatet fanges", () => {
  const t = tjek(r({ status: "Udvalget sagde ja. Referatet viser, at mødet er holdt. Det var godt." }), kilde());
  assert.equal(t.statusSaetninger, 3);
  assert.equal(t.meta, true);
  assert.equal(problemer(r(), t).length, 2);
  assert.equal(tjek(r({ status: "Udvalget gav 3 kr. Referatet viser ikke, hvordan medlemmerne stemte." }), kilde()).meta, true);
});

test("\"Næste\" i et referat må ikke handle om mødets dag eller tiden før", () => {
  assert.deepEqual(tjek(r({ naeste: "Sagen behandles for anden gang den 25. november 2026." }), kilde()).fortid, ["2026-11-25"]);
  assert.deepEqual(tjek(r({ naeste: "Fristen er 3. december." }), kilde()).fortid, []);
  // En dagsorden er et møde, der kommer, så her tjekkes det ikke
  assert.deepEqual(tjek(r({ naeste: "Mødet er 25. november." }), kilde("dagsorden")).fortid, []);
  assert.deepEqual(datoerI("1. januar 2027 og 9. marts", "2026"), ["2027-01-01", "2026-03-09"]);
});

test("Reglerne siger, at 2. behandling er den sidste, og at Borgerrepræsentationen forklares", () => {
  assert.match(SYSTEM, /2\. behandling.*sidste gang/);
  assert.match(SYSTEM, /Borgerrepræsentationen \(Københavns byråd\)/);
});

test("Et resumé med fejl bliver rettet én gang", async () => {
  const s = { titel: "Prøve", udvalg: "U", dato: "2026-11-25", type: "referat", afsnit: [{ titel: "Beslutning", tekst: "Godkendt." }] };
  const v = await skrivMedTjek(falskKlient(), "claude-haiku-5-5", s);
  assert.equal(v.forsoeg, 2);
  assert.deepEqual(v.problemer, []);
});
