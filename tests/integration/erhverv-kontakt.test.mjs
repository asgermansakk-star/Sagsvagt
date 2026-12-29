// Kontakten på et udbud (mail og telefon fra TED) kan fjernes for altid i Redaktionen, som privatliv.html lover. Kører på en kopi af
// api/ med sin egen database og sit eget lille indeks. Navne, mails og numre er opdigtede.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
const ROD = join(import.meta.dirname, "..", ".."), SITE = mkdtempSync(join(tmpdir(), "sagsvagt-kontakt-"));
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`, KODE = "kontakt-kode-" + PORT; let php, cookie, noegle;
const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const post = (sti, data = {}, c = cookie) => fetch(API + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie: c || "" }, body: JSON.stringify(data) });
const fjern = async (kontakt) => { const r = await post("admin/erhverv.php", { handling: "kontakt_fjern", kontakt }); return { status: r.status, ...(await r.json()) }; };
const kontakter = async () => { const r = await post("erhverv.php", { k: noegle, handling: "rapport" }, ""); assert.equal(r.status, 200); return Object.fromEntries((await r.json()).udbud.map((u) => [u.id, u.ko ?? null])); };

const ANNA = { mail: "anna@kommune.test", tlf: "12 34 56 78" }, BO = { mail: "bo@kommune.test", tlf: "87 65 43 21" }, NR = { tlf: "11 22 33 44" };
const udbud = (id, ko) => ({ id, art: "aaben", k: ["vejle"], ordregivere: ["Vejle Kommune"], titel: `Udbud ${id}`, kategori: "", dato: "2026-12-20", frist: null, vaerdi: null, vinder: [], g: ["bygge"], d: "", url: "https://ted.europa.eu/", ...(ko && { ko }) });
// Robotten skriver indekset forfra ved hver kørsel, med kontakterne fra TED
const robot = (l) => writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify({ genereret: new Date().toISOString(), dage: 90, typer: { signaler: [] }, raekke: [], stadier: [],
  kommuner: [{ slug: "vejle", navn: "Vejle" }], signaler: [], udbud: l, udbudGrupper: [], udbudHentet: null }));

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos|erhverv-signaler\.json|udbud-kontakt\.json)$/.test(f) });
  robot([udbud("1", ANNA), udbud("2", ANNA), udbud("3", BO), udbud("4", NR), udbud("5")]);
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "Vejle", slug: "vejle" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['red@example.test'], 'tilmeldinger_til' => 'red@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'navn' => 'Sagsvagt']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; ; i++) { try { await fetch(API); break; } catch { if (i > 50) throw new Error("php -S startede ikke"); await new Promise((r) => setTimeout(r, 100)); } }
  noegle = kaldPhp(`require '_bootstrap.php'; require '_erhverv.php'; er_tabeller(db());
    db()->exec("INSERT INTO erhverv_kunder (firma, email, produkt, kommuner, status, oprettet) VALUES ('Testfirma', 'kunde@example.test', 'signaler', 'vejle', 'aktiv', '2026-12-01T00:00:00Z')");
    foreach (['red', 'laeser'] as $n) db()->prepare("INSERT INTO abonnenter (email, status, oprettet, bekraeftet, adgangskode) VALUES (?, 'aktiv', ?, ?, ?)")->execute(["$n@example.test", nu(), nu(), password_hash('${KODE}', PASSWORD_DEFAULT)]);
    echo er_noegle(db()->query('SELECT * FROM erhverv_kunder')->fetch());`).trim();
  const r = await post("login.php", { email: "red@example.test", adgangskode: KODE }); assert.equal(r.status, 200); cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("kun redaktionen kan fjerne en kontakt, og kun en rigtig mail eller et dansk nummer", async () => {
  assert.equal((await post("admin/erhverv.php", { handling: "kontakt_fjern", kontakt: ANNA.mail }, "x=1")).status, 403);
  const r = await post("login.php", { email: "laeser@example.test", adgangskode: KODE }, "x=1"), c = r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  assert.equal((await post("admin/erhverv.php", { handling: "kontakt_fjern", kontakt: ANNA.mail }, c)).status, 403, "en almindelig læser");
  for (const k of ["", "anna", "anna@", "1234567", "123456789"]) assert.equal((await fjern(k)).status, 400, k);
  assert.deepEqual(await kontakter(), { 1: ANNA, 2: ANNA, 3: BO, 4: NR, 5: null }, "intet er fjernet endnu");
});
test("fjernes en mail, går hele kontakten ud af alle hendes udbud, og kun hendes", async () => {
  const j = await fjern("  Anna@Kommune.test "); assert.equal(j.status, 200); assert.equal(j.antal, 2);
  assert.deepEqual(await kontakter(), { 1: null, 2: null, 3: BO, 4: NR, 5: null });
  assert.equal((await fjern(ANNA.mail)).status, 200, "to gange gør ikke noget");
});
test("et nummer kan fjernes med og uden +45 og mellemrum", async () => {
  assert.equal((await fjern("+45 11223344")).antal, 1);
  assert.deepEqual(await kontakter(), { 1: null, 2: null, 3: BO, 4: null, 5: null });
});
test("robotten kan ikke hente kontakten ind igen, heller ikke på et nyt udbud", async () => {
  robot([udbud("6", ANNA), udbud("7", BO)]);
  assert.deepEqual(await kontakter(), { 6: null, 7: BO });
});
test("mailen og nummeret gemmes ikke i databasen, kun et aftryk", () => {
  const db = readFileSync(join(SITE, "db.sqlite")).toString("latin1");
  assert.ok(!/anna@kommune/i.test(db)); assert.ok(!db.includes("11223344"));
});
test("privatlivspolitikken fortæller om kontakterne og appen", () => {
  const h = readFileSync(join(ROD, "privatliv.html"), "utf8");
  assert.ok(h.includes("<h2>Når du står som kontakt på et udbud</h2>")); assert.ok(h.includes("<h2>Når I bruger Erhverv-appen til iPhone</h2>"));
});
