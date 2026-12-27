// Det, der gør Sagsvagt nemt at finde og bruge for søgemaskiner, AI og andre medier (Asger 26/12-2026):
// hvor avisen er åben (avis/fakta.mjs), siden med alle links (avis/allesider.mjs) og pressesiden (avis/presse.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AABNING } from "../../avis/aabning.mjs";
import { medDaekning, medOmraade, omraade, stedtekst } from "../../avis/fakta.mjs";
import { maaVises, oversigten } from "../../avis/allesider.mjs";
import { aabneHoeringer, KREDIT, MINDST, presseside, pressetal, taetteste, yderpar } from "../../avis/presse.mjs";
import { opgoer, partiafstemninger } from "../../avis/ekstra.mjs";
import { TITEL_MAKS } from "../../avis/seo.mjs";

const laes = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const KOMMUNER = JSON.parse(laes("avis/kommuner.json")), ALLE = { aabne: "alle" }, MANGE = { aabne: KOMMUNER.slice(0, 40).map((k) => k.slug) }, KBH = { aabne: ["koebenhavn"] }, TO = { aabne: ["koebenhavn", "aarhus"] };
const kode = (h) => JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
const org = (h) => { const d = kode(h); return (d["@graph"] || [d]).find((x) => x["@id"]?.endsWith("#organisation")); };

test("teksten om, hvor avisen er åben, følger aabning.json", () => {
  assert.equal(stedtekst(KBH), "Lige nu er avisen kun åben i København. De andre kommuner åbner igen senere.");
  assert.match(stedtekst(TO), /i København og Aarhus\./); assert.equal(stedtekst(ALLE), ""); assert.match(stedtekst(MANGE), /kun åben i 40 kommuner\./);
  assert.equal(omraade(KBH).name, "Københavns Kommune"); assert.equal(omraade(TO).length, 2); assert.equal(omraade(ALLE).name, "Danmark");
  assert.throws(() => stedtekst({ aabne: ["findes-ikke"] }), /ukendt kommune/);
});
test("llms.txt og forsidens strukturerede data siger det rigtige nu, og kan rettes frem og tilbage", () => {
  const llms = laes("llms.txt"), vagt = laes("vagt.html");
  assert.equal(medDaekning(llms, AABNING), llms); assert.equal(medOmraade(vagt, AABNING), vagt); // siderne er bygget med den åbning, der gælder
  assert.ok(!medDaekning(llms, ALLE).includes("Dækning:")); assert.equal(medDaekning(medDaekning(llms, ALLE), AABNING), llms);
  const aaben = medOmraade(vagt, ALLE); assert.equal(org(aaben).areaServed.name, "Danmark"); assert.ok(!org(aaben).description.includes("Lige nu")); assert.equal(medOmraade(aaben, AABNING), vagt);
  assert.throws(() => medDaekning("# Sagsvagt\n"), /llms\.txt/); assert.throws(() => medOmraade("<p>"), /0 gange/);
});
test("en side, der mangler, er skjult eller hører til et lukket Erhverv, er ikke på listen", () => {
  assert.equal(maaVises("a.html", null), false); assert.equal(maaVises("a.html", '<meta name="robots" content="noindex,follow">'), false); assert.equal(maaVises("a.html", '<meta name="robots" content="index,follow">'), true);
  assert.equal(maaVises("erhverv.html", "<p>", false), false); assert.equal(maaVises("erhverv.html", "<p>", true), true); assert.equal(maaVises("emne/erhverv.html", "<p>", false), true);
});
test("alle sider: hvert link én gang, navne er tekst, og en tom gruppe er væk", () => {
  const steder = Array.from({ length: 15 }, (_, i) => [`Sted ${i}`, `sted/${i}.html`]), h = oversigten([["Emner", [["A & <b>", "emne/a.html"]]], ["Tom", []]], steder);
  assert.ok(h.includes("A &amp; &lt;b>") && !h.includes(">Tom<")); assert.equal(h.match(/<h1/g).length, 1); assert.ok(h.includes("Vis 3 til"));
  for (const [, sti] of steder) assert.equal(h.split(`href="${sti}"`).length, 2, sti);
  assert.ok(!h.includes('"../'), "siden ligger i roden");
});

const p = (...b) => b.map((x) => ({ b: x })), afst = (n, f, i) => Array.from({ length: n }, () => ({ for: p(...f), imod: p(...i), undlod: [] }));
const br = (dato, f, i, mere = {}) => ({ udvalg: "Borgerrepræsentationen", status: "besluttet", titel: "Skolen bygges", dato, url: `sag/${dato}.html`, tal: { for: f, imod: i }, afstemninger: [], ...mere });
test("partierne vælges efter tallene, og et par med få afstemninger er ikke med", () => {
  const l = [...afst(MINDST, ["A", "B"], ["C"]), ...afst(10, ["A", "C"], ["B"]), ...afst(5, ["D"], ["E"])], y = yderpar(l), o = opgoer(l);
  assert.deepEqual(y.mest.p, ["A", "B"]); assert.deepEqual(y.mindst.p, ["B", "C"]); assert.equal(y.mindst.enige, 0);
  assert.equal(y.mest.enige, o.par["A|B"].enige); assert.equal(y.mest.n, 60); assert.equal(yderpar(afst(MINDST - 1, ["A", "B"], ["C"])), null);
});
test("den tætteste afgørelse er i salen, besluttet og med stemmer på begge sider; den nyeste, når det står lige", () => {
  assert.equal(taetteste([br("2026-06-01", 30, 25), br("2026-07-01", 25, 30), br("2026-08-01", 40, 15), br("2026-09-01", 28, 27, { udvalg: "Økonomiudvalget" }), br("2026-09-02", 28, 27, { status: "kommer" }), br("2026-09-03", 1, 0)]).dato, "2026-07-01");
  assert.equal(taetteste([]), null);
});
test("en høring er åben fra sin første til og med sin sidste dag", () => {
  const h = [{ start: "2026-12-01", frist: "2027-01-05" }, { start: "2026-12-26", frist: "2026-12-26" }, { start: "2026-12-27", frist: "2027-02-01" }, { start: "2026-11-01", frist: "2026-12-25" }];
  assert.deepEqual(aabneHoeringer(h, "2026-12-26").map((x) => x.frist), ["2026-12-26", "2027-01-05"]);
});
test("pressesiden har kilde og periode ved hvert tal og ingen tal uden data", () => {
  const sager = [br("2026-06-01", 30, 25, { afstemninger: [...afst(MINDST, ["A", "B"], ["C"])] })], data = { sager, hoeringer: [{ start: "2026-12-01", frist: "2027-01-05" }], hentet: "2026-12-22", idag: "2026-12-26", erLokaludvalg: (u) => /Lokaludvalg$/.test(u) };
  const tal = pressetal(data), h = presseside(tal), tekst = h.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
  assert.deepEqual(tal.map((x) => x.tal), ["100 %", "0 %", "30–25", "1"]); assert.match(tal[3].kilde, /22\. december 2026/); assert.match(tal[3].tekst, /^høring er åben/);
  for (const x of tal) { assert.match(x.kilde, /\d{4}$/); assert.ok(x.href && x.link); }
  assert.equal(partiafstemninger([{ ...sager[0], udvalg: "Valby Lokaludvalg" }], data.erLokaludvalg).length, 0);
  assert.ok(tekst.includes(KREDIT) && tekst.includes("mailto:mansa@sagsvagt.dk")); assert.ok(!/Pressenævn|læsere|politikere\/foto/i.test(tekst)); assert.equal(h.match(/<h1/g).length, 1);
  assert.deepEqual(pressetal({ ...data, sager: [], hoeringer: [] }), []); assert.ok(!presseside([]).includes('class="pr-tal"'));
  for (const s of [h, oversigten([], [])]) { const d = kode(s); assert.ok(d.name.length <= TITEL_MAKS, d.name); assert.ok(d.description.length >= 80 && d.description.length <= 160, `${d.description.length}`); }
});
