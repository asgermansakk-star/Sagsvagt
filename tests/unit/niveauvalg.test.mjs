// Folketinget og regionerne i Min avis og mandagsmailen (assets/niveauvalg.js, 12/12-2026): kun sager om læserens emner og
// ord, ingen rutine, nyeste først, højst 5 (Min avis) og 3 (mailen) pr. niveau, intet afsnit uden sager, Gratis med én
// region og Plus/Pro med flere, og links, der altid går til Sagsvagts egne sider og aldrig til ft.dk eller regionen.
// PHP-udgaven (mm_vaelg_niveauer) sammenlignes tegn for tegn af avis/tjek-mandagsmail.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { vaelgNiveauer, regionerFor } from "../../assets/niveauvalg.js";
import { lavMandagsmail, fraMm } from "../../assets/mandagsmail.js";
import { profilFor } from "../../assets/profil.js";
import { EMNER, emnerFor } from "../../avis/beriget.mjs";
import { ftSag, kommuneRegioner, REGIONER } from "../../avis/niveauer.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const SITE = "https://sagsvagt.dk/";
const IDAG = "2026-12-14";
const dag = (n) => new Date(Date.parse(`${IDAG}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const ft = (nr, mere) => ({ id: `ft-20261-L${nr}`, t: `Om forslag ${nr}`, d: `Resumé af L ${nr}.`, u: "Folketinget", dato: dag(-1), st: "behandlet", e: ["trafik"],
  url: `folketinget/l${nr}.html`, k: `https://www.ft.dk/samling/20261/lovforslag/l${nr}/index.htm`, n: "ft", nr: `L ${nr}`, ty: "Lovforslag", r: 0, ...mere });
const rs = (rg, id, mere) => ({ id: `${rg}-${id}`, t: `Regionssag ${id}`, d: "Resumé.", u: "Regionsrådet", dato: dag(-2), st: "besluttet", e: ["aeldre"],
  url: `region/${rg.replace("region-", "")}/${rg}-${id}.html`, k: `https://dagsorden.example/${id}`, n: "region", rg, ty: "referat", r: 0, ...mere });
const NIVEAUER = () => ({
  opdateret: IDAG, samling: "2026-27",
  regioner: REGIONER.map((r) => ({ slug: r.slug, navn: r.kommune, url: `region/${r.sti}/`, kommuneRegioner: r.kommuneRegioner })),
  kommuner: { aarhus: "region-midtjylland", herning: "region-midtjylland", odense: "region-syddanmark", aalborg: "region-nordjylland", koebenhavn: "region-oestdanmark" },
  sager: [
    ft(1, { dato: dag(-10) }), ft(2, { dato: dag(-3) }), ft(3, { dato: dag(-1) }), ft(4, { dato: dag(-5) }), ft(5, { dato: dag(-2) }), ft(6, { dato: dag(-4) }),
    ft(7, { dato: dag(0), e: ["klima"] }), ft(8, { dato: dag(0), e: [], t: "Om Lersøparken" }), ft(9, { dato: dag(0), r: 1 }),
    rs("region-midtjylland", "a"), rs("region-midtjylland", "b", { e: ["trafik"] }),
    rs("region-syddanmark", "c"), rs("region-nordjylland", "d"), rs("region-oestdanmark", "e"),
  ],
});
const KUN = (l) => l.map((n) => [n.navn, n.sager.map((s) => s.id)]);

test("udvalget: kun emner og ord, der rammer, ingen rutine, nyeste først og højst max pr. niveau", () => {
  const l = vaelgNiveauer({ niveauer: NIVEAUER(), emner: ["trafik"], ord: ["lersøparken"], kommuner: ["aarhus"], max: 5, idag: IDAG });
  assert.deepEqual(KUN(l), [
    // L 8 rammer på ordet i titlen (store og små bogstaver er lige), L 9 er rutine, L 7 handler om klima
    ["Folketinget", ["ft-20261-L8", "ft-20261-L3", "ft-20261-L5", "ft-20261-L2", "ft-20261-L6"]],
    ["Region Midtjylland", ["region-midtjylland-b"]],
  ]);
  assert.deepEqual(l[0].sager[0].mO, ["lersøparken"]);
  assert.deepEqual(l[0].sager[1].mE, ["trafik"]);
  // Mailen: tre pr. niveau og kun fra ugen der gik til de næste to uger
  const m = vaelgNiveauer({ niveauer: NIVEAUER(), emner: ["trafik", "aeldre"], ord: [], kommuner: ["aarhus"], max: 3, idag: IDAG, fra: 7, til: 14 });
  assert.deepEqual(KUN(m), [["Folketinget", ["ft-20261-L3", "ft-20261-L5", "ft-20261-L2"]], ["Region Midtjylland", ["region-midtjylland-a", "region-midtjylland-b"]]]);
  assert.ok(!vaelgNiveauer({ niveauer: NIVEAUER(), emner: ["trafik"], kommuner: [], max: 9, idag: IDAG, fra: 7 }).flatMap((n) => n.sager).some((s) => s.id === "ft-20261-L1"), "L 1 er 10 dage gammel");
});

test("udvalget: intet afsnit uden sager, og intet uden emner eller ord", () => {
  assert.deepEqual(vaelgNiveauer({ niveauer: NIVEAUER(), emner: [], ord: [], kommuner: ["aarhus"], idag: IDAG }), []);
  assert.deepEqual(KUN(vaelgNiveauer({ niveauer: NIVEAUER(), emner: ["aeldre"], kommuner: ["aarhus"], idag: IDAG })), [["Region Midtjylland", ["region-midtjylland-a"]]], "ingen Folketings-sag om ældre: intet Folketings-afsnit");
  assert.deepEqual(vaelgNiveauer({ niveauer: null, emner: ["trafik"], kommuner: ["aarhus"], idag: IDAG }), []);
  assert.deepEqual(vaelgNiveauer({ niveauer: { ...NIVEAUER(), kommuner: undefined }, emner: ["aeldre"], kommuner: ["aarhus"], idag: IDAG }), [], "uden koblingen kommune → region: ingen region");
});

test("Gratis får regionen for den første kommune, Plus og Pro regionerne for alle kommunerne", () => {
  const n = NIVEAUER(), kommuner = ["aarhus", "herning", "odense", "aalborg"];
  assert.deepEqual(regionerFor({ niveauer: n, kommuner, pakke: "gratis" }).map((r) => r.navn), ["Region Midtjylland"]);
  assert.deepEqual(regionerFor({ niveauer: n, kommuner, pakke: undefined }).map((r) => r.navn), ["Region Midtjylland"], "ukendt pakke er Gratis");
  assert.deepEqual(regionerFor({ niveauer: n, kommuner, pakke: "plus" }).map((r) => r.navn), ["Region Midtjylland", "Region Syddanmark", "Region Nordjylland"], "én pr. region, i kommunernes rækkefølge");
  assert.deepEqual(regionerFor({ niveauer: n, kommuner: ["odense", "koebenhavn"], pakke: "pro" }).map((r) => r.navn), ["Region Syddanmark", "Region Østdanmark"]);
  // Og i mailen: pakken kommer fra tilmeldingen (abonnenter.pakke) gennem profilFor, som mm_profil i PHP
  const aabne = ["aarhus", "odense"], EM = { aeldre: { navn: "Ældre og sundhed" } };
  const mail = (pakke) => lavMandagsmail({ data: { emner: EM, sager: [], niveauer: n }, profil: profilFor({ kommuner: "Aarhus, Odense", emner: "Ældre og sundhed", pakke }, EM, aabne), idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  const gratis = mail(null), plus = mail("plus");
  assert.match(gratis.html, /Region Midtjylland/); assert.doesNotMatch(gratis.html, /Region Syddanmark/);
  assert.match(plus.html, /Region Midtjylland/); assert.match(plus.html, /Region Syddanmark/);
  assert.equal(gratis.antal.niveauer, 1); assert.equal(plus.antal.niveauer, 2);
  assert.equal(profilFor({ kommuner: "Aarhus", pakke: "noget" }, EM, aabne).pakke, "gratis");
});

test("mailen: Folketinget og regionen som egne afsnit efter kommunens sager, links kun til Sagsvagt", () => {
  const n = NIVEAUER();
  const EM = { trafik: { navn: "Trafik og cykler" }, aeldre: { navn: "Ældre og sundhed" } };
  const kommunesag = { id: "aarhus-1", t: "Ny cykelsti", d: "", u: "Byrådet", dato: dag(-2), st: "besluttet", e: ["trafik"], et: [], url: "kommune/aarhus/sag/1.html", k: "https://aarhus.example/1", v: 1, r: 0, ks: "aarhus", kn: "Aarhus" };
  const m = lavMandagsmail({ data: { emner: EM, sager: [kommunesag], niveauer: n }, profil: { emner: ["trafik", "aeldre"], ord: [], kommuner: ["aarhus"] }, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  const i = (t) => m.html.indexOf(t);
  assert.ok(i("Ny cykelsti") > 0 && i(">Folketinget</h2>") > i("Ny cykelsti") && i(">Region Midtjylland</h2>") > i(">Folketinget</h2>"), "kommunen, så Folketinget, så regionen");
  assert.match(m.html, /href="https:\/\/sagsvagt\.dk\/folketinget\/l3\.html\?fra=mm"/);
  assert.match(m.html, /href="https:\/\/sagsvagt\.dk\/region\/midtjylland\/region-midtjylland-a\.html\?fra=mm"/);
  assert.match(m.html, /L 3<\/p>|· L 3/, "Folketingets nummer i stedet for 'Folketinget'");
  // Aldrig et link til kilden: hverken i HTML eller i tekstudgaven
  for (const t of [m.html, m.tekst]) { assert.doesNotMatch(t, /ft\.dk/); assert.doesNotMatch(t, /dagsorden\.example/); assert.doesNotMatch(t, /aarhus\.example/); }
  for (const [, href] of m.html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^(https:\/\/sagsvagt\.dk\/|mailto:)/, href);
  assert.match(m.tekst, /\n\nFOLKETINGET\n\n- Om forslag 3\n.*\n  https:\/\/sagsvagt\.dk\/folketinget\/l3\.html\?fra=mm/);
  assert.match(m.tekst, /REGION MIDTJYLLAND/);
  // Højst tre pr. niveau i mailen
  assert.equal((m.html.match(/folketinget\/l\d+\.html\?fra=mm"[^>]*style="font:700/g) || []).length, 3);
  // Uden niveauer.json er mailen som før
  const uden = lavMandagsmail({ data: { emner: EM, sager: [kommunesag] }, profil: { emner: ["trafik"], ord: [], kommuner: ["aarhus"] }, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  assert.doesNotMatch(uden.html, /Folketinget<\/h2>/); assert.equal(uden.antal.niveauer, 0);
});

test("Min avis: kortene linker til Sagsvagts side (url), aldrig til kilden (k), og bruger de fælles regler", async () => {
  const html = await readFile(join(ROD, "min", "index.html"), "utf8");
  const kort = html.slice(html.indexOf("const niveauKort"), html.indexOf("function tegnNiveauer"));
  assert.ok(kort.length > 50, "niveauKort findes");
  assert.match(kort, /href="\$\{link\(x\)\}"/);
  assert.doesNotMatch(kort, /\.k\b|data-laes/, "ingen kilde-link og intet læsevindue (det kender kun kommunernes sager)");
  const tegn = html.slice(html.indexOf("function tegnNiveauer"), html.indexOf("function tegnNiveauer") + 700);
  assert.match(tegn, /max: 5/); assert.match(tegn, /pakke: pakkeNu\(\)/); assert.match(tegn, /kommuner: VALGTE/);
  assert.match(html, /import\("\.\.\/assets\/niveauvalg\.js"\)/);
});

test("emnerne hos Folketinget og regionerne er de samme id'er som kommunernes", () => {
  const ider = Object.keys(EMNER);
  for (const t of ["Om trafiksikkerhed og cykelstier", "Om ældrepleje og sundhed", "Om folkeskolen", "Om affald og genbrug"])
    for (const e of emnerFor(t)) assert.ok(ider.includes(e), `${e} fra "${t}"`);
  const s = ftSag({ id: "ft-20261-L1", nummer: "L 1", type: "Lovforslag", titel: "om kollektiv trafik.", fuld_titel: "", resume: "Busser og tog.", afstemning: "", trin: [], emner: [], kilde: "https://www.ft.dk/x", dato: IDAG }, IDAG);
  assert.ok(s.emner.length && s.emner.every((e) => ider.includes(e)));
  assert.equal(s.url, "folketinget/20261/l1.html");
});

test("koblingen kommune → region i assets/niveauer.json dækker alle 98 kommuner", async () => {
  const kommuner = JSON.parse(await readFile(join(ROD, "avis", "kommuner.json"), "utf8"));
  const k = kommuneRegioner(kommuner);
  assert.equal(Object.keys(k).length, kommuner.length);
  assert.equal(k.aarhus, "region-midtjylland"); assert.equal(k.koebenhavn, "region-oestdanmark"); assert.equal(k.odense, "region-syddanmark"); assert.equal(k.aalborg, "region-nordjylland");
  for (const r of Object.values(k)) assert.ok(REGIONER.some((x) => x.slug === r));
});
