// Eksemplet på Erhverv bygget for alvor: node avis/signaler.mjs --eksempel på en kopi af avis/ med små, opdigtede data, så det rigtige
// erhverv/overblik-eksempel.json og erhverv.html ikke røres. 25/12-2026 fejlede trinnet hos robotten, fordi Trekantområdets kommuner var
// lukket for en tid (avis/aabning.json), og siden viste stadig fem lukkede kommuner. Nu bruges København, til de åbner igen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EKSEMPLER } from "../../avis/signaler.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const SITE = realpathSync(mkdtempSync(join(tmpdir(), "sagsvagt-eksempel-"))); // den rigtige sti, ellers kører scriptet ikke (/var er et link på Mac'en)
const skriv = (sti, d) => { mkdirSync(join(SITE, sti, ".."), { recursive: true }); writeFileSync(join(SITE, sti), typeof d === "string" ? d : JSON.stringify(d)); };
const laes = (rod, sti) => readFileSync(join(rod, sti), "utf8");
const TREKANT = { vejle: "Vejle", fredericia: "Fredericia", kolding: "Kolding", middelfart: "Middelfart", hedensted: "Hedensted" };
const DATO = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);

// Et møde med to lokalplaner. Kortet til Marmormolen ligger også under letbanen, som da punkterne fik nye numre i referatet
const PUNKTER = [
  ["Undersøgelse af letbane på Frederikssundsvej med renovering af vejen", "Der arbejdes videre med en letbane på Frederikssundsvej. Undersøgelsen koster 4 mio. kr."],
  ["Endelig vedtagelse af lokalplan Marmormolen Øst", "Lokalplanen muliggør et kontordomicil på Marmormolen til 119,9 mio. kr."],
];
const KORT = { hvad: "Endelig vedtagelse af lokalplan Marmormolen Øst, der muliggør et kontordomicil", hvor: "Marmormolen, Østerbro", beloeb_kr: 119900000, beloeb_tekst: "119,9 mio. kr.",
  relevans: 3, muligheder: ["rådgiver"], aktoerer: [], naeste: null, kilde: "claude-haiku-5-5", lavet: DATO };
const id = (nr) => `kk-${DATO}-borgerrepræsentationen-${nr}`;

before(() => {
  cpSync(join(ROD, "avis"), join(SITE, "avis"), { recursive: true, filter: (f) => !/\.(?!mjs$)[a-z]+$/.test(f) }); // kun scripts
  symlinkSync(join(ROD, "node_modules"), join(SITE, "node_modules"));
  cpSync(join(ROD, "erhverv.html"), join(SITE, "erhverv.html"));
  mkdirSync(join(SITE, "erhverv"));
  skriv("assets/sager.json", { sager: PUNKTER.map(([t, d], i) => ({ id: id(i + 1), t, d, u: "Borgerrepræsentationen", dato: DATO, st: "besluttet", url: `sag/${i + 1}.html`, e: [] })), moeder: [] });
  skriv("data/kk.json", { sager: Object.fromEntries(PUNKTER.map(([titel, tekst], i) => [id(i + 1), { id: id(i + 1), titel, dato: DATO, udvalg: "Borgerrepræsentationen", afsnit: [{ titel: "Resumé", tekst }] }])) });
  skriv("avis/erhverv-fakta.json", { [id(1)]: KORT, [id(2)]: KORT });
  skriv("avis/erhverv-steder.json", { "koebenhavn|Marmormolen, Østerbro": { lat: 55.7005, lon: 12.5985 } });
  for (const k of Object.keys(TREKANT)) skriv(`kommune/${k}/sager.json`, { sager: [{ id: `${k}-1`, t: "Forslag til lokalplan for boliger", d: "", u: "Byrådet", dato: DATO, st: "besluttet", url: `sag/${k}-1.html`, e: [] }], moeder: [] });
});
after(() => rmSync(SITE, { recursive: true, force: true }));

const navne = { koebenhavn: "København", aarhus: "Aarhus", ...TREKANT };
function byg(aabne, ...valgte) {
  skriv("kommune/aabne.json", aabne.map((slug) => ({ slug, navn: navne[slug] })));
  return spawnSync(process.execPath, [join(SITE, "avis", "signaler.mjs"), "--eksempel", ...valgte], { encoding: "utf8" });
}
// Eksemplet og natkortet, som udsnittet på erhverv.html viser (stort og lille)
const eksempel = () => JSON.parse(laes(SITE, "erhverv/overblik-eksempel.json"));
const kortene = (rod) => [...laes(rod, "erhverv.html").matchAll(/url\((assets\/erhverv\/kort-[^)]+)\)/g)].map((m) => m[1]);
// Mens Erhverv er lukket for nye kunder, siger erhverv.html kun det og har intet kort (Asger 29/12-2026: spring kortet over så længe). Kendes på
// sidens titel og ikke på, at kortet mangler: forsvinder kortet fra den åbne side, fejler testen stadig
// Når siden åbnes igen, skal den bygges på udgaven i a5c27e38d53: den fra før lukningen (9fcadd86aca^) har ikke #u-kort-stil, og så fejler de tre test
const lukket = /<title>Sagsvagt Erhverv er lukket for nu<\/title>/.test(laes(ROD, "erhverv.html"));
const filer = (kort) => { const f = kort.fil.replace("../", ""); return [f, f.replace(".jpg", "-1200.webp")]; };

test("under en pause er eksemplet København med Københavns natkort, og en anden sags projektkort er ikke med", () => {
  const r = byg(["koebenhavn"]);
  assert.equal(r.status, 0, r.stderr);
  const d = eksempel(), kort = EKSEMPLER[1].kort;
  assert.deepEqual(d.kunde.kommuner, [{ slug: "koebenhavn", navn: "København" }]);
  assert.deepEqual(d.kort, kort);
  if (!lukket) assert.deepEqual(kortene(SITE), filer(kort));
  const [letbane, marmor] = [1, 2].map((n) => d.signaler.find((s) => s.id === id(n)));
  assert.ok(letbane && !letbane.f && !letbane.geo, "letbanen er med, men uden Marmormolens beløb, beskrivelse og sted");
  assert.equal(marmor.f.beloeb_kr, 119900000);
  assert.deepEqual(marmor.geo, [55.7005, 12.5985]);
  assert.match(r.stdout, /Projektkort: 1 passer ikke/);
});

test("når kommunerne åbner igen, er eksemplet Trekantområdet som før", () => {
  const r = byg(Object.keys(navne));
  assert.equal(r.status, 0, r.stderr);
  const d = eksempel(), kort = EKSEMPLER[0].kort;
  assert.deepEqual(d.kunde.kommuner.map((k) => k.slug), Object.keys(TREKANT));
  assert.deepEqual(d.kort, kort);
  if (!lukket) assert.deepEqual(kortene(SITE), filer(kort));
  // Kommuner valgt i hånden
  assert.equal(byg(Object.keys(navne), "vejle", "kolding").status, 0);
  assert.deepEqual(eksempel().kunde.kommuner.map((k) => k.slug), ["vejle", "kolding"]);
  assert.deepEqual(eksempel().kort, kort);
});

test("er hverken Trekantområdet eller København åbne, fejler trinnet, og filerne bliver, som de var", () => {
  const foer = laes(SITE, "erhverv/overblik-eksempel.json");
  const r = byg(["aarhus", "vejle"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ukendte eller lukkede kommuner: fredericia, kolding, middelfart, hedensted/);
  assert.equal(byg(["koebenhavn"], "vejle").status, 1);
  assert.equal(laes(SITE, "erhverv/overblik-eksempel.json"), foer);
});

test("natkortene findes i begge udgaver, og det store har den størrelse, nålene er regnet ud til", () => {
  for (const { kort } of EKSEMPLER) {
    const [stort, lille] = filer(kort);
    assert.ok(existsSync(join(ROD, lille)), lille);
    // JPEG: bredde og højde står i SOF-blokken
    const b = readFileSync(join(ROD, stort)); let i = 2;
    while (b[i + 1] < 0xc0 || b[i + 1] > 0xc2) i += 2 + b.readUInt16BE(i + 2);
    assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [kort.W, kort.H], stort);
  }
});

// De to filer skrives sammen af --eksempel. Springes over hos robotten (se tests/integration/site.test.mjs): den bygger selv eksemplet bagefter
test("udsnittet på erhverv.html viser eksemplets natkort", { skip: lukket ? "Erhverv er lukket for nye kunder" : process.env.SPRING_INDHOLD ? "robotten bygger selv eksemplet" : false }, () => {
  assert.deepEqual(kortene(ROD), filer(JSON.parse(laes(ROD, "erhverv/overblik-eksempel.json")).kort), "kør node avis/signaler.mjs --eksempel");
});
