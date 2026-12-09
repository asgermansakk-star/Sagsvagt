// Robottens workflow (.github/workflows/opdater-avisen.yml) læst som tekst, som android.test.mjs gør:
// rækkefølgen af trinnene er det, der beskytter dagens data og sitet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const ROD = join(import.meta.dirname, "..", "..");
const yml = await readFile(join(ROD, ".github", "workflows", "opdater-avisen.yml"), "utf8");

// Trinnene i jobbet "opdater" i rækkefølge: navn, id og hele trinnets tekst
function trin(tekst) {
  const job = tekst.slice(tekst.indexOf("\n  opdater:"));
  return job.split(/\n(?=      - )/).slice(1).map((t) => ({
    navn: t.match(/^ {6}- name: (.+)$|^ {8}name: (.+)$/m)?.slice(1).find(Boolean)?.trim() ?? "",
    id: t.match(/^ {8}id: (\S+)$/m)?.[1] ?? "",
    tekst: t,
  }));
}
const alle = trin(yml);
const nr = (navn) => {
  const i = alle.findIndex((t) => t.navn === navn);
  assert.ok(i >= 0, `trinnet "${navn}" findes`);
  return i;
};

test("de hentede data gemmes i repoet, før avisen bygges", () => {
  const gem = alle[nr("Gem hentede data i repoet")];
  assert.ok(nr("Gem hentede data i repoet") < nr("Byg avisen"));
  // efter den sidste hentning
  for (const h of ["Hent nye sager fra kk.dk", "Hent nye sager fra andre kommuner (FirstAgenda)", "Nær dig (radaren i Min avis)"])
    assert.ok(nr(h) < nr("Gem hentede data i repoet"), h);
  assert.match(gem.tekst, /git add -A/);
  assert.match(gem.tekst, /git commit -m "Opdater avisen /);
  assert.match(gem.tekst, /git pull --rebase -X theirs/);
  assert.match(gem.tekst, /git push/);
  assert.match(gem.tekst, /!cancelled\(\)/);
  // Den byggede avis gemmes stadig efter byggeriet, og en data-commit, der ikke kom op, kommer med dér
  const slut = alle[nr("Gem ændringer i repoet")];
  assert.ok(nr("Byg avisen") < nr("Gem ændringer i repoet"));
  assert.match(slut.tekst, /git rev-list --count @\{u\}\.\.HEAD/);
});
