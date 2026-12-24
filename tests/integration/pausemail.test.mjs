// Beskeden til dem, hvis kommune er lukket for en tid (api/admin/pausemail.php, Asger 24/12-2026): kun de rigtige får den, kun når
// redaktionen trykker, og ingen får den to gange. Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", ".."), SITE = mkdtempSync(join(tmpdir(), "sagsvagt-pause-"));
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`, KODE = "prøve-kode-" + PORT;
let php;
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const login = async (email) => (await post("login.php", { email, adgangskode: KODE })).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const mails = () => { try { return readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")); } catch { return []; } };
const til = () => mails().map((m) => m.match(/^To: (\S+)/)[1]).sort();
const tekst = (m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString();
const pause = (aabne) => writeFileSync(join(SITE, "api", "_aabning.json"), JSON.stringify({ aabne, siden: "2026-12-24", kommuner: Object.fromEntries(JSON.parse(readFileSync(join(ROD, "avis", "kommuner.json"), "utf8")).map((k) => [k.slug, k.navn])) }));

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); mkdirSync(join(SITE, "assets"));
  writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  writeFileSync(join(SITE, "assets", "sager.json"), JSON.stringify({ emner: {}, sager: [] }));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['red@example.test'], 'tilmeldinger_til' => 'red@example.test', 'db' => ['driver' => 'sqlite', 'fil' => '${SITE}/db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => '${SITE}/mails', 'fra' => 'post@example.test', 'fra_navn' => 'Sagsvagt', 'svar_til' => 'post@example.test'], 'hemmelighed' => '${"x".repeat(40)}'];`);
  pause(["koebenhavn"]);
  // navn, kommuner, bekræftet, afmeldt
  const folk = [["red", "København", 1, 0], ["kbh", "Københavns Kommune", 1, 0], ["odsherred", "Odsherred", 1, 0], ["to", "Lyngby, Vejle", 1, 0], ["begge", "Kbh og Frederiksberg", 1, 0], ["afmeldt", "Herning", 1, 1], ["ubekraeftet", "Viborg", 0, 0], ["ukendt", "Hele landet", 1, 0]];
  execFileSync("php", ["-r", `require 'api/_bootstrap.php'; $h = password_hash(getenv('KODE'), PASSWORD_DEFAULT); foreach (json_decode(getenv('FOLK')) as [$n, $k, $b, $a]) db()->prepare("INSERT INTO abonnenter (email, kommuner, emner, rolle, kilde, oprettet, status, adgangskode, bekraeftet, mail_afmeldt) VALUES (?, ?, '', '', 'test', ?, 'aktiv', ?, ?, ?)")->execute(["$n@example.test", $k, nu(), $h, $b ? nu() : null, $a ? nu() : null]);`], { cwd: SITE, env: { ...process.env, KODE, FOLK: JSON.stringify(folk) } });
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore", env: { ...process.env, PHP_CLI_SERVER_WORKERS: "4" } });
  for (let i = 0; i < 50; i++) { try { await fetch(API); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("kun redaktionen kan se listen og sende", async () => {
  for (const c of ["", await login("odsherred@example.test")]) for (const handling of ["forhaand", "proeve", "send"]) assert.equal((await post("admin/pausemail.php", { handling }, c)).status, 403);
  assert.deepEqual(til(), []);
});

test("alle uden for København får én mail, og et nyt tryk sender ikke igen", async () => {
  const c = await login("red@example.test"), j = await (await post("admin/pausemail.php", { handling: "forhaand" }, c)).json();
  assert.deepEqual(j.modtagere.map((m) => [m.email, m.kommuner]), [["odsherred@example.test", "Odsherred"], ["to@example.test", "Lyngby-Taarbæk, Vejle"]]);
  assert.deepEqual([j.mangler, j.delvist, j.uden], [2, 1, 1]);
  assert.deepEqual(til(), [], "forhåndsvisningen sender intet");
  const svar = await Promise.all([1, 2, 3].map(async () => (await post("admin/pausemail.php", { handling: "send" }, c)).json()));
  assert.equal(svar.reduce((n, s) => n + s.sendt, 0), 2, "tre tryk på én gang giver to mails i alt");
  await post("admin/pausemail.php", { handling: "send" }, c);
  assert.deepEqual(til(), ["odsherred@example.test", "to@example.test"]);
  const t = tekst(mails().find((m) => m.startsWith("To: to@")));
  assert.match(t, /Sagsvagt lukker i Lyngby-Taarbæk og Vejle for en tid/); assert.match(t, /Undskyld\./); assert.match(t, /Afmeld: http\S+afmeld\.php/);
});

test("ventelistemailen går ikke ud under pausen, og Plus og Pro kan ikke bestilles", async () => {
  const c = await login("red@example.test"), j = await (await post("admin/mandagsmail.php", { handling: "forhaand", uge: "2026-12-28" }, c)).json();
  const spring = Object.fromEntries(j.mails.map((m) => [m.a.email.split("@")[0], m.spring]));
  assert.equal(spring.odsherred, "kommunen er lukket for en tid"); assert.notEqual(spring.kbh, "kommunen er lukket for en tid");
  assert.equal((await (await fetch(API + "pakker.php")).json()).aaben, false);
});

test("er alle kommuner åbne, er der intet at sende", async () => {
  pause("alle");
  assert.equal((await post("admin/pausemail.php", { handling: "send" }, await login("red@example.test"))).status, 409);
});
