// PDF-læseren (avis/hent-firstagenda.mjs) på små udsnit af rigtige mødetekster fra de kommuner, der var i stykker i
// december 2026. Udsnittene ligger i tests/unit/fixtures/parser/ (forkortet, uden mødedeltagere og andre navne).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePdf, delVedSidetaeller, parserFor } from "../../avis/hent-firstagenda.mjs";

const fixtur = (navn) => readFileSync(join(import.meta.dirname, "fixtures", "parser", `${navn}.txt`), "utf8");
const afsnit = (p, titel) => p.afsnit.find((a) => a.titel === titel)?.tekst;
const titler = (m) => m.punkter.map((p) => [p.nr, p.titel]);

test("Aarhus: \"BESLUTNINGER\" er mødets beslutning, \"BESLUTNINGSPUNKTER\" er indstillingen", () => {
  const m = parsePdf(fixtur("aarhus"));
  assert.equal(m.type, "referat");
  assert.deepEqual(titler(m), [
    [1, "Referat fra Magistratens møde den 1. december 2026"],
    [2, "Ændring af Aarhus Kommunes restaurationsplan"],
    [3, "Til skriftlig orientering: Trivselsmåling 2026"],
  ]);
  assert.equal(afsnit(m.punkter[0], "Beslutning"), "Godkendt.");
  assert.match(afsnit(m.punkter[1], "Beslutning"), /^Fremsendes til Aarhus Byråd/);
  assert.match(afsnit(m.punkter[1], "Indstilling"), /offentlig høring/);
  // "TIDLIGERE BESLUTNINGER" må ikke blive til mødets beslutning
  assert.equal(m.punkter[1].afsnit.filter((a) => a.titel === "Beslutning").length, 1);
  assert.ok(!afsnit(m.punkter[1], "Beslutning").includes("2022"));
  assert.match(afsnit(m.punkter[2], "Beslutning"), /^Orientering givet\./);
});

test("Allerød: feltet \"Punkttype: Beslutning\" er ikke beslutningen", () => {
  const m = parsePdf(fixtur("alleroed"));
  assert.equal(m.punkter.length, 2);
  for (const p of m.punkter) assert.equal(p.afsnit.filter((a) => a.titel === "Beslutning").length, 1);
  assert.equal(afsnit(m.punkter[0], "Beslutning"), "Orienteringen taget til efterretning.");
  assert.equal(afsnit(m.punkter[1], "Beslutning"), "Økonomiudvalget indstiller til byrådet, at forslaget godkendes.");
  // "Tema" er sagens resumé og må ikke gå tabt
  assert.match(afsnit(m.punkter[1], "Resumé"), /^Økonomiudvalget og Byrådet skal tage stilling/);
  assert.match(afsnit(m.punkter[1], "Kompetence"), /Byrådet har kompetence/);
});

test("Skive: punkter nummereret \"1. (Offentlig) Titel\"", () => {
  const m = parsePdf(fixtur("skive"));
  assert.deepEqual(titler(m), [[1, "Orientering om indsatsen Seniorstyrken"], [2, "Kommunegaranti til Skive Vand 2026"]]);
  assert.equal(afsnit(m.punkter[0], "Beslutning"), "Orienteringen blev taget til efterretning.");
  assert.equal(afsnit(m.punkter[1], "Beslutning"), "Indstillingen fra Økonomiudvalget tiltrædes.");
  // Økonomiudvalgets behandling ugen før er ikke byrådets beslutning
  assert.equal(afsnit(m.punkter[1], "Behandling i Økonomiudvalget 17. november 2026"), "Indstillingen fra Økonomisk Sekretariat anbefales.");
});

test("Varde: punkter nummereret \"1. (Åben) Titel\" og en afkortet titel i indholdsfortegnelsen", () => {
  const m = parsePdf(fixtur("varde"));
  assert.equal(m.type, "dagsorden");
  assert.deepEqual(titler(m), [
    [1, "Godkendelse af dagsorden"],
    [2, "Fastlæggelse af rammer for befordringsgodtgørelse"],
    [3, "Microsofts erklæring om dialog og kompensation for ansøgninger om datacentre ved Tinghøj og Lunde"],
  ]);
  assert.match(afsnit(m.punkter[2], "Indstilling"), /tages til efterretning/);
});

test("Vordingborg: afkortede titler uden prikker klistrer ikke punkterne sammen", () => {
  const m = parsePdf(fixtur("vordingborg"));
  assert.deepEqual(titler(m), [
    [1, "Beslutningssag - Godkendelse af dagsorden"],
    [2, "Beslutningssag - Ansøgning om anlægsbevilling og frigivelse af rådighedsbeløb til parkering Vordingborg bymidte"],
    [3, "Beslutningssag - Ansøgning om anlægsbevilling og frigivelse af rådighedsbeløb til renovering af belægninger på kommunale arealer"],
    [4, "Orienteringssag - Færgen Ida sæson 2026"],
  ]);
  for (const p of m.punkter) assert.equal(p.afsnit.filter((a) => a.titel === "Beslutning").length, 1);
  assert.ok(!JSON.stringify(m.punkter[1]).includes("belægninger på kommunale"));
});

test("Esbjerg: titlerne står kun i indholdsfortegnelsen; teksten deles ved sidetællerne", () => {
  const m = parsePdf(fixtur("esbjerg"));
  assert.deepEqual(titler(m), [
    [1, "Godkendelse af dagsorden"],
    [2, "Indstilling om antagelse af revisor efter endt udbud"],
    [3, "Ansøgning om dispensation til ophævelse af forpligtende samarbejde mellem Fanø Kommune og E"],
  ]);
  const p = m.punkter[1];
  // Sidefoden "1/2" hang på en linje ("… vurderet til1/2"); brøken "ca. 1/2" i teksten må ikke dele punktet
  assert.match(afsnit(p, "Sagsfremstilling"), /markedskonform/);
  assert.match(afsnit(p, "Resumé"), /^Kommunens kontrakt/);
  // "Beslutning Byrådet 26.10.2026" er mødets beslutning, udvalgets fra ugen før er en tidligere behandling
  assert.equal(afsnit(p, "Beslutning"), "Godkendt.");
  assert.ok(p.afsnit.some((a) => /^Behandling i Økonomi & bosætningsudvalget 19\. oktober 2026$/i.test(a.titel)));
  assert.match(afsnit(m.punkter[2], "Resumé"), /^Fanø Kommune har anmodet/);
});

test("Fanø: et lukket punkts side uden sidetæller og \"Beslutningshistorik\"", () => {
  const m = parsePdf(fixtur("fanoe"));
  assert.deepEqual(titler(m), [[1, "Godkendelse af dagsordensforslag"], [2, "Orientering: Regnskab for Musikkens Hus 2025"], [4, "Meddelelser"]]);
  assert.equal(afsnit(m.punkter[1], "Beslutning"), "Taget til efterretning.");
  assert.equal(afsnit(m.punkter[1], "Behandling i Teknikudvalget 26. oktober 2026"), "Fremsendes til Økonomiudvalget med anbefaling.");
  // Det lukkede punkts tekst må ikke komme med i "Meddelelser"
  assert.ok(!JSON.stringify(m.punkter[2]).includes("Alkoholbevilling"));
  assert.equal(afsnit(m.punkter[2], "Beslutning"), "Borgmesteren orienterede om likviditeten.");
});

test("delVedSidetaeller giver ingenting, når tællerne ikke passer med indholdsfortegnelsen", () => {
  const titel = (t, side) => ({ titel: t, side });
  const tekst = "\nResumé\nA\n1/1\nResumé\nB\n1/2\nmere\n2/2\n";
  assert.equal(delVedSidetaeller(tekst, 0, [titel("A", 3), titel("B", 4)]).length, 2);
  // For mange sider i forhold til indholdsfortegnelsen (A fylder 1 side, men tælleren siger 2)
  assert.deepEqual(delVedSidetaeller("\nA\n1/2\nA\n2/2\nB\n1/1\n", 0, [titel("A", 3), titel("B", 4)]), []);
  // Forkert antal dele
  assert.deepEqual(delVedSidetaeller(tekst, 0, [titel("A", 3), titel("B", 4), titel("C", 6)]), []);
  // En tæller på en linje for sig, der springer over en side
  assert.deepEqual(delVedSidetaeller("\nA\n1/3\nA\n3/3\n", 0, [titel("A", 3)]), []);
  // Tekst efter sidste sidetæller
  assert.deepEqual(delVedSidetaeller(`${tekst}${"x".repeat(300)}`, 0, [titel("A", 3), titel("B", 4)]), []);
});

test("Kun de kommuner, hvis PDF'er parseren nu læser anderledes, læses igen", () => {
  for (const k of ["aarhus", "alleroed", "skive", "varde", "vordingborg", "esbjerg", "fanoe"]) assert.ok(parserFor(k) > parserFor("odense"), k);
  assert.equal(parserFor("odense"), parserFor("gentofte"));
});
