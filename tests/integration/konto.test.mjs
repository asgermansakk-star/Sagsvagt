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
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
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

// ---------- Endepunkter, der ikke havde test: adgang, logud, profil og afmeld ----------
async function bekraeftetKonto(email) {
  const c = cookie(await tilmeld(email));
  const b = await bekraeft(email, c);
  assert.equal(b.status, 303);
  return cookie(b);
}

test("adgang.php: kun links til ny eller valgt adgangskode virker, én gang, og andre links holder op med at virke", async () => {
  const m = "adgang@example.test";
  await tilmeld(m);
  // Bekræftelseslinket (14 dage, kan ligge i andres mailfiltre) må ikke sætte en adgangskode
  const bekraeftToken = link(m).match(/t=([a-f0-9]{64})/)[1];
  assert.equal((await post("adgang.php", { token: bekraeftToken, handling: "tjek" })).status, 410);
  assert.equal((await post("adgang.php", { token: bekraeftToken, handling: "saet", adgangskode: "noget-helt-nyt-123" })).status, 410);
  assert.equal((await post("adgang.php", { token: "abc", handling: "tjek" })).status, 410);
  assert.equal((await post("adgang.php", { handling: "tjek" })).status, 410);
  assert.equal((await fetch(API + "adgang.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 403, "kræver headeren");
  await bekraeft(m, ""); // anden browser: koden slettes, og der laves et opret-link (som i M2-testen)
  const id = sql(`SELECT id FROM abonnenter WHERE email = '${m}'`)[0].id;
  const nyt = () => kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; echo lav_token(${id}, 'nulstil', 1);`);
  const token = nyt();
  assert.deepEqual(await (await post("adgang.php", { token, handling: "tjek" })).json(), { email: m, type: "nulstil" });
  for (const [kode, fejl] of [["kort", /mindst 10 tegn/], [m, /må ikke være din e-mail/], ["x".repeat(201), /for lang/]]) {
    const r = await post("adgang.php", { token, handling: "saet", adgangskode: kode });
    assert.equal(r.status, 400); assert.match((await r.json()).fejl, fejl);
  }
  const ekstra = kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; echo lav_token(${id}, 'opret', 1);`); // et andet ubrugt link
  const r = await post("adgang.php", { token, handling: "saet", adgangskode: "adgang-kode-" + PORT });
  assert.equal(r.status, 200);
  assert.equal((await mig(cookie(r))).email, m);
  assert.equal(raekke(m).status, "aktiv");
  assert.equal((await post("adgang.php", { token, handling: "saet", adgangskode: "igen-igen-" + PORT })).status, 410, "kun én gang");
  assert.equal((await post("adgang.php", { token: ekstra, handling: "tjek" })).status, 410, "andre ubrugte links virker ikke længere");
  assert.equal((await post("login.php", { email: m, adgangskode: "adgang-kode-" + PORT })).status, 200);
});

test("logud.php: kun POST med headeren, og bagefter er sessionen væk", async () => {
  const c = await bekraeftetKonto("logud@example.test");
  assert.equal((await mig(c)).email, "logud@example.test");
  assert.equal((await fetch(API + "logud.php", { headers: { cookie: c } })).status, 405);
  assert.equal((await fetch(API + "logud.php", { method: "POST", headers: { "Content-Type": "application/json", cookie: c }, body: "{}" })).status, 403);
  assert.equal((await mig(c)).email, "logud@example.test", "stadig logget ind efter afviste forsøg");
  const r = await post("logud.php", {}, c);
  assert.equal(r.status, 200);
  assert.match(r.headers.getSetCookie().join(";"), /sagsvagt=;|sagsvagt=deleted/);
  assert.equal(await mig(c), 401);
});

test("profil.php: kræver login, gemmer profilen renset og kun adresser i Danmark", async () => {
  assert.equal((await post("profil.php", { navn: "X" })).status, 401);
  const c = await bekraeftetKonto("profil@example.test");
  const r = await post("profil.php", { navn: "  Pia Profil  ", emner: ["skole", "", 7, "x".repeat(30)], ord: ["havn"], bydel: "Vesterbro", gemte: ["sag-1"], ikon: "<b>hus</b>!",
    adresse: { tekst: "Vesterbrogade 1, 1620 København V", lat: 55.6731, lon: 12.5641, radius: 999 }, kommuner: "Aarhus" }, c);
  assert.equal(r.status, 200);
  const p = (await mig(c)).profil;
  assert.equal(p.navn, "Pia Profil");
  assert.deepEqual(p.emner, ["skole", "7", "x".repeat(20)]);
  assert.equal(p.ikon, "bhusb");
  assert.deepEqual(p.adresse, { tekst: "Vesterbrogade 1, 1620 København V", lat: 55.6731, lon: 12.5641, bydel: null, radius: 1000 });
  assert.equal(raekke("profil@example.test").status, "aktiv");
  assert.equal(sql("SELECT kommuner FROM abonnenter WHERE email = 'profil@example.test'")[0].kommuner, "København", "kommunerne ændres ikke herfra");
  assert.equal((await post("profil.php", { adresse: { tekst: "Berlin", lat: 52.52, lon: 13.4 } }, c)).status, 200);
  assert.equal((await mig(c)).profil.adresse, null);
});

test("dele.php: kræver login, slår kendte dele til og fra, og profil.php beholder dem", async () => {
  assert.equal((await post("dele.php", { del: "erhverv" })).status, 401);
  const c = await bekraeftetKonto("dele@example.test");
  assert.equal((await mig(c)).profil?.dele ?? null, null, "ingen dele fra start");
  assert.equal((await post("dele.php", { del: "aktier" }, c)).status, 400, "ukendt del afvises");
  assert.deepEqual((await (await post("dele.php", { del: "shop" }, c)).json()).dele, ["shop"]);
  assert.deepEqual((await (await post("dele.php", { del: "erhverv", til: true }, c)).json()).dele, ["erhverv", "shop"]);
  assert.deepEqual((await (await post("dele.php", { del: "erhverv" }, c)).json()).dele, ["erhverv", "shop"], "to gange giver kun én");
  assert.deepEqual((await mig(c)).profil.dele, ["erhverv", "shop"]);
  // Min avis gemmer profilen uden dele: de bliver stående
  assert.equal((await post("profil.php", { navn: "Dorte" }, c)).status, 200);
  assert.deepEqual((await mig(c)).profil.dele, ["erhverv", "shop"]);
  assert.equal((await mig(c)).profil.navn, "Dorte");
  // dele.php rører ikke resten af profilen
  assert.deepEqual((await (await post("dele.php", { del: "shop", til: false }, c)).json()).dele, ["erhverv"]);
  assert.equal((await mig(c)).profil.navn, "Dorte");
  // profil.php ændrer aldrig delene, heller ikke når en gammel kopi af profilen sender dem med
  assert.equal((await post("profil.php", { navn: "Dorte", dele: ["sd", "shop"] }, c)).status, 200);
  assert.deepEqual((await mig(c)).profil.dele, ["erhverv"]);
});

test("afmeld.php: kræver det signerede link, GET ændrer intet, POST afmelder mails, men kontoen findes stadig", async () => {
  const m = "afmeld@example.test";
  const c = await bekraeftetKonto(m);
  const id = sql(`SELECT id FROM abonnenter WHERE email = '${m}'`)[0].id;
  const url = kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; echo afmeld_link(${id});`);
  assert.equal((await fetch(url.replace(/t=[a-f0-9]+/, "t=" + "0".repeat(32)), { method: "POST" })).status, 400);
  assert.equal((await fetch(url.replace(`id=${id}`, `id=${id + 1}`), { method: "POST" })).status, 400, "signaturen gælder kun ét id");
  const side = await (await fetch(url)).text();
  assert.match(side, /Ja, afmeld mig/);
  assert.equal(sql(`SELECT mail_afmeldt FROM abonnenter WHERE id = ${id}`)[0].mail_afmeldt, null, "GET afmelder ikke");
  tabeller();
  koer(`INSERT INTO mandagsmail_koe (abonnent_id, uge, emne, html, tekst, send_efter) VALUES (${id}, '2026-W51', 'x', 'x', 'x', '2026-12-21T06:00:00Z')`);
  const r = await fetch(url, { method: "POST" });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Din konto findes stadig/);
  const [a] = sql(`SELECT status, samtykke, mail_afmeldt FROM abonnenter WHERE id = ${id}`);
  assert.equal(a.status, "aktiv"); assert.equal(a.samtykke, "nej"); assert.ok(a.mail_afmeldt);
  assert.equal(sql(`SELECT COUNT(*) n FROM mandagsmail_koe WHERE abonnent_id = ${id}`)[0].n, 0, "ugens planlagte mail fjernes");
  assert.equal((await mig(c)).email, m, "stadig logget ind");
  assert.match(await (await fetch(url, { method: "POST" })).text(), /Du er afmeldt/);
});

// ---------- Mandagsmailen sendes kun af ét besøg ad gangen (10/12-2026) ----------
// Uden lås kunne to samtidige besøg mandag morgen hente de samme rækker i køen og sende den samme mail to gange.
test("mandagsmailen: mens et andet besøg holder låsen, sendes intet; bagefter sendes mailen én gang", async () => {
  const m = "laas@example.test";
  await bekraeftetKonto(m);
  const id = sql(`SELECT id FROM abonnenter WHERE email = '${m}'`)[0].id;
  tabeller();
  koer(`INSERT INTO mandagsmail_koe (abonnent_id, uge, emne, html, tekst, send_efter) VALUES (${id}, '2026-W40', 'Laas', '<p>Ugens laas-mail</p>', 'Ugens laas-mail', '2026-10-01T06:00:00Z')`);
  const send = () => kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; require '_mandagsmail.php'; mm_maaske_send();`);
  const ugensMail = () => mails(m).filter((x) => /Ugens laas-mail/.test(x)).length;
  // Et andet besøg sender allerede: låsen gælder fem minutter frem
  kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; if (!indst_laas('laas:mandagsmail', 300)) exit(1);`);
  send();
  assert.equal(ugensMail(), 0, "intet sendt, mens låsen holdes");
  assert.equal(sql(`SELECT COUNT(*) n FROM mandagsmail_koe WHERE abonnent_id = ${id}`)[0].n, 1, "mailen venter i køen");
  kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; indst_slip('laas:mandagsmail');`);
  send(); send();
  assert.equal(ugensMail(), 1, "sendt præcis én gang");
  assert.equal(sql(`SELECT COUNT(*) n FROM mandagsmail_koe WHERE abonnent_id = ${id}`)[0].n, 0);
  assert.ok(+sql(`SELECT vaerdi FROM indstillinger WHERE noegle = 'laas:mandagsmail'`)[0].vaerdi < Date.now() / 1000, "låsen er sluppet igen");
});
