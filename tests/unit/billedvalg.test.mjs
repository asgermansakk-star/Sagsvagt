// Billedet pr. sag (avis/billedvalg.mjs, Asger 21/12-2026): plankort, ellers Asgers foto (stedfoto eller emnefoto), ellers et
// tjekket frit billede fra Wikimedia Commons, ellers kortet over stedet, og så kommer stedet på billedlisten til næste fototur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { lavBilledvalg, friKreditHtml } from "../../avis/billedvalg.mjs";
import { emneId, emneFil } from "../../avis/emnebilleder.mjs";

const rod = join(import.meta.dirname, "..", "..");
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const KOMMUNE = { København: { navn: "København", kode: 101, slug: "koebenhavn" }, Kolding: { navn: "Kolding", kode: 621, slug: "kolding" }, Viborg: { navn: "Viborg", kode: 791, slug: "viborg" } };
const erKK = (s) => !s.kommune || s.kommune === "København";

// En lille kopi af repoet med de filer, billedvalget læser
function proeveRod() {
  const R = mkdtempSync(join(tmpdir(), "billedvalg-"));
  for (const d of ["identitet", "avis", "assets/fotos/sted", "assets/fotos/fri", "assets/natkort", "assets/stedkort/nat"]) mkdirSync(join(R, d), { recursive: true });
  writeFileSync(join(R, "identitet/fotos-sagsvagt.json"), JSON.stringify({
    emner: { budget: ["Metro 2", "Københavns universitet"], trafik: ["Trafik", "Bus", "Parkerede cykler"], generel: ["Grundtvigskirken", "Metro 1", "Togbane", "Parkerede biler"] },
    steder: { Marmormolen: ["Marmormolen"] }, landemaerker: ["Metro 2", "Københavns universitet", "Marmormolen", "Grundtvigskirken", "Metro 1"],
  }));
  writeFileSync(join(R, "identitet/billeder-sager.json"), JSON.stringify({ steder: {
    "101|Tingbjerg": { status: "godkendt", fil: "assets/fotos/fri/101-tingbjerg.jpg", fotograf: "A. Fotograf", licens: "CC BY-SA 4.0", licensUrl: "https://creativecommons.org/licenses/by-sa/4.0", kilde: "https://commons.wikimedia.org/wiki/File:Tingbjerg.jpg", beskaaret: true },
    "101|Langebro": { status: "kandidat", kandidater: [{ titel: "File:Langebro.jpg" }] },
    "raadhus|Kolding": { status: "godkendt", fil: "assets/fotos/fri/raadhus-kolding.jpg", fotograf: "B", licens: "CC0", kilde: "https://commons.wikimedia.org/wiki/File:Kolding.jpg" },
  } }));
  writeFileSync(join(R, "avis/steder-koordinater.json"), JSON.stringify({ "101|Langebro": { lat: 55.67, lon: 12.578, type: "bridge" } }));
  for (const f of ["assets/fotos/sted/marmormolen.jpg", "assets/fotos/fri/101-tingbjerg.jpg", "assets/fotos/fri/raadhus-kolding.jpg", "assets/stedkort/nat/101-langebro.jpg"]) writeFileSync(join(R, f), "x");
  // Et natkort i 2400×1100 som de rigtige (assets/natkort/<slug>.jpg)
  writeFileSync(join(R, "assets/natkort/viborg.jpg"), jpeg.encode({ data: Buffer.alloc(240 * 110 * 4, 40), width: 240, height: 110 }, 80).data);
  return R;
}

function valg(R, karakter = () => 1) {
  const plankort = new Map([["plan-1", { fil: "assets/plankort/1.jpg" }]]);
  const stedKort = new Map([
    ["sted-tingbjerg", { fil: "assets/stedkort/nat/101-tingbjerg.jpg", sted: "Tingbjerg", lat: 55.72, lon: 12.48 }],
    ["sted-langebro", { fil: "assets/stedkort/nat/101-langebro.jpg", sted: "Langebro", lat: 55.67, lon: 12.578 }],
    ["sted-marmor", { fil: "assets/stedkort/nat/101-marmormolen.jpg", sted: "Marmormolen", lat: 55.7, lon: 12.6 }],
  ]);
  return lavBilledvalg({ ROD: R, karakter, plankort, stedKort, stederFor: () => [], erKK, KOMMUNE, emneId, emneFil });
}
const sag = (id, x = {}) => ({ id, titel: "Sag", dato: "2026-12-20", url: `sag/${id}.html`, emner: ["trafik"], ...x });

test("plankortet går forud for alt andet", () => {
  assert.equal(valg(proeveRod()).valg(sag("plan-1")).type, "plan");
});

test("en sag om et sted, Asger har fotograferet, får hans foto af stedet", () => {
  const v = valg(proeveRod()).valg(sag("sted-marmor"));
  assert.deepEqual([v.type, v.fil, v.kredit], ["asger", "assets/fotos/sted/marmormolen.jpg", "Foto: Sagsvagt"]);
});

// Asger 28/12-2026: de gamle emnebilleder "skal fjernes helt", og "En artikel må aldrig have det samme billede som et andet"
test("en sag i København uden et bestemt sted har intet billede, før den har sin egen tegning", () => {
  for (const k of [1, 3, 5]) { const v = valg(proeveRod(), () => k).valg(sag("kk-1")); assert.deepEqual([v.type, v.fil], ["intet", ""]); }
  assert.equal(valg(proeveRod(), () => 1).valg(sag("sted-langebro")).type, "kort", "kortet over stedet bliver, også under 3");
  assert.equal(valg(proeveRod(), () => 5).valg(sag("viborg-1", { kommune: "Viborg" })).type, "asger", "de lukkede kommuner er uændrede");
});

test("to sager har aldrig det samme billede: den vigtigste får det, ellers den nyeste", async () => {
  const a = sag("kk-a", { titel: "Nyt på Marmormolen", dato: "2026-12-01" }), b = sag("kk-b", { titel: "Mere om Marmormolen", dato: "2026-12-17" }), c = sag("kk-c", { titel: "Marmormolen igen", dato: "2026-11-01" });
  const B = valg(proeveRod()); await B.forbered([a, b, c]);
  assert.deepEqual([a, b, c].map((s) => B.valg(s).type), ["intet", "asger", "intet"]);
  const V = valg(proeveRod(), (s) => (s.id === "kk-c" ? 5 : 2)); await V.forbered([a, b, c]);
  assert.deepEqual([a, b, c].map((s) => V.valg(s).type), ["intet", "intet", "asger"]);
});

test("et sted uden Asgers foto får det godkendte frie billede med fotograf, licens og kilde", () => {
  const B = valg(proeveRod()), s = sag("sted-tingbjerg"), v = B.valg(s);
  assert.deepEqual([v.type, v.fil], ["fri", "assets/fotos/fri/101-tingbjerg.jpg"]);
  const fig = B.figur(s, "../", esc);
  assert.match(fig, /Foto: <a href="https:\/\/commons\.wikimedia\.org\/wiki\/File:Tingbjerg\.jpg"[^>]*>A\. Fotograf<\/a>/);
  assert.match(fig, /<a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0"[^>]*>CC BY-SA 4\.0<\/a>, via Wikimedia Commons\. Beskåret/);
  assert.deepEqual(B.kredit(s), { fotograf: "A. Fotograf", licens: "CC BY-SA 4.0", licensUrl: "https://creativecommons.org/licenses/by-sa/4.0", kilde: "https://commons.wikimedia.org/wiki/File:Tingbjerg.jpg" });
});

test("en kandidat, der ikke er set igennem, bruges ikke: sagen får kortet og kommer på billedlisten", async () => {
  const R = proeveRod(), B = valg(R), s = sag("sted-langebro", { titel: "Ny cykelbro ved Langebro" });
  const v = B.valg(s);
  assert.deepEqual([v.type, v.fil], ["kort", "assets/stedkort/nat/101-langebro.jpg"]);
  assert.equal(B.figur(s, "../", esc), "", "stedkortet har sin egen figur (stedkortFigur)");
  await B.skrivListe("2026-12-21", (x) => x.url);
  const md = readFileSync(join(R, "identitet/billedliste.md"), "utf8"), linje = md.split("\n").find((l) => l.includes("Langebro"));
  // sted, adresse (koordinat med kortlink), sag, dato og hvad der skal fotograferes
  assert.match(linje, /\*\*Langebro\*\* \(København\) · \[55\.67000, 12\.57800\]\(https:\/\/www\.openstreetmap\.org\/\?mlat=55\.67/);
  assert.match(linje, /\[Ny cykelbro ved Langebro\]\(https:\/\/sagsvagt\.dk\/sag\/sted-langebro\.html\) \(2026-12-20\)/);
  assert.match(linje, /Fotografér: broen set fra siden.*uden tydelige ansigter og nummerplader/);
  const json = JSON.parse(readFileSync(join(R, "identitet/billedliste.json"), "utf8"));
  assert.deepEqual(json.map((x) => x.noegle), ["101|Langebro"]);
});

test("uden for København bruges fotos af københavnske steder ikke; rådhusets frie billede eller kommunens kort i 16:9", async () => {
  const R = proeveRod(), B = valg(R);
  const kolding = sag("kolding-1", { kommune: "Kolding", emner: ["budget"] }), viborg = sag("viborg-1", { kommune: "Viborg", emner: ["budget"] });
  assert.deepEqual([B.valg(kolding).type, B.valg(kolding).fil], ["fri", "assets/fotos/fri/raadhus-kolding.jpg"]);
  assert.deepEqual([B.valg(viborg).type, B.valg(viborg).fil], ["kort", "assets/natkort/16x9/viborg.jpg"]);
  await B.forbered([kolding, viborg]);
  const b = jpeg.decode(readFileSync(join(R, "assets/natkort/16x9/viborg.jpg")));
  assert.deepEqual([b.width, b.height], [1200, 674]);
  assert.match(B.figur(viborg, "../", esc), /<figcaption>Viborg på kortet\. Kort: © OpenStreetMap-bidragydere · Sagsvagt<\/figcaption>/);
  await B.skrivListe("2026-12-21", (x) => x.url);
  assert.match(readFileSync(join(R, "identitet/billedliste.md"), "utf8"), /\*\*Viborg Rådhus\*\* \(Viborg\) · rådhuset i Viborg Kommune · 1 sag.*Fotografér: rådhuset udefra/);
  // Et alment foto (Togbane) bruges stadig uden for København
  assert.equal(B.valg(sag("viborg-2", { kommune: "Viborg", emner: ["generel"] })).foto, "Togbane");
});

// Repoets egne data: kun godkendte frie billeder med fil, fotograf, en tilladt licens og en Commons-kilde
test("de godkendte frie billeder i identitet/billeder-sager.json har fil, fotograf, licens og kilde", () => {
  const sti = join(rod, "identitet/billeder-sager.json");
  if (!existsSync(sti)) return;
  const godk = Object.entries(JSON.parse(readFileSync(sti, "utf8")).steder).filter(([, x]) => x.status === "godkendt");
  for (const [n, x] of godk) {
    assert.ok(existsSync(join(rod, x.fil)), `${n}: ${x.fil} mangler`);
    assert.ok(x.fotograf, `${n}: fotograf mangler`);
    assert.doesNotMatch(x.fotograf, /ukendt|unknown|this file|credited|[<>]/i, `${n}: fotografen skal være et rent navn`);
    assert.ok(x.fotograf.length <= 60, `${n}: fotografens navn er for langt`);
    assert.match(x.licens, /^(CC0|Public domain|CC BY(-SA)? \d(\.\d)?)/, `${n}: licensen ${x.licens}`);
    assert.match(x.kilde, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, `${n}: kilde`);
    const b = jpeg.decode(readFileSync(join(rod, x.fil)));
    assert.deepEqual([b.width, b.height], [1200, 674], `${n}: størrelsen`);
  }
});

test("Asgers stedfotos findes, og kreditten under et af hans fotos er Foto: Sagsvagt", () => {
  const F = JSON.parse(readFileSync(join(rod, "identitet/fotos-sagsvagt.json"), "utf8"));
  for (const foto of Object.keys(F.steder)) {
    const fil = `assets/fotos/sted/${foto.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-")}.jpg`;
    assert.ok(existsSync(join(rod, fil)), `${fil} mangler`);
  }
  const B = valg(proeveRod());
  assert.match(B.figur(sag("viborg-2", { kommune: "Viborg" }), "../", esc), /<figcaption>Foto: Sagsvagt<\/figcaption>/);
  assert.equal(friKreditHtml({ kilde: "k", licens: "CC0" }, esc), 'Foto: <a href="k" rel="noopener nofollow">ukendt fotograf</a>, CC0, via Wikimedia Commons');
});
