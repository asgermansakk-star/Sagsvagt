// Mødets egen beslutning, når den står inde i teksten (avis/beslutning.mjs). Teksterne er forkortet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { medBeslutning, sammeUdvalg, rens } from "../../avis/beslutning.mjs";

const sag = (afsnit, o = {}) => ({ type: "referat", udvalg: "Økonomiudvalget", dato: "2026-12-09", afsnit, ...o });
const beslutning = (s) => medBeslutning(s).find((a) => a.titel === "Beslutning")?.tekst;

test("A: afsnittet om mødets egen behandling bliver til beslutningen", () => {
  const afsnit = [{ titel: "Sagsfremstilling", tekst: "Teksten." }, { titel: "Behandling i Teknikudvalget 1. december 2026", tekst: "Anbefales." }, { titel: "Behandling i Økonomiudvalget, 9. december 2026", tekst: "Godkendt." }];
  assert.equal(beslutning(sag(afsnit)), "Godkendt.");
  assert.equal(beslutning(sag(afsnit, { udvalg: "Byrådet", dato: "2026-12-16" })), undefined, "et andet udvalgs beslutning er ikke mødets");
});

test("B, C og D: overskriften står inde i teksten", () => {
  assert.equal(beslutning(sag([{ titel: "Sag", tekst: "Teksten.\nAktuel beslutning på Økonomiudvalget 2026-2029 09-12-2026\nTiltrådt." }])), "Tiltrådt.");
  assert.equal(beslutning(sag([{ titel: "Sag", tekst: "Teksten.\n\nBeslutninger:\nIndstillingen kom til afstemning:\nFor stemte 21\nImod stemte 8\nGodkendt." }])), "Indstillingen kom til afstemning:\nFor stemte 21\nImod stemte 8\nGodkendt.");
  assert.equal(beslutning(sag([{ titel: "Sag", tekst: "Teksten.\nBESLUTNINGER ØKONOMIUDVALGET 2026-2029 DEN 09-12-\nGodkendt." }])), "Godkendt.");
  const s = sag([{ titel: "Sag", tekst: "Teksten.\n\nBeslutninger:\nGodkendt." }]);
  assert.equal(medBeslutning(s)[0].tekst, "Teksten.", "teksten før overskriften bliver stående");
});

test("tvivl giver ingen beslutning, og en sag med beslutning røres ikke", () => {
  const to = sag([{ titel: "Sag", tekst: "Punkt 1\nBeslutning\nGodkendt.\nPunkt 2\nBeslutning\nAfvist." }]);
  assert.equal(medBeslutning(to), to.afsnit);
  const har = sag([{ titel: "Sag", tekst: "Beslutning\nNoget andet" }, { titel: "Beslutning", tekst: "Godkendt." }]);
  assert.equal(medBeslutning(har), har.afsnit);
  const dagsorden = sag([{ titel: "Sag", tekst: "Beslutning\nGodkendt." }], { type: "dagsorden" });
  assert.equal(medBeslutning(dagsorden), dagsorden.afsnit);
  const ny = medBeslutning(sag([{ titel: "Sag", tekst: "Teksten.\n\nBeslutninger:\nGodkendt." }]));
  assert.equal(medBeslutning(sag(ny)), ny, "kan køres igen uden at ændre noget");
});

test("udvalgets navn sammenlignes uden valgperiode og småord", () => {
  assert.ok(sammeUdvalg("2026 - 2029: Økonomiudvalget", "Økonomiudvalget"));
  assert.ok(!sammeUdvalg("Teknikudvalget", "Økonomiudvalget"));
});

test("det, der kommer efter beslutningen, og ulæselige tegn skæres fra", () => {
  assert.equal(rens("Godkendt.\nSupplerende sagsfremstilling\nMere tekst."), "Godkendt.");
  assert.equal(rens("Godkendt.\n\nGodkendt."), "Godkendt.");
  assert.equal(rens("Udg?r af dagsordenen"), "");
});

// Flere beslutninger om samme sag: kun mødets egen hedder "Beslutning" (egenBeslutning, 23/12-2026)
const titler = (s) => medBeslutning(s).map((a) => a.titel);
test("et andet udvalgs svar under dets navn med versaler er ikke byrådets (Fredensborg, Svendborg)", () => {
  const s = sag([{ titel: "Beslutning", tekst: "I UDVALGET FOR NATUR, MILJØ OG BÆREDYGTIG UDVIKLING\nEt enigt udvalg stemmer imod administrationens indstilling." }, { titel: "Beslutning", tekst: "Økonomiudvalgets indstilling blev godkendt." }], { udvalg: "Byrådet" });
  assert.equal(beslutning(s), "Økonomiudvalgets indstilling blev godkendt.");
  assert.deepEqual(titler(s), ["Behandling i Udvalget for Natur, Miljø og Bæredygtig Udvikling", "Beslutning"]);
  // Udvalgets egen overskrift er bare væk, også når den fylder to linjer
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: "RÅDET FOR INTERNATIONALE BORGERE PÅ\nBORNHOLM DEN 15-09-2026\nDrøftet." }], { udvalg: "Rådet for internationale borgere på Bornholm", dato: "2026-09-15" })), "Drøftet.");
  // Dagsordenen til byrådet har kun udvalgets anbefaling: så er der ingen beslutning endnu
  const kommer = sag([{ titel: "Beslutning", tekst: "KLIMAUDVALGET 2026-2029 DEN 02-12-\nIndstillingen anbefales." }], { udvalg: "Byrådet", type: "dagsorden" });
  assert.equal(beslutning(kommer), undefined);
  assert.deepEqual(titler(kommer), ["Behandling i Klimaudvalget"]);
});

test("udvalgenes beslutninger efter hinanden med dato (Næstved, Ikast-Brande, Dragør)", () => {
  const t = "Teknikudvalget, 01.12.2026\nAnbefales ikke.\nØkonomiudvalget, 09.12.2026\nGodkendt.\nØkonomiudvalget 09.12.2026";
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: t }])), "Godkendt.");
  assert.deepEqual(titler(sag([{ titel: "Beslutning", tekst: t }])), ["Behandling i Teknikudvalget 1. december 2026", "Beslutning"]);
  const h = "Anbefales.\nHistorisk\nBeslutning fra Børne- og Kulturudvalget, den 2. december 2026, punkt 14:\nAnbefales ikke.";
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: h }])), "Anbefales.");
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: ": ØKONOMIUDVALGET DEN 09-12-2026\nAnbefales over for KB.\n: KOMMUNALBESTYRELSEN DEN 17-12-2026\nGodkendt." }])), "Anbefales over for KB.");
  // Datoerne under "Kommende behandlingsforløb" er møder, der ikke er holdt, og sidehovedet midt i teksten deler den ikke
  const plan = sag([{ titel: "Beslutning", tekst: "Anbefalet.\nKommende behandlingsforløb\nByrådet 16.12.2026\nGennemgang af sagen" }]);
  assert.equal(medBeslutning(plan), plan.afsnit);
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: "Udvalgets indstilling:\nØkonomiudvalget 09-12-2026\nGodkendt." }])), "Udvalgets indstilling:\nGodkendt.");
});

test("en sag, der kommer igen: Syddjurs' sidste beslutning tæller, og i en PDF den første", () => {
  const afsnit = [{ titel: "Beslutning", tekst: "Udsat." }, { titel: "Supplerende Sagsfremstilling", tekst: "Nyt." }, { titel: "Beslutning", tekst: "Indstilles til godkendelse." }];
  const s = sag(afsnit, { kilde: "https://aabendagsorden.syddjurs.dk/meeting/2832" });
  assert.equal(beslutning(s), "Indstilles til godkendelse.");
  assert.deepEqual(titler(s), ["Tidligere beslutning", "Supplerende Sagsfremstilling", "Beslutning"]);
  assert.equal(beslutning(sag(medBeslutning(s), { kilde: s.kilde })), "Indstilles til godkendelse.", "kan køres igen");
  const pdf = sag([{ titel: "Beslutning", tekst: "Godkendt.\nNæste sags overskrift" }, { titel: "Beslutning", tekst: "Afvist." }], { kilde: "https://dagsordener.eksempel.dk/vis?id=1" });
  assert.equal(medBeslutning(pdf), pdf.afsnit);
  assert.equal(beslutning(sag([{ titel: "Beslutning", tekst: "Tema\nUdvalget skal tage stilling." }, { titel: "Beslutning", tekst: "Udvalget godkendte forslag 1." }])), "Udvalget godkendte forslag 1.");
});
