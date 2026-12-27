// Aktiernes tekst på sektorsiderne (avis/aktietekster.mjs og avis/aktie-tekster.json). Asger 24/12-2026: navnet Bjarvik skal
// tilbage, også på hjemmesiden (22/12 var det helt væk). Aktierne skal kunne læses på Sagsvagt, for bjarvik.com lukker. Teksterne må ikke rumme kurser,
// kursændringer eller kursmål ("Ingen kurser eller kursændringer, før der er en licens til dem", 21/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { rens, saetninger, udenPoint, KURS } from "../../avis/aktietekster.mjs";
import { AKTIER, SHOP, FORSIDE_FIL, KDIR, UDEN_AKTIER } from "../kontakt.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
// Vurderingerne ligger kun lokalt (avis/venter/), til juristen har set dem; repoet er offentligt og har en tom udgave
const VENTER = existsSync(new URL("../../avis/venter/aktie-tekster.json", import.meta.url)), RIGTIG = (f) => `avis/${VENTER ? "venter/" : ""}${f}`;
const TEKSTER = JSON.parse(laes(RIGTIG("aktie-tekster.json"))).tekster;
const SEK = JSON.parse(laes(RIGTIG("bjarvik-sektorer.json"))).sektorer;

test("sætninger deles ved punktum, men ikke efter forkortelser som ca., mio. og pr.", () => {
  assert.deepEqual(saetninger("Gælden er ca. 3 mio. EUR. Kassen er lille. Hold øje med USA."), ["Gælden er ca. 3 mio. EUR.", "Kassen er lille.", "Hold øje med USA."]);
  assert.deepEqual(saetninger("Overskuddet pr. aktie er faldet. Til gengæld vokser salget."), ["Overskuddet pr. aktie er faldet.", "Til gengæld vokser salget."]);
  assert.deepEqual(saetninger("Nettogælden er 129 mia. dollar. Hold øje med AWS."), ["Nettogælden er 129 mia. dollar.", "Hold øje med AWS."]);
});

test("sætninger om kurser, kursændringer, kursmål og tal regnet ud fra kursen falder væk", () => {
  for (const s of ["Det, der trækker mest ned, er prisen: kursen er steget 44 % på et år.", "Analytikernes kursmål ligger ca. 82 % over kursen.", "Alligevel er aktien steget 151 % på et år.",
    "Aktien koster cirka 90 gange årets overskud.", "Aktien koster kun ca. 61 % af ejendommenes værdi.", "En skytjeneste, men aktien er meget dyr efter en stigning på 256 % på et år.",
    "To tredjedele kommer fra T-Mobile, hvis aktie er faldet 31 % på et år."]) assert.deepEqual(rens(s), [], s);
  // Regnskabstal og vurderinger uden tal bliver
  for (const s of ["Omsætningen er faldet 30 % på et år, og selskabet taber penge.", "Banken gik konkurs i 2024, og valutakurserne trækker ned.", "Aktietallet er steget 61 % på et år.",
    "Gælden er høj (ca. 3,8 gange driftsoverskuddet)."]) assert.deepEqual(rens(s), [s], s);
});

test("tallet for point står ikke i teksten, for ringen viser det rigtige tal", () => {
  assert.equal(udenPoint("ING får 98 af 100."), "");
  assert.equal(udenPoint("Scoren er 74 af 100: en stor strømproducent med langsigtede aftaler."), "En stor strømproducent med langsigtede aftaler.");
  assert.equal(udenPoint("Scoren på 76 viser et ejendomsselskab, der udlejer til stat og kommuner."), "Scoren viser et ejendomsselskab, der udlejer til stat og kommuner.");
  assert.equal(udenPoint("Bjarvik giver 43 af 100: modellen har fundet flere problemer."), "Modellen har fundet flere problemer.");
  assert.equal(udenPoint("Fluidra, der sælger pooludstyr, får 97 og er relativt billig i forhold til sin historik, hvis man bruger det justerede overskud."), null);
  assert.equal(udenPoint("Corvenias ejere får 75 % af det nye selskab."), "Corvenias ejere får 75 % af det nye selskab.");
});

test("vurderingerne står i Bjarviks navn, ikke i avisens", () => {
  assert.deepEqual(rens("Bjarvik ser en stærk forretning. Bjarviks model finder få problemer."), ["Bjarvik ser en stærk forretning.", "Bjarviks model finder få problemer."]);
});

test("den gemte fil har tekst til hver aktie med en side, uden kurser og pointtal, og vurderer ikke i avisens navn", { skip: !VENTER && "filen ligger kun lokalt, til juristen har set den" }, () => {
  const sider = [...new Set(SEK.flatMap((x) => x.aktier).map((a) => a.side).filter(Boolean))];
  assert.ok(sider.length > 1500);
  for (const s of sider) assert.ok(Array.isArray(TEKSTER[s]) && TEKSTER[s].length, `${s} mangler tekst`);
  for (const [side, l] of Object.entries(TEKSTER)) for (const s of l) {
    assert.doesNotMatch(s, /Sagsvagt|bjarvik\.com/i, side);
    assert.doesNotMatch(s, KURS, `${side}: ${s}`);
    assert.doesNotMatch(s, /\b\d{1,3} af 100\b|\bscoren? (på |er )?\d/i, `${side}: ${s}`);
    assert.match(s, /^[A-ZÆØÅ0-9"“]/, `${side}: ${s}`);
    assert.match(s, /[.!?)”"]$/, `${side}: ${s}`);
  }
});

test("sektorerne hedder Bjarvik, og ingen side linker til bjarvik.com", () => {
  const sider = [FORSIDE_FIL, ...(SHOP ? ["shop/index.html"] : []), ...(AKTIER ? readdirSync(new URL("../../sektor/", import.meta.url)) : []).filter((f) => f.endsWith(".html")).map((f) => `sektor/${f}`),
    ...readdirSync(new URL(`../../${KDIR}/`, import.meta.url)).filter((f) => f.endsWith(".html")).map((f) => `${KDIR}/${f}`)];
  assert.ok(sider.length > 20);
  for (const f of sider) assert.doesNotMatch(laes(f), /bjarvik\.com/i, f);
  if (AKTIER) assert.match(laes(FORSIDE_FIL), /Bjarviks snit/);
  assert.doesNotMatch(laes("assets/samlet.css"), /baand-navn/);
});

test("hver aktie på en sektorside har sin tekst under rækken og et id, der kun findes én gang", UDEN_AKTIER, () => {
  for (const x of SEK) {
    const h = laes(`sektor/${x.slug}.html`), ider = [...h.matchAll(/<details id="(a-[^"]+)">/g)].map((m) => m[1]);
    assert.equal(new Set(ider).size, ider.length, x.slug);
    // Alle aktier med mere end én sætning kan foldes ud; har teksten kun én sætning, står den allerede i rækken
    const flere = x.aktier.filter((a) => a.side && TEKSTER[a.side].length > 1).map((a) => `a-${a.side}`);
    assert.deepEqual(ider, flere, x.slug);
    assert.ok(ider.length >= x.aktier.length * 0.85, `${x.slug}: ${ider.length} af ${x.aktier.length} kan foldes ud`);
    assert.match(h, new RegExp(`<b>${x.snit}</b> Bjarviks snit`));
    assert.match(h, /Point og analyser: Bjarvik\. Ikke investeringsrådgivning\./);
  }
});
