// Hvilke kommuner avisen er åben i (avis/aabning.mjs): Asger 24/12-2026, kun København, til avisen er prøvet af.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AABNING, erAaben, sagErAaben, aabneHtml, kunAabne, htaccessRegler, medRegler } from "../../avis/aabning.mjs";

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

// Forsiden viste "ODSHERRED" som stort ord, selv om Odsherred var lukket (25/12-2026). Valget bliver i browseren, men vises ikke.
test("den kommune, læseren har valgt, vises kun, når den er åben; er alle åbne, er intet ændret", () => {
  const SV_AABNE = (a) => { const w = {}; new Function("window", aabneHtml(a).replace(/<\/?script>/g, ""))(w); return w.SV_AABNE; };
  assert.deepEqual(SV_AABNE(KBH), ["koebenhavn"]);
  assert.deepEqual(SV_AABNE(TO), ["koebenhavn", "roskilde"]);
  assert.equal(aabneHtml(ALLE).trim(), "");
  // Betingelsen i avisforsidernes "Gå til din kommune" (v er valget)
  const vises = (s, a) => new Function("v", `return !!v${kunAabne(a)}`)({ s });
  assert.ok(vises("roskilde", TO) && !vises("odsherred", TO) && !vises("odsherred", KBH) && vises("odsherred", ALLE));
  assert.equal(kunAabne(ALLE), "");
});

test("vagt.html tager de åbne kommuner ind, før den viser den valgte", async () => {
  const vagt = await readFile(new URL("../../vagt.html", import.meta.url), "utf8"), ind = vagt.indexOf('<!--#include virtual="/del/aabne.html" -->');
  assert.ok(ind > 0);
  // Hovedets kommune og det store ord; omdirigeringen af indloggede i <head> skal stadig sende dem til undskyldningen
  const brug = [...vagt.matchAll(/getItem\("svKommune"\)/g)].map((m) => m.index);
  assert.equal(brug.length, 3);
  assert.ok(brug[0] < vagt.indexOf("</head>") && brug[1] > ind && brug[2] > ind);
  assert.doesNotMatch(vagt.slice(0, vagt.indexOf("</head>")), /SV_AABNE/);
});
