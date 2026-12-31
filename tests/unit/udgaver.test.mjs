// Avisens udgaver: 3-4 skift om dagen, valgt efter klokken i Danmark (Asger 31/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { danskTid, forside, medByt, plus, skiftSiden, stilleDag, toppen, udgaveNu } from "../../assets/avisen.js";
import { kanBruges, kandidater, laegUdgaver, ligner, tider } from "../../avis/udgaver.mjs";
import { opsaetning, ren } from "../../avis/hent-byttet.mjs";

const NU = "2027-02-02T07:30", EMNER = ["trafik", "bolig", "skole", "klima", "kultur"];
const sag = (n, m = {}) => ({ i: `s${n}`, w: `sag/s${n}.html`, t: `Nr${1000 + n}a og Nr${1000 + n}b`, u: `Udvalg ${n % 4}`, d: "2027-01-28", s: "besluttet", o: "Vedtaget", E: [EMNER[n % 5]], T: [EMNER[n % 5]], v: 3, n: `n${n}`, b: n % 3 ? `b${n}.jpg` : "", ...m });
const mange = (n = 100) => Array.from({ length: n }, (_, i) => sag(i)), laeg = (m = {}) => laegUdgaver({ sager: mange(), nu: NU, ...m });

test("fire udgaver på en hverdag og tre på en stille dag", () => {
  assert.deepEqual(tider("2027-02-02").map((t) => t.fra.slice(11)), ["06:00", "11:00", "16:00", "20:00"]);
  assert.deepEqual(tider("2027-02-06").map((t) => t.fra.slice(11)), ["08:00", "13:00", "19:00"]);
  assert.deepEqual(tider("2027-02-02").map((t) => t.navn), ["Morgenudgaven", "Middagsudgaven", "Eftermiddagsudgaven", "Aftenudgaven"]);
  for (const d of ["2026-12-31", "2027-01-01", "2027-03-25", "2027-03-26", "2027-03-29", "2027-05-06", "2027-05-17", "2027-02-07"]) assert.ok(stilleDag(d), d);
  for (const d of ["2027-01-04", "2027-03-24", "2027-05-18", "2026-12-23"]) assert.ok(!stilleDag(d), d);
});
test("tre dage frem, og den udgave, der er begyndt, er med", () => { const u = laeg(); assert.equal(u[0].fra, "2027-02-02T06:00"); assert.equal(u.at(-1).fra, "2027-02-05T20:00"); assert.equal(u.length, 16); });
test("hver udgave har en ny tophistorie med eget billede og en ny mindre sag, og ingen er ny to gange", () => {
  const sager = mange(), paa = new Map(sager.map((s) => [s.i, s])), u = laeg({ sager }), nye = u.flatMap((x) => [x.top, x.ny]);
  assert.equal(new Set(nye).size, 32); assert.ok(u.every((x) => paa.get(x.top).b)); assert.ok(u.every((x) => paa.get(x.top).E[0] !== paa.get(x.ny).E[0]));
  u.slice(1).forEach((x, i) => { assert.equal(x.forrige, u[i].top); assert.notEqual(paa.get(x.top).E[0], paa.get(u[i].top).E[0]); });
});
test("udgaver, der er begyndt, ligger fast; en stor ny beslutning tager den næste", () => {
  const foer = laeg(), ny = sag(200, { t: "Ny bro over havnen", d: "2027-02-02", h: [30, 25, "for"], b: "ny.jpg" }), u = laegUdgaver({ sager: [...mange(), ny], nu: "2027-02-02T17:00", foer });
  assert.deepEqual(u.slice(0, 3), foer.slice(0, 3)); assert.equal(u[3].fra, "2027-02-02T20:00"); assert.equal(u[3].top, "s200");
  const nye = u.flatMap((x) => [x.top, x.ny]); assert.equal(new Set(nye).size, nye.length);
});
test("kører robotten to gange i træk, bliver planen den samme", () => { const u = laeg(); assert.deepEqual(laeg({ foer: u }), u); });
test("er der få sager, er der tre skift, og er der ingen, bliver den sidste udgave stående", () => {
  assert.deepEqual(laeg({ sager: mange(40) }).filter((u) => u.fra.startsWith("2027-02-03")).map((u) => u.fra.slice(11)), ["08:00", "13:00", "19:00"]);
  const u = laeg({ sager: mange(4) }); assert.ok(u.length >= 1 && u.length <= 3); assert.equal(udgaveNu(u, "2027-02-09T12:00"), u.at(-1));
});
test("Asgers bytte gælder, og sagen bruges ikke før", () => {
  const u = laeg({ rettet: { "2027-02-03T11:00": { top: "s1" } } }); assert.equal(u.find((x) => x.fra === "2027-02-03T11:00").top, "s1"); assert.equal(u.filter((x) => x.top === "s1" || x.ny === "s1").length, 1);
  assert.equal(laeg({ rettet: { "2027-02-03T11:00": { top: "findes-ikke" } } }).length, 16);
});
test("en høring er med, når den slutter i dag eller i morgen, og højst én gang om dagen", () => {
  const u = laeg({ hoeringer: [{ url: "h", titel: "Parken", start: "2027-01-01", frist: "2027-02-04" }, { url: "gl", start: "2027-01-01", frist: "2027-02-01" }] });
  assert.deepEqual(u.filter((x) => x.hoering).map((x) => [x.fra, x.hoering]), [["2027-02-03T06:00", "h"], ["2027-02-04T06:00", "h"]]);
});
test("en sag, der afgøres i dag, eller i morgen om aftenen", () => {
  const u = laeg({ sager: [...mange(), sag(300, { s: "kommer", o: "På vej", d: "2027-02-04" })] });
  assert.deepEqual(u.filter((x) => x.tredje === "s300").map((x) => x.fra), ["2027-02-03T20:00", "2027-02-04T06:00"]); assert.ok(!u.some((x) => x.top === "s300" || x.ny === "s300"));
});
test("tynde sager og dubletter er ikke nyheder", () => {
  for (const t of ["Ny lejerrepræsentant udpeges til 6. huslejenævn i København", "Socialudvalget godkendte flytninger af penge i budgettet for 2026", "Udvalget drøftede positioner om AI-hjemmelsloven", "Ny person må skrive under på kommunens ejendoms- og lånedokumenter"]) assert.ok(!kanBruges(sag(1, { t }), "2027-02-02"), t);
  for (const t of ["Penge til sikrere skoleveje ved otte skoler", "Penge til udvidet åbningstid går i stedet til alle dagtilbud"]) assert.ok(kanBruges(sag(1, { t }), "2027-02-02"), t);
  assert.ok(ligner("Kommunen får en Boligpatrulje, der holder øje med ulovlig korttidsudlejning", "Københavns Kommune starter Boligpatruljen mod ulovlig korttidsudlejning")); assert.ok(!ligner("Metro M4 forlænges", "Gratis Metro for unge"));
  assert.ok(!kanBruges(sag(1, { d: "2027-01-01" }), "2027-02-02"));
});
test("forsiden følger udgaven, og den rigtige dato står på sagen", () => {
  const sager = mange(), u = { ...laeg({ sager })[2], tredje: undefined, hoering: "h" }, f = forside(sager, [], null, "2027-02-02", { udgave: u, hoeringer: [{ url: "h", titel: "Parken", frist: "2027-02-03" }] });
  assert.deepEqual([f.top.i, ...f.naeste.map((s) => s.i)], [u.top, u.ny, "h", u.forrige]);
  const html = toppen(f, { idag: "2027-02-02", emner: {}, videre: "" }); assert.match(html, /Vedtaget 28\.\u00a0jan\./); assert.match(html, /Høring<.*Svar senest i morgen/);
  const vist = new Set([f.top, ...f.naeste].map((s) => s.i)); assert.ok(![...f.besluttet, ...f.reserve, ...f.uenige].some((s) => vist.has(s.i)));
  assert.equal(forside(sager, [], null, "2027-02-02", { udgave: { top: "væk" } }).naeste.length, 3, "er sagen væk, vælger forsiden selv"); assert.notEqual(forside(sager, [], { emner: ["skole"] }, "2027-02-02", { udgave: u }).top.i, u.top, "et valgt emne følger ikke udgaven");
});
test("Til dig går videre i sine egne sager ved hvert skift", () => {
  assert.equal(skiftSiden("2027-02-01", "2027-02-02T06:30"), 0); assert.equal(skiftSiden("2027-02-01", "2027-02-02T11:00"), 1); assert.equal(skiftSiden("2027-02-01", "2027-02-03T06:00"), 4); assert.equal(skiftSiden("2027-02-01", "2027-02-01T23:00"), 0);
  const f = (skift) => forside(mange(), [], { emner: ["trafik"] }, "2027-02-02", { skift }).top.i; assert.equal(new Set([0, 1, 2, 3].map(f)).size, 4); assert.equal(f(0), forside(mange(), [], { emner: ["trafik"] }, "2027-02-02").top.i);
});
test("klokken er dansk, sommer og vinter", () => { assert.equal(danskTid(new Date("2027-01-01T07:00:00Z")), "2027-01-01T08:00"); assert.equal(danskTid(new Date("2027-07-01T04:00:00Z")), "2027-07-01T06:00"); assert.equal(plus("2026-12-31", 1), "2027-01-01"); });
test("et bytte flytter også de sager, der rykker ned i den næste udgave", () => {
  const u = laeg().slice(0, 4), byt = { [u[1].fra]: { top: "x1", ny: "x2" } }, m = medByt(u, byt);
  assert.deepEqual([m[1].top, m[1].ny, m[2].forrige, m[2].tredje, m[2].top], ["x1", "x2", "x1", "x2", u[2].top]); assert.deepEqual([m[0], m[3]], [u[0], u[3]]);
  assert.deepEqual(medByt(u, byt, () => false), u, "en sag, der er væk, kan ikke byttes ind"); assert.deepEqual(medByt(u, {}), u); assert.deepEqual(medByt(undefined, byt), []);
});
test("et bytte bliver stående, når udgaven er begyndt, også hvis robotten først kører bagefter", () => {
  const foer = laeg(), fra = "2027-02-02T11:00", ledig = mange().find((s) => s.b && !foer.some((u) => u.top === s.i || u.ny === s.i)).i, u = laeg({ foer, nu: "2027-02-02T13:00", rettet: { [fra]: { top: ledig } } });
  assert.equal(u.find((x) => x.fra === fra).top, ledig); assert.equal(u.filter((x) => x.top === ledig || x.ny === ledig).length, 1); assert.equal(u.find((x) => x.fra === "2027-02-02T16:00").forrige, ledig);
});
test("sagerne, der kan byttes ind, er rigtige nyheder med de bedste først", () => {
  const l = kandidater([sag(1), sag(2, { h: [30, 25, "for"], v: 5 }), sag(3, { s: "kommer" }), sag(4, { d: "2026-11-01" })], "2027-02-02"); assert.deepEqual(l, ["s2", "s1"]);
});
test("robotten tager kun kendte felter fra serverens bytte, og koden står rigtigt i opsætningen", () => {
  assert.deepEqual(ren({ "2027-01-01T08:00": { top: "kk-æ_1", ny: "<b>", foer: { top: "kk-2" } }, "2027-01-01T13:00": { ny: 4 }, "x": { top: "kk-1" } }), { "2027-01-01T08:00": { top: "kk-æ_1" } });
  for (const x of [null, [], "x", 4]) assert.deepEqual(ren(x), {});
  assert.equal(opsaetning({ FTP_SERVER: "ftp.example.test", FTP_USERNAME: "u", FTP_PASSWORD: 'a"b\\c', FTP_SERVER_DIR: "./public_html/" }), 'user = "u:a\\"b\\\\c"\nurl = "ftp://ftp.example.test/public_html/api/_byttet.json"\n');
});
