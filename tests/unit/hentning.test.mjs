// Hentningernes sikkerhedsnet: tidsgrænse og genforsøg, sager bevares, når en ny hentning giver nul punkter, kun de
// berørte kommuner læses igen (med loft), Københavns beslutninger og kvalitetstjekkets alarmer. Intet går på nettet:
// genforsøgene prøves mod en lille server på 127.0.0.1, og FirstAgenda-hentningen får en falsk hent og en falsk pdftotext.
process.env.GENLAES_MAKS = "2"; // læses, når hent-firstagenda.mjs indlæses
process.env.KK_GENHENT = "150";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as cheerio from "cheerio";

const { hentSvar, gemKommune, harBeslutning } = await import("../../avis/moedekilder.mjs");
const { hentKommune } = await import("../../avis/hent-firstagenda.mjs");
const { laesPunkt, skalGenhentes } = await import("../../avis/hent-kk.mjs");
const { resumeForaeldet, medResume } = await import("../../avis/resume.mjs");
const { vurder } = await import("../../avis/kvalitet.mjs");

const fixtur = (navn) => readFileSync(join(import.meta.dirname, "fixtures", "parser", navn), "utf8");

// ---------- Tidsgrænse og genforsøg ----------
async function server(svar) {
  let kald = 0;
  const s = createServer((req, res) => svar(++kald, req, res));
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${s.address().port}/`, kald: () => kald, luk: () => new Promise((r) => { s.closeAllConnections(); s.close(r); }) };
}
const hurtigt = { pauseMs: 5, timeoutMs: 300 };

test("hentSvar prøver igen ved 429 og serverfejl", async () => {
  const s = await server((n, req, res) => {
    if (n === 1) { res.writeHead(429, { "Retry-After": "0" }); return res.end("for mange"); }
    if (n === 2) { res.writeHead(503); return res.end("vent"); }
    res.end("ok");
  });
  try {
    const res = await hentSvar(s.url, {}, hurtigt);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "ok");
    assert.equal(s.kald(), 3);
  } finally { await s.luk(); }
});

test("hentSvar prøver igen ved netværksfejl (afbrudt forbindelse)", async () => {
  const s = await server((n, req, res) => { if (n === 1) return req.socket.destroy(); res.end("ok"); });
  try {
    const res = await hentSvar(s.url, {}, hurtigt);
    assert.equal(await res.text(), "ok");
    assert.equal(s.kald(), 2);
  } finally { await s.luk(); }
});

test("hentSvar giver op efter tidsgrænsen og genforsøgene, når serveren hænger", async () => {
  const s = await server(() => {}); // svarer aldrig
  try {
    const start = Date.now();
    await assert.rejects(hentSvar(s.url, {}, { ...hurtigt, forsoeg: 1 }), /ingen svar efter/);
    assert.equal(s.kald(), 2);
    assert.ok(Date.now() - start < 5000);
  } finally { await s.luk(); }
});

test("hentSvar prøver ikke igen ved 404", async () => {
  const s = await server((n, req, res) => { res.writeHead(404); res.end(); });
  try {
    assert.equal((await hentSvar(s.url, {}, hurtigt)).status, 404);
    assert.equal(s.kald(), 1);
  } finally { await s.luk(); }
});

// ---------- FirstAgenda: nul punkter sletter ikke udgivne sager, og kun de berørte kommuner læses igen ----------
const BASE = "https://dagsordener.eksempel.dk";
const ids = ["11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333"];
const idag = new Date().toISOString().slice(0, 10);
const sitemap = (moeder) => `<urlset>${moeder.map(([id, lastmod]) => `<url><loc>${BASE}/vis?id=${id}</loc><lastmod>${lastmod}</lastmod></url>`).join("")}</urlset>`;
// En falsk hent: sitemappet og "PDF'er", hvor bufferen bare er teksten (tilTekst giver den tilbage)
function falskHent(moeder, tekster) {
  const pdf = [];
  const hent = async (sti, { binaer } = {}) => {
    if (sti === "/sitemap.xml") return `<sitemapindex><sitemap><loc>${BASE}/Sitemap/ForCommittee?id=1</loc></sitemap></sitemapindex>`;
    if (sti.includes("ForCommittee")) return sitemap(moeder);
    const id = sti.split("/").at(-1);
    pdf.push(id);
    assert.ok(binaer);
    return Buffer.from(tekster[id]);
  };
  return { hent, pdf };
}
const tilTekst = async (buf) => buf.toString("utf8");
const moede = (titler) => `REFERAT Økonomiudvalget d. 01-12-2026\nIndholdsfortegnelse\n${titler.map((t, i) => `${t}...... ${i + 3}`).join(" ")}\n\n${titler.map((t) => `${t}\nIndstilling\nTekst om ${t}.\nBeslutning\nGodkendt.\n\n`).join("")}`;

async function data(slug, gemt) {
  const rod = await mkdtemp(join(tmpdir(), "sagsvagt-test-"));
  await mkdir(join(rod, "data"), { recursive: true });
  await writeFile(join(rod, "data", `${slug}.json`), JSON.stringify(gemt));
  return { rod, laes: async () => JSON.parse(await readFile(join(rod, "data", `${slug}.json`), "utf8")), ryd: () => rm(rod, { recursive: true, force: true }) };
}
const sag = (slug, id, nr) => ({ id: `${slug}-2026-12-01-oekonomiudvalget-${nr}`, kommune: "X", udvalg: "Økonomiudvalget", dato: "2026-12-01", type: "referat", nr, kilde: `${BASE}/vis?id=${id}`, titel: `Punkt ${nr}`, afsnit: [{ titel: "Beslutning", tekst: "Godkendt." }], bilag: [] });

test("FirstAgenda: et møde, der nu giver nul punkter, sletter ikke de sager, der allerede er udgivet", async () => {
  const slug = "odense";
  const gemt = { parser: 3, sitemaps: {}, dokumenter: { [ids[0]]: { lastmod: "2026-12-01", type: "referat", udvalg: "Økonomiudvalget", dato: "2026-12-01", punkter: 2, parser: 3 } },
    sager: { a: sag(slug, ids[0], 1), b: sag(slug, ids[0], 2) } };
  const d = await data(slug, gemt);
  try {
    // Mødet er ændret (ny lastmod), og den nye PDF har kun et lukket punkt
    const { hent } = falskHent([[ids[0], idag]], { [ids[0]]: "REFERAT Økonomiudvalget d. 01-12-2026\nIndholdsfortegnelse\nLukket: Salg af jord...... 3\n\nPunkt 1: Lukket: Salg af jord\n" });
    await hentKommune({ slug, kommune: "Odense", base: BASE }, { rod: d.rod, hent, tilTekst });
    const ny = await d.laes();
    assert.deepEqual(Object.keys(ny.sager).sort(), ["a", "b"]);
    assert.equal(ny.dokumenter[ids[0]].punkter, 0);
    assert.equal(ny.dokumenter[ids[0]].beholdt, 2);
  } finally { await d.ryd(); }
});

test("FirstAgenda: en berørt kommune læses igen med loft pr. kørsel, tomme møder først", async () => {
  const slug = "esbjerg";
  const dok = (punkter, dato) => ({ lastmod: "2026-12-01", type: "referat", udvalg: "Økonomiudvalget", dato, punkter, parser: 3 });
  const gemt = { parser: 3, sitemaps: {}, sager: {}, dokumenter: { [ids[0]]: dok(4, "2026-12-01"), [ids[1]]: dok(0, "2026-11-01"), [ids[2]]: dok(0, "2026-11-20") } };
  const d = await data(slug, gemt);
  try {
    const tekst = moede(["Godkendelse af dagsorden", "Salg af grund"]);
    const { hent, pdf } = falskHent(ids.map((id) => [id, "2026-12-01"]), Object.fromEntries(ids.map((id) => [id, tekst])));
    await hentKommune({ slug, kommune: "Esbjerg", base: BASE }, { rod: d.rod, hent, tilTekst });
    // GENLAES_MAKS = 2: de to tomme møder, nyeste først; det tredje tages næste gang
    assert.deepEqual(pdf, [ids[2], ids[1]]);
    const ny = await d.laes();
    assert.equal(ny.dokumenter[ids[2]].parser, 4);
    assert.equal(ny.dokumenter[ids[2]].punkter, 2);
    assert.equal(ny.dokumenter[ids[0]].parser, 3);
    assert.equal(ny.parser, 3, "kommunen er ikke færdig, før alle møder er læst igen");
    // Næste kørsel tager resten, og så er kommunen færdig
    const anden = falskHent(ids.map((id) => [id, "2026-12-01"]), Object.fromEntries(ids.map((id) => [id, tekst])));
    await hentKommune({ slug, kommune: "Esbjerg", base: BASE }, { rod: d.rod, hent: anden.hent, tilTekst });
    assert.deepEqual(anden.pdf, [ids[0]]);
    assert.equal((await d.laes()).parser, 4);
  } finally { await d.ryd(); }
});

test("FirstAgenda: en kommune, parseren ikke er ændret for, hentes ikke igen", async () => {
  const slug = "odense";
  const gemt = { parser: 3, sitemaps: {}, sager: {}, dokumenter: { [ids[0]]: { lastmod: "2026-12-01", type: "referat", dato: "2026-12-01", punkter: 4, parser: 3 } } };
  const d = await data(slug, gemt);
  try {
    const { hent, pdf } = falskHent([[ids[0], "2026-12-01"]], {});
    await hentKommune({ slug, kommune: "Odense", base: BASE }, { rod: d.rod, hent, tilTekst });
    assert.deepEqual(pdf, []);
  } finally { await d.ryd(); }
});

test("Mødesider (Åben Dagsorden og kommunernes egne sider): nul punkter sletter ikke udgivne sager", async () => {
  const k = { slug: "glostrup", kommune: "Glostrup" };
  const m = { id: "m1", kilde: "https://dagsorden.eksempel.dk/meeting/m1", udvalg: "Økonomiudvalget", dato: idag, type: "referat", noegle: "ny" };
  const gemt = { dokumenter: { m1: { noegle: "gammel", punkter: 1 } }, sager: { a: { ...sag("glostrup", "m1", 1), kilde: m.kilde, moede: "m1" } } };
  const d = await data(k.slug, gemt);
  try {
    await gemKommune(k, [m], async () => [], { rod: d.rod });
    const ny = await d.laes();
    assert.deepEqual(Object.keys(ny.sager), ["a"]);
    assert.equal(ny.dokumenter.m1.noegle, "gammel", "mødet prøves igen næste gang");
    // Med punkter erstattes de gamle som før
    await gemKommune(k, [m], async () => [{ nr: 1, titel: "Ny", afsnit: [], bilag: [] }], { rod: d.rod });
    assert.equal(Object.values((await d.laes()).sager)[0].titel, "Ny");
  } finally { await d.ryd(); }
});

// ---------- København ----------
test("København: beslutningen læses, også når kk.dk har den som ren tekst efter <br>", () => {
  const p = laesPunkt(cheerio.load(fixtur("kk-punkt.html")));
  assert.equal(p.titel, "Én årlig rate for ejendomsbidrag fra 2027");
  assert.deepEqual(p.afsnit.map((a) => a.titel), ["Resumé", "Indstilling", "Problemstilling", "Videre proces", "Beslutning"]);
  const besl = p.afsnit.at(-1).tekst;
  assert.equal(besl, "Økonomiudvalgets beslutning i mødet den 27. oktober 2026\nIndstillingen blev anbefalet over for Borgerrepræsentationen uden afstemning.");
  assert.match(p.afsnit[0].tekst, /^Økonomiforvaltningen anbefaler/);
  assert.match(p.afsnit[1].tekst, /• at opkrævning af ejendomsbidrag/);
  // Underskriften og sidens menu kommer ikke med
  assert.ok(!JSON.stringify(p).includes("Bent Bentsen"));
  assert.ok(!JSON.stringify(p).includes("Menu"));
  assert.ok(harBeslutning(p));
  assert.ok(!harBeslutning({ afsnit: [{ titel: "Beslutning", tekst: "Økonomiudvalgets beslutning i mødet den 27. oktober 2026" }] }));
  assert.ok(!harBeslutning({ afsnit: [{ titel: "Tidligere beslutninger", tekst: "Godkendt i 2025." }] }));
});

test("København: referater uden beslutning hentes igen, nyeste først og med loft", () => {
  const dag = "2026-12-09";
  const s = (id, dato, ekstra = {}) => ({ id, dato, type: "referat", afsnit: [{ titel: "Indstilling", tekst: "At …" }], ...ekstra });
  const sager = {
    gammelLaeser: s("a", "2026-06-01"),                                                  // læst før rettelsen: én gang
    tjekketNyligt: s("b", "2026-12-01", { laeser: 2, beslutningTjekket: "2026-12-08" }), // prøvet i går: vent
    tjekketFoer: s("c", "2026-11-20", { laeser: 2, beslutningTjekket: "2026-12-01" }),   // inden for 60 dage: igen
    forGammel: s("d", "2026-08-01", { laeser: 2, beslutningTjekket: "2026-11-01" }),     // over 60 dage: opgivet
    medBeslutning: s("e", "2026-12-02", { afsnit: [{ titel: "Beslutning", tekst: "Godkendt." }] }),
    dagsorden: { ...s("f", "2026-12-03"), type: "dagsorden" },
  };
  assert.deepEqual(skalGenhentes(sager, dag).map((x) => x.id), ["c", "a"]);
  assert.deepEqual(skalGenhentes(sager, dag, 1).map((x) => x.id), ["c"]);
  const mange = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [i, s(`x${i}`, "2026-10-01")]));
  assert.equal(skalGenhentes(mange, dag).length, 150);
});

test("Resuméer skrevet uden beslutningen bliver forældede, når beslutningen kommer", () => {
  const r = { type: "referat", resume: ["Kort."], status: "Referatet viser ikke, hvad der blev besluttet." };
  const uden = { id: "x", type: "referat", titel: "T", afsnit: [{ titel: "Indstilling", tekst: "At …" }] };
  const med = { ...uden, afsnit: [...uden.afsnit, { titel: "Beslutning", tekst: "Godkendt." }] };
  assert.equal(resumeForaeldet(r, uden), false);
  assert.equal(resumeForaeldet(r, med), true);
  assert.equal(resumeForaeldet({ ...r, status: "Udvalget godkendte forslaget." }, med), false);
  assert.equal(resumeForaeldet({ ...r, type: "dagsorden" }, med), true);
  assert.equal(medResume(med, { x: r }).resume, undefined, "kommunens egen tekst vises, til resuméet er skrevet om");
  assert.deepEqual(medResume(uden, { x: r }).resume, ["Kort."]);
});

// ---------- Kvalitetstjekkets alarmer ----------
test("Kvalitet: alarm for tomme møder, manglende beslutninger og sammenklistrede punkter", () => {
  const dag = "2026-12-09";
  const dok = (punkter, dato = "2026-12-01") => ({ dato, punkter, udvalg: "U" });
  const tekst = "x".repeat(300);
  const ref = (id, besl) => ({ id, dato: "2026-12-01", type: "referat", titel: id, afsnit: [{ titel: "Indstilling", tekst }, ...(besl ? [{ titel: "Beslutning", tekst: "Godkendt." }] : [{ titel: "Behandling i Byrådet 1. december 2026", tekst: "Godkendt." }])] });
  const sager = (n, besl) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, ref(`s${i}`, besl)]));
  // Esbjerg-agtig: næsten alle møder gav 0 eller 1 punkt
  const esbjerg = vurder("Esbjerg", { opdateret: dag, dokumenter: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i, dok(i < 8 ? 0 : 5)])), sager: sager(12, true) }, dag);
  assert.ok(esbjerg.alarmer.some((a) => /8 af 10 møder .* 0 eller 1 punkt/.test(a)), esbjerg.alarmer.join());
  // Aarhus-agtig: referaterne har kun "Behandling i …", ikke mødets beslutning
  const aarhus = vurder("Aarhus", { opdateret: dag, dokumenter: { a: dok(5) }, sager: sager(12, false) }, dag);
  assert.ok(aarhus.alarmer.some((a) => /12 af 12 referater .* mangler beslutningen/.test(a)), aarhus.alarmer.join());
  // København uden møder i data, men med referater uden beslutning
  const kk = vurder("København", { opdateret: dag, sager: sager(12, false) }, dag, { kk: true });
  assert.ok(kk.alarmer.some((a) => /referater/.test(a)));
  assert.ok(!kk.fejl.includes("Ingen møder fundet i sitemappet"));
  // Vordingborg-agtig: ét kæmpe punkt med flere sagsnumre
  const klistret = { id: "v", dato: "2026-12-01", type: "referat", titel: "v", afsnit: [{ titel: "Beslutning", tekst: `Godkendt.\nSagsnr.: 1\n${"x".repeat(31000)}\nSagsnr.: 2\n` }] };
  const vord = vurder("Vordingborg", { opdateret: dag, dokumenter: { a: dok(5) }, sager: { ...sager(12, true), v: klistret } }, dag);
  assert.ok(vord.alarmer.some((a) => /klistret sammen/.test(a)));
  // En sund kommune giver ingen alarmer
  assert.deepEqual(vurder("Odense", { opdateret: dag, dokumenter: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i, dok(5)])), sager: sager(12, true) }, dag).alarmer, []);
});

test("FirstAgenda: en håndbog i mødeoversigten (Skanderborgs Politikerhåndbogen) bliver ikke til sager", async () => {
  const slug = "skanderborg";
  const haandbog = (nr) => ({ ...sag(slug, ids[1], nr), id: `${slug}-2027-01-01-politikerhaandbogen-${nr}`, udvalg: "Politikerhåndbogen", dato: "2027-01-01" });
  const gemt = { parser: 3, sitemaps: {}, dokumenter: {
    [ids[0]]: { lastmod: "2026-12-01", type: "referat", udvalg: "Økonomiudvalget", dato: "2026-12-01", punkter: 1, parser: 3 },
    [ids[1]]: { lastmod: "2026-12-16", type: "dagsorden", udvalg: "Politikerhåndbogen", dato: "2027-01-01", punkter: 2, parser: 3 } },
    sager: { a: sag(slug, ids[0], 1), h1: haandbog(1), h2: haandbog(2) } };
  const d = await data(slug, gemt);
  try {
    const { hent } = falskHent([[ids[0], "2026-12-01"], [ids[1], "2026-12-16"]], {});
    await hentKommune({ slug, kommune: "Skanderborg", base: BASE }, { rod: d.rod, hent, tilTekst });
    assert.deepEqual(Object.keys((await d.laes()).sager), ["a"]);
  } finally { await d.ryd(); }
});

test("FirstAgenda: et regionsråd gemmes i data/regioner/, så avisen ikke bygger det som en kommune", async () => {
  const rod = await mkdtemp(join(tmpdir(), "sagsvagt-test-"));
  try {
    const { hent } = falskHent([[ids[0], idag]], { [ids[0]]: moede(["Salg af grund"]) });
    await hentKommune({ slug: "region-midtjylland", kommune: "Region Midtjylland", base: BASE, niveau: "region" }, { rod, hent, tilTekst });
    const gemt = JSON.parse(await readFile(join(rod, "data", "regioner", "region-midtjylland.json"), "utf8"));
    assert.equal(Object.values(gemt.sager)[0].kommune, "Region Midtjylland");
    await assert.rejects(readFile(join(rod, "data", "region-midtjylland.json")), /ENOENT/);
  } finally { await rm(rod, { recursive: true, force: true }); }
});
