// Sagsvagt Erhverv med en region eller hele landet (loop #5, Asger 28/12-2026): erhverv_kunder.kommuner kan have
// "region:<slug>" og "alle", som serveren folder ud til de åbne kommuner, hver gang de læses. Kører på en kopi af api/ med sin
// egen SQLite-database, sit eget lille signalindeks og sin egen assets/niveauer.json. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const URL_ = `http://127.0.0.1:${PORT}/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-region-"));
let php;

const PHP = "require '_bootstrap.php'; require '_erhverv.php'; er_tabeller(db());";
const kaldPhp = (kode) => execFileSync("php", ["-r", `${PHP} ${kode}`], { cwd: join(SITE, "api") }).toString();
const json = (kode) => JSON.parse(kaldPhp(`echo json_encode(${kode});`));
const post = (sti, data) => fetch(URL_ + "api/" + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });

// Fire åbne kommuner i to regioner. Læsø er i niveauer.json, men ikke åben: den må ikke komme med
const KOMMUNER = [{ slug: "vejle", navn: "Vejle" }, { slug: "kolding", navn: "Kolding" }, { slug: "aarhus", navn: "Aarhus" }, { slug: "horsens", navn: "Horsens" }];
const NIVEAUER = {
  regioner: [{ slug: "region-syddanmark", navn: "Region Syddanmark" }, { slug: "region-midtjylland", navn: "Region Midtjylland" }, { slug: "region-nordjylland", navn: "Region Nordjylland" }],
  kommuner: { vejle: "region-syddanmark", kolding: "region-syddanmark", aarhus: "region-midtjylland", horsens: "region-midtjylland", laesoe: "region-nordjylland" },
};
const signal = (id, k) => ({ id, k, kn: k, t: `Lokalplan i ${k}`, u: "Teknisk Udvalg", dato: "2026-12-01", kom: 0, d: "", ud: "", url: `sag/${id}.html`, kl: "https://example.test/",
  b: "assets/emner/generel.svg", sd: "forslag", ty: { signaler: "anlaeg" }, n: id, vej: [], set: "2026-12-01" });
const indeks = (kommuner) => ({ genereret: new Date().toISOString(), dage: 90, typer: { signaler: [] }, raekke: [], stadier: [], kommuner,
  signaler: kommuner.map((k) => signal("s-" + k.slug, k.slug)), udbud: [], udbudGrupper: {}, udbudHentet: null });

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos|erhverv-signaler\.json|erhverv-aaben\.json)$/.test(f) });
  mkdirSync(join(SITE, "assets"), { recursive: true });
  writeFileSync(join(SITE, "assets", "niveauer.json"), JSON.stringify(NIVEAUER));
  writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify(indeks(KOMMUNER)));
  writeFileSync(join(SITE, "api", "_erhverv-aaben.json"), JSON.stringify({ aaben: true }));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => '${URL_}', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(URL_ + "api/"); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("en region giver regionens åbne kommuner, hele landet alle åbne, og kommuner er uændrede", () => {
  assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'region:region-syddanmark'])`), ["vejle", "kolding"]);
  assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'alle'])`), ["vejle", "kolding", "aarhus", "horsens"]);
  assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'vejle,aarhus'])`), ["vejle", "aarhus"]);
  // En region uden åbne kommuner (Nordjylland: kun Læsø, som ikke er åben) og en ukendt region giver ingenting
  assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'region:region-nordjylland,region:findes-ikke'])`), []);
});

test("dækningen i ord: Hele landet, regionens navn eller kommunernes navne", () => {
  assert.deepEqual(json(`er_daekning_navne(['kommuner' => 'alle'])`), ["Hele landet"]);
  assert.deepEqual(json(`er_daekning_navne(['kommuner' => 'region:region-midtjylland'])`), ["Region Midtjylland"]);
  assert.deepEqual(json(`er_daekning_navne(['kommuner' => 'vejle,kolding'])`), ["Vejle", "Kolding"]);
});

test("det, admin og prøven må gemme: alle, én kendt region eller åbne kommuner (højst fem i prøven)", () => {
  assert.deepEqual(json(`er_rens_daekning(['vejle', 'alle'])`), ["alle"]);
  assert.deepEqual(json(`er_rens_daekning(['region:region-midtjylland', 'vejle'])`), ["region:region-midtjylland"]);
  assert.deepEqual(json(`er_rens_daekning(['region:findes-ikke', 'region:region-nordjylland'])`), []);
  assert.deepEqual(json(`er_rens_daekning(['vejle', 'laesoe', 'kolding'])`), ["vejle", "kolding"]);
  assert.deepEqual(json(`er_rens_daekning(['vejle', 'kolding', 'aarhus', 'horsens'], 2)`), ["vejle", "kolding"]);
});

test("rapporten for en regionkunde har regionens signaler og ikke de andres", async () => {
  const noegle = kaldPhp(`db()->exec("INSERT INTO erhverv_kunder (firma, email, produkt, kommuner, status, oprettet) VALUES ('Region A/S', 'r@example.test', 'signaler', 'region:region-midtjylland', 'aktiv', '2026-12-01')");
    echo er_noegle(db()->query("SELECT * FROM erhverv_kunder WHERE firma = 'Region A/S'")->fetch());`).trim();
  const r = await post("erhverv.php", { k: noegle, handling: "rapport" });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(d.kunde.kommuner.map((k) => k.slug), ["aarhus", "horsens"]);
  assert.deepEqual(d.kunde.daekning, ["Region Midtjylland"]);
  assert.deepEqual(d.signaler.map((s) => s.id).sort(), ["s-aarhus", "s-horsens"]);
  assert.deepEqual(d.kommuner.map((k) => k.slug ?? k.k ?? k).length, 2);
});

test("en kommune, robotten åbner bagefter, kommer med hos en kunde med hele landet uden ændring hos kunden", () => {
  writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify(indeks([...KOMMUNER, { slug: "laesoe", navn: "Læsø" }])));
  try {
    assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'alle'])`), ["vejle", "kolding", "aarhus", "horsens", "laesoe"]);
    assert.deepEqual(json(`er_kunde_kommuner(['kommuner' => 'region:region-nordjylland'])`), ["laesoe"]);
  } finally {
    writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify(indeks(KOMMUNER)));
  }
});

test("prøven fra salgssiden gemmer en region; en ukendt region afvises", async () => {
  const PROEVE = { firma: "Prøve ApS", navn: "Test", email: "p@example.test", produkt: "signaler", samtykke: true };
  assert.equal((await post("erhverv-proeve.php", { ...PROEVE, kommuner: ["region:region-syddanmark"] })).status, 200);
  assert.equal(kaldPhp(`echo db()->query("SELECT kommuner FROM erhverv_kunder WHERE firma = 'Prøve ApS'")->fetchColumn();`), "region:region-syddanmark");
  const r = await post("erhverv-proeve.php", { ...PROEVE, email: "q@example.test", firma: "Ukendt ApS", kommuner: ["region:findes-ikke"] });
  assert.equal(r.status, 400);
});
