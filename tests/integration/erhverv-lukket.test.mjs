// Er Erhverv lukket for nye kunder (avis/erhverv-aaben.json), afviser serveren prøver, bookinger og bekræftelser, uanset hvad siden
// viser. Kundernes login og rapport virker stadig. Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", ".."), SITE = mkdtempSync(join(tmpdir(), "sagsvagt-erhverv-lukket-"));
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); }), URL_ = `http://127.0.0.1:${PORT}/`;
let php;
const kaldPhp = (kode) => execFileSync("php", ["-r", `require '_bootstrap.php'; require '_erhverv.php'; er_tabeller(db()); ${kode}`], { cwd: join(SITE, "api") }).toString().trim();
const post = (sti, data) => fetch(URL_ + "api/" + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });
const mails = () => (existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).length : 0);
const kontakt = (j) => (j === null ? rmSync(join(SITE, "api", "_erhverv-aaben.json"), { force: true }) : writeFileSync(join(SITE, "api", "_erhverv-aaben.json"), JSON.stringify(j)));
const antal = (tabel) => +kaldPhp(`echo db()->query('SELECT COUNT(*) FROM ${tabel}')->fetchColumn();`);
// Samme felter som robottens indeks (avis/signaler.mjs)
const INDEKS = { genereret: new Date().toISOString(), dage: 90, typer: { signaler: [{ id: "anlaeg", navn: "Anlæg og byggeri" }] }, raekke: ["ide", "vedtaget"], stadier: [{ id: "ide", navn: "ide" }, { id: "vedtaget", navn: "vedtaget" }],
  kommuner: [{ slug: "vejle", navn: "Vejle" }], signaler: [], udbud: [], udbudGrupper: {}, udbudHentet: null };
const PROEVE = { firma: "Nyt Firma", navn: "Ny", email: "ny@example.test", kommuner: ["vejle"], produkt: "signaler", samtykke: true }, BOOK = { firma: "Nyt Firma", navn: "Ny", email: "ny@example.test", besked: "Hej" };

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos|erhverv-signaler\.json|erhverv-aaben\.json)$/.test(f) });
  writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify(INDEKS));
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "Vejle", slug: "vejle" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => '${URL_}', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'a@example.test', 'fra_navn' => 'Test'], 'hemmelighed' => 'test-hemmelighed-til-proeverne-0123456789'];`);
  // display_errors=0 som på webhotellet og GitHub: ellers svarer PHP 200 med fejlteksten i
  php = spawn("php", ["-d", "display_errors=0", "-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(URL_ + "api/"); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("lukket: prøver og bookinger afvises, og intet gemmes eller sendes. Uden filen er der også lukket", async () => {
  for (const j of [{ aaben: false }, null]) {
    kontakt(j);
    for (const [sti, data] of [["erhverv-proeve.php", PROEVE], ["erhverv-book.php", BOOK]]) { const r = await post(sti, data); assert.equal(r.status, 403, sti); assert.match(JSON.stringify(await r.json()), /lukket for nu/); }
  }
  assert.equal(antal("erhverv_kunder"), 0); assert.equal(antal("erhverv_henvendelser"), 0); assert.equal(mails(), 0);
});
test("lukket: et gammelt bekræftelseslink starter ikke en prøve, men en kunde kan stadig åbne sin rapport", async () => {
  kontakt({ aaben: false });
  const link = kaldPhp(`db()->exec("INSERT INTO erhverv_kunder (firma, email, produkt, kommuner, status, oprettet) VALUES ('Venter', 'v@example.test', 'signaler', 'vejle', 'venter', '2026-12-20')"); $k = db()->query("SELECT * FROM erhverv_kunder WHERE firma = 'Venter'")->fetch(); echo "id={$k['id']}&t=" . signatur("erhverv-bekraeft:{$k['id']}:{$k['version']}");`);
  const r = await fetch(`${URL_}api/erhverv-bekraeft.php?${link}`, { method: "POST" }); assert.equal(r.status, 403);
  assert.equal(kaldPhp(`echo db()->query("SELECT status FROM erhverv_kunder WHERE firma = 'Venter'")->fetchColumn();`), "venter");
  const noegle = kaldPhp(`db()->exec("INSERT INTO erhverv_kunder (firma, email, produkt, kommuner, status, oprettet) VALUES ('Kunde', 'k@example.test', 'signaler', 'vejle', 'aktiv', '2026-12-01')"); echo er_noegle(db()->query("SELECT * FROM erhverv_kunder WHERE firma = 'Kunde'")->fetch());`);
  const rapport = await post("erhverv.php", { handling: "rapport", k: noegle }); assert.equal(rapport.status, 200); assert.equal((await rapport.json()).kunde.firma, "Kunde");
});
test("åben igen: prøver og bookinger tages imod som før", async () => {
  kontakt({ aaben: true }); const foer = mails();
  for (const [sti, data] of [["erhverv-proeve.php", PROEVE], ["erhverv-book.php", BOOK]]) assert.equal((await post(sti, data)).status, 200, sti);
  assert.equal(antal("erhverv_henvendelser"), 1); assert.equal(kaldPhp(`echo db()->query("SELECT status FROM erhverv_kunder WHERE firma = 'Nyt Firma'")->fetchColumn();`), "venter"); assert.equal(mails() - foer, 2);
});
