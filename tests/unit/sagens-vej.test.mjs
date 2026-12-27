// Sagens vej gennem udvalget, økonomiudvalget og byrådet (sagensVej og vejBoks i avis/ekstra.mjs, status i avis/sagsside.mjs).
// Læseren på udvalgets side skal se, hvad byrådet besluttede bagefter. Kommunerne er rigtige, sagerne er opdigtede.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-22";
const { berig, statusDel } = await import("../../avis/byg.mjs");
const { sagensVej, vejBoks, forum } = await import("../../avis/ekstra.mjs");
const { sagsside, udfaldOrd, udfaldHos } = await import("../../avis/sagsside.mjs");

const esc = (t) => String(t), kortDato = (d) => d, datoTekst = (d) => d, ugedag = () => "mandag", ord = (s) => udfaldOrd(s, statusDel(s).tekst);
const H = { IDAG: "2026-12-22", esc, kortDato, hvorNavn: (u) => u, udfaldOrd: ord };
let nr = 0;
const sag = (udvalg, dato, beslutning = "Godkendt.", mere = {}) => berig({ id: `vejle-${dato}-${++nr}`, nr, type: beslutning ? "referat" : "dagsorden", dato, kommune: "Vejle", udvalg, titel: "Ny cykelsti langs Skovvejen i Børkop", bilag: [],
  afsnit: [{ titel: "Indstilling", tekst: mere.indstilling || "Forvaltningen indstiller, at anlægget godkendes." }, ...(beslutning ? [{ titel: "Beslutning", tekst: beslutning }] : [])], kilde: "https://example.test/", ...mere });
const side = (s, vej) => sagsside(s, { esc, idag: "2026-12-22", vej: vej.get(s.id), udfaldOrd: ord, status: statusDel(s), hvor: s.udvalg, sted: "Vejle Kommune", kildeNavn: "kommunens", ugedag, datoTekst, overblik: vejBoks(s, vej, H), hel: "" }).krop;
const veje = (l) => { const v = sagensVej(l, H); return l.map((s) => (v.get(s.id) || []).map((x) => l.indexOf(x))); };

test("udvalgets side viser, hvad byrådet besluttede bagefter", () => {
  const u = sag("Teknisk Udvalg", "2026-11-02", "Udvalget anbefaler, at indstillingen godkendes."), oe = sag("Økonomiudvalget", "2026-11-16", "Anbefales."), b = sag("Byrådet 2026", "2026-11-25", "Godkendt.");
  const vej = sagensVej([b, u, oe], H);
  assert.deepEqual(vej.get(u.id).map((x) => x.udvalg), ["Teknisk Udvalg", "Økonomiudvalget", "Byrådet 2026"]);
  const h = side(u, vej);
  assert.match(h, /Vedtaget i Byrådet/); assert.match(h, new RegExp(`href="\\.\\./${b.url}">Læs beslutningen</a>`));
  assert.match(h, /<dt>Status<\/dt><dd>Vedtaget i Byrådet 25\. nov\.<\/dd>/);
  assert.match(h, /<span class="vej-hvor"><a href="[^"]+">Byrådet<\/a><\/span><span class="vej-st">Vedtaget</);
  assert.doesNotMatch(side(b, vej), /Læs beslutningen/, "byrådets egen side har ingen senere beslutning");
});

test("samme titel måneden efter er en ny sag, når byrådet har afgjort den første; en udsat sag er den samme", () => {
  const l = [sag("Økonomiudvalget", "2026-08-17"), sag("Byrådet", "2026-08-24"), sag("Økonomiudvalget", "2026-09-21"), sag("Byrådet", "2026-09-28")];
  assert.deepEqual(veje(l), [[0, 1], [0, 1], [2, 3], [2, 3]]);
  const m = [sag("Økonomiudvalget", "2026-08-17"), sag("Byrådet", "2026-08-24", "Sagen udsættes."), sag("Byrådet", "2026-09-28")];
  assert.deepEqual(veje(m)[0], [0, 1, 2]);
});

test("mødeplaner og punkter, alle udvalg har hver for sig, er ikke én sag", () => {
  const plan = { titel: "Godkendelse af udvalgets mødeplan for 2027" };
  assert.deepEqual(veje([sag("Teknisk Udvalg", "2026-08-03", "Godkendt.", plan), sag("Økonomiudvalget", "2026-08-11", "Godkendt.", plan)]), [[], []]);
  const fire = ["Teknisk Udvalg", "Børneudvalget", "Kulturudvalget", "Socialudvalget"].map((u) => sag(u, "2026-09-01"));
  assert.deepEqual(veje([...fire, sag("Økonomiudvalget", "2026-09-09")]).flat(), []);
  const raad = [...fire, sag("Byrådet", "2026-09-28")];
  assert.deepEqual(veje(raad)[0], [0, 4], "eget udvalg og byrådet, ikke de tre andre");
});

test("en sag venter kun, når mødet er nyt, og vi ikke ved mere", () => {
  const indst = { indstilling: "Forvaltningen indstiller over for Økonomiudvalget og Byrådet,\n1. at anlægget godkendes." }, anbefal = "Udvalget anbefaler, at indstillingen godkendes.";
  const ny = { ...sag("Teknisk Udvalg", "2026-12-07", anbefal, indst), videre: "Økonomiudvalget og Byrådet" }, gl = { ...sag("Teknisk Udvalg", "2026-05-18", anbefal, indst), videre: "Økonomiudvalget og Byrådet" }, ingen = new Map();
  assert.match(side(ny, ingen), /Næste: Økonomiudvalget og Byrådet[^]*Afventer[^]*Venter på Økonomiudvalget og Byrådet/);
  assert.match(side(gl, ingen), /Skulle videre til Økonomiudvalget og Byrådet/);
  assert.doesNotMatch(side(gl, ingen), /Venter på|Afventer/);
});

test("ordene passer til den, der tog stilling", () => {
  assert.equal(udfaldHos("Udvalget sagde ja", "Økonomiudvalget"), "Økonomiudvalget sagde ja");
  assert.equal(udfaldHos("Stemt ned", "Byrådet"), "Stemt ned i Byrådet");
  assert.equal(udfaldHos("Sendt tilbage", "Byrådet"), "Sendt tilbage af Byrådet");
  assert.equal(forum("Magistraten 2026-29"), "Magistraten"); assert.equal(forum("Byrådet 2026"), "Byrådet"); assert.equal(forum("Økonomiudvalget"), "Økonomiudvalget");
});
