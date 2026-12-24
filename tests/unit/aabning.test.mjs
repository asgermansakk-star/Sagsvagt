// Hvilke kommuner avisen er åben i (avis/aabning.mjs): Asger 24/12-2026, kun København, til avisen er prøvet af.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AABNING, erAaben, sagErAaben, htaccessRegler, medRegler } from "../../avis/aabning.mjs";

const KBH = { aabne: ["koebenhavn"] }, TO = { aabne: ["koebenhavn", "roskilde"] }, ALLE = { aabne: "alle" };
// De to regler, som Apache læser dem: hvor sendes adressen hen, eller null, når siden vises
const send = (sti, a) => { for (const l of htaccessRegler(a).split("\n").filter(Boolean)) { const [, regel] = l.match(/RewriteRule (\S+) /), m = sti.match(new RegExp(regel)); if (m) return `/kommune/${m[1]}`; } return null; };

test("Lukkede kommuners sager og undersider sendes til undskyldningen, Københavns ikke", () => {
  assert.equal(send("sag/aarhus-2026-06-03-aarhus-byraad-10", KBH), "/kommune/aarhus");
  assert.equal(send("sag/hoeje-taastrup-2026-08-10-byraadet-1.html", KBH), "/kommune/hoeje-taastrup");
  assert.equal(send("kommune/aarhus/moeder", KBH), "/kommune/aarhus");
  assert.equal(send("kommune/aarhus/", KBH), "/kommune/aarhus");
  for (const s of ["sag/kk-2026-12-17-borgerrepraesentationen-11", "kommune/koebenhavn/politikere/", "kommune/", "kommune/aarhus", "kommune/aabne.json", "kommune/lukkede.json", "kommune/aarhus/sager.json", "udvalg/", "region/oestdanmark/"]) assert.equal(send(s, KBH), null, s);
});

test("En kommune åbnes igen ved at skrive dens navn, og \"alle\" er som før", () => {
  assert.equal(send("sag/roskilde-2026-12-09-byraadet-1", TO), null);
  assert.equal(send("kommune/roskilde/moeder", TO), null);
  assert.equal(send("sag/aarhus-2026-06-03-byraadet-1", TO), "/kommune/aarhus");
  assert.equal(htaccessRegler(ALLE), "");
  assert.ok(erAaben("aarhus", ALLE) && erAaben("roskilde", TO) && !erAaben("aarhus", TO));
  assert.ok(sagErAaben({}, KBH), "Københavns egne sager har intet kommunenavn");
  assert.ok(sagErAaben({ kommune: "Roskilde" }, TO) && !sagErAaben({ kommune: "Lyngby-Taarbæk" }, TO));
});

test(".htaccess følger avis/aabning.json", async () => {
  const fil = await readFile(new URL("../../.htaccess", import.meta.url), "utf8");
  assert.equal(medRegler(fil, AABNING), fil, "kør node avis/byg.mjs, så reglerne passer med avis/aabning.json");
  assert.ok(AABNING.aabne === "alle" || AABNING.aabne.includes("koebenhavn"));
});
