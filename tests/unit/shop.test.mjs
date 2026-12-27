// Shoppens plakatbilleder (Asger 22/12-2026 fra iPhone: "Shoppen virker ikke når man skifter kommune"). Hver kommune viser
// sin egen plakat; der må aldrig stå en anden kommunes navne.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { SHOP as VIS_SHOP, UDEN_SHOP } from "../kontakt.mjs";

const rod = (f) => new URL(`../../${f}`, import.meta.url);
const KOMMUNER = JSON.parse(readFileSync(rod("avis/kommuner.json"), "utf8")), SLUGS = new Set(KOMMUNER.map((k) => k.slug));
const FILER = readdirSync(rod("assets/shop/")).filter((f) => !f.startsWith("."));
const SHOP = VIS_SHOP ? readFileSync(rod("shop/index.html"), "utf8") : "";

test("billederne i assets/shop hedder efter en rigtig kommune, findes i begge udgaver og er små nok til mobil", () => {
  const lavet = {};
  for (const f of FILER) {
    const m = f.match(/^kommuneplakat-([a-z-]+)-(lys|moerk)\.webp$/);
    assert.ok(m, `uventet fil i assets/shop: ${f}`);
    assert.ok(SLUGS.has(m[1]), `${f}: ${m[1]} er ikke en kommune`);
    assert.ok(statSync(rod(`assets/shop/${f}`)).size < 90_000, `${f} er over 90 kB`);
    (lavet[m[1]] ||= new Set()).add(m[2]);
  }
  for (const [slug, u] of Object.entries(lavet)) assert.equal(u.size, 2, `${slug} mangler en udgave`);
  for (const slug of ["koebenhavn", "frederiksberg", "albertslund", "taarnby"]) assert.ok(lavet[slug], `${slug} mangler`);
  // Shoppen kender præcis de kommuner, der har billeder
  if (!VIS_SHOP) return; // shoppen er slået fra (avis/samlet.json); billederne tjekkes stadig ovenfor
  const L = JSON.parse(SHOP.match(/,L=(\{[^}]*\});/)[1]);
  assert.deepEqual(Object.keys(L).sort(), Object.keys(lavet).sort());
});

test("shoppen viser den valgte kommunes plakat og falder aldrig tilbage til en anden kommune", UDEN_SHOP, () => {
  assert.equal((SHOP.match(/<option /g) || []).length, 98);
  assert.match(SHOP, /<option value="koebenhavn" selected>København<\/option>/);
  assert.match(SHOP, /<img id="plakat" src="\.\.\/assets\/shop\/kommuneplakat-koebenhavn-lys\.webp"[^>]* alt="Kommuneplakaten til København, lys udgave">/);
  const js = SHOP.slice(SHOP.indexOf("function vis()"));
  assert.match(js, /img\.src="\.\.\/assets\/shop\/kommuneplakat-"\+k\+"-"\+u\+"\.webp"/, "billedet bygges af den valgte kommune");
  assert.doesNotMatch(js, /"frederiksberg"|"koebenhavn"/, "ingen fast kommune som nødløsning i scriptet");
  assert.match(js, /tom\.querySelector\("\[data-tom-navn\]"\)\.textContent=n/);
});
