import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { emneoversigt, emneside, gyldige, hoeringstitel, holdt, maskinlaest, sagerOm } from "../../avis/soegesider.mjs";
import { EMNER } from "../../avis/beriget.mjs";
import { TITEL_MAKS } from "../../avis/seo.mjs";

const fil = (f) => new URL(`../../${f}`, import.meta.url), { sider } = JSON.parse(readFileSync(fil("avis/soegesider.json"), "utf8"));
const sag = (id, t, dato, mere = {}) => ({ id, url: `sag/${id}.html`, t, dato, st: "besluttet", u: "Borgerrepræsentationen", e: [], ...mere });
const kode = (h) => JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);

test("titel og beskrivelse kan stå i Google, og hver side har sin egen", () => {
  for (const e of sider) { assert.ok(e.titel.length <= TITEL_MAKS, `${e.slug}: titlen er ${e.titel.length} tegn`); assert.ok(e.beskrivelse.length >= 80 && e.beskrivelse.length <= 160, `${e.slug}: beskrivelsen er ${e.beskrivelse.length} tegn`); }
  for (const f of ["slug", "titel", "beskrivelse", "h1", "kort"]) assert.equal(new Set(sider.map((e) => e[f])).size, sider.length, f);
  for (const e of sider) assert.ok(!EMNER[e.slug], `${e.slug} er også et fast emne`);
});
test("hvert svar har en kilde", () => { for (const e of sider) for (const x of e.svar) assert.ok(x.sag || (/^https:/.test(x.link) && x.linknavn), `${e.slug}: ${x.q}`); });
test("et svar uden sin sag eller efter sin sidste dag er ikke med", () => {
  const l = [sag("a", "A", "2026-12-17")], svar = [{ q: "1", a: "x", sag: "a" }, { q: "2", a: "x", sag: "findes-ikke" }, { q: "3", a: "x", link: "https://kk.dk", linknavn: "kk", til: "2027-03-01" }];
  assert.deepEqual(gyldige(svar, l, "2027-03-01").map((x) => x.q), ["1", "3"]); assert.deepEqual(gyldige(svar, l, "2027-03-02").map((x) => x.q), ["1"]);
});
test("kun sager om emnet, nyeste først, den vigtigste først samme dag og uden rutinesager", () => {
  const l = [sag("1", "Metro M4 forlænges", "2026-12-08"), sag("2", "Høring", "2026-12-17", { kt: "Forlængelse af M4", v: 1 }), sag("3", "Metro M5", "2026-12-17"), sag("4", "Metro M4", "2026-12-18", { r: 1 }), sag("5", "Metro M4 i høring", "2026-12-17", { v: 5 })];
  assert.deepEqual(sagerOm(sider.find((e) => e.slug === "metro-m4"), l).map((s) => s.id), ["5", "2", "1"]);
});
test("koden til søgemaskiner siger det samme som siden", () => {
  const e = sider[0], l = [sag("1", "T </script>", "2026-12-17"), sag("2", "Kommer", "2027-01-07", { st: "kommer" })], h = emneside(e, { svar: [{ q: "Hvad?", a: "Det <b>.", sag: l[0] }], sager: l, alle: sider, opdateret: "2026-12-26" }), g = kode(h)["@graph"];
  assert.equal(g.find((x) => x["@type"] === "FAQPage").mainEntity[0].acceptedAnswer.text, "Det <b>."); assert.ok(h.includes("<p>Det &lt;b>.</p>"));
  assert.equal(h.match(/<h1/g).length, 1); assert.ok(h.indexOf("Det kan du nå") < h.indexOf("Det er sket")); assert.ok(!h.includes(`href="${e.slug}.html"`));
  assert.ok(!maskinlaest(e, [], l, "2026-12-26")["@graph"].some((x) => x["@type"] === "FAQPage"));
});
test("et langt ord i overskriften bliver mindre, så siden ikke kan trækkes sidelæns", () => {
  const h = (h1) => emneside({ ...sider[0], h1 }, { sager: [sag("1", "T", "2026-12-17")], opdateret: "2026-12-26" });
  assert.match(h("Borgerrepræsentationen"), /a-titel langt/); assert.doesNotMatch(h("Affaldssortering i København"), /a-titel langt/);
});
test("siderne er i appens design", () => { for (const h of [emneside(sider[0], { sager: [sag("1", "T", "2026-12-17")], opdateret: "2026-12-26" }), emneoversigt(sider, { trafik: 2 })]) { assert.match(h, /assets\/app\.css/); assert.match(h, /<body class="a-side">/); assert.doesNotMatch(h, /avis\.css/); } });
test("dato og beløb holder sammen, og kommunens forkortelser skrives ud", () => {
  assert.equal(holdt("17. december kostede det ca. 8,5 mio. kr."), "17.\u00a0december kostede det ca.\u00a08,5\u00a0mio.\u00a0kr.");
  assert.equal(hoeringstitel("MKV for forlængelse af M4"), "Miljøvurdering af forlængelse af M4"); assert.equal(hoeringstitel("Lokalplan X, kp-tillæg og miljørapport - forslag"), "Lokalplan X, kommuneplantillæg og miljørapport – forslag");
});
test("alle faste emner og søgesider er bygget", () => { for (const s of [...Object.keys(EMNER), ...sider.map((e) => e.slug), "index"]) assert.ok(existsSync(fil(`emne/${s}.html`)), s); });
