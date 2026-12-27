// Frie fotos til sektorkortene (avis/sektor-fotos.json). Asger 21/12-2026: "Hvis du føler du kan finde bedre online, benyt dig
// også af dem så." Kun CC0, Public domain og CC BY fra Wikimedia Commons, og fotografen krediteres dér, hvor billedet vises.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { FORSIDE_FIL, UDEN_AKTIER } from "../kontakt.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const FOTOS = JSON.parse(laes("avis/sektor-fotos.json")).fotos;
const SEK = JSON.parse(laes("avis/bjarvik-sektorer.json")).sektorer;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

test("hvert frit sektorfoto har en fri licens uden delingskrav, en kilde på Commons og en fotograf", () => {
  assert.ok(Object.keys(FOTOS).length >= 10);
  for (const [slug, x] of Object.entries(FOTOS)) {
    assert.ok(SEK.some((s) => s.slug === slug), `${slug} er ikke en sektor`);
    assert.match(x.licens, /^(CC0|Public domain|CC BY [234]\.0)$/, `${slug}: ${x.licens}`);
    assert.doesNotMatch(x.licens + (x.licensUrl || ""), /SA|NC|ND|by-sa|by-nc|by-nd/, slug);
    assert.match(x.side, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, slug);
    assert.ok(x.fotograf && x.fotograf.length > 1, `${slug} mangler fotograf`);
    assert.match(x.tjekket, /^2026-\d\d-\d\d$/, slug);
    if (/^CC BY/.test(x.licens)) assert.match(x.licensUrl, /^https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0/, slug);
    for (const w of [480, 960]) {
      const f = new URL(`../../assets/sektorer/${slug}-${w}.webp`, import.meta.url);
      assert.ok(existsSync(f), `${slug}-${w}.webp mangler`);
      assert.ok(statSync(f).size <= w * 110, `${slug}-${w}.webp er for tung`);
    }
  }
});

test("fotografen står på sektorens side og på sektor/, og forsiden linker til kreditterne", UDEN_AKTIER, () => {
  const oversigt = laes("sektor/index.html"), forside = laes(FORSIDE_FIL);
  assert.match(forside, /Fotos: Sagsvagt og <a href="sektor\/#fotos">Wikimedia Commons<\/a>\./);
  const kredit = oversigt.match(/<p class="vej-foto" id="fotos">([^]*?)<\/p>/)[1];
  for (const [slug, x] of Object.entries(FOTOS)) {
    const link = `<a href="${esc(x.side)}" rel="noopener nofollow">${esc(x.fotograf)}</a>`;
    assert.ok(kredit.includes(link), `sektor/ krediterer ikke ${slug}`);
    const side = laes(`sektor/${slug}.html`);
    assert.ok(side.includes(`Foto: ${link}`), `sektor/${slug}.html krediterer ikke fotografen`);
    assert.ok(side.includes(esc(x.licens)), `sektor/${slug}.html nævner ikke licensen`);
  }
  // Sektorer uden frit foto bruger Asgers egne
  for (const s of SEK.filter((s) => !FOTOS[s.slug])) assert.match(laes(`sektor/${s.slug}.html`), /Foto: Sagsvagt\./, s.slug);
  assert.ok(SEK.filter((s) => !FOTOS[s.slug]).length >= 3);
});
