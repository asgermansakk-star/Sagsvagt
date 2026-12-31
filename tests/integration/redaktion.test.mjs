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

// Forsiden: de kommende udgaver (api/admin/udgaver.php og api/byttet.php)
const kl = (timer) => new Date(Date.now() + timer * 36e5).toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }).replace(" ", "T").slice(0, 13) + ":00";
const [FOER, NU, SENERE, SIDST] = [kl(-400), kl(-2), kl(5), kl(30)], offentlig = async () => (await fetch(API + "byttet.php")).json();
const forsiden = async (d) => { const r = await post("admin/udgaver.php", d); return { kode: r.status, ...(await r.json()) }; };
test("kommende forsider: kun redaktionen kan bytte, og alle kan se byttet", async () => {
  mkdirSync(join(SITE, "assets")); writeFileSync(join(SITE, "assets", "udgaver.json"), JSON.stringify({ udgaver: [FOER, NU, SENERE, SIDST].map((fra, i) => ({ fra, navn: "U", top: `sag-${i}`, ny: `sag-${i + 10}` })) }));
  writeFileSync(join(SITE, "assets", "avis.json"), JSON.stringify({ sager: [...Array(20)].map((_, i) => ({ i: `sag-${i}`, s: i === 19 ? "kommer" : "besluttet", ...(i < 10 ? { b: "b.jpg" } : {}) })) }));
  writeFileSync(join(SITE, "api", "_udgavevalg.json"), '["sag-5"]');
  assert.deepEqual(await offentlig(), {}); assert.equal((await post("admin/udgaver.php", {}, "x=1")).status, 403); assert.equal((await fetch(API + "byttet.php", { method: "POST" })).status, 405);
  const a = await forsiden({}); assert.deepEqual([a.kode, a.byt, a.valg], [200, {}, ["sag-5"]]);
  const b = await forsiden({ handling: "gem", version: a.version, byt: { [SENERE]: { top: "sag-5", foer: { top: "sag-2", x: "y" }, andet: 1 }, [NU]: { top: "sag-6" }, "1999-01-01T08:00": { top: "sag-7" } } });
  assert.deepEqual(b.byt, { [SENERE]: { top: "sag-5", foer: { top: "sag-2" } } }, "den begyndte udgave og ukendte tider er ikke med"); assert.deepEqual(await offentlig(), { [SENERE]: { top: "sag-5" } });
  assert.equal((await forsiden({ handling: "gem", version: a.version, byt: {} })).kode, 409, "ændret et andet sted"); assert.deepEqual(await offentlig(), { [SENERE]: { top: "sag-5" } });
  for (const [byt, hvorfor] of [[{ [SIDST]: { top: "sag-12" } }, "intet billede"], [{ [SIDST]: { ny: "sag-19" } }, "ikke afgjort"], [{ [SIDST]: { ny: "findes-ikke" } }, "ukendt"], [{ [SIDST]: { top: "sag-5", ny: "sag-5" } }, "to steder"], [{ [SIDST]: { top: ["sag-5"] } }, "ikke tekst"], ["x", "ikke et sæt"]])
    assert.equal((await forsiden({ handling: "gem", version: b.version, byt })).kode, 400, hvorfor);
  assert.deepEqual((await forsiden({ handling: "gem", version: b.version, byt: {} })).byt, {}, "alt er sat tilbage"); assert.deepEqual(await offentlig(), {});
});
test("et bytte i en udgave, der er begyndt, bliver stående, til robotten har bygget det ind", async () => {
  writeFileSync(join(SITE, "api", "_byttet.json"), JSON.stringify({ [FOER]: { top: "sag-7" }, [NU]: { top: "sag-8" } }));
  const a = await forsiden({}), b = await forsiden({ handling: "gem", version: a.version, byt: { [SENERE]: { ny: "sag-15" } } }); assert.deepEqual(b.byt, { [NU]: { top: "sag-8" }, [SENERE]: { ny: "sag-15" } }, "det gamle på over 14 dage er ryddet");
});
