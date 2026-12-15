// Folketinget og regionerne (avis/niveauer.mjs og avis/hent-ft.mjs): sagernes status, adresser og regionen for en kommune,
// og at robotten henter begge med continue-on-error, så en fejl hos Folketinget eller en region ikke stopper avisen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ftSag, regionFor, regionAdresser, REGIONER } from "../../avis/niveauer.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const trin = (titel, dato) => ({ titel, dato });
const L = (o = {}) => ({ id: "ft-20261-L55", nummer: "L 55", type: "Lovforslag", titel: "om pligt til at oprette afklaringspladser.", fuld_titel: "Forslag til lov om ændring af lov om social service.", resume: "Det foreslås at forpligte kommunerne.\n\nMere tekst.", afstemning: "", trin: [], emner: [], kilde: "https://www.ft.dk/samling/20261/lovforslag/l55/index.htm", dato: "2026-10-01", ...o });

test("Folketinget: et vedtaget lovforslag er besluttet på datoen for den seneste behandling", () => {
  const s = ftSag(L({ afstemning: "Forslaget er vedtaget.\nFor stemte 64 (S, SF), imod stemte 47 (V, DF).", trin: [trin("Fremsættelse", "2026-10-08"), trin("1. behandling", "2026-10-20"), trin("3. behandling", "2026-12-03")] }), "2026-12-10");
  assert.equal(s.status, "besluttet");
  assert.equal(s.udfald, "vedtaget");
  assert.equal(s.dato, "2026-12-03");
  assert.equal(s.url, "folketinget/20261/l55.html", "samlingen står i adressen (skoleplanen, trin 3)");
  assert.equal(s.titel, "Om pligt til at oprette afklaringspladser", "stort begyndelsesbogstav og intet punktum til sidst");
  assert.equal(s.dek, "Det foreslås at forpligte kommunerne.", "første afsnit af Folketingets resumé");
});

test("Folketinget: et forslag med en kommende behandling er på dagsordenen, og den næste behandling vises", () => {
  const s = ftSag(L({ trin: [trin("Fremsættelse", "2026-12-09"), trin("1. behandling", "2027-01-05")] }), "2026-12-10");
  assert.equal(s.status, "kommer", "der er en kommende behandling, og intet er besluttet");
  assert.equal(s.naeste.titel, "1. behandling");
  assert.equal(s.seneste.titel, "Fremsættelse");
  assert.equal(s.dato, "2027-01-05", "en kommende sag står med datoen, den kommer på, ikke datoen for sidste behandling");
  const forkastet = ftSag(L({ type: "Beslutningsforslag", nummer: "B 12", afstemning: "Forslaget er forkastet.", trin: [trin("1. behandling", "2026-11-01")] }), "2026-12-10");
  assert.equal(forkastet.udfald, "forkastet");
  assert.equal(forkastet.url, "folketinget/20261/b12.html");
});

test("Regionerne: hver kommune hører til ét af de fire regionsråd, Hovedstaden og Sjælland til Østdanmark", async () => {
  const kommuner = JSON.parse(await readFile(join(ROD, "avis", "kommuner.json"), "utf8"));
  for (const k of kommuner) assert.ok(regionFor(k.region), `${k.navn} (${k.region}) mangler en region`);
  assert.equal(regionFor("Hovedstaden").kommune, "Region Østdanmark");
  assert.equal(regionFor("Sjælland").kommune, "Region Østdanmark");
  assert.equal(REGIONER.length, 4);
  for (const r of REGIONER) {
    assert.match(r.slug, /^region-[a-z]+$/, "slug er datafilen og begyndelsen af sagernes id");
    assert.match(r.base, /^https:\/\//);
  }
});

test("Regionerne: sagens adresse ligger under region/<sti>/", () => {
  const s = regionAdresser({ kommune: "Region Midtjylland", url: "sag/region-midtjylland-2026-12-16-regionsraadet-3.html" });
  assert.equal(s.url, "region/midtjylland/region-midtjylland-2026-12-16-regionsraadet-3.html");
  assert.equal(s.udvalgUrl, "region/midtjylland/");
  assert.equal(s.niveau, "region");
});

test("Robotten henter Folketinget og regionerne med continue-on-error", async () => {
  const yml = await readFile(join(ROD, ".github", "workflows", "opdater-avisen.yml"), "utf8");
  for (const [navn, kommando] of [["Hent Folketinget", "node avis/hent-ft.mjs"], ["Hent nye sager fra regionerne (FirstAgenda)", "node avis/hent-firstagenda.mjs --regioner"]]) {
    const i = yml.indexOf(`- name: ${navn}`);
    assert.ok(i > 0, navn);
    const trin = yml.slice(i, yml.indexOf("\n      - name:", i + 10));
    assert.match(trin, /continue-on-error: true/, navn);
    assert.ok(trin.includes(kommando), navn);
  }
  // Data gemmes, før avisen bygges: begge hentes før "Gem hentede data i repoet"
  assert.ok(yml.indexOf("- name: Hent Folketinget") < yml.indexOf("- name: Gem hentede data i repoet"));
});

test("Folketinget: punktum fjernes fra titlen, men ikke fra en forkortelse", async () => {
  const { udenPunktum } = await import("../../avis/niveauer.mjs");
  assert.equal(udenPunktum("Om afklaringspladser."), "Om afklaringspladser");
  assert.equal(udenPunktum("Om ændring af lov om social service m.v."), "Om ændring af lov om social service m.v.");
  assert.equal(udenPunktum("Om skatter, afgifter osv."), "Om skatter, afgifter osv.");
  assert.equal(udenPunktum("Uden punktum"), "Uden punktum");
  assert.equal(udenPunktum("Om skydevåben m.v. i Grønland. "), "Om skydevåben m.v. i Grønland", "mellemrum efter punktummet");
});
