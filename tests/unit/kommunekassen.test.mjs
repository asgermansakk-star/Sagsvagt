// Kommunekassen (avis/kommunekassen.mjs). Asger 25/12-2026: hvor meget virksomhederne lægger i kassen, og hvad pengene bruges på.
import { SKAT as VISES } from "../kontakt.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { beloeb, bevillinger, hylder, kr, medSkat, minikasse, nyeKoeb, skattelinje, stoette, tal, udvalgIAlt, VIRKSOMHEDERNE } from "../../avis/kommunekassen.mjs";

const sti = (f) => new URL(`../../${f}`, import.meta.url), laes = (f) => readFileSync(sti(f), "utf8"), json = (f) => JSON.parse(laes(f));
const R = json("avis/regnskab.json"), K = json("avis/kommunekassen.json"), SKAT = json("avis/skat.json");
const sum = (l) => l.reduce((a, b) => a + b, 0), taet = (a, b, hvad, d = 0.6) => assert.ok(Math.abs(a - b) <= d, `${hvad}: ${a} og ${b}`);
const bygget = { skip: existsSync(sti("assets/kommunekassen.json")) && existsSync(sti("kommunekassen.html")) ? false : "siden er ikke bygget" };
const sag = (titel, beslutning, indstilling = "", mere = {}) => ({ titel, afsnit: [{ titel: "Beslutning", tekst: beslutning }, { titel: "Indstilling", tekst: indstilling }], ...mere });

test("beløb skrives kort og ens", () => {
  assert.deepEqual([12285.5, 999.7, 917.4, 61.5, 42, 0.3, -602.3, -5405.8].map(tal), ["12,3 mia.", "1,0 mia.", "917 mio.", "61,5 mio.", "42 mio.", "0,3 mio.", "−602 mio.", "−5,4 mia."]);
  assert.deepEqual([300000, 1500000, 9000].map(kr), ["300.000 kr.", "1,5 mio. kr.", "9.000 kr."]);
  // Et skøn og et loft må ikke ligne en pris
  assert.deepEqual([{ mio: 5 }, { mio: 5, art: "pris" }, { mio: 5, art: "skoen" }, { mio: 5, art: "loft" }].map(beloeb), ["5 mio.", "5 mio.", "ca. 5 mio.", "op til 5 mio."]);
});

test("kassen går op: delene giver rummet, rummene giver kassen, og det, der kommer ind, går ud igen", () => {
  for (const c of [...R.ud, ...R.ind]) taet(sum(c.dele.map((d) => d.mio)), c.mio, c.navn);
  taet(sum(R.ud.map((c) => c.mio)), R.ialt, "ud"); taet(sum(R.ind.map((c) => c.mio)), R.ialt, "ind");
});

test("virksomhedernes bidrag er selskabsskat og skat af kontorer og butikker, og sidste år i rækken er kassens år", () => {
  const v = R.ind.find((c) => c.id === "virksomheder");
  assert.deepEqual(v.dele.map((d) => d.navn), ["Selskabsskat", "Skat af kontorer og butikker"]);
  assert.equal(R.virksomheder.length, 10);
  assert.deepEqual(R.virksomheder.map((x) => x.aar), Array.from({ length: 10 }, (_, i) => R.aar - 9 + i));
  taet(R.virksomheder.at(-1).mio, v.mio, "rækken");
  assert.equal(VIRKSOMHEDERNE.tal.replace(/\u00a0/g, " "), `${tal(v.mio)} kr.`);
  assert.equal(VIRKSOMHEDERNE.af100.replace(/\u00a0/g, " "), `${Math.round((v.mio / R.ialt) * 100)} kr. af hver 100 kr.`);
});

test("hylderne har hvert rum én gang, det største først, og et rum på over halvdelen for sig selv", () => {
  for (const l of [R.ud, R.ind]) assert.deepEqual(hylder(l, R.ialt).flat().sort(), l.map((c) => c.id).sort());
  assert.deepEqual(hylder(R.ud, R.ialt)[0], ["boern", "job"]);
  assert.deepEqual(hylder(R.ind, R.ialt)[0], ["indkomst"]);
  // Ét lille rum får ikke sin egen hylde
  assert.deepEqual(hylder([{ id: "a", mio: 60 }, { id: "b", mio: 38 }, { id: "c", mio: 2 }], 100), [["a"], ["b", "c"]]);
});

test("den lille kasse har kun virksomhedernes rum i farver", () => {
  const s = minikasse();
  assert.equal(s.match(/<rect /g).length, R.ind.length);
  assert.equal(s.match(/fill="url\(#kk-farver\)"/g).length, 1);
  assert.match(s, /aria-hidden="true"/);
});

test("et ja til flere år lægges sammen, afslag er ikke med, og private navne er skiftet ud med projektets", () => {
  const s = sag("Fordeling af puljen", `Udvalget godkendte indstillingen.
Følgende ansøgninger imødekommes:
• Lysfest med 300.000 kr. i 2027
• Ran af Navn Navnesen med 100.000 kr. i 2026 og 150.000 kr. i 2027
Følgende ansøgninger får afslag:
• Gadefest`);
  assert.deepEqual(bevillinger(s, { "Ran af Navn Navnesen": "Projektet Ran" }), [{ titel: "Lysfest", kr: 300000, fra: 2027, til: 2027 }, { titel: "Projektet Ran", kr: 250000, fra: 2026, til: 2027 }]);
  assert.deepEqual(bevillinger(sag("Fordeling", "Sagen blev udsat.")), []);
});

test("et kunstudvalgs svar læses rigtigt: ja, nej, udsat og sager, der ikke er ansøgninger", () => {
  for (const [titel, beslutning, indstilling, svar] of [
    ["F12 - Koncerter", "Udvalget bevilligede en underskudsgaranti på 20.000 kr.", "", 20000],
    ["BU2. Forestilling", "Udvalget bevilligede 5.000 kr. pr. forestilling, i alt 40.000 kr.", "", 40000],
    ["F3 - Udstilling", "Udvalget fulgte indstillingen.", "Det indstilles, at ansøgningen støttes med 15.000 kr.", 15000],
    ["F4 - Udstilling", "Udvalget fulgte indstillingen.", "Afslag", 0],
    ["F5 - Udstilling", "Udvalget kan ikke imødekomme ansøgningen.", "Det indstilles, at ansøgningen støttes med 15.000 kr.", 0],
    ["F6 - Udstilling", "Sagen blev udsat til næste møde.", "", null],
    ["Ansøgning fra et orkester", "Udvalget bevilligede 30.000 kr.", "", 30000],
    ["Stillingtagen til ny pulje på 500.000 kr.", "Udvalget bevilligede 500.000 kr.", "", null],
    ["Godkendelse af dagsorden", "Dagsordenen blev godkendt.", "", null],
  ]) assert.equal(stoette(sag(titel, beslutning, indstilling)), svar, `${titel}: ${beslutning}`);
});

test("et kunstudvalg i alt: hvor mange der søgte og fik ja, og om det er garantier", () => {
  const l = [sag("F1 - A", "Udvalget bevilligede en underskudsgaranti på 20.000 kr.", "", { udvalg: "Musik", dato: "2026-06-02" }), sag("F2 - B", "Afslag", "", { udvalg: "Musik", dato: "2026-09-01" }),
    sag("F3 - C", "Udsat", "", { udvalg: "Musik", dato: "2026-09-01" }), sag("F1 - D", "Udvalget bevilligede 90.000 kr.", "", { udvalg: "Teater", dato: "2026-09-01" })];
  assert.deepEqual(udvalgIAlt(l, "Musik"), { mio: 0.02, fik: 1, soegte: 2, tid: "Juni–sep. 2026", garanti: true });
  assert.equal(udvalgIAlt(l, "Teater").garanti, false);
  assert.equal(udvalgIAlt(l, "Dans"), null);
});

test("de store køb er vundne aftaler med firma, år og beløb, og hver aftale står der én gang", () => {
  const rum = new Set([...R.ud.map((c) => c.id), "alle"]);
  assert.ok(K.koeb.length >= 50);
  for (const x of K.koeb) {
    assert.match(x.id, /^\d+-20\d\d$/, x.titel); assert.ok(rum.has(x.rum), `${x.titel}: ${x.rum}`); assert.ok(x.mio > 0 && ["pris", "skoen", "loft"].includes(x.art), x.titel);
    assert.ok(x.hvem.length && x.hvem.every((h) => h.trim()), `${x.titel} har intet firma`); assert.ok(x.fra >= 2020 && (!x.til || x.til >= x.fra), x.titel);
    assert.ok(!K.udeladt[x.id], `${x.titel} er både med og udeladt`);
  }
  for (const f of ["id", "titel"]) assert.equal(new Set(K.koeb.map((x) => x[f])).size, K.koeb.length, f);
  // Dynamiske indkøbssystemer og lejeindtægter er ikke køb
  for (const x of K.koeb) assert.doesNotMatch(x.titel, /dynamisk indkøb|koncession/i);
});

test("nye store opslag meldes i loggen, men kun vundne aftaler i København, som ingen har læst", () => {
  const nyt = (mere) => ({ id: "1-2027", titel: "Ny skole", art: "vundet", vaerdi: 20e6, vinder: ["Et firma"], ordregivere: ["Københavns Kommune"], ...mere });
  assert.equal(nyeKoeb([nyt()], K).length, 1);
  for (const m of [{ art: "udbud" }, { vaerdi: 9e6 }, { vinder: [] }, { ordregivere: ["Aarhus Kommune"] }, { titel: "Dynamisk indkøbssystem" }, { id: K.koeb[0].id }, { id: Object.keys(K.udeladt)[0] }]) assert.equal(nyeKoeb([nyt(m)], K).length, 0, JSON.stringify(m));
});

test("selskabernes skat: tallet fra skattelisten, og partnerselskaber og 0 kr. forklares neutralt", () => {
  const S = { aar: [2022, 2023, 2024], selskaber: { A: { mio: [1, 2, 81.2], hvem: "Hele koncernen" }, B: { mio: [542.6, 0, 0], hvem: "Hele koncernen" }, C: { mio: [0, 0, 0] }, D: { ejerne: true } } };
  assert.deepEqual(["A", "B", "C", "D", "Ukendt"].map((n) => skattelinje(n, S).replace(/\u00a0/g, " ")), ["Selskabsskat for 2024: 81,2 mio. kr. (hele koncernen)", "Selskabsskat for 2024: 0 kr. For 2022: 543 mio. kr.", "Selskabsskat for 2024: 0 kr.", "Partnerselskab: ejerne betaler skatten.", ""]);
  assert.equal(medSkat([{ navn: "Et nyt selskab" }])[0].skat, undefined);
  for (const [n, x] of Object.entries(SKAT.selskaber)) assert.ok(x.ejerne || (x.mio.length === SKAT.aar.length && x.mio.every((v) => v >= 0)), n);
});

test("filen til appen hænger sammen: rum, hylder, rækker og adresser", bygget, () => {
  const k = json("assets/kommunekassen.json"), rum = [...k.ud, ...k.ind], id = new Set(rum.map((c) => c.id));
  assert.equal(id.size, rum.length);
  assert.deepEqual([...k.hylder.ud, ...k.hylder.ind].flat().sort(), [...id].sort());
  assert.equal(k.aar, R.aar); taet(sum(k.ud.map((c) => c.mio)), k.ialt, "ud");
  const raekker = [...k.koeb, ...k.ud.flatMap((c) => c.lister.flatMap((l) => l.raekker))];
  for (const x of raekker) { assert.ok(x.titel && x.tal && x.url, JSON.stringify(x)); assert.ok(/^https:\/\/ted\.europa\.eu\/|^https:\/\/www\.kk\.dk\//.test(x.url) || existsSync(sti(x.url)), x.url); assert.doesNotMatch(`${x.titel}${x.linje.join("")}`, /undefined|null|NaN|<|&amp;/); }
  for (const c of k.ud) for (const s of c.sager) assert.ok(existsSync(sti(`sag/${s}.html`)), s);
  for (const f of k.filter) assert.ok(k.koeb.some((x) => f.id === x.rum), f.navn);
  for (const x of k.kilder) assert.match(x.url, /^https:\/\//);
});

test("kultur er gjort færdig, og ingen privat ansøgers navn står der", bygget, () => {
  const k = json("assets/kommunekassen.json"), l = Object.fromEntries(k.ud.find((c) => c.id === "kultur").lister.map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(l), ["koeb", "begivenheder", "huse", "puljer", "festivaler", "projekter", "budget"]);
  assert.deepEqual([l.festivaler.raekker.length, l.projekter.raekker.length], [32, 55]);
  assert.ok(l.puljer.raekker.every((x) => /^\d+ af \d+ fik ja$/.test(x.linje[0])));
  // De titler, der er skrevet om (nogle havde en persons navn), må ikke slippe ud i den gamle form
  const titler = new Set(Object.values(l).flatMap((x) => x.raekker.map((r) => r.titel)));
  for (const [gammel, ny] of Object.entries(K.kultur.navne)) if (gammel !== ny) assert.ok(!titler.has(gammel), gammel);
});

test("siden har alle rum og køb, årstallene, kilderne og de neutrale forklaringer", bygget, () => {
  const k = json("assets/kommunekassen.json"), h = laes("kommunekassen.html"), tekst = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "");
  assert.equal(tekst.match(/<h1/g).length, 1);
  for (const c of [...k.ud, ...k.ind]) { assert.ok(h.includes(`href="#${c.id}"`), c.navn); assert.ok(h.includes(`<section class="kk-detalje" id="${c.id}"`), c.navn); }
  const kassens = [...tekst.matchAll(/class="kk-rum[^>]*><b>.*?<\/b><span>([^<]*)<\/span><\/a>/g)].map((m) => m[1]);
  assert.equal(kassens.length, k.ud.length + k.ind.length);
  for (const t of kassens) assert.match(t, /^\d+,\d mia\.$/, "kassen står i én enhed");
  assert.equal(tekst.match(/class="kk-post" href="https:\/\/ted/g).length >= k.koeb.length, true);
  assert.ok(tekst.includes(`${k.tal} kr. i ${k.aar}`));
  for (const x of k.kilder) assert.ok(tekst.includes(x.url.replace(/&/g, "&amp;")), x.navn);
  if (!VISES) { assert.equal(k.virksomheder.selskaber.length + k.virksomheder.note.length, 0); assert.doesNotMatch(tekst, /Selskabsskat til stat og kommuner|kk-tabel|skattelister/, "det enkelte selskabs skat venter på juristen"); }
  for (const t of [...(VISES ? ["Hvor meget der ender i København, er ikke offentligt", "0\u00a0kr. er lovligt"] : []), "”op til” er det højeste", "udvalg af kommunens aftaler"]) assert.ok(tekst.includes(t), t);
  assert.doesNotMatch(tekst, /bjarvik\.com|undefined|NaN|\[object/);
  assert.doesNotMatch(tekst, /snyd|unddrag|skattely|\bkurs(?:en|mål)\b/i);
});

test("Bjarvik-siden siger, hvad virksomhederne lægger i kassen, og hvad hvert selskab betaler", bygget, () => {
  const { selskaber } = json("assets/selskaber.json"), h = laes("bjarvik.html"), forside = laes("index.html");
  assert.ok(h.includes('href="kommunekassen.html#virksomheder"') && h.includes(VIRKSOMHEDERNE.tal));
  for (const x of selskaber) { assert.equal(x.skat || "", VISES ? skattelinje(x.navn) : "", x.navn); if (x.skat) assert.ok(h.includes(x.skat.replace(/&/g, "&amp;")), x.navn); }
  if (VISES) assert.match(h, /0\u00a0kr\. er lovligt/); else assert.doesNotMatch(h, /selskabsskat|skattelister|bj-skat"/i);
  assert.match(forside, /class="(?:kassen|av-kasse)" href="kommunekassen\.html"/);
});
