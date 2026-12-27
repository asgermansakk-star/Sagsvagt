// De fem greb fra 22/12-2026 (Asger: ja til alle fem; næste møde skal være diskret, nedtællingen i den gamle forside
// "var for meget"): Kort fortalt, sag til sektor, sektorerne som ét billede, fem ting i dag og næste møde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kortFortalt, sektorerFor, trae, naesteMoede } from "../../avis/ideer.mjs";
import { AKTIER, FORSIDE_FIL, UDEN_AKTIER } from "../kontakt.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const SEK = JSON.parse(laes("avis/bjarvik-sektorer.json")).sektorer;
const SF = JSON.parse(laes("avis/sektor-farver.json"));
const KORT = JSON.parse(laes("avis/sag-sektor.json")).emner;
const SAGER = JSON.parse(laes("assets/sager.json"));
const CSS = laes("assets/samlet.css"), FORSIDE = laes(FORSIDE_FIL), OVERSIGT = AKTIER ? laes("sektor/index.html") : "";

test("Kort fortalt er første sætning i hvert afsnit, højst tre, og forkortelser og datoer deler ikke sætningen", () => {
  const p = kortFortalt([
    "Af dem skal 15,3 mio. kr. gå til ældre patienter i København. Udvalget skal sige ja.",
    "Mødet er den 17. december 2026. De første 15 minutter er sat af til borgere.",
    "Hurtigere genoptræning koster 7,5 mio. kr. i 2027. Den skal ske senest 24 timer efter udskrivelse. ",
    "Et fjerde afsnit, der ikke skal med i de tre punkter.",
  ]);
  assert.deepEqual(p, ["Af dem skal 15,3 mio. kr. gå til ældre patienter i København.", "Mødet er den 17. december 2026.", "Hurtigere genoptræning koster 7,5 mio. kr. i 2027."]);
  assert.deepEqual(kortFortalt(undefined), []);
  assert.deepEqual(kortFortalt(["Kort.", "Et afsnit uden punktum til sidst"]), ["Et afsnit uden punktum til sidst"]);
});

test("koblingen fra emne til sektor peger kun på emner og sektorer, der findes, og giver højst tre uden gentagelser", () => {
  const findes = new Set(SEK.map((x) => x.slug));
  for (const [e, l] of Object.entries(KORT)) {
    assert.ok(SAGER.emner[e], `${e} er ikke et emne i avisen`);
    assert.ok(l.length >= 1 && l.length <= 3, e);
    for (const s of l) assert.ok(findes.has(s), `${s} er ikke en sektor hos Bjarvik`);
  }
  assert.deepEqual(sektorerFor(["klima", "affald", "skole"], KORT, findes), ["forsyning", "elnet"]);
  assert.deepEqual(sektorerFor(["skole"], KORT, findes), []);
  assert.deepEqual(sektorerFor(["klima"], { klima: ["forsyning", "findes-ikke"] }, findes), ["forsyning"]);
  assert.equal(sektorerFor(["a", "b"], { a: ["byggeri", "finans"], b: ["sundhed", "medicin"] }, findes).length, 3);
});

test("sektorbilledet fylder fladen ud uden huller eller overlap, og en sektor med flere aktier får et større felt", () => {
  const felter = SEK.map((x) => ({ slug: x.slug, antal: x.antal, vaegt: Math.pow(x.antal, 0.6) }));
  for (const forhold of [2, 4 / 7]) {
    const t = trae(felter, forhold);
    assert.equal(t.length, SEK.length);
    assert.ok(Math.abs(t.reduce((a, f) => a + f.w * f.h, 0) - 10000) < 2, "felterne dækker ikke hele fladen");
    for (const f of t) assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= 100.01 && f.y + f.h <= 100.01, `${f.slug} ligger uden for fladen`);
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
      const a = t[i], b = t[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(ox < 0.01 || oy < 0.01, `${a.slug} og ${b.slug} overlapper`);
    }
    const areal = Object.fromEntries(t.map((f) => [f.slug, f.w * f.h]));
    const efter = [...SEK].sort((a, b) => b.antal - a.antal);
    for (let i = 1; i < efter.length; i++) if (efter[i - 1].antal > efter[i].antal) assert.ok(areal[efter[i - 1].slug] > areal[efter[i].slug], `${efter[i - 1].slug} skal være større end ${efter[i].slug}`);
    // Ingen felter som smalle strimler: det mindste felt er stadig til at ramme med en finger på en telefon (375 px bred)
    const [B, H] = forhold > 1 ? [860, 860 / forhold] : [343, 343 / forhold]; // .sektor er højst 860 px bred
    for (const f of t) assert.ok((f.w / 100) * B >= 44 && (f.h / 100) * H >= 44, `${f.slug} er for lille: ${Math.round((f.w / 100) * B)} x ${Math.round((f.h / 100) * H)}`);
  }
});

test("teksten i sektorbilledet kan læses på alle sektorfarver (mindst 4,5:1)", () => {
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const tekst = CSS.match(/\.trae a\{[^}]*color:(#[0-9A-Fa-f]{6})/)[1];
  for (const x of SEK) {
    const f = SF.sektorer[x.slug].forloeb.maettet, k = (lum(tekst) + 0.05) / (lum(f) + 0.05);
    assert.ok(k >= 4.5, `${x.slug}: ${k.toFixed(2)}:1`);
  }
});

test("oversigten over sektorer har billedet i en bred og en høj udgave med alle 17 sektorer som links", UDEN_AKTIER, () => {
  for (const navn of ["bred", "hoej"]) {
    const d = OVERSIGT.match(new RegExp(`<nav class="trae ${navn}"[^>]*>(.*?)</nav>`, "s"));
    assert.ok(d, navn);
    const links = [...d[1].matchAll(/<a href="([a-z0-9-]+)\.html"[^>]*aria-label="([^"]+)"/g)];
    assert.deepEqual(links.map((m) => m[1]).sort(), SEK.map((x) => x.slug).sort());
    for (const m of links) assert.match(m[2], /^.+ \d+, snit af \d+ aktier$/);
  }
  assert.match(CSS, /\.trae\.hoej\{display:none\}/);
  assert.match(CSS, /@media \(max-width:700px\)\{\.trae\.bred\{display:none\}\.trae\.hoej\{display:block\}\}/);
  // Ingen kurser og ingen procenter i billedet: kun navn og Bjarviks snit
  assert.doesNotMatch(OVERSIGT.match(/<nav class="trae bred".*?<\/nav>/s)[0], /%<|kr\.|DKK/);
});

test("næste møde er det første møde i dag eller senere, skrevet som dato eller i dag og i morgen, uden nedtælling", () => {
  const m = [["2026-12-20", "Gammelt møde"], ["2027-01-07", "Kultur-, Fritids- og Borgerserviceudvalget"], ["2027-01-11", "Teknik- og Miljøudvalget"]];
  assert.deepEqual(naesteMoede(m, "2026-12-22"), { hvornaar: "7. jan.", organ: "Kultur-, Fritids- og Borgerserviceudvalget", dage: 16 });
  assert.equal(naesteMoede(m, "2027-01-06").hvornaar, "i morgen");
  assert.equal(naesteMoede(m, "2027-01-07").hvornaar, "i dag");
  assert.equal(naesteMoede(m, "2027-01-08").organ, "Teknik- og Miljøudvalget");
  assert.equal(naesteMoede(m, "2027-01-12"), null);
  assert.equal(naesteMoede([], "2027-01-12"), null);
  // Funktionen sendes til browseren som tekst og må derfor ikke bruge noget uden for sig selv eller nyere end ES5
  assert.doesNotMatch(String(naesteMoede), /=>|\bconst\b|\blet\b|`/);
  // På forsiden: én linje under kommunefeltet, ingen ring, timer eller sekunder
  assert.match(FORSIDE, /<\/form>\s*<p class="felt-moede" data-felt="kommunal" data-moede><\/p>/);
  assert.match(CSS, /\.felt-moede:empty\{display:none\}/);
  assert.doesNotMatch(FORSIDE, /setInterval|class="ring"|sekunder/);
});

test("den store nyhed har Kort fortalt med to til tre korte punkter og kun sektorer, der har en side", () => {
  const stor = FORSIDE.match(/<section class="panel" id="p-kommunal".*?<\/article>/s)[0];
  const kf = stor.match(/<ul class="stor-kf" aria-label="Kort fortalt">(.*?)<\/ul>/s);
  assert.ok(kf, "den store nyhed i København har ikke Kort fortalt");
  const punkter = [...kf[1].matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
  assert.ok(punkter.length >= 2 && punkter.length <= 3);
  for (const p of punkter) assert.ok(p.length >= 20 && p.length <= 220, p);
  assert.doesNotMatch(stor, /class="stor-tekst"/, "Kort fortalt står i stedet for teaseren, ikke sammen med den");
  for (const m of FORSIDE.matchAll(/href="sektor\/([a-z0-9-]+)\.html">([^<]+)<\/a>/g)) {
    const x = SEK.find((s) => s.slug === m[1]);
    assert.ok(x, m[1]);
    if (/stor-sek/.test(FORSIDE.slice(Math.max(0, m.index - 200), m.index))) assert.equal(m[2], x.navn);
  }
  // Ingen råd: sektorerne er links, ikke anbefalinger
  assert.doesNotMatch(stor, /køb|sælg|anbefal/i);
});

test("fem ting i dag står kun i blokken for dem, der er logget ind, og tager to fra kommunen, én fra regionen og to fra Folketinget", () => {
  // Blokken er skjult uden login. Fra 22/12-2026 står hilsenen først i den (avisen til loggede ind), derefter Fem ting i dag
  assert.match(FORSIDE, /<section class="blok" data-blok aria-labelledby="fem-h" hidden>\s*<div class="hilsen" data-hilsen>[^]*?<\/div>\s*<div class="blok-fem" data-fem hidden>\s*<h2 class="blok-h" id="fem-h">Fem ting i dag<\/h2>\s*<ol class="fem" data-fem-liste><\/ol>/);
  assert.match(FORSIDE, /\[\["p-kommunal",2\],\["p-"\+rg,1\],\["p-stat",2\]\]/);
  assert.match(FORSIDE, /"p-kommunal":"København"[^}]*"p-stat":"Folketinget"/);
});

// Asger 22/12-2026: "avisen når man er logget ind … tag også lidt inspiration fra de vi allerede har bygget fra appen".
test("hilsenen til loggede ind: kommune, dato, hilsen og tre tal uden forklarende tekst, og tallene er Københavns sager", () => {
  const h = FORSIDE.match(/<div class="hilsen" data-hilsen>([^]*?)<\/div>/)[1];
  assert.deepEqual([...h.matchAll(/<li class="([a-z-]+)">/g)].map((m) => m[1]), ["besluttet", "paa-vej", "gemte"]);
  assert.equal(h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), "København Goddag 0 besluttet 14 dage 0 på vej til møde 0 gemte sager");
  // Tallene: hver sag er [0 = besluttet inden for 14 dage | 1 = på vej, emner]
  const HT = JSON.parse(FORSIDE.match(/var HT=(\[.*?\]),KN=/)[1]);
  const SAGER = JSON.parse(readFileSync(new URL("../../assets/sager.json", import.meta.url), "utf8"));
  const fra = new Date(Date.parse(SAGER.opdateret + "T12:00:00Z") - 14 * 864e5).toISOString().slice(0, 10);
  assert.equal(HT.filter((x) => x[0] === 0).length, SAGER.sager.filter((x) => x.st === "besluttet" && x.dato >= fra && x.dato <= SAGER.opdateret).length);
  assert.equal(HT.filter((x) => x[0] === 1).length, SAGER.sager.filter((x) => x.st === "kommer").length);
  assert.ok(HT.length > 0 && HT.every((x) => Array.isArray(x[1])));
});
