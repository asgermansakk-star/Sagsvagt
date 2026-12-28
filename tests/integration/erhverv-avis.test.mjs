// Linjen om Sagsvagt Erhverv i mandagsmailen (loop #6, Asger 28/12-2026): læsere med rollen "erhverv" i spørgeskemaet får
// én gang en kort linje med deres første kommune udfyldt i prøven, og kun når Erhverv tager nye kunder
// (api/_erhverv-aaben.json). Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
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
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-erhverv-avis-"));
let php;

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const PDO = "$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite');";
const koer = (s) => kaldPhp(`${PDO} $p->exec(${JSON.stringify(s)});`);
const post = (sti, data = {}) => fetch(URL_ + "api/" + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });
const kontakt = (aaben) => writeFileSync(join(SITE, "api", "_erhverv-aaben.json"), JSON.stringify({ aaben }));
const dage = (n) => new Date(Date.now() - n * 86400000).toISOString().replace(/\.\d+Z$/, "Z");
// Ugens mails: e-mail → [linket i HTML, linjen i teksten]
const ugensMails = () => JSON.parse(kaldPhp(`require '_bootstrap.php'; require '_mandagsmail.php'; mm_tabeller(db()); $u = []; foreach (mm_ugens_mails(db(), '2026-11-30') as $m) $u[$m['a']['email']] = [preg_match('/erhverv\\.html\\?kommune=([a-z0-9-]+)#proeve/', $m['mail']['html'], $x) ? $x[1] : null, str_contains($m['mail']['tekst'], 'Prøv Sagsvagt Erhverv gratis i 30 dage')]; echo json_encode($u);`));
let ugeNr = 0;
const sendMandag = (email) => kaldPhp(`require '_bootstrap.php'; require '_mandagsmail.php'; mm_tabeller(db()); foreach (mm_ugens_mails(db(), '2026-11-30') as $m) if ($m['a']['email'] === ${JSON.stringify(email)}) echo mm_send_en(db(), (int)$m['a']['id'], $m['a']['email'], 'test-${++ugeNr}', $m['mail']['emne'], $m['mail']['html'], $m['mail']['tekst']);`);
// En læser i København, der har svaret $rolle i spørgeskemaet (null: har ikke svaret)
const laeser = (email, rolle) => {
  koer(`INSERT INTO abonnenter (email, kommuner, status, oprettet, bekraeftet, samtykke) VALUES ('${email}', 'København', 'tilmeldt', '${dage(60)}', '${dage(60)}', 'ja')`);
  if (rolle) koer(`INSERT INTO spoergeskema_svar (abonnent_id, runde, svar, oprettet, opdateret) VALUES ((SELECT id FROM abonnenter WHERE email = '${email}'), '2026-11', '${JSON.stringify({ rolle })}', '${dage(5)}', '${dage(5)}')`);
};

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos|erhverv-aaben\.json)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  mkdirSync(join(SITE, "assets")); cpSync(join(ROD, "assets", "sager.json"), join(SITE, "assets", "sager.json"));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => '${URL_}', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(URL_ + "api/"); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  await post("login.php", { email: "x@example.test", adgangskode: "x" }); // opretter tabellerne
  kaldPhp(`require '_bootstrap.php'; require '_spoergeskema.php'; spoerg_tabeller(db());`);
  laeser("erhverv@example.test", "erhverv");
  laeser("borger@example.test", "borger");
  laeser("intet-svar@example.test", null);
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("Erhverv lukket: ingen får linjen, heller ikke læsere med rollen erhverv", () => {
  kontakt(false);
  for (const [, l] of Object.entries(ugensMails())) assert.deepEqual(l, [null, false]);
});

test("Erhverv åben: kun rollen erhverv får linjen, med kommunen i prøven i både HTML og tekst", () => {
  kontakt(true);
  const u = ugensMails();
  assert.deepEqual(u["erhverv@example.test"], ["koebenhavn", true]);
  assert.deepEqual(u["borger@example.test"], [null, false]);
  assert.deepEqual(u["intet-svar@example.test"], [null, false]);
});

test("linjen kommer kun én gang: når mailen er sendt, er den væk næste gang", () => {
  kontakt(true);
  assert.equal(sendMandag("erhverv@example.test"), "sendt");
  assert.deepEqual(ugensMails()["erhverv@example.test"], [null, false]);
});
