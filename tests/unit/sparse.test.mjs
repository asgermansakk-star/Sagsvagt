// Unittesten i GitHub (jobbet "unit" i .github/workflows/test.yml) henter kun filerne i sin sparse-checkout-liste. Læser
// en unittest en fil uden for listen, er den grøn lokalt og rød i GitHub (ENOENT), og så stopper den robotten. Det skete
// tre gange: 22/11 (assets/nyt/luftfoto.webp), 6/12 (assets/luftfoto/) og 9/12-2026 (Android-filerne og workflowet).
// Testen finder de filer i repoet, som unittestene læser, og tjekker, at listen dækker dem. Den fanger fejlen lokalt,
// før den bliver pushet (i GitHub findes filerne uden for listen ikke, så dér springes de over).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROD = join(import.meta.dirname, "..", "..");
const UNIT = import.meta.dirname;

// Mønstrene i unit-jobbets sparse-checkout (ikke-kegle-tilstand: som .gitignore, / foran er fra roden)
async function moenstre() {
  const yml = await readFile(join(ROD, ".github", "workflows", "test.yml"), "utf8");
  const job = yml.slice(yml.indexOf("\n  unit:"), yml.indexOf("\n  integration:"));
  const blok = job.match(/sparse-checkout: \|\n((?: {12}.+\n)+)/)?.[1];
  assert.ok(blok, "unit-jobbet har en sparse-checkout-liste");
  assert.match(job, /sparse-checkout-cone-mode: false/);
  return blok.split("\n").map((l) => l.trim()).filter(Boolean);
}
function daekket(sti, liste) {
  let med = false;
  for (const m of liste) {
    const ikke = m.startsWith("!"), p = m.replace(/^!/, "").replace(/^\//, "");
    const passer = p.endsWith("/") ? sti.startsWith(p) : sti === p || sti.startsWith(p + "/");
    if (passer) med = !ikke;
  }
  return med;
}

// Stierne, som en testfil læser: join(ROD, "a", "b"), join(import.meta.dirname, "..", "x"), import fra "../../x",
// og kald af små hjælpere som json(".well-known/assetlinks.json"), der selv laver join(ROD, sti).
function laesteStier(kilde, mappe = UNIT, rod = ROD) {
  const ud = new Set();
  const lit = (s) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  for (const [, base, args] of kilde.matchAll(/join\(\s*(ROD|import\.meta\.dirname)((?:\s*,\s*"[^"]*")+)\s*\)/g))
    ud.add(resolve(base === "ROD" ? rod : mappe, ...lit(args)));
  for (const [, sti] of kilde.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) ud.add(resolve(mappe, sti));
  for (const [, navn] of kilde.matchAll(/const (\w+) = (?:async )?\(?(\w+)\)? =>[^\n]*join\(ROD, \2\)/g)) {
    for (const [, sti] of kilde.matchAll(new RegExp(`\\b${navn}\\("([^"]+)"\\)`, "g"))) ud.add(resolve(rod, sti));
  }
  return [...ud].map((s) => relative(rod, s));
}

// Filer, som et modul læser, allerede når det importeres: en konstant på øverste niveau med join(import.meta.dirname, …),
// som en linje på øverste niveau giver til readFileSync eller existsSync. 17/12-2026 faldt avis/politikere.mjs stille
// tilbage til {} i GitHub, fordi assets/politikere/fotos.json manglede på listen, og så fejlede fototesten.
function modulLaeser(kilde, mappe) {
  const ud = [];
  const lit = (s) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  for (const [, navn, args] of kilde.matchAll(/^(?:export )?const (\w+) = join\(import\.meta\.dirname((?:\s*,\s*"[^"]*")+)\s*\)/gm)) {
    if (new RegExp(`^\\S.*\\b(?:readFileSync|existsSync)\\(${navn}\\b`, "m").test(kilde)) ud.push(resolve(mappe, ...lit(args)));
  }
  return ud;
}

test("laesteStier finder join, import og hjælpere", () => {
  const kilde = `const ROD = join(import.meta.dirname, "..", "..");
const json = async (sti) => JSON.parse(await readFile(join(ROD, sti), "utf8"));
import { x } from "../../avis/x.mjs";
await json(".well-known/a.json"); await readFile(join(ROD, "android", "b.json"));`;
  // "" er roden selv (ROD = join(import.meta.dirname, "..", "..")), som testen nedenfor springer over
  assert.deepEqual(laesteStier(kilde, "/r/tests/unit", "/r").sort(), ["", ".well-known/a.json", "android/b.json", "avis/x.mjs"]);
  assert.ok(daekket("avis/x.mjs", ["/avis/"]));
  assert.ok(daekket("vagt.html", ["/vagt.html"]));
  assert.ok(!daekket("vagt.htmlx", ["/vagt.html"]));
  assert.ok(!daekket("identitet/a.png", ["/*", "!/identitet/"]));
});

test("modulLaeser finder filer, der læses ved import", () => {
  const kilde = `const A = join(import.meta.dirname, "..", "assets", "x.json");
export const X = existsSync(A) ? JSON.parse(readFileSync(A, "utf8")) : {};
const B = join(import.meta.dirname, "..", "data", "y.json");
async function f() { return readFile(B); }`;
  assert.deepEqual(modulLaeser(kilde, "/r/avis"), ["/r/assets/x.json"]);
});

test("sparse-checkout i unit-jobbet dækker alle filer, som unittestene læser", async () => {
  const liste = await moenstre();
  const mangler = [];
  for (const f of (await readdir(UNIT)).filter((f) => f.endsWith(".mjs"))) {
    const kilde = await readFile(join(UNIT, f), "utf8");
    const moduler = laesteStier(kilde).filter((s) => s.endsWith(".mjs") && existsSync(join(ROD, s)));
    const vedImport = (await Promise.all(moduler.map(async (m) => modulLaeser(await readFile(join(ROD, m), "utf8"), join(ROD, m, "..")))))
      .flat().map((s) => relative(ROD, s));
    for (const sti of [...laesteStier(kilde), ...vedImport]) {
      // Kun filer og mapper i repoet (ikke roden selv og ikke midlertidige filer uden for repoet)
      if (!sti || sti.startsWith("..") || !existsSync(join(ROD, sti))) continue;
      if (!daekket(sti, liste)) mangler.push(`${sti} (læses af tests/unit/${f})`);
    }
  }
  // forside.test.mjs læser billederne, som avis/forside.json nævner
  const v = JSON.parse(await readFile(join(ROD, "avis", "forside.json"), "utf8"));
  for (const b of [...v.collager.map((c) => c.billede), ...v.opslag.flatMap((o) => o.billeder)])
    if (!daekket(b, liste)) mangler.push(`${b} (fra avis/forside.json, læses af tests/unit/forside.test.mjs)`);
  assert.deepEqual(mangler, [], "Tilføj filerne til sparse-checkout i unit-jobbet i .github/workflows/test.yml");
});
