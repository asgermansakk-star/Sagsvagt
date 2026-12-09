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
    assert.deepEqual(Object.keys(await r.json()), ["ok", "bekraeft", "inde", "senest"], "samme svar som for en ny adresse");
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

// ---------- Brugeren sletter selv sin konto (M4) ----------
// Alle tabeller, hvor kontoens id kan stå, laves med serverens egne funktioner, og der lægges en række i hver
const tabeller = () => kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_mandagsmail.php'; require '_push.php'; require '_spoergeskema.php'; require '_betaling.php';
  mm_tabeller(db()); push_db(); spoerg_tabeller(db()); betal_tabeller(db());`);
// Antal rækker pr. tabel med kontoens id (én forespørgsel)
const spor = (id) => sql(["abonnenter", "tokens", "samtykker", "mandagsmail_koe", "mandagsmail_sendt", "push_abonnementer", "spoergeskema_sendt", "spoergeskema_svar", "feedback", "betal_aftaler", "betal_traek"]
  .map((t) => `SELECT '${t}' t, COUNT(*) n FROM ${t} WHERE ${t === "abonnenter" ? "id" : "abonnent_id"} = ${id}`).join(" UNION ALL ")).reduce((o, r) => ({ ...o, [r.t]: +r.n }), {});
const ingen = (s) => Object.fromEntries(Object.keys(s).map((t) => [t, 0]));
async function kontoMedSpor(email) {
  const c = cookie(await tilmeld(email));
  const b = await bekraeft(email, c);
  assert.equal(b.status, 303);
  const id = sql(`SELECT id FROM abonnenter WHERE email = '${email}'`)[0].id;
  tabeller();
  koer(`INSERT INTO mandagsmail_koe (abonnent_id, uge, emne, html, tekst, send_efter) VALUES (${id}, '2026-W50', 'Hej Test', '<p>Hej Test</p>', 'Hej Test', '2026-12-14T06:00:00Z')`);
  koer(`INSERT INTO mandagsmail_sendt (abonnent_id, uge, sendt) VALUES (${id}, '2026-W49', '2026-12-07T06:00:00Z')`);
  koer(`INSERT INTO push_abonnementer (abonnent_id, endpoint_hash, endpoint, p256dh, auth, oprettet) VALUES (${id}, '${String(id).padStart(64, "0")}', 'https://fcm.googleapis.com/x', 'p', 'a', '2026-12-01T00:00:00Z')`);
  koer(`INSERT INTO spoergeskema_sendt (abonnent_id, runde, tid) VALUES (${id}, 'r1', '2026-12-01T00:00:00Z')`);
  koer(`INSERT INTO spoergeskema_svar (abonnent_id, runde, svar, oprettet, opdateret) VALUES (${id}, 'r1', '{}', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`);
  koer(`INSERT INTO feedback (abonnent_id, email, tekst, oprettet) VALUES (${id}, '${email}', 'God avis', '2026-12-01T00:00:00Z')`);
  koer(`INSERT INTO betal_traek (aftale_id, abonnent_id, beloeb, periode_fra, oprettet) VALUES (0, ${id}, 4900, '2026-12-01', '2026-12-01T00:00:00Z')`);
  return { id, c: cookie(b) };
}

test("sletter man selv sin konto, er der intet tilbage om en i nogen tabel, heller ikke mandagsmailens kø og log", async () => {
  const { id, c } = await kontoMedSpor("slet-selv@example.test");
  const foer = spor(id);
  for (const t of Object.keys(foer)) if (t !== "betal_aftaler") assert.ok(foer[t] > 0, t);
  assert.equal((await post("slet-konto.php", { adgangskode: "forkert-kode-123" }, c)).status, 401);
  const r = await post("slet-konto.php", { adgangskode: KODE }, c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, medlem: false, besked: "Din konto er slettet." });
  assert.deepEqual(spor(id), ingen(foer));
  // Feedback og svar beholdes, men uden person
  assert.equal(sql("SELECT COUNT(*) n FROM feedback WHERE tekst = 'God avis' AND email = '' AND abonnent_id IS NULL")[0].n, 1);
  assert.equal(sql("SELECT COUNT(*) n FROM spoergeskema_svar WHERE runde = 'r1' AND abonnent_id IS NULL")[0].n, 1);
  assert.equal(await mig(c), 401, "logget ud");
});

test("er man også medlem af Sæt Dagsordenen, slettes kun Sagsvagt-delen, som når redaktionen sletter", async () => {
  const { id, c } = await kontoMedSpor("medlem@example.test");
  koer(`UPDATE abonnenter SET medlem = '2026-01-01T00:00:00Z', navn = 'Mette Medlem', alder = 30, rolle = 'borger', kilde = 'facebook', mail_afmeldt = '2026-12-01T00:00:00Z' WHERE id = ${id}`);
  const r = await post("slet-konto.php", { adgangskode: KODE }, c);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).medlem, true);
  const [a] = sql(`SELECT status, profil, emner, rolle, kilde, mail_afmeldt, samtykke, medlem, navn, alder, kommuner FROM abonnenter WHERE id = ${id}`);
  assert.deepEqual(a, { status: "medlem", profil: null, emner: "", rolle: "", kilde: "", mail_afmeldt: null, samtykke: null, medlem: "2026-01-01T00:00:00Z", navn: "Mette Medlem", alder: 30, kommuner: "København" });
  assert.deepEqual(spor(id), { ...ingen(spor(id)), abonnenter: 1 });
  assert.equal(await mig(c), 401);
  assert.equal((await post("login.php", { email: "medlem@example.test", adgangskode: KODE })).status, 401, "medlemmer kan ikke logge ind på Sagsvagt");
});

// ---------- Glemt adgangskode afslører ikke, om adressen findes (L2) ----------
test("glemt adgangskode: samme svar, og hos Simply (FastCGI) sendes svaret, før adressen slås op og mailen sendes", async () => {
  for (const email of ["samme@example.test", "findes-ikke@example.test", "ikke-en-mail"]) {
    const r = await post("glemt.php", { email });
    assert.equal(r.status, 200, email); assert.deepEqual(await r.json(), { ok: true });
  }
  // Med fastcgi_finish_request lukkes svaret først, og arbejdet fortsætter bagefter
  const ud = kaldPhp(`function fastcgi_finish_request(): bool { echo '|lukket|'; return true; } $_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php';
    $r = svar_foerst(['ok' => true]); echo 'bagefter:' . var_export($r, true);`);
  assert.equal(ud, '{"ok":true}|lukket|bagefter:true');
  // Uden (php -S her) sendes intet før tid, og glemt.php svarer til sidst som før
  assert.equal(kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; var_export(svar_foerst(['ok' => true]));`), "false");
  const kilde = readFileSync(join(ROD, "api", "glemt.php"), "utf8");
  assert.ok(kilde.indexOf("svar_foerst(") < kilde.indexOf("SELECT id, status"), "svaret sendes, før adressen slås op");
});

// ---------- Loft pr. IP-adresse (L8) ----------
test("loftet pr. IP tæller et helt IPv6 /64-net som én adresse, IPv4 som før", () => {
  const ud = JSON.parse(kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php';
    $n = []; foreach (['192.0.2.7', '::ffff:192.0.2.7', '2001:db8:1:2:aaaa::1', '2001:DB8:1:2:ffff:ffff:ffff:ffff', '2001:db8:1:3::1', 'ukendt'] as $a) { $_SERVER['REMOTE_ADDR'] = $a; $n[] = ip_noegle(); }
    $t = []; foreach (['2001:db8:9:9::1', '2001:db8:9:9::2', '2001:db8:9:9::3'] as $a) { $_SERVER['REMOTE_ADDR'] = $a; $t[] = for_mange('proeve:' . ip_noegle(), 2, 60); noter_forsoeg('proeve:' . ip_noegle()); }
    $_SERVER['REMOTE_ADDR'] = '2001:db8:9:a::1'; $t[] = for_mange('proeve:' . ip_noegle(), 2, 60);
    echo json_encode([$n, $t]);`));
  assert.deepEqual(ud[0], ["192.0.2.7", "192.0.2.7", "2001:db8:1:2::/64", "2001:db8:1:2::/64", "2001:db8:1:3::/64", "ukendt"]);
  assert.deepEqual(ud[1], [false, false, true, false], "tredje adresse i samme /64 er over loftet, et andet /64 er ikke");
  // Alle lofter pr. IP bruger ip_noegle; kun fælderne (api/_faelde.php) tæller stadig den fulde adresse
  for (const f of readdirSync(join(ROD, "api")).filter((f) => f.endsWith(".php")).map((f) => join("api", f)).concat(readdirSync(join(ROD, "api", "admin")).map((f) => join("api", "admin", f)))) {
    const k = readFileSync(join(ROD, f), "utf8");
    assert.doesNotMatch(k, /(begraens|for_mange|noter_forsoeg)\('(?!faelde)[^']*'[^;]*\bip\(\)/, f);
  }
});

test("tabellen forsoeg har et indeks på nøgle og tid, og det laves kun én gang", () => {
  const ix = sql("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'forsoeg'");
  assert.equal(ix.length, 1); assert.match(ix[0].sql, /\(noegle, tid\)/);
  assert.equal(sql("SELECT vaerdi FROM indstillinger WHERE noegle = 'db:forsoeg-indeks'")[0].vaerdi, "1");
  const plan = sql("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM forsoeg WHERE noegle = 'x' AND tid > 0").map((r) => r.detail).join(" ");
  assert.match(plan, /USING (COVERING )?INDEX forsoeg_noegle/);
});
