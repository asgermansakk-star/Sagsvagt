// Opsummeringen af robottens hentning (.github/scripts/hentestatus.mjs): hvad der fejlede, og om en hel kilde fejlede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { opsummer, forventede, hentet } from "../../.github/scripts/hentestatus.mjs";

const kommuner = [
  { slug: "aarhus", kommune: "Aarhus", aktiv: true },
  { slug: "esbjerg", kommune: "Esbjerg", aktiv: true },
  { slug: "lyngby-taarbaek", kommune: "Lyngby-Taarbæk", aktiv: true },
  { slug: "billund", kommune: "Billund", aktiv: false },
  { slug: "glostrup", kommune: "Glostrup", aktiv: true, system: "aabendagsorden" },
  { slug: "aalborg", kommune: "Aalborg", aktiv: true, system: "kommuneside" },
];
const ok = (...navne) => navne.map((n) => `${n}: 12 udvalg, 40 møder siden 2026-08-11, 2 nye eller ændrede\n  2026-12-08 Byrådet (referat): 7 punkter\n${n}: 7 punkter gemt, 812 i alt`).join("\n");
const alleOk = { kk: { outcome: "success" }, firstagenda: { outcome: "success" }, aabendagsorden: { outcome: "success" }, kommunesider: { outcome: "success" } };
const alleLogs = { kk: "Fandt 40 møder\nFærdig: 3 nye, 1 opdaterede, 3526 i alt", firstagenda: ok("Aarhus", "Esbjerg", "Lyngby-Taarbæk"), aabendagsorden: ok("Glostrup"), kommunesider: ok("Aalborg") };

test("hver kilde skal hente sine aktive kommuner", () => {
  assert.deepEqual(forventede(kommuner, "firstagenda"), ["Aarhus", "Esbjerg", "Lyngby-Taarbæk"]);
  assert.deepEqual(forventede(kommuner, "aabendagsorden"), ["Glostrup"]);
  assert.deepEqual(forventede(kommuner, "kommuneside"), ["Aalborg"]);
  assert.deepEqual([...hentet(alleLogs.firstagenda, "firstagenda")], ["Aarhus", "Esbjerg", "Lyngby-Taarbæk"]);
  assert.deepEqual([...hentet(alleLogs.kk, "kk")], ["København"]);
});

test("ingen fejl: ingen advarsel", () => {
  const { markdown, annoteringer } = opsummer({ trin: alleOk, logs: alleLogs, kommuner });
  assert.deepEqual(annoteringer, []);
  assert.match(markdown, /\| FirstAgenda \| 3 af 3 \| – \|/);
  assert.match(markdown, /Ingen fejl i hentningen/);
});

test("én kommune og et andet trin fejler: advarsel med navnene", () => {
  const logs = { ...alleLogs, firstagenda: ok("Aarhus", "Lyngby-Taarbæk") + "\nEsbjerg: fetch failed" };
  const trin = { ...alleOk, firstagenda: { outcome: "failure" }, medier: { outcome: "failure" }, natkort: { outcome: "success" } };
  const { markdown, annoteringer } = opsummer({ trin, logs, kommuner });
  assert.equal(annoteringer.length, 1);
  assert.match(annoteringer[0], /^::warning title=Hentetrin fejlede::FirstAgenda \(1: Esbjerg\); Find mediernes artikler om sagerne\./);
  assert.match(markdown, /\| FirstAgenda \| 2 af 3 \| Esbjerg \|/);
  assert.doesNotMatch(markdown, /HELE KILDEN FEJLEDE/);
});

test("hele FirstAgenda fejler: står øverst og som fejl", () => {
  const logs = { ...alleLogs, firstagenda: "Aarhus: fetch failed\nEsbjerg: fetch failed\nLyngby-Taarbæk: fetch failed" };
  const { markdown, annoteringer } = opsummer({ trin: { ...alleOk, firstagenda: { outcome: "failure" } }, logs, kommuner });
  assert.match(annoteringer[0], /^::error title=Hele kilden fejlede::FirstAgenda: ingen af 3 kommuner blev hentet/);
  assert.ok(markdown.indexOf("HELE KILDEN FEJLEDE: FirstAgenda") < markdown.indexOf("| Kilde |"));
  assert.match(markdown, /\| FirstAgenda \| 0 af 3 \| alle \|/);
});

test("København fejler uden log, og FirstAgenda springes over, når PDF-parseren fejler", () => {
  const trin = { ...alleOk, kk: { outcome: "failure" }, firstagenda: { outcome: "skipped" } };
  const { markdown, annoteringer } = opsummer({ trin, logs: { ...alleLogs, kk: undefined }, kommuner });
  assert.match(annoteringer[0], /^::error title=Hele kilden fejlede::København \(kk\.dk\)/);
  assert.match(markdown, /\| FirstAgenda \| sprunget over \| – \|/);
});
