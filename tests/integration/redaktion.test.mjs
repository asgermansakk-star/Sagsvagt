// Redaktionens "I dag" (api/admin/overblik.php): kun for redaktionen, tallene passer, og ingen læseres adresser kommer med
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
const ROD = join(import.meta.dirname, "..", ".."), SITE = mkdtempSync(join(tmpdir(), "sagsvagt-redaktion-"));
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`, KODE = "redaktion-kode-" + PORT; let php, cookie;
const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const koer = (s) => kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION); $p->exec(${JSON.stringify(s).replace(/\$/g, "\\$")});`);
const post = (sti, data = {}, c = cookie) => fetch(API + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie: c || "" }, body: JSON.stringify(data) });
const siden = (dage) => new Date(Date.now() - dage * 864e5).toISOString().replace(/\.\d+Z$/, "Z");
const laeser = (email, status, dage, kilde = "", fejl = false) => koer(`INSERT INTO abonnenter (email, status, oprettet, kilde, bekraeftet, mail_fejl) VALUES ('${email}', '${status}', '${siden(dage)}', '${kilde}', '${siden(dage)}', ${fejl ? `'${siden(0)}'` : "NULL"})`);
before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['Red@example.test'], 'tilmeldinger_til' => 'red@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Sagsvagt', 'svar_til' => 'post@example.test'], 'hemmelighed' => '${"x".repeat(40)}'];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; ; i++) { try { await fetch(API); break; } catch { if (i > 50) throw new Error("php -S startede ikke"); await new Promise((r) => setTimeout(r, 100)); } }
  await post("login.php", { email: "x@example.test", adgangskode: "x" }); // laver tabellerne
  const hash = kaldPhp(`echo password_hash('${KODE}', PASSWORD_DEFAULT);`);
  for (const [e, s] of [["red@example.test", "aktiv"], ["laeser@example.test", "aktiv"]]) koer(`INSERT INTO abonnenter (email, status, oprettet, bekraeftet, adgangskode) VALUES ('${e}', '${s}', '${siden(1)}', '${siden(1)}', '${hash}')`);
  const r = await post("login.php", { email: "red@example.test", adgangskode: KODE }); assert.equal(r.status, 200); cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("kun redaktionen kan se overblikket", async () => {
  assert.equal((await post("admin/overblik.php", {}, "x=1")).status, 403);
  const r = await post("login.php", { email: "laeser@example.test", adgangskode: KODE }, "x=1"), c = r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  assert.equal((await post("admin/overblik.php", {}, c)).status, 403, "en almindelig læser");
  assert.equal((await fetch(API + "admin/overblik.php", { headers: { cookie } })).status, 405, "kun POST");
});
test("tallene tæller læserne og ikke redaktionen, de afmeldte eller medlemmerne", async () => {
  laeser("ny@example.test", "tilmeldt", 0, "www.google.com"); laeser("retur@example.test", "aktiv", 3, "stregen1", true);
  laeser("gammel@example.test", "aktiv", 40, "www.google.com"); laeser("vaek@example.test", "afmeldt", 2, "stregen1"); laeser("medlem@example.test", "medlem", 1);
  const svar = await (await post("admin/overblik.php")).text(), j = JSON.parse(svar), l = j.laesere;
  assert.deepEqual([l.ialt, l.konto, l.uden, l.retur], [4, 3, 1, 1]);
  assert.equal(l.pr_dag.length, 14); assert.equal(l.uge, 4, "ny, retur, vaek og laeser"); assert.equal(l.i_dag, 1);
  assert.deepEqual(Object.fromEntries(l.kilder.map((k) => [k.navn, k.n])), { stregen1: 2, google: 1, direkte: 1 });
  assert.deepEqual(j.besoeg, { i_dag: 0, uge: 0 }, "besøgstabellen findes ikke endnu");
  assert.equal(j.mig, "red@example.test"); assert.ok(!/(ny|retur|gammel|vaek|laeser)@example/.test(svar), "ingen læseres adresser");
});
test("en ny besked er ny, til den er læst", async () => {
  koer(`INSERT INTO feedback (tekst, oprettet) VALUES ('Hej', '${siden(0.01)}')`);
  assert.deepEqual((await (await post("admin/overblik.php")).json()).feedback, { ialt: 1, nye: 1 });
  assert.deepEqual((await (await post("admin/overblik.php", { handling: "set" })).json()).feedback, { ialt: 1, nye: 0 });
  assert.deepEqual((await (await post("admin/overblik.php")).json()).feedback, { ialt: 1, nye: 0 });
});
test("mandagsmailens tilstand følger med, når den stoppes", async () => {
  const m = (await (await post("admin/overblik.php")).json()).mail;
  assert.equal(new Date(m.uge + "T12:00:00Z").getUTCDay(), 1, "en mandag"); assert.equal(m.stoppet, null); assert.equal(m.lagt_klar, false);
  assert.equal((await post("admin/mandagsmail.php", { handling: "fortryd", uge: m.uge })).status, 200);
  const e = (await (await post("admin/overblik.php")).json()).mail; assert.ok(e.stoppet); assert.equal(e.lagt_klar, false); assert.equal(e.i_koe, 0);
});
