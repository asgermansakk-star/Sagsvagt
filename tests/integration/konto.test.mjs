// Konti og redaktionen (sikkerhedsgennemgangen 9/12-2026): admin kræver en bekræftet konto, en tilmelding med en
// redaktionsadresse giver ingen konto, og en adgangskode fra tilmeldingen overlever kun bekræftelsen i den browser, der
// skrev sig op. Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-konto-"));
let php;

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
// SQL som PHP-tekst i dobbelte anførselstegn: $ (fx i en bcrypt-hash) må ikke læses som en variabel
const streng = (s) => JSON.stringify(s).replace(/\$/g, "\\$");
const koer = (s) => kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); $p->exec(${streng(s)});`);
const sql = (s) => JSON.parse(kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); echo json_encode($p->query(${streng(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const mig = async (c) => { const r = await fetch(API + "mig.php", { headers: { cookie: c } }); return r.ok ? r.json() : r.status; };
const hash = (kode) => kaldPhp(`echo password_hash(${JSON.stringify(kode)}, PASSWORD_DEFAULT);`);
// Mails til en adresse (ikke dem, redaktionen får om den), ældste først: teksten i HTML-delen
const mails = (email) => (existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).sort() : []).map((f) => readFileSync(join(SITE, "mails", f), "utf8"))
  .filter((m) => m.startsWith(`To: ${email}\r\n`)).map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString());
const KODE = "konto-kode-" + PORT;
const tilmeld = (email, mere = {}) => post("tilmeld.php", { email, fornavn: "Test", efternavn: "Testesen", kommuner: "København", adgangskode: KODE, samtykke: true, ...mere });

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test', 'B@Example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

// ---------- Redaktionen (H1) ----------
test("en tilmelding med en redaktionsadresse giver hverken konto, login eller admin", async () => {
  for (const email of ["a@example.test", "b@example.test"]) {
    const r = await tilmeld(email);
    assert.equal(r.status, 200);
    const c = cookie(r);
    assert.equal(await mig(c), 401, `${email}: ikke logget ind`);
    assert.equal((await post("admin/abonnenter.php", {}, c)).status, 403);
    const [a] = sql(`SELECT status, adgangskode, bekraeftet FROM abonnenter WHERE email = '${email}'`);
    assert.notEqual(a.status, "aktiv"); assert.equal(a.adgangskode, null); assert.equal(a.bekraeftet, null);
    assert.equal((await post("login.php", { email, adgangskode: KODE })).status, 401);
  }
  // En redaktionsadresse, der findes, ændres ikke af en ny tilmelding (her: bekræftet, men afmeldt mandagsmailen)
  koer("UPDATE abonnenter SET bekraeftet = '2026-01-01T00:00:00Z', mail_afmeldt = '2026-02-01T00:00:00Z', kommuner = 'Odense' WHERE email = 'b@example.test'");
  assert.equal((await tilmeld("b@example.test")).status, 200);
  assert.deepEqual(sql("SELECT bekraeftet, kommuner FROM abonnenter WHERE email = 'b@example.test'")[0], { bekraeftet: "2026-01-01T00:00:00Z", kommuner: "Odense" });
});

test("admin kræver en bekræftet konto med adgangskode, ikke kun den rigtige e-mail", async () => {
  // Som hvis en fremmed var nået at oprette en aktiv, ubekræftet konto på redaktionens adresse før rettelsen
  koer(`UPDATE abonnenter SET status = 'aktiv', adgangskode = '${hash(KODE)}', bekraeftet = NULL, bekraeft_senest = '2099-01-01T00:00:00Z' WHERE email = 'a@example.test'`);
  const l = await post("login.php", { email: "a@example.test", adgangskode: KODE });
  assert.equal(l.status, 200);
  const c = cookie(l);
  assert.equal((await mig(c)).admin, false);
  for (const sti of ["admin/abonnenter.php", "admin/status.php", "admin/saelg.php"]) assert.equal((await post(sti, { handling: "start" }, c)).status, 403, sti);
  // Første gang-siden er stadig åben og sender invitationen til redaktionens egen indbakke, ikke til den, der loggede ind
  assert.equal((await post("admin/start.php")).status, 200);
  const token = mails("a@example.test").map((m) => m.match(/adgang\.html\?token=([a-f0-9]{64})/)?.[1]).filter(Boolean).at(-1);
  assert.ok(token);
  const sat = await post("adgang.php", { token, handling: "saet", adgangskode: "redaktionens-egen-" + PORT });
  assert.equal(sat.status, 200);
  assert.equal(await mig(c), 401, "den gamle session er logget ud");
  const ny = cookie(sat);
  assert.equal((await mig(ny)).admin, true);
  assert.equal((await post("admin/abonnenter.php", {}, ny)).status, 200);
  // Nu er der en bekræftet redaktør, så første gang-siden er lukket for andre
  assert.equal((await post("admin/start.php")).status, 403);
});

// ---------- Overtagelse før bekræftelsen (M2) ----------
const link = (email) => mails(email).filter((x) => /bekraeft\.php\?t=/.test(x)).at(-1).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
const bekraeft = (email, c = "") => fetch(link(email), { method: "POST", redirect: "manual", headers: { cookie: c } });
const raekke = (email) => sql(`SELECT status, adgangskode, bekraeftet, bekraeft_senest FROM abonnenter WHERE email = '${email}'`)[0];

test("en fremmed skriver offeret op med sin egen adgangskode: når offeret bekræfter, virker den fremmedes kode og session ikke", async () => {
  const offer = "offer@example.test", ond = "den-fremmedes-kode-" + PORT;
  const t = await tilmeld(offer, { adgangskode: ond });
  const fremmed = cookie(t);
  assert.equal((await mig(fremmed)).email, offer, "den fremmede er logget ind på den ubekræftede konto");
  // Offeret bruger linket i sin egen browser (uden den fremmedes cookie)
  const b = await bekraeft(offer);
  assert.equal(b.status, 303);
  const token = b.headers.get("location").match(/^\.\.\/min\/adgang\.html\?token=([a-f0-9]{64})$/)?.[1];
  assert.ok(token, "offeret sendes til siden, hvor man vælger sin egen adgangskode");
  assert.equal(await mig(cookie(b)), 401, "ikke logget ind, før koden er valgt");
  const r = raekke(offer);
  assert.equal(r.adgangskode, null); assert.equal(r.status, "tilmeldt"); assert.ok(r.bekraeftet); assert.equal(r.bekraeft_senest, null);
  assert.equal(await mig(fremmed), 401, "den fremmedes session er logget ud");
  assert.equal((await post("login.php", { email: offer, adgangskode: ond })).status, 401, "den fremmedes kode virker ikke");
  // Offeret vælger sin kode og er logget ind
  assert.equal((await (await post("adgang.php", { token, handling: "tjek" })).json()).type, "opret");
  const sat = await post("adgang.php", { token, handling: "saet", adgangskode: "offerets-egen-" + PORT });
  assert.equal(sat.status, 200);
  const jeg = await mig(cookie(sat));
  assert.equal(jeg.email, offer); assert.equal(jeg.bekraeftet, true);
  assert.equal((await post("login.php", { email: offer, adgangskode: ond })).status, 401);
  assert.equal((await post("login.php", { email: offer, adgangskode: "offerets-egen-" + PORT })).status, 200);
  assert.equal((await post("adgang.php", { token, handling: "saet", adgangskode: "en-tredje-kode-" + PORT })).status, 410, "linket virker kun én gang");
});

test("bekræfter man i den browser, man skrev sig op i, beholdes koden, og man logges ind som før", async () => {
  const m = "samme@example.test";
  const c = cookie(await tilmeld(m));
  const b = await bekraeft(m, c);
  assert.equal(b.status, 303); assert.equal(b.headers.get("location"), "../min/");
  assert.equal((await mig(cookie(b))).bekraeftet, true);
  assert.equal(raekke(m).status, "aktiv");
  assert.equal((await post("login.php", { email: m, adgangskode: KODE })).status, 200);
});

test("en anden browser er logget ind på en anden konto: koden slettes alligevel", async () => {
  const m = "anden@example.test";
  await tilmeld(m);
  const andenKonto = cookie(await post("login.php", { email: "samme@example.test", adgangskode: KODE }));
  const b = await bekraeft(m, andenKonto);
  assert.match(b.headers.get("location"), /adgang\.html\?token=/);
  assert.equal(raekke(m).adgangskode, null);
  assert.equal((await mig(andenKonto)).email, "samme@example.test", "den anden konto er stadig logget ind");
});

test("et link, der er over et døgn gammelt, bekræfter og sletter koden, men logger ikke ind; Glemt adgangskode virker bagefter", async () => {
  const m = "sent@example.test";
  await tilmeld(m);
  const nyt = link(m);
  // Som om linket blev sendt for to døgn siden (det virker i 14 dage)
  koer(`UPDATE tokens SET udloeber = '${new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 19)}Z' WHERE type = 'bekraeft' AND brugt IS NULL AND abonnent_id = (SELECT id FROM abonnenter WHERE email = '${m}')`);
  const b = await fetch(nyt, { method: "POST", redirect: "manual" });
  assert.equal(b.status, 200);
  const side = await b.text();
  assert.match(side, /Vælg en adgangskode, før du logger ind på Min avis\./);
  assert.match(side, /href="\.\.\/min\/adgang\.html"/);
  assert.equal(raekke(m).adgangskode, null); assert.ok(raekke(m).bekraeftet);
  assert.equal((await post("glemt.php", { email: m })).status, 200);
  assert.ok(mails(m).some((x) => /Vælg din adgangskode/.test(x) && /adgang\.html\?token=[a-f0-9]{64}/.test(x)), "link til at vælge adgangskode");
});
