// De byggede filer bag "Søg din gade" (avis/gader.mjs): forslagene, kommunernes filer og siden gade.html hænger sammen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { noegle } from "../../avis/gader.mjs";

const ROD = join(import.meta.dirname, "..", "..");

test("filerne er bygget: alle sager i en gades liste findes, og siden er med i sitemappet", () => {
  const alle = JSON.parse(readFileSync(join(ROD, "assets", "gader.json"), "utf8"));
  // Er kun nogle kommuner åbne (avis/aabning.json), er det kun deres gader; de andre står i k med et 0, så søgningen kender dem
  const { aabne } = JSON.parse(readFileSync(join(ROD, "avis", "aabning.json"), "utf8"));
  assert.ok(alle.g.length > (aabne === "alle" ? 3000 : 500) && alle.k.length >= 96);
  for (const slug of ["koebenhavn", "aarhus"].filter((s) => aabne === "alle" || aabne.includes(s))) {
    const d = JSON.parse(readFileSync(join(ROD, "assets", "gader", `${slug}.json`), "utf8")), nr = alle.k.findIndex(([s]) => s === slug);
    for (const [navn, l] of Object.values(d.g)) for (const i of l.flat()) assert.ok(d.s[i], `${slug}: ${navn} peger på sag ${i}`);
    for (const [n, k, antal] of alle.g.filter((g) => g[1] === nr)) assert.equal(d.g[noegle(n)][1].length, antal, `${n} (${k})`);
    for (const s of d.s.slice(0, 40)) assert.ok(existsSync(join(ROD, s[1])), s[1]);
  }
  assert.match(readFileSync(join(ROD, "sitemap-sider.xml"), "utf8"), /gade\.html/);
});
