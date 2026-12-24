// Plus og Pro betalt med MobilePay hver måned (api/_betaling.php, Vipps MobilePays Recurring API; Asger 10/12-2026, før
// QuickPay). Kører på en kopi af api/ med sin egen SQLite-database og et falsk MobilePay-API, der svarer som det rigtige
// (https://developer.vippsmobilepay.com/api/recurring/) og husker, hvad det blev bedt om. Kræver php.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { createHash, createHmac } from "node:crypto";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const fri = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const PORT = await fri(), MP_PORT = await fri();
const API = `http://127.0.0.1:${PORT}/api/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-betal-"));
const NOEGLER = { client_id: "test-klient", client_secret: "test-hemmelighed", abonnement_noegle: "test-ocp", msn: "123456" };
const WEBHOOK_HEMMELIGHED = "test-webhook-hemmelighed";
let php, mpServer;

// ---------- Falsk MobilePay ----------
const kald = []; // alle forespørgsler: { metode, sti, hoveder, krop }
let naesteId = 1000;
const aftaler = {}; // agreementId => aftale
const traek_ = {};  // chargeId => træk
// traekFejl: HTTP-koden, MobilePay svarer på POST .../charges (null = 201). gikIgennem: om trækket alligevel blev oprettet.
let traekFejl = null, gikIgennem = false;
mpServer = httpServer((req, res) => {
  let raa = "";
  req.on("data", (d) => (raa += d));
  req.on("end", () => {
    const krop = raa ? JSON.parse(raa) : {};
    kald.push({ metode: req.method, sti: req.url, hoveder: req.headers, krop });
    const send = (kode, j) => { res.writeHead(kode, { "Content-Type": "application/json" }); res.end(j === undefined ? "" : JSON.stringify(j)); };
    let m;
    if (req.method === "POST" && req.url === "/accesstoken/get") return send(200, { token_type: "Bearer", expires_in: "3600", access_token: "test-token" });
    if (req.method === "POST" && req.url === "/webhooks/v1/webhooks") return send(201, { id: "wh-1", secret: WEBHOOK_HEMMELIGHED });
    if (req.method === "POST" && req.url === "/recurring/v3/agreements") {
      const id = "agr_" + ++naesteId;
      aftaler[id] = { id, status: "PENDING", ...krop };
      return send(201, { agreementId: id, vippsConfirmationUrl: `https://pay.mobilepay.dk/aftale/${id}` });
    }
    if ((m = req.url.match(/^\/recurring\/v3\/agreements\/([^/]+)$/))) {
      const a = aftaler[m[1]];
      if (!a) return send(404, { title: "Not found" });
      if (req.method === "GET") return send(200, a);
      if (req.method === "PATCH") {
        if (krop.status === "STOPPED") { a.status = "STOPPED"; for (const t of Object.values(traek_)) if (t.agreementId === a.id && ["PENDING", "DUE"].includes(t.status)) t.status = "CANCELLED"; }
        return send(204);
      }
    }
    if (req.method === "POST" && (m = req.url.match(/^\/recurring\/v3\/agreements\/([^/]+)\/charges$/))) {
      const nyt = () => (traek_[krop.orderId] = { id: krop.orderId, agreementId: m[1], status: "PENDING", ...krop });
      if (traekFejl) {
        if (gikIgennem) nyt();
        return send(traekFejl, { title: traekFejl >= 500 ? "Service unavailable" : "Bad request", detail: traekFejl >= 500 ? "Prøv igen" : "Charge is requested for non-active agreement" });
      }
      if (aftaler[m[1]]?.status !== "ACTIVE") return send(400, { detail: "Charge is requested for non-active agreement" });
      return send(201, { chargeId: nyt().id });
    }
    if (req.method === "GET" && (m = req.url.match(/^\/recurring\/v3\/agreements\/([^/]+)\/charges\/([^/]+)$/))) {
      return traek_[m[2]] ? send(200, traek_[m[2]]) : send(404, { title: "Not found" });
    }
    send(404, { title: "Not found" });
  });
});

// ---------- Hjælpere ----------
const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const kaldPhpAsync = async (kode) => (await promisify(execFile)("php", ["-r", kode], { cwd: join(SITE, "api") })).stdout;
const pdo = `$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite');`;
const sql = (s) => JSON.parse(kaldPhp(`${pdo} echo json_encode($p->query(${JSON.stringify(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const koer = (s) => kaldPhp(`${pdo} $p->exec(${JSON.stringify(s)});`);
// Det daglige job kalder det falske MobilePay, så PHP må ikke blokere Node, mens det kører
const traek = async () => JSON.parse(await kaldPhpAsync(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php'; echo json_encode(betal_maaske_traek(true));`));
const dag = (plus = 0) => new Date(Date.now() + plus * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const post = (sti, data = {}, cookie = "") => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const mig = async (c) => (await fetch(API + "mig.php", { headers: { cookie: c } })).json();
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
// MobilePays webhook til api/betal-svar.php, signeret som beskrevet i Webhooks API (request-authentication)
const webhook = (haendelse, hemmelighed = WEBHOOK_HEMMELIGHED, snyd = {}) => {
  const krop = JSON.stringify({ msn: NOEGLER.msn, occurred: new Date().toISOString(), ...haendelse });
  const sti = "/api/betal-svar.php", vaert = `127.0.0.1:${PORT}`, dato = new Date().toUTCString();
  const indhold = createHash("sha256").update(snyd.krop ?? krop).digest("base64");
  const sig = createHmac("sha256", hemmelighed).update(`POST\n${sti}\n${dato};${vaert};${indhold}`).digest("base64");
  return fetch(API + "betal-svar.php", { method: "POST", body: krop, headers: { "Content-Type": "application/json", "x-ms-date": dato, "x-ms-content-sha256": indhold,
    Authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${sig}` } });
};
const aftale = (email) => sql(`SELECT a.* FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE b.email = '${email}' ORDER BY a.id DESC`)[0];
const abonnent = (email) => sql(`SELECT * FROM abonnenter WHERE email = '${email}'`)[0];
// Læseren godkender den seneste aftale i appen, og webhooken melder det
const godkend = async (email) => {
  const a = aftale(email);
  aftaler[a.qp_id].status = "ACTIVE";
  return webhook({ agreementId: a.qp_id, eventType: "recurring.agreement-activated.v1" });
};
// MobilePay afgør et træk, og webhooken melder det
const afgoer = (t, status, mere = {}) => {
  Object.assign(traek_[t.ordre], { status, ...mere });
  return webhook({ agreementId: traek_[t.ordre].agreementId, chargeId: t.ordre, eventType: status === "CHARGED" ? "recurring.charge-captured.v1" : "recurring.charge-failed.v1" });
};
// Det daglige træk, når det må fejle: giver fejlteksten (eller null) i stedet for at kaste
const traekMedFejl = async () => { try { await traek(); return null; } catch (e) { return String(e.stdout || "") + String(e.stderr || ""); } };
const sidsteTraek = (email) => sql(`SELECT t.* FROM betal_traek t JOIN abonnenter b ON b.id = t.abonnent_id WHERE b.email = '${email}' ORDER BY t.id DESC`)[0];
const oprettede = () => kald.filter((k) => k.metode === "POST" && /\/charges$/.test(k.sti));

before(async () => {
  await new Promise((ok) => mpServer.listen(MP_PORT, "127.0.0.1", ok));
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune"));
  writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }, { navn: "Odsherred", slug: "odsherred" }, { navn: "Aarhus", slug: "aarhus" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test'], 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test'], 'mobilepay' => ['client_id' => '${NOEGLER.client_id}', 'client_secret' => '${NOEGLER.client_secret}', 'abonnement_noegle' => '${NOEGLER.abonnement_noegle}', 'msn' => '${NOEGLER.msn}', 'api_url' => 'http://127.0.0.1:${MP_PORT}', 'test' => false]];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  await post("mig.php"); // opretter tabellerne
  koer("INSERT INTO indstillinger (noegle, vaerdi) VALUES ('pakker:aaben', '1')");
});
after(() => { php?.kill(); mpServer?.close(); rmSync(SITE, { recursive: true, force: true }); });

test("er MobilePay ikke slået til i Hub, bestilles der med faktura som før", async () => {
  const c = await laeser("faktura@example.test");
  const r = await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.betal_url, undefined);
  assert.equal(j.pakke, "plus");
  assert.equal(kald.length, 0, "MobilePay blev ikke spurgt");
  assert.match(mail("faktura@example.test"), /Du får en faktura på 29 kr\./);
});

test("Hub slår MobilePay til og registrerer webhooken hos MobilePay én gang", async () => {
  // Redaktionen logger ind via første gang-siden, som i tests/integration/konto.test.mjs
  assert.equal((await post("admin/start.php")).status, 200);
  const token = mail("a@example.test").match(/adgang\.html\?token=([a-f0-9]{64})/)[1];
  const sat = await post("adgang.php", { token, handling: "saet", adgangskode: "redaktionens-egen-" + PORT });
  assert.equal(sat.status, 200);
  const admin = cookie(sat);
  const r = await post("admin/pakker.php", { handling: "betaling", til: true }, admin);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.kort.slaaet_til, true);
  assert.equal(j.kort.webhook, true);
  const reg = kald.filter((k) => k.sti === "/webhooks/v1/webhooks");
  assert.equal(reg.length, 1);
  assert.equal(reg[0].krop.url, API + "betal-svar.php");
  for (const h of ["recurring.agreement-activated.v1", "recurring.agreement-stopped.v1", "recurring.charge-captured.v1", "recurring.charge-failed.v1"]) assert.ok(reg[0].krop.events.includes(h), h);
  assert.equal(reg[0].hoveder.authorization, "Bearer test-token");
  // Slås det til igen, registreres webhooken ikke en gang til
  await post("admin/pakker.php", { handling: "betaling", til: true }, admin);
  assert.equal(kald.filter((k) => k.sti === "/webhooks/v1/webhooks").length, 1);
});

test("slået til: Bestil opretter en aftale hos MobilePay, og pakken skifter ikke endnu", async () => {
  const c = await laeser("mp@example.test");
  assert.equal((await mig(c)).pakker.kort, true);
  assert.equal((await (await fetch(API + "pakker.php")).json()).kort, true);
  const r = await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "odsherred"] }, c);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.betal_url, /^https:\/\/pay\.mobilepay\.dk\/aftale\/agr_/);
  assert.equal(abonnent("mp@example.test").pakke, null, "først Pro, når aftalen er godkendt i appen");
  const [token, opret] = kald.slice(-2);
  assert.equal(token.sti, "/accesstoken/get");
  assert.equal(token.hoveder.client_id, NOEGLER.client_id);
  assert.equal(token.hoveder.client_secret, NOEGLER.client_secret);
  assert.equal(token.hoveder["ocp-apim-subscription-key"], NOEGLER.abonnement_noegle);
  assert.equal(opret.metode + " " + opret.sti, "POST /recurring/v3/agreements");
  assert.equal(opret.hoveder.authorization, "Bearer test-token");
  assert.equal(opret.hoveder["ocp-apim-subscription-key"], NOEGLER.abonnement_noegle);
  assert.equal(opret.hoveder["merchant-serial-number"], NOEGLER.msn);
  assert.ok(opret.hoveder["idempotency-key"], "MobilePay kræver Idempotency-Key");
  assert.deepEqual(opret.krop.pricing, { type: "LEGACY", amount: 9900, currency: "DKK" }, "beløbet er i øre");
  assert.deepEqual(opret.krop.interval, { unit: "MONTH", count: 1 });
  assert.equal(opret.krop.initialCharge, undefined, "der trækkes intet, når aftalen godkendes");
  assert.match(opret.krop.merchantRedirectUrl, /min\/\?betaling=ok$/);
  assert.match(opret.krop.merchantAgreementUrl, /min\/$/);
  assert.ok(opret.krop.productName.length <= 45);
  assert.ok(opret.krop.productDescription.length <= 100);
  assert.equal(opret.krop.externalId, aftale("mp@example.test").ordre);
  assert.equal(aftale("mp@example.test").qp_id, Object.keys(aftaler).at(-1));
  assert.equal((await mig(c)).betaling_venter, true, "Min avis ved, at aftalen venter på godkendelse");
});

test("webhooks uden gyldig signatur afvises og ændrer intet", async () => {
  const a = aftale("mp@example.test");
  aftaler[a.qp_id].status = "ACTIVE";
  const h = { agreementId: a.qp_id, eventType: "recurring.agreement-activated.v1" };
  assert.equal((await webhook(h, "forkert-hemmelighed")).status, 403);
  assert.equal((await webhook(h, WEBHOOK_HEMMELIGHED, { krop: "{}" })).status, 403, "indholdets hash passer ikke");
  assert.equal((await fetch(API + "betal-svar.php", { method: "POST", body: JSON.stringify(h) })).status, 403, "uden signatur");
  assert.equal(abonnent("mp@example.test").pakke, null);
  assert.equal(aftale("mp@example.test").status, "oprettet");
  aftaler[a.qp_id].status = "PENDING";
});

test("en godkendt aftale giver pakken og kommunerne, og læseren får en kvittering uden faktura", async () => {
  const r = await godkend("mp@example.test");
  assert.equal((await r.json()).udfald, "aktiv");
  const b = abonnent("mp@example.test");
  assert.equal(b.pakke, "pro");
  assert.equal(b.kommuner, "København, Odsherred");
  assert.equal(aftale("mp@example.test").metode, "MobilePay");
  const m = mail("mp@example.test");
  assert.match(m, /Første gang trækkes beløbet/);
  assert.match(m, /med MobilePay/);
  assert.doesNotMatch(m, /faktura/i);
  // Samme hændelse igen (MobilePay prøver igen ved fejl) gør ingenting
  assert.equal((await (await godkend("mp@example.test")).json()).udfald, "allerede aktiv");
});

test("kommer læseren tilbage fra MobilePay, skifter pakken med det samme, også uden webhook", async () => {
  const m = "tilbage@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  aftaler[aftale(m).qp_id].status = "ACTIVE";
  const j = await mig(c);
  assert.equal(j.pakke, "plus");
  assert.equal(j.betaling.metode, "MobilePay");
  assert.equal(j.betaling_venter, false);
});

test("en afvist eller udløbet aftale giver ingen pakke, og Min avis holder op med at vente", async () => {
  const m = "afvist-aftale@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  const a = aftale(m);
  aftaler[a.qp_id].status = "STOPPED"; // læseren trykkede Afvis i appen
  assert.equal((await (await webhook({ agreementId: a.qp_id, eventType: "recurring.agreement-rejected.v1" })).json()).udfald, "afbrudt");
  assert.equal(abonnent(m).pakke, null);
  assert.equal(aftale(m).status, "afbrudt");
  assert.equal((await mig(c)).betaling_venter, false);
  // En aftale, ingen godkender, udløber hos MobilePay og lægges væk af det daglige job
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  aftaler[aftale(m).qp_id].status = "EXPIRED";
  koer(`UPDATE betal_aftaler SET oprettet = '2026-01-01T00:00:00Z' WHERE id = ${aftale(m).id}`);
  await traek();
  assert.equal(aftale(m).status, "afbrudt");
  assert.equal(abonnent(m).pakke, null);
});

test("testmiljøet bruges kun, når _konfig.php siger 'test' => true", () => {
  const url = (test) => kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php'; unset($K['mobilepay']['api_url']); $K['mobilepay']['test'] = ${test}; echo mp_url();`);
  assert.equal(url("false"), "https://api.vipps.no");
  assert.equal(url("true"), "https://apitest.vipps.no");
});

test("intet træk i fortrydelsesperioden; derefter ét træk, og ikke igen, før næste måned", async () => {
  const m = "mp@example.test";
  const foer = oprettede().length;
  await traek();
  assert.equal(oprettede().length, foer, "fortrydelsesfristen løber");
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  assert.equal((await traek()).trukket, 1);
  const r = kald.at(-1);
  assert.equal(r.sti, `/recurring/v3/agreements/${aftale(m).qp_id}/charges`);
  assert.equal(r.krop.amount, 9900);
  assert.equal(r.krop.transactionType, "DIRECT_CAPTURE");
  assert.equal(r.krop.due, dag(1), "et træk skal oprettes mindst en dag før, det forfalder");
  assert.ok(r.krop.retryDays >= 0 && r.krop.retryDays <= 14);
  assert.ok(r.krop.description && r.krop.description.length <= 100);
  assert.match(r.krop.orderId, /^[a-zA-Z0-9_-]{1,64}$/);
  assert.equal(r.hoveder["idempotency-key"], r.krop.orderId, "sendes trækket igen, laver MobilePay ikke et nyt");
  assert.equal((await traek()).afventer, 1, "et træk, der afventer svar, sendes ikke igen");
  const t = sidsteTraek(m);
  assert.equal(t.periode_fra, dag(-15));
  assert.equal(t.qp_id, t.ordre);
  assert.equal((await (await afgoer(t, "CHARGED")).json()).udfald, "betalt");
  const naeste = new Date(dag(-15)); naeste.setMonth(naeste.getMonth() + 1);
  assert.equal(aftale(m).betalt_til.slice(0, 7), naeste.toISOString().slice(0, 7), "betalt en måned frem");
  assert.equal((await traek()).trukket, 0, "intet nyt træk, før måneden er gået");
});

test("trækket oprettes dagen før betalingsdagen", async () => {
  const m = "mp@example.test";
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(2)}' WHERE id = ${aftale(m).id}`);
  assert.equal((await traek()).trukket, 0, "to dage før: ikke endnu");
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(1)}' WHERE id = ${aftale(m).id}`);
  assert.equal((await traek()).trukket, 1);
  assert.equal(kald.at(-1).krop.due, dag(1));
  await afgoer(sidsteTraek(m), "CHARGED");
});

test("afviste træk: mail, nyt forsøg efter pausen, og Gratis efter tre", async () => {
  const m = "mp@example.test";
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  const afvis = async () => {
    assert.equal((await traek()).trukket, 1);
    const s = await afgoer(sidsteTraek(m), "FAILED", { failureReason: "user_action_required" });
    return (await s.json()).udfald;
  };
  assert.equal(await afvis(), "afvist");
  assert.equal(aftale(m).fejl, 1);
  assert.match(aftale(m).sidste_fejl, /user_action_required/);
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
  const stop = kald.at(-1);
  assert.equal(stop.metode + " " + stop.sti, `PATCH /recurring/v3/agreements/${aftale(m).qp_id}`, "aftalen er stoppet hos MobilePay");
  assert.deepEqual(stop.krop, { status: "STOPPED" });
  assert.ok(stop.hoveder["idempotency-key"]);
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
  assert.equal(kald.at(-1).sti, `/recurring/v3/agreements/${gammel.qp_id}`);
  assert.equal(aftaler[gammel.qp_id].status, "STOPPED");
  // Webhooken om den gamle aftale, som vi selv stoppede, rører ikke pakken
  assert.equal((await (await webhook({ agreementId: gammel.qp_id, eventType: "recurring.agreement-stopped.v1" })).json()).udfald, "allerede opsagt");
  assert.equal(abonnent(m).pakke, "plus");
});

test("Opsig stopper aftalen hos MobilePay med det samme", async () => {
  const m = "skift@example.test";
  const c = cookie(await post("login.php", { email: m, adgangskode: "prøve-kode-" + PORT }));
  const a = aftale(m);
  const r = await post("pakke.php", { pakke: "gratis", kommuner: ["koebenhavn"] }, c);
  assert.equal(r.status, 200);
  assert.equal(aftale(m).status, "opsagt");
  assert.equal(kald.at(-1).metode + " " + kald.at(-1).sti, `PATCH /recurring/v3/agreements/${a.qp_id}`);
  assert.equal(aftaler[a.qp_id].status, "STOPPED");
  assert.match(mail(m), /Vi har stoppet din betalingsaftale|betaler ingenting/);
});

test("stopper læseren aftalen i MobilePay-appen, går de tilbage til Gratis", async () => {
  const m = "app-stop@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "aarhus"] }, c);
  await godkend(m);
  const a = aftale(m);
  aftaler[a.qp_id].status = "STOPPED";
  const r = await webhook({ agreementId: a.qp_id, eventType: "recurring.agreement-stopped.v1", actor: "USER" });
  assert.equal((await r.json()).udfald, "stoppet af læseren");
  assert.equal(aftale(m).status, "opsagt");
  assert.equal(abonnent(m).pakke, null);
  assert.equal(abonnent(m).kommuner, "København");
  assert.match(mail(m), /Du har fortrudt Pro|betaler ingenting/, "inden for de 14 dage er det en fortrydelse");
  // Gik webhooken tabt, opdager det daglige job det, når trækket afvises, og læseren får ingen mail om en afvist betaling
  const m2 = "app-stop2@example.test";
  const c2 = await laeser(m2);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c2);
  await godkend(m2);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m2}'`);
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m2).id}`);
  aftaler[aftale(m2).qp_id].status = "STOPPED";
  await traek();
  assert.equal(sidsteTraek(m2).status, "ikke_sendt");
  assert.equal(aftale(m2).fejl, 0);
  assert.equal(abonnent(m2).pakke, null);
  assert.doesNotMatch(mail(m2), /Vi kunne ikke trække/);
  assert.match(mail(m2), /Du har opsagt/);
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
  assert.equal(aftaler[a.qp_id].status, "STOPPED");
});

test("månederne følger bestillingsdagen, også når en måned er kortere", () => {
  const ud = kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_betaling.php'; echo json_encode([plus_maaned('2027-01-31'), plus_maaned('2027-02-28', '2027-01-31'), plus_maaned('2027-12-15'), betal_foerste_traek('2027-01-20')]);`);
  assert.deepEqual(JSON.parse(ud), ["2027-02-28", "2027-03-31", "2028-01-15", "2027-02-04"]);
});

test("svarer MobilePay ikke på et træk, tæller det ikke som afvist og trækkes ikke igen, før det er slået op", async () => {
  const m = "netfejl@example.test";
  const c = await laeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  const traekSendt = () => oprettede().filter((k) => k.sti === `/recurring/v3/agreements/${aftale(m).qp_id}/charges`).length;

  // 1. MobilePay svarer 503, men har faktisk oprettet trækket, som så bliver betalt
  traekFejl = 503; gikIgennem = true;
  assert.match(await traekMedFejl(), /MobilePay 503/, "fejlen vises under Drift");
  let t = sidsteTraek(m);
  assert.equal(t.status, "afventer");
  assert.equal(t.qp_id, "");
  assert.equal(aftale(m).fejl, 0, "tæller ikke med i de tre forsøg");
  assert.doesNotMatch(mail(m), /Vi kunne ikke trække/, "ingen forkert mail om afvist betaling");
  traekFejl = null; gikIgennem = false;
  assert.equal((await traek()).afventer, 1, "trækkes ikke igen, mens det afventer");
  assert.equal(traekSendt(), 1);
  traek_[t.ordre].status = "CHARGED";
  koer(`UPDATE betal_traek SET oprettet = '2026-01-01T00:00:00Z' WHERE id = ${t.id}`);
  assert.equal((await traek()).trukket, 0);
  t = sidsteTraek(m);
  assert.equal(t.status, "betalt", "fundet på ordrenummeret");
  assert.ok(t.qp_id);
  assert.equal(traekSendt(), 1, "ikke trukket to gange");
  assert.ok(aftale(m).betalt_til > dag(0));

  // 2. MobilePay svarer 503, og trækket nåede aldrig frem: det sendes igen uden at tælle som afvist
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  traekFejl = 503;
  await traekMedFejl();
  traekFejl = null;
  koer(`UPDATE betal_traek SET oprettet = '2026-01-01T00:00:00Z' WHERE id = ${sidsteTraek(m).id}`);
  assert.equal((await traek()).trukket, 1, "sendt igen");
  assert.equal(sql(`SELECT status FROM betal_traek WHERE abonnent_id = ${abonnent(m).id} ORDER BY id`).map((r) => r.status).join(","), "betalt,ikke_sendt,afventer");
  assert.equal(aftale(m).fejl, 0);

  // 3. MobilePay siger nej (4xx) til en aktiv aftale: det er et afvist træk med mail
  await afgoer(sidsteTraek(m), "CHARGED");
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${aftale(m).id}`);
  traekFejl = 400;
  assert.equal((await traek()).trukket, 1);
  traekFejl = null;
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
  const foer = oprettede().length;
  await traek();
  assert.equal(oprettede().length, foer, "den første frist løber stadig");
  // Frem og tilbage forlænger ikke fristen: efter dag 14 trækkes den nye pris
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m}'`);
  assert.equal((await traek()).trukket, 1);
  assert.equal(kald.at(-1).krop.amount, 9900, "Pro-prisen");
  assert.equal(kald.at(-1).sti, `/recurring/v3/agreements/${pro.qp_id}/charges`);
  // 2) Skift tilbage til Plus, mens Pro-trækket afventer svar: perioden trækkes ikke igen, og betales det, følger det med
  const t = sidsteTraek(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const plus2 = aftale(m);
  assert.notEqual(plus2.id, pro.id);
  assert.equal(abonnent(m).pakke_fra, dag(-15));
  assert.equal((await traek()).afventer, 1, "trækket på den gamle aftale afventer stadig");
  traek_[t.ordre].status = "CHARGED"; // betalt hos MobilePay, før aftalen blev stoppet
  assert.equal((await (await webhook({ agreementId: pro.qp_id, chargeId: t.ordre, eventType: "recurring.charge-captured.v1" })).json()).udfald, "betalt");
  const betaltTil = sql(`SELECT betalt_til FROM betal_aftaler WHERE id = ${pro.id}`)[0].betalt_til;
  assert.ok(betaltTil > dag(0));
  assert.equal(aftale(m).betalt_til, betaltTil, "den betalte måned følger med til Plus");
  const foer2 = oprettede().length;
  assert.equal((await traek()).trukket, 0);
  assert.equal(oprettede().length, foer2, "intet nyt træk, før den betalte måned er gået");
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

test("fra faktura til MobilePay: de fakturerede måneder trækkes ikke igen (fund C, Testpipeline 9/12)", async () => {
  const fakturaPlus = async (m, dageSiden) => {
    koer("UPDATE indstillinger SET vaerdi = '0' WHERE noegle = 'betaling:kort'");
    const c = await laeser(m);
    await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
    koer(`UPDATE abonnenter SET pakke_fra = '${dag(-dageSiden)}' WHERE email = '${m}'`);
    koer("UPDATE indstillinger SET vaerdi = '1' WHERE noegle = 'betaling:kort'");
    return c;
  };
  // Faktura-Plus i to måneder, så Pro med MobilePay: MobilePay tager over fra næste betalingsdag efter i dag
  const m = "faktura-mp@example.test";
  const c = await fakturaPlus(m, 61);
  assert.ok((await (await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c)).json()).betal_url);
  await godkend(m);
  assert.equal(abonnent(m).pakke_fra, dag(-61));
  const til = aftale(m).betalt_til;
  assert.ok(til > dag(0) && til <= dag(31), `betalt_til ${til} er næste betalingsdag`);
  const foer = oprettede().length;
  const traekket = (await traek()).trukket;
  // Falder næste betalingsdag i morgen, oprettes trækket for den måned i dag; ellers intet træk
  if (til > dag(1)) assert.equal(traekket, 0, "intet træk for måneder, der er faktureret");
  assert.ok(oprettede().slice(foer).every((k) => k.krop.due >= til), "intet træk forfalder, før fakturaen slipper");
  // Samme for Skift betaling med samme pakke (faktura-Plus til MobilePay-Plus)
  const m2 = "faktura-mp2@example.test";
  const c2 = await fakturaPlus(m2, 45);
  assert.ok((await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"], nyt_kort: true }, c2)).json()).betal_url);
  await godkend(m2);
  assert.ok(aftale(m2).betalt_til > dag(0));
  // Løber fristen endnu, er intet faktureret: MobilePay betaler fra bestillingsdagen, når fristen er udløbet
  const m3 = "faktura-mp3@example.test";
  const c3 = await fakturaPlus(m3, 3);
  await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn"] }, c3);
  await godkend(m3);
  assert.equal(aftale(m3).betalt_til, null);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-15)}' WHERE email = '${m3}'`);
  await traek();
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
  await godkend(m); // stopper Plus-aftalen, og MobilePay annullerer trækket, der ikke var gennemført
  assert.equal(traek_[t.ordre].status, "CANCELLED");
  const s = await webhook({ agreementId: traek_[t.ordre].agreementId, chargeId: t.ordre, eventType: "recurring.charge-canceled.v1" });
  assert.equal((await s.json()).udfald, "afvist");
  assert.equal((await traek()).trukket, 1, "den nye aftale trækker med det samme");
  assert.equal(kald.at(-1).krop.amount, 9900);
});

// To svar på samme tid (læseren kommer tilbage, og webhooken melder): det andet kald kører helt færdigt, lige før det første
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
  echo json_encode($ud);`], { cwd: join(SITE, "api"), input: JSON.stringify(payload) }).toString());
const antal = (tekst, re) => tekst.split(re).length - 1;

test("to samtidige svar: kun det ene aktiverer aftalen eller afgør trækket", async () => {
  const m = "samtidig@example.test";
  const c = await laeser(m);
  assert.equal((await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c)).status, 200);
  const a = aftale(m);
  const foerKald = kald.length;
  const ud = samtidig("betal_aftale_svar", "UPDATE betal_aftaler SET status = 'aktiv'", { id: a.qp_id, status: "ACTIVE" });
  assert.deepEqual(ud, ["aktiv", "allerede behandlet"]);
  assert.equal(abonnent(m).pakke, "plus");
  assert.equal(antal(mail(m), /Første gang trækkes beløbet/g), 1, "én kvittering");
  assert.equal(kald.length, foerKald, "ingen opsigelser hos MobilePay");

  // Et afvist træk tæller kun én gang og giver én mail
  const traek = (ordre) => koer(`INSERT INTO betal_traek (aftale_id, abonnent_id, qp_id, ordre, beloeb, periode_fra, status, oprettet) VALUES (${a.id}, ${a.abonnent_id}, '${ordre}', '${ordre}', 2900, '2027-01-01', 'afventer', '2026-12-09T00:00:00Z')`);
  traek("svt-samtidig-1");
  const afvist = samtidig("betal_traek_svar", "UPDATE betal_traek SET status = 'afvist'", { id: "svt-samtidig-1", status: "FAILED", failureReason: "user_action_required" });
  assert.deepEqual(afvist, ["afvist", "allerede behandlet"]);
  assert.equal(+aftale(m).fejl, 1);
  assert.equal(antal(mail(m), /Vi kunne ikke trække betalingen/g), 1, "én mail om det afviste træk");

  // Et betalt træk afgøres også kun én gang
  traek("svt-samtidig-2");
  const betalt = samtidig("betal_traek_svar", "UPDATE betal_traek SET status = 'betalt'", { id: "svt-samtidig-2", status: "CHARGED" });
  assert.deepEqual(betalt, ["betalt", "allerede behandlet"]);
  assert.equal(sql("SELECT status FROM betal_traek WHERE ordre = 'svt-samtidig-2'")[0].status, "betalt");
});

// Opsigelse efter fortrydelsesfristen: pakken gælder resten af den betalte periode (Asger 10/12-2026, salgsbetingelser.html)
// Mange læsere fra samme adresse: grænsen for tilmeldinger pr. time (api/tilmeld.php) nulstilles for disse tests
const nyLaeser = (email) => { koer("DELETE FROM forsoeg WHERE noegle LIKE 'tilmeld:%'"); return laeser(email); };
const udloeb = () => Number(kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_pakker.php'; echo pakker_udloeb(db());`));

test("opsiger man efter fristen med MobilePay, beholder man pakken til udgangen af den betalte periode", async () => {
  const m = "behold@example.test";
  const c = await nyLaeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn", "aarhus"] }, c);
  await godkend(m);
  const a = aftale(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m}'`);
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(10)}' WHERE id = ${a.id}`);
  const r = await (await post("pakke.php", { pakke: "gratis", kommuner: ["aarhus"] }, c)).json();
  assert.equal(r.pakke, "plus", "pakken gælder stadig");
  assert.equal(r.pakke_slut, dag(9), "til og med dagen før den første ubetalte dag");
  assert.equal(r.fortrudt, false);
  assert.equal(aftale(m).status, "opsagt", "der trækkes ikke mere");
  assert.equal(aftaler[a.qp_id].status, "STOPPED");
  const b = abonnent(m);
  assert.equal(b.pakke, "plus");
  assert.equal(b.kommuner, "København, Aarhus", "kommunerne bliver perioden ud");
  assert.equal(b.slut_kommune, "Aarhus");
  assert.match(mail(m), /Du har Plus til og med/);
  assert.match(mail("mansa@sagsvagt.dk"), new RegExp(`${m} har opsagt Plus .* og beholder den til og med`));
  const ms = await mig(c);
  assert.equal(ms.pakke_slut, dag(9));
  assert.equal(ms.fortryd_til, null);
  // Intet træk for en opsagt aftale
  const foer = oprettede().length;
  await traek();
  assert.equal(oprettede().length, foer);
  // Skift af kommuner i perioden gør ikke opsigelsen om og sender ikke til MobilePay
  const k = await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn", "odense"] }, c)).json();
  assert.equal(k.betal_url, undefined);
  assert.equal(k.pakke_slut, dag(9));
  assert.equal(abonnent(m).pakke_slut, dag(9));
  // Når perioden er slut, går læseren til Gratis med den kommune, de valgte ved opsigelsen
  assert.equal(udloeb(), 0, "ikke før perioden er slut");
  koer(`UPDATE abonnenter SET pakke_slut = '${dag(-1)}' WHERE email = '${m}'`);
  assert.equal(udloeb(), 1);
  const efter = abonnent(m);
  assert.equal(efter.pakke, null);
  assert.equal(efter.kommuner, "Aarhus");
  assert.equal(efter.pakke_slut, null);
  assert.equal(efter.pakke_fra, null);
});

test("Fortsæt i perioden giver en ny aftale, og det betalte trækkes ikke igen", async () => {
  const m = "fortsaet@example.test";
  const c = await nyLaeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m}'`);
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(10)}' WHERE id = ${aftale(m).id}`);
  await post("pakke.php", { pakke: "gratis", kommuner: ["koebenhavn"] }, c);
  assert.equal(abonnent(m).pakke_slut, dag(9));
  const r = await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"], fortsaet: true }, c)).json();
  assert.ok(r.betal_url, "en ny aftale i MobilePay, fordi den gamle er stoppet");
  assert.equal(abonnent(m).pakke_slut, dag(9), "opsagt, indtil den nye aftale er godkendt");
  await godkend(m);
  const b = abonnent(m);
  assert.equal(b.pakke, "plus");
  assert.equal(b.pakke_slut, null, "ikke opsagt længere");
  assert.equal(b.pakke_fra, dag(-40), "bestillingsdagen er den samme");
  assert.ok(aftale(m).betalt_til > dag(0), "den betalte periode trækkes ikke igen");
});

test("stopper læseren aftalen i appen efter fristen, gælder pakken også perioden ud", async () => {
  const m = "app-behold@example.test";
  const c = await nyLaeser(m);
  await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "aarhus"] }, c);
  await godkend(m);
  const a = aftale(m);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m}'`);
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(5)}' WHERE id = ${a.id}`);
  aftaler[a.qp_id].status = "STOPPED";
  assert.equal((await (await webhook({ agreementId: a.qp_id, eventType: "recurring.agreement-stopped.v1", actor: "USER" })).json()).udfald, "stoppet af læseren");
  const b = abonnent(m);
  assert.equal(b.pakke, "pro");
  assert.equal(b.pakke_slut, dag(4));
  assert.equal(b.slut_kommune, "København");
  assert.match(mail(m), /Du har Pro til og med/);
  // Er der ikke betalt for mere end i dag, går man til Gratis med det samme
  const m2 = "app-ubetalt@example.test";
  const c2 = await nyLaeser(m2);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c2);
  await godkend(m2);
  const a2 = aftale(m2);
  koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m2}'`);
  koer(`UPDATE betal_aftaler SET betalt_til = '${dag(0)}' WHERE id = ${a2.id}`);
  aftaler[a2.qp_id].status = "STOPPED";
  await webhook({ agreementId: a2.qp_id, eventType: "recurring.agreement-stopped.v1", actor: "USER" });
  assert.equal(abonnent(m2).pakke, null);
  assert.equal(abonnent(m2).pakke_slut, null);
});

test("med faktura: opsigelse efter fristen gælder til næste fakturadag, og Fortsæt gør den om", async () => {
  koer("UPDATE indstillinger SET vaerdi = '0' WHERE noegle = 'betaling:kort'");
  try {
    const m = "faktura-behold@example.test";
    const c = await nyLaeser(m);
    const bestil = await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c)).json();
    assert.equal(bestil.betal_url, undefined, "faktura, ikke MobilePay");
    // Bestilt for 40 dage siden: fakturaen for anden måned dækker til to måneder efter bestillingsdagen
    const fra = new Date(Date.now() - 40 * 864e5), til = new Date(fra); til.setMonth(til.getMonth() + 2);
    const tilDag = til.toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
    koer(`UPDATE abonnenter SET pakke_fra = '${dag(-40)}' WHERE email = '${m}'`);
    const r = await (await post("pakke.php", { pakke: "gratis", kommuner: ["koebenhavn"] }, c)).json();
    assert.equal(r.pakke, "plus");
    assert.ok(r.pakke_slut > dag(0) && r.pakke_slut < tilDag, `${r.pakke_slut} ligger før ${tilDag}`);
    assert.match(mail(m), /Du får ikke flere fakturaer/);
    assert.match(mail("mansa@sagsvagt.dk"), /Send ikke flere fakturaer efter perioden/);
    const f = await (await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"], fortsaet: true }, c)).json();
    assert.equal(f.pakke_slut, null);
    assert.equal(f.fortsat, true);
    assert.equal(abonnent(m).pakke_slut, null);
    assert.equal(abonnent(m).pakke_fra, dag(-40));
    assert.match(mail("mansa@sagsvagt.dk"), new RegExp(`${m} har gjort opsigelsen af Plus om`));
  } finally { koer("UPDATE indstillinger SET vaerdi = '1' WHERE noegle = 'betaling:kort'"); }
});

// Gratis pakke fra redaktionen, fx til moddebattører (Asger 10/12-2026): gives i Hub ud fra e-mailen
const redaktion = async () => cookie(await post("login.php", { email: "a@example.test", adgangskode: "redaktionens-egen-" + PORT }));
const gave = async (data) => { const r = await post("admin/pakker.php", data, await redaktion()); assert.equal(r.status, 200, await r.clone().text()); return r.json(); };
const mailsTil = (email) => readdirSync(join(SITE, "mails")).filter((f) => readFileSync(join(SITE, "mails", f), "utf8").startsWith(`To: ${email}\r\n`)).length;

test("Hub giver Pro gratis: en betalende læsers aftale stoppes, og der faktureres og trækkes intet", async () => {
  const m = "debat1@example.test";
  const c = await nyLaeser(m);
  await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c);
  await godkend(m);
  const a = aftale(m);
  const j = await gave({ handling: "gave", email: "Debat1@Example.test", pakke: "pro", note: "Moddebattør" });
  assert.equal(j.gave, "givet", "kontoen fandtes, så pakken er givet med det samme");
  assert.equal(aftale(m).status, "opsagt");
  assert.equal(aftaler[a.qp_id].status, "STOPPED", "der trækkes ikke for en gratis pakke");
  const b = abonnent(m);
  assert.equal(b.pakke, "pro");
  assert.equal(b.pakke_gave, "1");
  const ms = await mig(c);
  assert.equal(ms.pakke_gave, true);
  assert.equal(ms.fortryd_til, null, "en gave kan ikke fortrydes");
  const raekke = j.betalende.find((r) => r.email === m);
  assert.equal(raekke.gave, true);
  assert.equal(raekke.pris, 0, "ikke i fakturagrundlagets sum");
  assert.ok(j.gaver.find((g) => g.email === "debat1@example.test" && g.brugt && g.note === "Moddebattør"));
  const foer = oprettede().length;
  await traek();
  assert.equal(oprettede().length, foer, "intet træk");
  // Kommuner kan skiftes inden for Pro; en anden pakke går gennem redaktionen
  const k = await post("pakke.php", { pakke: "pro", kommuner: ["koebenhavn", "aarhus", "odsherred"] }, c);
  assert.equal(k.status, 200);
  assert.equal((await k.json()).betal_url, undefined, "ingen MobilePay for en gave");
  assert.equal(abonnent(m).kommuner, "København, Aarhus, Odsherred");
  assert.equal((await post("pakke.php", { pakke: "plus", kommuner: ["koebenhavn"] }, c)).status, 403);
  // Stopper de selv, går de til Gratis uden mails om faktura eller betaling
  const redFoer = mailsTil("mansa@sagsvagt.dk"), egneFoer = mailsTil(m);
  const s = await (await post("pakke.php", { pakke: "gratis", kommuner: ["aarhus"] }, c)).json();
  assert.equal(s.pakke, "gratis");
  assert.equal(s.pakke_gave, false);
  const efter = abonnent(m);
  assert.equal(efter.pakke, null);
  assert.equal(efter.pakke_gave, null);
  assert.equal(efter.kommuner, "Aarhus");
  assert.equal(mailsTil("mansa@sagsvagt.dk"), redFoer);
  assert.equal(mailsTil(m), egneFoer);
});

test("en gave til en e-mail uden konto venter, til kontoen er oprettet og bekræftet", async () => {
  const m = "debat2@example.test";
  const j = await gave({ handling: "gave", email: m, pakke: "pro" });
  assert.equal(j.gave, "venter");
  const g = j.gaver.find((x) => x.email === m);
  assert.equal(g.brugt, null);
  koer("DELETE FROM forsoeg WHERE noegle LIKE 'tilmeld:%'");
  const r = await post("tilmeld.php", { email: m, fornavn: "Test", efternavn: "Testesen", kommuner: "København", adgangskode: "prøve-kode-" + PORT, samtykke: true });
  assert.equal(r.status, 200);
  // Ubekræftet: ingen gave endnu, så ingen får en andens gave ved at skrive sig op med deres e-mail
  assert.equal((await mig(cookie(r))).pakke, "gratis");
  assert.equal(abonnent(m).pakke, null);
  const link = mail(m).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
  const c = cookie(await fetch(link, { method: "POST", redirect: "manual", headers: { cookie: cookie(r) } }));
  const ms = await mig(c);
  assert.equal(abonnent(m).pakke, "pro");
  assert.equal(ms.pakke_gave, true);
  assert.ok((await gave({})).gaver.find((x) => x.email === m).brugt);
});

test("Hub tager gaven tilbage, og en slettet konto tager gaven med sig", async () => {
  const venter = "debat3@example.test";
  await gave({ handling: "gave", email: venter, pakke: "pro" });
  let j = await gave({ handling: "gave_fjern", email: venter });
  assert.equal(j.gaver.find((x) => x.email === venter), undefined);
  const m = "debat4@example.test";
  const c = await nyLaeser(m);
  await gave({ handling: "gave", email: m, pakke: "pro" });
  await post("pakke.php", { pakke: "pro", kommuner: ["aarhus", "koebenhavn"] }, c);
  j = await gave({ handling: "gave_fjern", email: m });
  const b = abonnent(m);
  assert.equal(b.pakke, null);
  assert.equal(b.pakke_gave, null);
  assert.equal(b.kommuner, "Aarhus", "tilbage til Gratis med den første kommune");
  // Sletning: gaven står under e-mailen og slettes med kontoen
  const m2 = "debat5@example.test";
  await nyLaeser(m2);
  await gave({ handling: "gave", email: m2, pakke: "plus" });
  kaldPhp(`$_SERVER['REQUEST_METHOD'] = 'GET'; require '_bootstrap.php'; require '_sletning.php'; slet_abonnent(db(), ${abonnent(m2).id}, false);`);
  assert.equal(sql(`SELECT COUNT(*) n FROM pakke_gaver WHERE email = '${m2}'`)[0].n, 0);
});

test("Hub afviser en gave uden gyldig e-mail eller med Gratis", async () => {
  const a = await redaktion();
  assert.equal((await post("admin/pakker.php", { handling: "gave", email: "ikke-en-mail", pakke: "pro" }, a)).status, 400);
  assert.equal((await post("admin/pakker.php", { handling: "gave", email: "x@example.test", pakke: "gratis" }, a)).status, 400);
  assert.equal((await post("admin/pakker.php", { handling: "gave", email: "x@example.test", pakke: "pro" })).status, 403, "kun redaktionen");
});
