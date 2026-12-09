// Tilmeldingsrejsen og tragten (audit/rejse.md, 9/12-2026): ?fra=mm i mandagsmailen, gaden fra stedsiden som søgeord,
// mailens regler (ingen tom beslutning, kun besluttede sager under "Besluttet", ingen dubletter, "flere" uden login) og
// assets/tragt.js (kun faste hændelser, intet gemt i browseren, A/B-varianten båret i linket).
// PHP-udgaven af de samme regler testes i tests/integration/tragt.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { lavMandagsmail, vaelgSager, fraMm, tomBeslutning } from "../../assets/mandagsmail.js";
import { profilFor, ordFraTekst } from "../../assets/profil.js";

const ROD = join(import.meta.dirname, "..", "..");
const SITE = "https://sagsvagt.dk/";
const EMNER = { trafik: { navn: "Trafik og cykler" }, klima: { navn: "Klima og grønt" }, unge: { navn: "Unge og uddannelse" } };

// ---------- ?fra=mm ----------
test("fraMm sætter fra=mm før #, også når adressen har en query", () => {
  assert.equal(fraMm(`${SITE}sag/x.html`), `${SITE}sag/x.html?fra=mm`);
  assert.equal(fraMm(`${SITE}min/#sager`), `${SITE}min/?fra=mm#sager`);
  assert.equal(fraMm(`${SITE}min/?feedback=godt`), `${SITE}min/?feedback=godt&fra=mm`);
});

// ---------- Gaden fra stedsiden ----------
test("fritekst, der ikke er et emne, bliver søgeord: gaden fra stedsiden når profilen", () => {
  assert.deepEqual(ordFraTekst("Fuglevadsvej", EMNER), ["Fuglevadsvej"]);
  assert.deepEqual(ordFraTekst("Trafik og cykler, Fuglevadsvej", EMNER), ["Fuglevadsvej"]);
  // Emner og nøgleord bliver ikke søgeord, korte ord springes over, ingen dubletter, højst 5
  assert.deepEqual(ordFraTekst("cykler, lokalplan, klima, vej og park", EMNER), ["park"]);
  assert.deepEqual(ordFraTekst("Lersøparken; lersøparken., Nørrebrogade / Amager", EMNER), ["Lersøparken", "Nørrebrogade", "Amager"]);
  assert.equal(ordFraTekst("Alfa1, Beta2, Gamma3, Delta4, Epsilon5, Zeta6", EMNER).length, 5);
  assert.deepEqual(ordFraTekst("", EMNER), []);
  const aabne = ["lyngby-taarbaek"];
  // Som api/tilmeld.php gemte en tilmelding fra stedsiden før 9/12: emner = fritekst, profil = kun fornavnet
  const p = profilFor({ kommuner: "Lyngby-Taarbæk", emner: "Fuglevadsvej", profil: JSON.stringify({ navn: "Mette" }) }, EMNER, aabne);
  assert.deepEqual(p.ord, ["Fuglevadsvej"]);
  assert.deepEqual(p.kommuner, ["lyngby-taarbaek"]);
  // Har profilen egne ord (Min avis), gælder de, også når listen er tom
  assert.deepEqual(profilFor({ kommuner: "Lyngby-Taarbæk", emner: "Fuglevadsvej", profil: JSON.stringify({ ord: ["Lyngby Hovedgade"] }) }, EMNER, aabne).ord, ["Lyngby Hovedgade"]);
  assert.deepEqual(profilFor({ kommuner: "Lyngby-Taarbæk", emner: "Fuglevadsvej", profil: JSON.stringify({ ord: [] }) }, EMNER, aabne).ord, []);
});

// ---------- Mailens regler ----------
const IDAG = "2026-12-07";
const dag = (n) => new Date(Date.parse(`${IDAG}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const sag = (id, mere) => ({ id, t: `Sag ${id}`, d: `Resumé af ${id}.`, u: "Teknik- og Miljøudvalget", dato: dag(-2), st: "besluttet", e: ["trafik"], et: [], url: `sag/${id}.html`,
  v: 1, r: 0, ud: "", kb: "Indstillingen blev godkendt.", tal: null, ks: "lyngby-taarbaek", kn: "Lyngby-Taarbæk", ...mere });
export const MAILDATA = () => ({ emner: EMNER, sager: [
  sag("tom", { t: "Trafiksikkerhed på Taarbæk Banesti", kb: "Teknik- og Miljøudvalget beslutter.", v: 9 }),
  sag("behandlet", { t: "Cykelparkering ved stationen", st: "behandlet", kb: "Drøftet.", v: 8 }),
  sag("anbefalet", { t: "Intern overdragelse af areal til fortov", kb: "Økonomiudvalget anbefaler.", dato: dag(-6), v: 7 }),
  sag("igen", { t: "Intern overdragelse af  areal til fortov", st: "kommer", u: "Økonomiudvalget", dato: dag(3), kb: "" }),
  sag("dobbelt-1", { t: "Cykelsti på Fuglevadsvej", u: "Kommunalbestyrelsen", dato: dag(-1), v: 6, ud: "Indstillingen blev godkendt." }),
  sag("dobbelt-2", { t: "Cykelsti på Fuglevadsvej", u: "Økonomiudvalget", dato: dag(-5), v: 5 }),
  sag("anden-kommune", { t: "Cykelsti på Fuglevadsvej", ks: "gentofte", kn: "Gentofte", dato: dag(-3), v: 0 }),
  sag("fjerde", { t: "Ny busrute", dato: dag(-4), v: 0 }),
] });
const PROFIL = { navn: "Mette", emner: ["trafik"], ord: [], kommuner: ["lyngby-taarbaek"] };

test("mailen skriver aldrig en tom beslutning", () => {
  assert.ok(tomBeslutning("Teknik- og Miljøudvalget beslutter."));
  assert.ok(tomBeslutning("Økonomiudvalget anbefaler."));
  assert.ok(tomBeslutning(":")); assert.ok(tomBeslutning(""));
  assert.ok(!tomBeslutning("Indstillingen blev godkendt."));
  assert.ok(!tomBeslutning("Byrådet godkender lokalplanen."));
  const m = lavMandagsmail({ data: MAILDATA(), profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  assert.doesNotMatch(m.html, /Beslutning:<\/b> [^<]*(beslutter|anbefaler)\./);
  assert.doesNotMatch(m.tekst, /\n {2}\S[^\n]*(beslutter|anbefaler)\.\n/);
  // Sagen står der stadig, med resuméet i stedet
  assert.match(m.html, /Trafiksikkerhed på Taarbæk Banesti/);
  assert.match(m.html, /Resumé af tom\./);
});

test("kun besluttede sager står under Besluttet, og en sag, der kommer på igen, står under det, der kommer", () => {
  const v = vaelgSager({ data: MAILDATA(), profil: PROFIL, idag: IDAG });
  const ids = v.alleSket.map((s) => s.id);
  assert.ok(!ids.includes("behandlet"), "behandlet er ikke besluttet");
  assert.ok(!ids.includes("anbefalet"), "kommer på igen, så den er ikke færdig");
  assert.deepEqual(v.alleKommer.map((s) => s.id), ["igen"]);
  for (const s of v.alleSket) assert.equal(s.st, "besluttet");
  const m = lavMandagsmail({ data: MAILDATA(), profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  assert.match(m.emne, /4 beslutninger og 1 sag på vej/);
});

test("samme sag står kun én gang i mailen (men samme overskrift i en anden kommune er en anden sag)", () => {
  const v = vaelgSager({ data: MAILDATA(), profil: PROFIL, idag: IDAG });
  const alle = [...v.alleSket, ...v.alleKommer, ...v.bydel];
  assert.deepEqual(alle.filter((s) => s.ks === "lyngby-taarbaek" && s.t === "Cykelsti på Fuglevadsvej").map((s) => s.id), ["dobbelt-1"]);
  assert.ok(alle.some((s) => s.id === "anden-kommune"));
  const m = lavMandagsmail({ data: { ...MAILDATA(), sager: MAILDATA().sager.filter((s) => s.ks === "lyngby-taarbaek") }, profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  assert.equal(m.tekst.split("Intern overdragelse af").length - 1, 1);
  assert.equal(m.tekst.split("Cykelsti på Fuglevadsvej").length - 1, 1);
});

test("\"Og 1 sag mere\" går til den åbne sagsside, flere til den åbne emneside, aldrig til min/ bag login", () => {
  const m = lavMandagsmail({ data: MAILDATA(), profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  const v = vaelgSager({ data: MAILDATA(), profil: PROFIL, idag: IDAG });
  assert.equal(v.alleSket.length, 4);
  const knap = m.html.match(/<a href="([^"]+)"[^>]*>Og 1 sag mere om dine emner/);
  assert.ok(knap, "knappen findes");
  assert.equal(knap[1], fraMm(SITE + v.alleSket[3].url));
  assert.doesNotMatch(m.html, /min\/(\?fra=mm)?#sager/);
  // To eller flere: kommunens emneside (København: emne/)
  const flere = MAILDATA(); flere.sager.push(sag("femte", { t: "Ny cykelbro", dato: dag(-4), v: 0 }));
  const m2 = lavMandagsmail({ data: flere, profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) });
  assert.match(m2.html, /href="https:\/\/sagsvagt\.dk\/kommune\/lyngby-taarbaek\/emne\/trafik\.html\?fra=mm"[^>]*>Og 2 sager mere/);
  const kk = MAILDATA(); kk.sager = kk.sager.map((s) => ({ ...s, ks: "koebenhavn" })); kk.sager.push(sag("femte", { t: "Ny cykelbro", dato: dag(-4), v: 0, ks: "koebenhavn" }), sag("sjette", { t: "Ny cykelsti", dato: dag(-4), v: 0, ks: "koebenhavn" }));
  assert.match(lavMandagsmail({ data: kk, profil: PROFIL, idag: IDAG, linkTil: (s) => fraMm(SITE + s.url) }).html, /href="https:\/\/sagsvagt\.dk\/emne\/trafik\.html\?fra=mm"/);
});

// ---------- assets/tragt.js ----------
// Kører scriptet i en lille browser-attrap: fetch tæller kaldene, og cookies og localStorage kaster en fejl, hvis de bruges
function tragt({ url = "https://sagsvagt.dk/vagt.html?fra=sag", dnt = null, referrer = "", tilfaeldig = 0.75 } = {}) {
  const kald = [], u = new URL(url);
  const forbudt = () => { throw new Error("tragt.js må ikke gemme noget i browseren"); };
  const document = { referrer }; Object.defineProperty(document, "cookie", { get: forbudt, set: forbudt });
  const window = { location: { search: u.search, hostname: u.hostname, pathname: u.pathname }, navigator: { doNotTrack: dnt }, document,
    fetch: (adr, o) => { kald.push({ adr, ...o, data: JSON.parse(o.body) }); return Promise.resolve(); } };
  Object.defineProperty(window, "localStorage", { get: forbudt }); Object.defineProperty(window, "sessionStorage", { get: forbudt });
  const math = Object.create(Math); math.random = () => tilfaeldig;
  vm.runInNewContext(readFileSync(join(ROD, "assets", "tragt.js"), "utf8"), { window, URLSearchParams, URL, JSON, Math: math });
  return { t: window.svTragt, kald };
}

test("tragt.js melder kun hændelserne på listen, med sti, kilde og variant, og intet andet", () => {
  const { t, kald } = tragt({ url: "https://sagsvagt.dk/vagt.html?fra=sag&v=b#tilmeld" });
  assert.deepEqual([...t.HAENDELSER], ["tilmeld-vist", "tilmeld-start", "tilmeld-ok", "bestil-klik"]);
  // Samme liste som serveren (api/_tragt.php)
  const php = readFileSync(join(ROD, "api", "_tragt.php"), "utf8").match(/const TRAGT_KLIENT = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  assert.deepEqual([...t.HAENDELSER], php);
  assert.equal(t.tael("tilmeld-vist"), true);
  assert.equal(t.tael("hack"), false); assert.equal(t.tael("sag-vist"), false, "sag-vist udleder serveren selv");
  assert.equal(t.tael("bestil-klik", "c"), true);
  assert.equal(kald.length, 2);
  assert.equal(kald[0].adr, "/api/besoeg.php"); assert.equal(kald[0].keepalive, true);
  assert.deepEqual(kald[0].data, { s: "/vagt.html", k: "sag", h: "tilmeld-vist", v: "b" });
  assert.deepEqual(kald[1].data, { s: "/vagt.html", k: "sag", h: "bestil-klik", v: "" }, "ukendt variant sendes som ingen");
  assert.deepEqual(Object.keys(kald[0].data).sort(), ["h", "k", "s", "v"], "intet id eller andet om læseren");
});

test("tragt.js tæller ikke med Do Not Track eller lokalt, og kilden er domænet, man kom fra", () => {
  const dnt = tragt({ dnt: "1" }); assert.equal(dnt.t.tael("tilmeld-ok"), false); assert.equal(dnt.kald.length, 0);
  const lokal = tragt({ url: "http://127.0.0.1:4400/vagt.html" }); assert.equal(lokal.t.tael("tilmeld-ok"), false); assert.equal(lokal.kald.length, 0);
  const g = tragt({ url: "https://sagsvagt.dk/vagt.html", referrer: "https://www.google.com/" }); g.t.tael("tilmeld-ok");
  assert.equal(g.kald[0].data.k, "www.google.com");
  const egen = tragt({ url: "https://sagsvagt.dk/vagt.html", referrer: "https://sagsvagt.dk/sag/x.html" }); egen.t.tael("tilmeld-ok");
  assert.equal(egen.kald[0].data.k, "");
});

test("A/B: intet forsøg er slået til; et forsøg vælger pr. visning, bruger ?v= fra linket og gemmer intet", () => {
  const { t } = tragt();
  assert.deepEqual({ ...t.FORSOEG }, {}, "intet forsøg kører");
  assert.equal(t.variant("overskrift"), "");
  // Med et forsøg: tilfældigt pr. visning (Math.random), men ?v= fra linket vinder
  const a = tragt({ tilfaeldig: 0.1 }), b = tragt({ tilfaeldig: 0.9 }), baaret = tragt({ url: "https://sagsvagt.dk/vagt.html?v=a", tilfaeldig: 0.9 });
  for (const x of [a, b, baaret]) x.t.FORSOEG.overskrift = ["a", "b"];
  assert.equal(a.t.variant("overskrift"), "a"); assert.equal(b.t.variant("overskrift"), "b"); assert.equal(baaret.t.variant("overskrift"), "a");
  // Varianten bæres i linket, før #
  assert.equal(t.medVariant("vagt.html?fra=priser#tilmeld", "b"), "vagt.html?fra=priser&v=b#tilmeld");
  assert.equal(t.medVariant("min/#pakke=pro", "a"), "min/?v=a#pakke=pro");
  assert.equal(t.medVariant("vagt.html?v=a&fra=x", "b"), "vagt.html?fra=x&v=b");
  assert.equal(t.medVariant("vagt.html", ""), "vagt.html");
  assert.equal(t.medVariant("vagt.html", "c"), "vagt.html");
});
