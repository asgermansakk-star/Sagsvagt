// Pro med en region (Asger 13/12-2026): læseren vælger en region og får alle dens åbne kommuner til samme pris.
// Kører på en kopi af api/ med sin egen SQLite-database, faktura (ingen MobilePay) og en lille udgave af assets/niveauer.json. Kræver php.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-region-"));
let php;

const AABNE = [{ navn: "København", slug: "koebenhavn" }, { navn: "Aarhus", slug: "aarhus" }, { navn: "Odsherred", slug: "odsherred" }, { navn: "Favrskov", slug: "favrskov" }, { navn: "Horsens", slug: "horsens" }];
const NIVEAUER = {
  regioner: [{ slug: "region-midtjylland", navn: "Region Midtjylland" }, { slug: "region-oestdanmark", navn: "Region Østdanmark" }, { slug: "region-nordjylland", navn: "Region Nordjylland" }],
  // Silkeborg er ikke åben og kommer ikke med; Nordjylland har ingen åbne kommuner og står ikke i listen
  kommuner: { koebenhavn: "region-oestdanmark", odsherred: "region-oestdanmark", aarhus: "region-midtjylland", favrskov: "region-midtjylland", horsens: "region-midtjylland", silkeborg: "region-midtjylland", aalborg: "region-nordjylland" },
};

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const sql = (s) => JSON.parse(kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); echo json_encode($p->query(${JSON.stringify(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const koer = (s) => kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); $p->exec(${JSON.stringify(s)});`);
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const mail = (email) => readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((m) => m.startsWith(`To: ${email}\r\n`))
  .map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString()).at(-1);
const abonnent = (email) => sql(`SELECT * FROM abonnenter WHERE email = '${email}'`)[0];

// En bekræftet læser, der er logget ind (som i tests/integration/betaling.test.mjs)
async function laeser(email) {
  const r = await post("tilmeld.php", { email, fornavn: "Test", efternavn: "Testesen", kommuner: "Aarhus", adgangskode: "prøve-kode-" + PORT, samtykke: true });
  assert.equal(r.status, 200);
  const link = mail(email).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
  const b = await fetch(link, { method: "POST", redirect: "manual", headers: { cookie: cookie(r) } });
  assert.equal(b.status, 303);
  return cookie(b);
}

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify(AABNE));
  mkdirSync(join(SITE, "assets")); writeFileSync(join(SITE, "assets", "niveauer.json"), JSON.stringify(NIVEAUER));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("Min avis får regionerne med deres åbne kommuner", async () => {
  const c = await laeser("se@example.test");
  const j = await (await fetch(API + "mig.php", { headers: { cookie: c } })).json();
  assert.deepEqual(j.pakker.regioner, {
    "region-midtjylland": { navn: "Region Midtjylland", kommuner: ["aarhus", "favrskov", "horsens"] },
    "region-oestdanmark": { navn: "Region Østdanmark", kommuner: ["koebenhavn", "odsherred"] },
  });
  assert.equal(j.pakker.liste.pro.region, true);
});

test("Pro med en region giver alle regionens kommuner, og kvitteringen linker til kommunevalget", async () => {
  const m = "pro@example.test";
  const c = await laeser(m);
  koer("INSERT OR REPLACE INTO indstillinger (noegle, vaerdi) VALUES ('pakker:aaben', '1')");
  const r = await post("pakke.php", { pakke: "pro", kommuner: [], region: "region-midtjylland" }, c);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.pakke, "pro");
  assert.equal(j.kommuner, "Aarhus, Favrskov, Horsens");
  assert.equal(abonnent(m).kommuner, "Aarhus, Favrskov, Horsens");
  const alle = readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((x) => x.startsWith(`To: ${m}\r\n`))
    .map((x) => Buffer.from(x.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString());
  assert.match(alle.find((x) => x.startsWith("Tak for din bestilling")) || "", /Vælg dine kommuner: \S+min\/#kommuner/, "kvitteringen har knappen til kommunevalget");
  // Skift region: alle kommunerne i den nye region
  const s = await (await post("pakke.php", { pakke: "pro", kommuner: [], region: "region-oestdanmark" }, c)).json();
  assert.equal(s.kommuner, "København, Odsherred");
  // Fortsæt og Skift betaling sender de kommuner, læseren har: det er tilladt
  assert.equal((await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "odsherred"] }, c)).status, 200);
  // Kommuner fra to regioner uden region afvises, og en ukendt region også
  const blandet = await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "aarhus"] }, c);
  assert.equal(blandet.status, 400);
  assert.match((await blandet.json()).fejl, /én region/);
  assert.equal((await post("pakke.php", { pakke: "pro", kommuner: [], region: "region-nordjylland" }, c)).status, 400);
  assert.equal(abonnent(m).kommuner, "København, Odsherred");
});

test("Plus har stadig højst 3 kommuner", async () => {
  const c = await laeser("plus@example.test");
  koer("INSERT OR REPLACE INTO indstillinger (noegle, vaerdi) VALUES ('pakker:aaben', '1')");
  assert.equal((await post("pakke.php", { pakke: "plus", kommuner: ["aarhus", "favrskov", "horsens", "koebenhavn"] }, c)).status, 400);
  assert.equal((await post("pakke.php", { pakke: "plus", kommuner: [], region: "region-midtjylland" }, c)).status, 400, "Plus kan ikke vælge en region");
});
