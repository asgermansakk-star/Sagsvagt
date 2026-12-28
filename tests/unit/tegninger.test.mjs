// Avisens egne tegninger (avis/tegninger.mjs, Asger 28/12-2026): øverst på sagen og på forsiden, men kun når han har sagt ja til netop den
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BREDDER, laesTegninger, tegningFigur } from "../../avis/tegninger.mjs";
import { lavBilledvalg } from "../../avis/billedvalg.mjs";
import { emneFil, emneId } from "../../avis/emnebilleder.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
function proeve(sager, filer = Object.values(sager).map((t) => t.navn)) {
  const R = mkdtempSync(join(tmpdir(), "tegninger-"));
  for (const d of ["avis", "assets/tegninger"]) mkdirSync(join(R, d), { recursive: true });
  writeFileSync(join(R, "avis/tegninger.json"), JSON.stringify({ sager }));
  for (const n of filer) for (const w of BREDDER) writeFileSync(join(R, `assets/tegninger/${n}-${w}.jpg`), "x");
  return R;
}
const T = { navn: "tudse", tekst: "Tudsen", alt: 'En "sur" tudse', godkendt: "2026-12-28" };

test("en tegning uden Asgers ja vises ikke, medmindre man beder om alle", () => {
  const R = proeve({ a: T, b: { ...T, navn: "metro", godkendt: "" } });
  assert.deepEqual([...laesTegninger(R, { alle: false }).keys()], ["a"]);
  assert.deepEqual([...laesTegninger(R, { alle: true }).keys()], ["a", "b"]);
});
test("mangler filerne eller listen, falder sagen tilbage til sit gamle billede", () => {
  assert.equal(laesTegninger(proeve({ a: T }, []), { alle: false }).size, 0);
  assert.equal(laesTegninger(mkdtempSync(join(tmpdir(), "tom-"))).size, 0);
});
test("figuren har to størrelser, alt-tekst og kredit", () => {
  const h = tegningFigur({ id: "a" }, laesTegninger(proeve({ a: T })), "../", esc);
  assert.match(h, /src="\.\.\/assets\/tegninger\/tudse-960\.jpg" srcset="[^"]*tudse-960\.jpg 960w, [^"]*tudse-1920\.jpg 1920w"/);
  assert.match(h, /alt="En &quot;sur&quot; tudse"/); assert.match(h, /<figcaption>Tudsen\. Tegning: Sagsvagt<\/figcaption>/);
  assert.equal(tegningFigur({ id: "andet" }, new Map(), "../", esc), "");
});
test("tegningen går forud for plankortet i lister og ved deling", () => {
  const R = proeve({ a: T }), BV = lavBilledvalg({ ROD: R, tegninger: laesTegninger(R), plankort: new Map([["a", { fil: "assets/plankort/1.jpg" }], ["b", { fil: "assets/plankort/1.jpg" }]]), stedKort: new Map(), stederFor: () => [], erKK: () => true, KOMMUNE: {}, emneId, emneFil });
  assert.equal(BV.valg({ id: "a" }).fil, "assets/tegninger/tudse-960.jpg"); assert.equal(BV.valg({ id: "b" }).type, "plan");
});
test("tegningerne på listen er hele: filer, korte billedtekster, alt-tekst og en rigtig sag", () => {
  const { sager } = JSON.parse(readFileSync(join(ROD, "avis/tegninger.json"), "utf8"));
  for (const [id, t] of Object.entries(sager)) {
    for (const w of BREDDER) { const f = join(ROD, `assets/tegninger/${t.navn}-${w}.jpg`); assert.ok(existsSync(f), f); assert.ok(statSync(f).size < w * 260, `${t.navn}-${w} er for tung`); }
    assert.ok(t.tekst.split(/\s+/).length <= 8, `${t.navn}: højst otte ord`); assert.ok(!/[.]$/.test(t.tekst) && t.alt.length > 40, t.navn);
    assert.match(t.godkendt, /^(\d{4}-\d\d-\d\d)?$/); assert.match(id, /^[a-zæøå-]+-?\d{4}-\d\d-\d\d-/);
  }
});

test("ingen sag i Københavns avis har det samme billede som en anden", () => {
  const { sager } = JSON.parse(readFileSync(join(ROD, "assets/sager.json"), "utf8")), set = new Map();
  for (const s of sager) if (s.b) { assert.ok(!set.has(s.b), `${s.b} står på både ${set.get(s.b)} og ${s.id}`); set.set(s.b, s.id); assert.ok(!s.b.startsWith("assets/emner/"), `${s.id} har et gammelt emnebillede`); }
});
