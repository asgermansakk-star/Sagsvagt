// Papirforsidens dele (avis/forside.mjs): de skal altid kunne bygges, også uden høring, opslag eller kommende sager
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { forsideDele, dagensSag, hverDag, aktiveKommuner } from "../../avis/forside.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const H = {
  esc: (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]),
  hvorNavn: (u) => u, erLokaludvalg: (u) => /Lokaludvalg/.test(u), billedeSti: (s) => s.billede || "assets/emner/budget.jpg",
};
const sag = (id, mere = {}) => ({ id, url: `sag/${id}.html`, titel: `Sag ${id}`, dato: "2026-11-17", status: "besluttet", udvalg: "Økonomiudvalget", vaegt: 1, score: 1, emner: ["budget"], udfald: "", ...mere });
const idag = "2026-11-22";
const imorgen = "2026-11-23"; // lige dagnummer: det håndvalgte billede står øverst
const valg = {
  collager: [{ hoering: "330", sag: "h", billede: "assets/nyt/luftfoto.webp", bredde: 1000, hoejde: 656, alt: "Luftfoto", tekst: "Jernbanebyen" }],
  opslag: [{ sag: "a", billeder: ["assets/nyt/stormflod-1.webp"], alt: ["Stormflod"] }],
};
const kommer = sag("a", { status: "kommer", dato: "2026-11-26" });

test("Dagens sag skifter hver dag mellem de vigtigste kommende sager, ellers tophistorien", () => {
  const vigtig = sag("b", { status: "kommer", dato: "2026-11-27", vaegt: 9 }), top = sag("t");
  const i = dagensSag({ sager: [vigtig, kommer], top, idag, valg }).id, j = dagensSag({ sager: [vigtig, kommer], top, idag: imorgen, valg }).id;
  assert.notEqual(i, j); assert.deepEqual([i, j].sort(), ["a", "b"]);
  // Én kommende sag står der hver dag; ingen giver tophistorien
  assert.equal(dagensSag({ sager: [kommer], top, idag: imorgen, valg }).id, "a");
  assert.equal(dagensSag({ sager: [sag("x"), sag("y", { status: "kommer", dato: "2026-11-01" })], top, idag, valg }).id, "t");
  // Aldrig samme sag to dage i træk, heller ikke når gårsdagens sag var på mødet i går
  const mange = [...Array(8)].map((_, n) => sag(`k${n}`, { status: "kommer", dato: `2026-12-${String(1 + n * 3).padStart(2, "0")}`, vaegt: 10 - n }));
  let forrige = null;
  for (let n = 0; n < 30; n++) {
    const dag = new Date(Date.parse("2026-11-20T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    const id = dagensSag({ sager: mange, top, idag: dag, valg: {} })?.id;
    if (mange.some((s) => s.dato >= dag)) assert.notEqual(id, forrige, dag);
    forrige = id;
  }
});

test("hverDag gennemløber listen én om dagen", () => {
  const set = new Set([...Array(5)].map((_, n) => hverDag(["x", "y", "z"], `2026-12-0${n + 1}`)));
  assert.equal(set.size, 3);
  assert.equal(hverDag([], idag), null); assert.equal(hverDag(["x"], idag), "x");
});

test("collagen viser den åbne høring og forsvinder, når fristen er gået", () => {
  const hoeringer = [{ id: "330", frist: "2026-12-15", aaben: true, url: "https://blivhoert.kk.dk/hearing/330" }];
  const a = forsideDele({ sager: [kommer, sag("h")], gitter: [sag("c")], top: sag("t"), idag: imorgen, hoeringer, valg, H }).collage;
  assert.match(a, /Høring til 15\. dec\./); assert.match(a, /href="\/sag\/h\.html"/);
  // Dagen før og dagen efter står en sag med kort øverst, og billedet kommer igen to dage efter
  const c = forsideDele({ sager: [kommer, sag("h")], gitter: [sag("c", { billede: "assets/stedkort/101-valby.jpg" })], top: sag("t"), idag: "2026-11-24", hoeringer, valg, H }).collage;
  assert.doesNotMatch(c, /Høring/); assert.match(c, /101-valby/);
  assert.match(forsideDele({ sager: [kommer, sag("h")], gitter: [], top: sag("t"), idag: "2026-11-25", hoeringer, valg, H }).collage, /Høring til 15\. dec\./);
  const b = forsideDele({ sager: [kommer], gitter: [sag("c", { billede: "assets/stedkort/101-valby.jpg" })], top: sag("t"), idag: "2026-12-16", hoeringer, valg, H }).collage;
  assert.doesNotMatch(b, /Høring/); assert.match(b, /riv-foto/); assert.match(b, /OpenStreetMap/);
  // Findes sagen ikke længere, peger mærkatet på høringen hos kommunen
  assert.match(forsideDele({ sager: [kommer], gitter: [], top: null, idag: imorgen, hoeringer, valg, H }).collage, /blivhoert\.kk\.dk\/hearing\/330/);
});

test("billedet øverst står aldrig to dage i træk, heller ikke når møder holdes eller høringen lukker", () => {
  const kortSag = (id, dato, mere = {}) => sag(id, { status: "kommer", dato, billede: `assets/stedkort/${id}.jpg`, ...mere });
  const sager = [kortSag("m1", "2026-12-03"), kortSag("m2", "2026-12-05"), kortSag("m3", "2026-12-08"), kortSag("m4", "2026-12-12"), kortSag("m5", "2026-12-20"), kortSag("m6", "2026-12-24")];
  // To besluttede sager med kort, så der altid er mindst to billeder at vælge mellem (med kun ét kan det ikke undgås)
  const gitter = [sag("g1", { billede: "assets/plankort/g1.jpg" }), sag("g2", { billede: "assets/stedkort/g2.jpg" })];
  const hoeringer = [{ id: "330", frist: "2026-12-10", aaben: true, url: "https://blivhoert.kk.dk/hearing/330" }];
  const valgH = { collager: [{ ...valg.collager[0], sag: "m3" }] };
  for (const v of [{}, valgH]) {
    let forrige = null;
    for (let n = 0; n < 30; n++) {
      const dag = new Date(Date.parse("2026-12-01T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
      const src = forsideDele({ sager, gitter, top: sag("t"), idag: dag, hoeringer, valg: v, H }).collage.match(/src="([^"]+)"/)[1];
      assert.notEqual(src, forrige, `${dag}: ${src}`);
      forrige = src;
    }
  }
});

test("uden opslag vises sagens eget billede, og teksten er escapet (ingen server-direktiver)", () => {
  const farlig = sag("z", { titel: '<!--#exec cmd="ls" --><b>', status: "kommer", dato: "2026-11-24" });
  const { sager } = forsideDele({ sager: [farlig], gitter: [], top: null, idag, valg: {}, H });
  assert.match(sager, /dagens-billede/); assert.doesNotMatch(sager, /<!--#/); assert.doesNotMatch(sager, /<b>(?!DAGENS|FRA)/);
});

test("højst seks sager, to pr. udvalg og én pr. lokaludvalg, og aldrig Dagens sag igen", () => {
  const mange = [...Array(5)].flatMap((_, i) => [sag(`o${i}`, { score: i }), sag(`l${i}`, { udvalg: "Valby Lokaludvalg", score: 20 + i }), sag(`u${i}`, { udvalg: `Udvalg ${i}` })]);
  const { sager } = forsideDele({ sager: [kommer, ...mange], gitter: [kommer, ...mange], top: mange[0], idag, valg, H });
  assert.equal(sager.match(/<article/g).length, 6);
  assert.equal(sager.match(/Valby Lokaludvalg/g).length, 1);
  assert.equal(sager.match(/<h3><a href="\/sag\/o\d/g)?.length, 2);
  assert.doesNotMatch(sager, /<h3><a href="\/sag\/a\.html/);
});

test("fylder et stort møde hele gitteret, hentes resten fra de øvrige sager, så der stadig står seks", () => {
  // Borgerrepræsentationen 17/12-2026: de 72 nyeste sager kom fra to udvalg, og forsiden fik kun fire (Testpipeline 18/12)
  const br = [...Array(70)].map((_, n) => sag(`b${n}`, { udvalg: "Borgerrepræsentationen", dato: "2026-11-21" }));
  const su = [...Array(2)].map((_, n) => sag(`s${n}`, { udvalg: "Sundhedsudvalget", dato: "2026-11-21" }));
  const aeldre = [...Array(4)].map((_, n) => sag(`x${n}`, { udvalg: `Udvalg ${n}`, dato: "2026-11-12" }));
  const gitter = [...br.slice(1), ...su];
  assert.equal(forsideDele({ sager: [kommer], gitter, top: br[0], idag, valg, H }).sager.match(/<article/g).length, 4);
  const { sager } = forsideDele({ sager: [kommer], gitter, top: br[0], idag, valg, H, flere: [...gitter, ...aeldre] });
  assert.equal(sager.match(/<article/g).length, 6);
  assert.equal(sager.match(/<h3><a href="\/sag\/x\d/g)?.length, 2);
});

test("de to nyeste sager kommer med, selv om de vejer mindst", () => {
  const gamle = [...Array(8)].map((_, n) => sag(`g${n}`, { udvalg: `Udvalg ${n}`, dato: "2026-11-15", score: 50 + n }));
  const nye = [sag("n1", { udvalg: "Nyt 1", dato: "2026-11-21", score: 0 }), sag("n2", { udvalg: "Nyt 2", dato: "2026-11-20", score: 0 })];
  const { sager } = forsideDele({ sager: [kommer], gitter: [...gamle, ...nye], top: gamle[7], idag, valg, H });
  assert.equal(sager.match(/<article/g).length, 6);
  assert.match(sager, /sag\/n1\.html/); assert.match(sager, /sag\/n2\.html/);
});

test("ingen sager giver tomme dele uden fejl", () => {
  assert.deepEqual(forsideDele({ sager: [], gitter: [], top: null, idag, valg: {}, H }), { collage: "", sager: "" });
});

test("billederne i avis/forside.json findes, og vagt.html henter delene", async () => {
  const v = JSON.parse(await readFile(join(ROD, "avis", "forside.json"), "utf8"));
  for (const b of [...v.collager.map((c) => c.billede), ...v.opslag.flatMap((o) => o.billeder)]) await access(join(ROD, b));
  const vagt = await readFile(join(ROD, "vagt.html"), "utf8");
  for (const n of ["collage", "sager"]) assert.ok(vagt.includes(`<!--#include virtual="/del/forside-${n}.html" -->`));
});

test("tallet over kommuner tæller kun dem, robotten har hentet de seneste to dage", () => {
  const aabne = [{ slug: "koebenhavn" }, { slug: "aarhus" }, { slug: "odense" }, { slug: "ny" }];
  const opdateret = { koebenhavn: "2026-12-19T04:10:00Z", aarhus: "2026-12-17T21:08:46Z", odense: "2026-12-14T08:00:00Z" };
  const aktive = aktiveKommuner({ aabne, opdateret, idag: "2026-12-19" }).map((k) => k.slug);
  assert.deepEqual(aktive, ["koebenhavn", "aarhus"]);
  assert.deepEqual(aktiveKommuner({ aabne, opdateret, idag: "2026-12-20" }).map((k) => k.slug), ["koebenhavn"]);
});
