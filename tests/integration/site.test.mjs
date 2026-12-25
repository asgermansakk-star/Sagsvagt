// Det byggede site hænger sammen: data, sider og links (robotten committer de byggede sider, så de ligger i repoet)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { aabneHtml } from "../../avis/aabning.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const json = (...p) => JSON.parse(readFileSync(join(ROD, ...p), "utf8"));
// Når robotten kører testene (SPRING_INDHOLD=1), springes tjekkene af de byggede sider over: robotten bygger dem selv bagefter
// og tjekker linkene dér. Ellers kunne en fejl i siderne stoppe den kørsel, der skal rette den.
const indhold = { skip: process.env.SPRING_INDHOLD ? "robotten bygger og linktjekker siderne selv" : false };
// Sidens adresse står i url (sag/<slug>.html); id kan have æ, ø og å
const side = (s) => join(ROD, s.url);

test("hver sag i København har sin egen side og sit fragment til Min avis", indhold, () => {
  const { sager } = json("assets", "sager.json");
  assert.ok(sager.length > 100);
  const mangler = sager.filter((s) => !existsSync(side(s)) || !existsSync(join(ROD, "assets", "sager", s.url.replace(/^sag\//, ""))));
  assert.deepEqual(mangler.map((s) => s.url), []);
});

test("hver åben kommune har en forside og en sager.json med sider", indhold, () => {
  const aabne = json("kommune", "aabne.json"), valgt = json("avis", "aabning.json").aabne;
  // Er avisen kun åben i nogle kommuner (avis/aabning.json, Asger 24/12-2026), er det præcis dem; ellers over 50
  if (valgt === "alle") assert.ok(aabne.length > 50); else assert.deepEqual(aabne.map((k) => k.slug).sort(), [...valgt].sort());
  for (const { slug } of aabne) {
    if (slug === "koebenhavn") continue;
    assert.ok(existsSync(join(ROD, "kommune", `${slug}.html`)), `kommune/${slug}.html mangler`);
    const { sager } = json("kommune", slug, "sager.json");
    for (const s of sager) assert.ok(existsSync(side(s)), `${s.url} mangler`);
  }
});

test("en lukket kommune har en undskyldning, står ikke i sitemappet, og dens sider bliver liggende", indhold, () => {
  if (json("avis", "aabning.json").aabne === "alle") return assert.deepEqual(json("kommune", "lukkede.json"), []);
  const lukkede = json("kommune", "lukkede.json"), aabne = json("kommune", "aabne.json"), kort = readFileSync(join(ROD, "sitemap-sager-1.xml"), "utf8") + readFileSync(join(ROD, "sitemap-sider.xml"), "utf8");
  assert.equal(lukkede.length + aabne.length, 98);
  for (const { navn, slug } of lukkede) {
    const t = readFileSync(join(ROD, "kommune", `${slug}.html`), "utf8");
    assert.ok(t.includes(`Sagsvagt er lukket i ${navn} for en tid</h1>`) && t.includes("Undskyld."), slug);
    assert.ok(!kort.includes(`/sag/${slug}-20`) && !kort.includes(`/kommune/${slug}/`), `${slug} står i sitemappet`);
    // Siderne må ikke forsvinde fra upload-mappen: så sletter uploaden dem, og det tager over 10 timer at lægge dem op igen
    if (existsSync(join(ROD, "data", `${slug}.json`)) && Object.keys(json("data", `${slug}.json`).sager || {}).length > 50) assert.ok(existsSync(join(ROD, "kommune", slug, "sager.json")), `${slug}/ er væk`);
  }
});

test("de indlejrede stilark til vagt.html har absolutte stier, men rører ikke data-URI'er", () => {
  const foer = readFileSync(join(ROD, "del", "vagt-stil-foer.html"), "utf8"), efter = readFileSync(join(ROD, "del", "vagt-stil-efter.html"), "utf8");
  for (const css of [foer, efter]) assert.doesNotMatch(css, /url\((["']?)\/assets\/(?:[^)]*\/)?(?:#|%23)/i, "url() til et fragment må ikke få en sti foran");
  assert.match(foer, /url\(%23n\)/, "riv.css' SVG-filter skal stå som url(%23n) inde i data-URI'en");
  assert.match(foer, /url\((["']?)\/assets\/fonts\//, "skrifternes relative stier bliver absolutte");
});

test("de dele, vagt.html tager ind, findes, og del/aabne.html følger avis/aabning.json", indhold, () => {
  const dele = [...readFileSync(join(ROD, "vagt.html"), "utf8").matchAll(/<!--#include virtual="\/(del\/[^"]+)" -->/g)].map((m) => m[1]);
  assert.ok(dele.includes("del/aabne.html"));
  assert.deepEqual(dele.filter((d) => !existsSync(join(ROD, d))), []);
  assert.equal(readFileSync(join(ROD, "del", "aabne.html"), "utf8"), aabneHtml(), "kør node avis/byg.mjs, så del/ passer med avis/aabning.json");
});

test("kommunelisterne i avis/ er gyldige", () => {
  const kommuner = json("avis", "kommuner.json");
  assert.equal(new Set(kommuner.map((k) => k.slug)).size, kommuner.length, "to kommuner med samme slug");
  for (const k of json("avis", "firstagenda.json")) assert.ok(k.slug && k.kommune && /^https:\/\//.test(k.base), JSON.stringify(k));
});

test("ingen døde interne links på det byggede site", indhold, () => {
  const ud = execFileSync(process.execPath, [join(ROD, "avis", "linktjek.mjs")], { encoding: "utf8" });
  assert.match(ud, / 0 døde mål/);
});
