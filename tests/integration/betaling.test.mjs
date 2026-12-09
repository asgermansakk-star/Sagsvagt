// Plus og Pro med kort og MobilePay via QuickPay (api/_betaling.php, Asger 8/12-2026). Kører på en kopi af api/ med sin egen
// SQLite-database og en falsk QuickPay, der svarer som QuickPays API og husker, hvad den blev bedt om. Kræver php.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const fri = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const PORT = await fri(), QP_PORT = await fri();
const API = `http://127.0.0.1:${PORT}/api/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-betal-"));
const API_NOEGLE = "test-api-noegle", PRIVAT = "test-privat-noegle";
let php, qpServer;

// ---------- Falsk QuickPay ----------
const kald = []; // alle forespørgsler: { metode, sti, hoveder, krop }
let naesteId = 1000;
// recurringFejl: HTTP-koden, QuickPay svarer på POST /recurring (null = 202). gikIgennem: om betalingen alligevel blev lavet.
let recurringFejl = null, gikIgennem = false;
const betalinger = {}; // order_id => betaling, som GET /payments?order_id= finder
qpServer = httpServer((req, res) => {
  let raa = "";
  req.on("data", (d) => (raa += d));
  req.on("end", () => {
    const krop = raa ? JSON.parse(raa) : {};
    kald.push({ metode: req.method, sti: req.url, hoveder: req.headers, krop });
    const send = (kode, j) => { res.writeHead(kode, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    let m;
    if (req.method === "POST" && req.url === "/subscriptions") return send(201, { id: ++naesteId, order_id: krop.order_id, type: "Subscription", state: "initial", accepted: false, operations: [] });
    if (req.method === "PUT" && (m = req.url.match(/^\/subscriptions\/(\d+)\/link$/))) return send(200, { url: `https://payment.quickpay.net/subscriptions/test-${m[1]}` });
    if (req.method === "POST" && /^\/subscriptions\/\d+\/recurring$/.test(req.url) && recurringFejl) {
      if (gikIgennem) betalinger[krop.order_id] = { id: ++naesteId, order_id: krop.order_id, type: "Payment", state: "processed", accepted: true, test_mode: false, operations: [op("authorize"), op("capture")] };
      return send(recurringFejl, { message: recurringFejl >= 500 ? "Service unavailable" : "Subscription is not active" });
    }
    if (req.method === "GET" && (m = req.url.match(/^\/payments\?order_id=(.+)$/))) return send(200, betalinger[decodeURIComponent(m[1])] ? [betalinger[decodeURIComponent(m[1])]] : []);
    if (req.method === "POST" && (m = req.url.match(/^\/subscriptions\/(\d+)\/recurring$/))) return send(202, { id: ++naesteId, order_id: krop.order_id, type: "Payment", state: "pending", accepted: false, operations: [] });
    if (req.method === "POST" && (m = req.url.match(/^\/subscriptions\/(\d+)\/cancel$/))) return send(202, { id: +m[1], state: "cancelled" });
    send(404, { message: "Not found" });
  });
});

// ---------- Hjælpere ----------
const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const pdo = `$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite');`;
const sql = (s) => JSON.parse(kaldPhp(`${pdo} echo json_encode($p->query(${JSON.stringify(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const koer = (s) => kaldPhp(`${pdo} $p->exec(${JSON.stringify(s)});`);
// Det daglige træk kalder den falske QuickPay, så PHP må ikke blokere Node, mens det kører
const traek = async () => JSON.parse((await promisify(execFile)("php", ["-r", `$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php'; echo json_encode(betal_maaske_traek(true));`], { cwd: join(SITE, "api") })).stdout);
const dag = (plus = 0) => new Date(Date.now() + plus * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
// Alle mails til adressen som én tekst (mailfilerne hedder efter sekundet, så rækkefølgen inden for et sekund er tilfældig)
const mail = (email) => readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((m) => m.startsWith(`To: ${email}\r\n`))
  .map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString()).join("\n=====\n");
// En bekræftet læser, der er logget ind
async function laeser(email) {
  const r = await post("tilmeld.php", { email, fornavn: "Test", efternavn: "Testesen", kommuner: "København", adgangskode: "prøve-kode-" + PORT, samtykke: true });
  assert.equal(r.status, 200);
  const link = mail(email).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
  // Linket bruges i samme browser som tilmeldingen, så adgangskoden bliver (api/bekraeft.php)
  const b = await fetch(link, { method: "POST", redirect: "manual", headers: { cookie: cookie(r) } });
  assert.equal(b.status, 303);
  return cookie(b); // log_ind skifter sessionens id, som browseren gemmer
}
// QuickPays svar til api/betal-svar.php, signeret med den private nøgle
const svarFraQp = (type, t, noegle = PRIVAT) => {
  const krop = JSON.stringify({ type, test_mode: false, ...t });
  return fetch(API + "betal-svar.php", { method: "POST", headers: { "Content-Type": "application/json", "QuickPay-Resource-Type": type, "QuickPay-Checksum-Sha256": createHmac("sha256", noegle).update(krop).digest("hex") }, body: krop });
};
const op = (type, kode = "20000") => ({ type, qp_status_code: kode, qp_status_msg: kode === "20000" ? "Approved" : "Rejected", pending: false });
const aftale = (email) => sql(`SELECT a.* FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE b.email = '${email}' ORDER BY a.id DESC`)[0];
const abonnent = (email) => sql(`SELECT * FROM abonnenter WHERE email = '${email}'`)[0];
// Godkend den seneste aftale, som QuickPay gør, når læseren har betalt
const godkend = async (email, mere = {}) => {
  const a = aftale(email);
  return svarFraQp("Subscription", { id: +a.qp_id, order_id: a.ordre, accepted: true, state: "active", operations: [op("authorize")], metadata: { brand: "visa" }, ...mere });
};
// Det daglige træk, når det må fejle: giver fejlteksten (eller null) i stedet for at kaste
const traekMedFejl = async () => { try { await traek(); return null; } catch (e) { return String(e.stdout || "") + String(e.stderr || ""); } };
const sidsteTraek = (email) => sql(`SELECT t.* FROM betal_traek t JOIN abonnenter b ON b.id = t.abonnent_id WHERE b.email = '${email}' ORDER BY t.id DESC`)[0];

before(async () => {
  await new Promise((ok) => qpServer.listen(QP_PORT, "127.0.0.1", ok));
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune"));
  writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }, { navn: "Odsherred", slug: "odsherred" }, { navn: "Aarhus", slug: "aarhus" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test'], 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test'], 'quickpay' => ['api_noegle' => '${API_NOEGLE}', 'privat_noegle' => '${PRIVAT}', 'api_url' => 'http://127.0.0.1:${QP_PORT}', 'test' => false]];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  await post("mig.php"); // opretter tabellerne
  koer("INSERT INTO indstillinger (noegle, vaerdi) VALUES ('pakker:aaben', '1')");
});
after(() => { php?.kill(); qpServer?.close(); rmSync(SITE, { recursive: true, force: true }); });

test("er kort og MobilePay ikke slået til i Hub, bestilles der med faktura som før", async () => {
  const c = await laeser("faktura@example.test");
  const r = await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.betal_url, undefined);
  assert.equal(j.pakke, "plus");
  assert.equal(kald.length, 0, "QuickPay blev ikke spurgt");
  assert.match(mail("faktura@example.test"), /Du får en faktura på 29 kr\./);
});

test("slået til: Bestil sender læseren til QuickPay, og pakken skifter ikke endnu", async () => {
  koer("INSERT INTO indstillinger (noegle, vaerdi) VALUES ('betaling:kort', '1')");
  const c = await laeser("kort@example.test");
  const mig = await (await fetch(API + "mig.php", { headers: { cookie: c } })).json();
  assert.equal(mig.pakker.kort, true);
  assert.equal((await (await fetch(API + "pakker.php")).json()).kort, true);
  const r = await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "odsherred"] }, c);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.betal_url, /^https:\/\/payment\.quickpay\.net\/subscriptions\//);
  assert.equal(abonnent("kort@example.test").pakke, null, "først Pro, når QuickPay har godkendt");
  const [opret, link] = kald.slice(-2);
  assert.equal(opret.metode + " " + opret.sti, "POST /subscriptions");
  assert.equal(opret.hoveder.authorization, "Basic " + Buffer.from(":" + API_NOEGLE).toString("base64"));
  assert.equal(opret.hoveder["accept-version"], "v10");
  assert.equal(opret.krop.currency, "DKK");
  assert.ok(opret.krop.order_id.length >= 4 && opret.krop.order_id.length <= 20, "ordrenummeret er 4-20 tegn");
  assert.equal(link.metode, "PUT");
  assert.equal(link.krop.amount, 9900, "beløbet er i øre");
  assert.equal(link.krop.callback_url, API + "betal-svar.php");
  assert.match(link.krop.continue_url, /min\/\?betaling=ok$/);
  assert.equal(link.krop.payment_methods, undefined, "uden begrænsning vises kontoens metoder");
});

test("svar uden gyldig signatur afvises og ændrer intet", async () => {
  const a = aftale("kort@example.test");
  const r = await svarFraQp("Subscription", { id: +a.qp_id, order_id: a.ordre, accepted: true, operations: [op("authorize")] }, "forkert-noegle");
  assert.equal(r.status, 403);
  assert.equal(abonnent("kort@example.test").pakke, null);
  assert.equal(aftale("kort@example.test").status, "oprettet");
});

test("en godkendt aftale giver pakken og kommunerne, og læseren får en kvittering uden faktura", async () => {
  const r = await godkend("kort@example.test");
  assert.equal((await r.json()).udfald, "aktiv");
  const b = abonnent("kort@example.test");
  assert.equal(b.pakke, "pro");
  assert.equal(b.kommuner, "København, Odsherred");
  assert.equal(aftale("kort@example.test").metode, "visa");
  const m = mail("kort@example.test");
  assert.match(m, /Første gang trækkes beløbet/);
  assert.doesNotMatch(m, /faktura/i);
  // Samme svar igen (QuickPay prøver igen ved fejl) gør ingenting
  assert.equal((await (await godkend("kort@example.test")).json()).udfald, "allerede aktiv");
});

test("en testbetaling giver ikke en pakke, når kontoen ikke er i testtilstand", async () => {
  const c = await laeser("testkort@example.test");
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  assert.equal((await (await godkend("testkort@example.test", { test_mode: true })).json()).udfald, "test ignoreret");
  assert.equal(abonnent("testkort@example.test").pakke, null);
});

test("intet træk i fortrydelsesperioden; derefter ét træk, og ikke igen, før næste måned", async () => {
  const m = "kort@example.test";
  const foer = kald.length;
  await traek();
  assert.equal(kald.filter((k, i) => i >= foer && /recurring/.test(k.sti)).length, 0, "fortrydelsesfristen løber");
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  assert.equal((await traek()).trukket, 1);
  const r = kald.at(-1);
  assert.match(r.sti, new RegExp(`^/subscriptions/${aftale(m).qp_id}/recurring$`));
  assert.equal(r.krop.amount, 9900);
  assert.equal(r.krop.auto_capture, true);
  assert.ok(r.krop.description, "MobilePay kræver en beskrivelse");
  assert.equal(r.hoveder["quickpay-callback-url"], API + "betal-svar.php");
  assert.equal((await traek()).afventer, 1, "et træk, der afventer svar, sendes ikke igen");
  const t = sidsteTraek(m);
  assert.equal(t.periode_fra, dag(-15));
  const s = await svarFraQp("Payment", { id: +t.qp_id, order_id: t.ordre, accepted: true, state: "processed", operations: [op("authorize"), op("capture")] });
  assert.equal((await s.json()).udfald, "betalt");
  const naeste = new Date(dag(-15)); naeste.setMonth(naeste.getMonth() + 1);
  assert.equal(aftale(m).betalt_til.slice(0, 7), naeste.toISOString().slice(0, 7), "betalt en måned frem");
  assert.equal((await traek()).trukket, 0, "intet nyt træk, før måneden er gået");
});

test("afviste træk: mail, nyt forsøg efter pausen, og Gratis efter tre", async () => {
  const m = "kort@example.test";
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  const afvis = async () => {
    assert.equal((await traek()).trukket, 1);
    const t = sidsteTraek(m);
    const s = await svarFraQp("Payment", { id: +t.qp_id, order_id: t.ordre, accepted: false, state: "rejected", operations: [op("authorize", "40000")] });
    return (await s.json()).udfald;
  };
  assert.equal(await afvis(), "afvist");
  assert.equal(aftale(m).fejl, 1);
  assert.match(mail(m), /Vi kunne ikke trække betalingen/);
  assert.equal((await traek()).trukket, 0, "venter, før der prøves igen");
  const tilbage = () => koer(`UPDATE betal_traek SET oprettet = '2026-01-01T00:00:00Z' WHERE aftale_id = ${aftale(m).id}`);
  tilbage();
  assert.equal(await afvis(), "afvist");
  tilbage();
  assert.equal(await afvis(), "stoppet");
  const b = abonnent(m);
  assert.equal(b.pakke, null, "tilbage til Gratis");
  assert.equal(b.kommuner, "København");
  assert.equal(aftale(m).status, "opsagt");
  assert.match(kald.at(-1).sti, /\/cancel$/, "aftalen er stoppet hos QuickPay");
  assert.match(mail(m), /er din aftale stoppet/);
});

test("Skift betaling beholder det, der er betalt, og stopper den gamle aftale", async () => {
  const m = "skift@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const gammel = aftale(m);
  koer(`UPDATE betal_aftaler SET betalt_til = '2027-03-08' WHERE id = ${gammel.id}`);
  const r = await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"], nyt_kort: true }, c)).json();
  assert.ok(r.betal_url);
  assert.equal(aftale(m).status, "oprettet");
  await godkend(m);
  const ny = aftale(m);
  assert.notEqual(ny.id, gammel.id);
  assert.equal(ny.status, "aktiv");
  assert.equal(ny.betalt_til, "2027-03-08");
  assert.equal(sql(`SELECT status FROM betal_aftaler WHERE id = ${gammel.id}`)[0].status, "opsagt");
  assert.match(kald.at(-1).sti, new RegExp(`/subscriptions/${gammel.qp_id}/cancel$`));
});

test("Opsig stopper aftalen hos QuickPay med det samme", async () => {
  const m = "skift@example.test";
  const c = cookie(await post("login.php", { email: m, adgangskode: "prøve-kode-" + PORT }));
  const a = aftale(m);
  const r = await post("pakke.php", { pakke: "gratis", kommuner: ["koebenhavn"] }, c);
  assert.equal(r.status, 200);
  assert.equal(aftale(m).status, "opsagt");
  assert.match(kald.at(-1).sti, new RegExp(`/subscriptions/${a.qp_id}/cancel$`));
  assert.match(mail(m), /Vi har stoppet din betalingsaftale|betaler ingenting/);
});

test("sletter læseren sin konto, stoppes aftalen, og betalingerne beholdes uden personen", async () => {
  const m = "slet@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const a = aftale(m);
  assert.equal((await post("slet-konto.php", { adgangskode: "prøve-kode-" + PORT }, c)).status, 200);
  const efter = sql(`SELECT * FROM betal_aftaler WHERE id = ${a.id}`)[0];
  assert.equal(efter.status, "opsagt");
  assert.equal(efter.abonnent_id, null);
  assert.match(kald.at(-1).sti, new RegExp(`/subscriptions/${a.qp_id}/cancel$`));
});

test("månederne følger bestillingsdagen, også når en måned er kortere", () => {
  const ud = kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php'; echo json_encode([plus_maaned('2027-01-31'), plus_maaned('2027-02-28', '2027-01-31'), plus_maaned('2027-12-15'), betal_foerste_traek('2027-01-20')]);`);
  assert.deepEqual(JSON.parse(ud), ["2027-02-28", "2027-03-31", "2028-01-15", "2027-02-04"]);
});

test("svarer QuickPay ikke på et træk, tæller det ikke som afvist og trækkes ikke igen, før det er slået op", async () => {
  const m = "netfejl@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  const traekSendt = () => kald.filter((k) => k.metode === "POST" && k.sti === `/subscriptions/${aftale(m).qp_id}/recurring`).length;

  // 1. QuickPay svarer 503, men har faktisk hævet pengene
  recurringFejl = 503; gikIgennem = true;
  assert.match(await traekMedFejl(), /QuickPay 503/, "fejlen vises under Drift");
  let t = sidsteTraek(m);
  assert.equal(t.status, "afventer");
  assert.equal(t.qp_id, "");
  assert.equal(aftale(m).fejl, 0, "tæller ikke med i de tre forsøg");
  assert.doesNotMatch(mail(m), /Vi kunne ikke trække/, "ingen forkert mail om afvist betaling");
  recurringFejl = null; gikIgennem = false;
  assert.equal((await traek()).afventer, 1, "trækkes ikke igen, mens det afventer");
  assert.equal(traekSendt(), 1);
  koer(`UPDATE betal_traek SET oprettet = '2026-01-01T00:00:00Z' WHERE id = ${t.id}`);
  assert.equal((await traek()).trukket, 0);
  t = sidsteTraek(m);
  assert.equal(t.status, "betalt", "fundet på ordrenummeret");
  assert.ok(t.qp_id);
  assert.equal(traekSendt(), 1, "ikke trukket to gange");
  assert.ok(aftale(m).betalt_til > dag(0));

  // 2. QuickPay svarer 503, og trækket nåede aldrig frem: det sendes igen uden at tælle som afvist
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  recurringFejl = 503;
  await traekMedFejl();
  recurringFejl = null;
  koer(`UPDATE betal_traek SET oprettet = '2026-01-01T00:00:00Z' WHERE id = ${sidsteTraek(m).id}`);
  assert.equal((await traek()).trukket, 1, "sendt igen");
  assert.equal(sql(`SELECT status FROM betal_traek WHERE abonnent_id = ${abonnent(m).id} ORDER BY id`).map((r) => r.status).join(","), "betalt,ikke_sendt,afventer");
  assert.equal(aftale(m).fejl, 0);

  // 3. QuickPay siger nej (4xx): det er et afvist træk med mail
  const s = sidsteTraek(m);
  await svarFraQp("Payment", { id: +s.qp_id, order_id: s.ordre, accepted: true, state: "processed", operations: [op("authorize"), op("capture")] });
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  recurringFejl = 400;
  assert.equal((await traek()).trukket, 1);
  recurringFejl = null;
  assert.equal(sidsteTraek(m).status, "afvist");
  assert.equal(aftale(m).fejl, 1);
  assert.match(mail(m), /Vi kunne ikke trække betalingen/);
});

test("skift mellem Plus og Pro: fristen starter ikke forfra, og det betalte følger med (Asger 9/12: overfør)", async () => {
  const m = "op@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const plus = aftale(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-5)}' WHERE email = '${m}'`);
  // 1) Skift til Pro inden for fristen: pakke_fra bliver stående, og der trækkes ikke, før den første frist er udløbet
  assert.ok((await (await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "aarhus"] }, c)).json()).betal_url);
  await godkend(m);
  const pro = aftale(m);
  assert.equal(pro.status, "aktiv");
  assert.equal(sql(`SELECT status FROM betal_aftaler WHERE id = ${plus.id}`)[0].status, "opsagt");
  assert.equal(abonnent(m).pakke, "pro");
  assert.equal(abonnent(m).pakke_fra, dag(-5), "skiftet er ikke en ny bestilling");
  const frist = new Date(dag(-5)); frist.setDate(frist.getDate() + 14);
  assert.match(mail(m), new RegExp(`Fortryder du senest ${frist.getDate()}/${frist.getMonth() + 1}-${frist.getFullYear()}`), "kvitteringen viser den første frist");
  const foer = kald.length;
  await traek();
  assert.equal(kald.filter((k, i) => i >= foer && /recurring/.test(k.sti)).length, 0, "den første frist løber stadig");
  // Frem og tilbage forlænger ikke fristen: efter dag 14 trækkes den nye pris
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  assert.equal((await traek()).trukket, 1);
  assert.equal(kald.at(-1).krop.amount, 9900, "Pro-prisen");
  assert.match(kald.at(-1).sti, new RegExp(`/subscriptions/${pro.qp_id}/recurring$`));
  // 2) Skift tilbage til Plus, mens Pro-trækket afventer svar: perioden trækkes ikke igen, og betales det, følger det med
  const t = sidsteTraek(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const plus2 = aftale(m);
  assert.notEqual(plus2.id, pro.id);
  assert.equal(abonnent(m).pakke_fra, dag(-15));
  assert.equal((await traek()).afventer, 1, "trækket på den gamle aftale afventer stadig");
  const s = await svarFraQp("Payment", { id: +t.qp_id, order_id: t.ordre, accepted: true, state: "processed", operations: [op("authorize"), op("capture")] });
  assert.equal((await s.json()).udfald, "betalt");
  const betaltTil = sql(`SELECT betalt_til FROM betal_aftaler WHERE id = ${pro.id}`)[0].betalt_til;
  assert.ok(betaltTil > dag(0));
  assert.equal(aftale(m).betalt_til, betaltTil, "den betalte måned følger med til Plus");
  const foer2 = kald.length;
  assert.equal((await traek()).trukket, 0);
  assert.equal(kald.filter((k, i) => i >= foer2 && /recurring/.test(k.sti)).length, 0, "intet nyt træk, før den betalte måned er gået");
  // 3) Skift igen, efter der er betalt: betalt_til følger med til den nye aftale, og kvitteringen lover ingen ny frist
  assert.ok((await (await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c)).json()).betal_url);
  await godkend(m);
  assert.equal(aftale(m).betalt_til, betaltTil);
  assert.equal((await traek()).trukket, 0);
  assert.match(mail(m), /trækkes fra næste betalingsdag/);
});

test("skift med faktura beholder også bestillingsdagen", async () => {
  koer("UPDATE indstillinger SET vaerdi = '0' WHERE noegle = 'betaling:kort'");
  try {
    const m = "fakturaskift@example.test";
    const c = await laeser(m);
    await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
    koer(`UPDATE abonnenter SET pakke_fra = '${dag(-20)}' WHERE email = '${m}'`);
    const j = await (await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c)).json();
    assert.equal(j.pakke, "pro");
    assert.equal(j.fortryd_til, null, "fristen er udløbet og starter ikke forfra");
    assert.equal(abonnent(m).pakke_fra, dag(-20));
    const proMail = mail(m).split("=====").find((d) => /Sagsvagt Pro med/.test(d));
    assert.match(proMail, /fra næste faktura/);
    assert.doesNotMatch(proMail, /fortrydelsesret/);
  } finally { koer("UPDATE indstillinger SET vaerdi = '1' WHERE noegle = 'betaling:kort'"); }
});

test("fra faktura til kort: de fakturerede måneder trækkes ikke igen (fund C, Testpipeline 9/12)", async () => {
  const fakturaPlus = async (m, dageSiden) => {
    koer("UPDATE indstillinger SET vaerdi = '0' WHERE noegle = 'betaling:kort'");
    const c = await laeser(m);
    await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
    koer(`UPDATE abonnenter SET pakke_fra = '${dag(-dageSiden)}' WHERE email = '${m}'`);
    koer("UPDATE indstillinger SET vaerdi = '1' WHERE noegle = 'betaling:kort'");
    return c;
  };
  // Faktura-Plus i to måneder, så Pro med kort: kortet tager over fra næste betalingsdag efter i dag
  const m = "faktura-kort@example.test";
  const c = await fakturaPlus(m, 61);
  assert.ok((await (await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c)).json()).betal_url);
  await godkend(m);
  assert.equal(abonnent(m).pakke_fra, dag(-61));
  const til = aftale(m).betalt_til;
  assert.ok(til > dag(0) && til <= dag(31), `betalt_til ${til} er næste betalingsdag`);
  const foer = kald.length;
  assert.equal((await traek()).trukket, 0, "intet træk for måneder, der er faktureret");
  assert.equal(kald.filter((k, i) => i >= foer && /recurring/.test(k.sti)).length, 0);
  // Samme for Skift betaling med samme pakke (faktura-Plus til kort-Plus)
  const m2 = "faktura-kort2@example.test";
  const c2 = await fakturaPlus(m2, 45);
  assert.ok((await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"], nyt_kort: true }, c2)).json()).betal_url);
  await godkend(m2);
  assert.ok(aftale(m2).betalt_til > dag(0));
  assert.equal((await traek()).trukket, 0);
  // Løber fristen endnu, er intet faktureret: kortet betaler fra bestillingsdagen, når fristen er udløbet
  const m3 = "faktura-kort3@example.test";
  const c3 = await fakturaPlus(m3, 3);
  await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c3);
  await godkend(m3);
  assert.equal(aftale(m3).betalt_til, null);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m3}'`);
  assert.equal((await traek()).trukket, 1);
  assert.equal(sidsteTraek(m3).periode_fra, dag(-15));
});

test("et afvist træk på den gamle aftale får ikke den nye aftale til at vente", async () => {
  const m = "afvist-skift@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  assert.equal((await traek()).trukket, 1);
  const t = sidsteTraek(m);
  await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const s = await svarFraQp("Payment", { id: +t.qp_id, order_id: t.ordre, accepted: false, state: "rejected", operations: [op("authorize", "40000")] });
  assert.equal((await s.json()).udfald, "afvist");
  assert.equal((await traek()).trukket, 1, "den nye aftale trækker med det samme");
  assert.equal(kald.at(-1).krop.amount, 9900);
});

// To svar fra QuickPay på samme tid (callbacken og et gensendt kald): det andet kald kører helt færdigt, lige før det første
// skifter status. Det er det værste tidspunkt, og kun det ene må gå videre (sikkerhedsgennemgangen 9/12-2026, L4).
const samtidig = (fn, foer, payload) => JSON.parse(execFileSync("php", ["-r", `$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php';
  class Imellem extends PDO {
    public ?Closure $saa = null; private array $alle = [];
    public function prepare(string $q, array $o = []): PDOStatement|false {
      // SQLite: læste rækker holder en lås, til forespørgslen lukkes, og det andet kald skriver fra sin egen forbindelse
      if ($this->saa && str_starts_with($q, ${JSON.stringify(foer)})) { foreach ($this->alle as $st) $st->closeCursor(); $f = $this->saa; $this->saa = null; $f(); }
      return $this->alle[] = parent::prepare($q, $o);
    }
  }
  $s = json_decode(stream_get_contents(STDIN), true);
  $a = new Imellem('sqlite:' . getcwd() . '/../db.sqlite');
  $a->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION); $a->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
  $ud = [];
  $a->saa = function () use ($s, &$ud) { $ud[] = ${fn}(db(), $s); };
  $ud[] = ${fn}($a, $s);
  echo json_encode($ud);`], { cwd: join(SITE, "api"), input: JSON.stringify({ test_mode: false, ...payload }) }).toString());
const antal = (tekst, re) => tekst.split(re).length - 1;

test("to samtidige svar fra QuickPay: kun det ene aktiverer aftalen eller afgør trækket", async () => {
  const m = "samtidig@example.test";
  const c = await laeser(m);
  assert.equal((await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c)).status, 200);
  const a = aftale(m);
  const foerKald = kald.length;
  const ud = samtidig("betal_aftale_svar", "UPDATE betal_aftaler SET status = 'aktiv'", { id: +a.qp_id, order_id: a.ordre, accepted: true, state: "active", operations: [op("authorize")], metadata: { brand: "visa" } });
  assert.deepEqual(ud, ["aktiv", "allerede behandlet"]);
  assert.equal(abonnent(m).pakke, "plus");
  assert.equal(antal(mail(m), /Første gang trækkes beløbet/g), 1, "én kvittering");
  assert.equal(kald.length, foerKald, "ingen opsigelser hos QuickPay");

  // Et afvist træk tæller kun én gang og giver én mail
  const traek = (ordre) => koer(`INSERT INTO betal_traek (aftale_id, abonnent_id, qp_id, ordre, beloeb, periode_fra, status, oprettet) VALUES (${a.id}, ${a.abonnent_id}, '${ordre}', '${ordre}', 2900, '2027-01-01', 'afventer', '2026-12-09T00:00:00Z')`);
  traek("svt-samtidig-1");
  const afvist = samtidig("betal_traek_svar", "UPDATE betal_traek SET status = 'afvist'", { id: 1, order_id: "svt-samtidig-1", accepted: false, operations: [op("authorize", "40000")] });
  assert.deepEqual(afvist, ["afvist", "allerede behandlet"]);
  assert.equal(+aftale(m).fejl, 1);
  assert.equal(antal(mail(m), /Vi kunne ikke trække betalingen/g), 1, "én mail om det afviste træk");

  // Et betalt træk afgøres også kun én gang
  traek("svt-samtidig-2");
  const betalt = samtidig("betal_traek_svar", "UPDATE betal_traek SET status = 'betalt'", { id: 2, order_id: "svt-samtidig-2", accepted: true, operations: [op("authorize"), op("capture")] });
  assert.deepEqual(betalt, ["betalt", "allerede behandlet"]);
  assert.equal(sql("SELECT status FROM betal_traek WHERE ordre = 'svt-samtidig-2'")[0].status, "betalt");
});
