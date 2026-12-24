// Ind med det samme (Asger 2/12-2026): en ny konto logges ind ved tilmeldingen, men får ingen mails og ingen ny adgangskode,
// før e-mailen er bekræftet, og slettes, hvis fristen går. Kører på en kopi af api/ med sin egen SQLite-database. Kræver php.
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
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-inde-"));
let php;

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const sql = (s) => JSON.parse(kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); echo json_encode($p->query(${JSON.stringify(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const KODE = "prøve-kode-" + PORT;
// Hver adresse skrives op i sin egen "browser", og linket i mailen bruges i den samme (ellers skal man vælge adgangskoden igen, api/bekraeft.php)
const browser = {};
const tilmeld = async (email, mere) => {
  const r = await post("tilmeld.php", { email, fornavn: "Test", efternavn: "Testesen", kommuner: "København", adgangskode: KODE, ...mere });
  browser[email] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return r;
};
// Mailen til adressen (ikke den, redaktionen får om den): teksten og linket
const mail = (email) => readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((m) => m.startsWith(`To: ${email}\r\n`))
  .map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString()).at(-1);
const link = (email) => mail(email).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
const bekraeft = (email) => fetch(link(email), { method: "POST", redirect: "manual", headers: { cookie: browser[email] ?? "" } });
const kan = (hvad, email) => sql(`SELECT COUNT(*) n FROM abonnenter WHERE email = '${email}' AND ${hvad}`)[0].n;
const regel = (fil, navn) => readFileSync(join(ROD, "api", fil), "utf8").match(new RegExp(`const ${navn} = "([^"]+)"`))[1];
const MANDAG = regel("_mandagsmail.php", "MM_KAN"), ANDRE = regel("_bootstrap.php", "ANDRE_KAN");

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const mig = async (c) => { const r = await fetch(API + "mig.php", { headers: { cookie: c } }); return r.ok ? r.json() : r.status; };
const alleMails = (email) => readdirSync(join(SITE, "mails")).filter((f) => readFileSync(join(SITE, "mails", f), "utf8").startsWith(`To: ${email}\r\n`)).length;
const php_ = (kode) => kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; ${kode}`);

test("en ny konto er logget ind med det samme, men ubekræftet, og får ingen mandagsmail", async () => {
  const m = "ny@example.test";
  const r = await tilmeld(m, { samtykke: true });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.inde, true); assert.ok(j.senest);
  const c = cookie(r);
  const jeg = await mig(c);
  assert.equal(jeg.email, m); assert.equal(jeg.bekraeftet, false); assert.equal(jeg.bekraeft_senest, j.senest);
  const dage = (new Date(j.senest) - Date.now()) / 864e5;
  assert.ok(dage > 6.9 && dage < 7.1, "fristen er 7 dage");
  assert.equal(kan(MANDAG, m) + kan(ANDRE, m), 0, "ingen mails før bekræftelsen");
  assert.match(mail(m), /allerede logget ind på avisen/);
  assert.match(mail(m), /Ellers sletter vi din konto/);
});

test("knappen sender bekræftelsen igen, højst tre gange i timen, og kun til den, der er logget ind", async () => {
  const m = "igen@example.test";
  const c = cookie(await tilmeld(m));
  assert.equal((await post("send-bekraeftelse.php")).status, 401);
  const foer = alleMails(m);
  for (let i = 0; i < 3; i++) {
    if (i === 2) await new Promise((ok) => setTimeout(ok, 1100)); // mailfilerne sorteres efter sekund, så den sidste skal være nyest
    assert.equal((await post("send-bekraeftelse.php", {}, c)).status, 200);
  }
  assert.equal(alleMails(m), foer + 3);
  assert.equal((await post("send-bekraeftelse.php", {}, c)).status, 429);
  // Den nyeste mail har et link, der virker; det gamle er brugt op
  const b = await bekraeft(m);
  assert.equal(b.status, 303);
  assert.equal(b.headers.get("location"), "../min/");
  const jeg = await mig(cookie(b)); // log_ind skifter sessionens id, som browseren gemmer
  assert.equal(jeg.bekraeftet, true); assert.equal(jeg.bekraeft_senest, null);
  assert.equal(kan(MANDAG, m), 1);
});

test("en ubekræftet konto kan ikke få ny adgangskode eller bestille; glemt adgangskode sender bekræftelsen", async () => {
  const m = "ingen-kode@example.test";
  const c = cookie(await tilmeld(m));
  const foer = alleMails(m);
  assert.equal((await post("glemt.php", { email: m })).status, 200);
  assert.equal(alleMails(m), foer + 1);
  assert.doesNotMatch(mail(m), /adgang\.html\?token=/, "intet link til ny adgangskode");
  assert.match(mail(m), /bekraeft\.php\?t=/);
  assert.equal(sql(`SELECT COUNT(*) n FROM tokens t JOIN abonnenter a ON a.id = t.abonnent_id WHERE a.email = '${m}' AND t.type = 'nulstil'`)[0].n, 0);
  const b = await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  assert.equal(b.status, 403);
  assert.match((await b.json()).fejl, /Bekræft din e-mail/);
});

test("skriver nogen sig op med en adresse, der findes, bliver de ikke logget ind", async () => {
  const m = "ny@example.test";
  const r = await post("tilmeld.php", { email: m, fornavn: "Fremmed", efternavn: "X", kommuner: "København", adgangskode: "en-helt-anden-kode-1" });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.inde, true, "samme svar som for en ny adresse, så svaret ikke afslører, at adressen findes");
  assert.deepEqual(Object.keys(j), ["ok", "bekraeft", "inde", "senest"]);
  assert.equal(await mig(cookie(r)), 401);
  assert.equal((await post("login.php", { email: m, adgangskode: "en-helt-anden-kode-1" })).status, 401, "den nye kode virker ikke");
});

test("sletningen fjerner ubekræftede konti efter fristen, men ikke bekræftede eller dem med frist tilbage", async () => {
  const gammel = "for-sent@example.test", frisk = "frisk@example.test";
  await tilmeld(gammel); await tilmeld(frisk);
  kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); $p->exec("UPDATE abonnenter SET bekraeft_senest = '2026-01-01T00:00:00Z' WHERE email IN ('${gammel}', 'igen@example.test')"); $p->exec("DELETE FROM indstillinger WHERE noegle = 'drift:sletning'");`);
  php_(`require '_sletning.php'; echo slet_maaske_koer();`);
  const findes = (e) => sql(`SELECT COUNT(*) n FROM abonnenter WHERE email = '${e}'`)[0].n;
  assert.equal(findes(gammel), 0, "fristen er gået");
  assert.equal(findes(frisk), 1, "fristen er ikke gået");
  assert.equal(findes("igen@example.test"), 1, "bekræftet: slettes aldrig af fristen");
  assert.equal(sql(`SELECT COUNT(*) n FROM tokens t LEFT JOIN abonnenter a ON a.id = t.abonnent_id WHERE a.id IS NULL`)[0].n, 0, "ingen links tilbage");
});

test("privatliv.html nævner den samme frist som serveren", () => {
  const dage = readFileSync(join(ROD, "api", "_bootstrap.php"), "utf8").match(/const BEKRAEFT_FRIST_DAGE = (\d+);/)[1];
  assert.match(readFileSync(join(ROD, "privatliv.html"), "utf8"), new RegExp(`inden for ${dage} dage, sletter vi automatisk din konto`));
});
