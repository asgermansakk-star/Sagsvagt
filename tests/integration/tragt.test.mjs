// Tilmeldingsrejsen og tragten på serveren (9/12-2026): besøgstælleren tager kun hændelser og varianter fra faste lister og
// gemmer kun optællinger; gaden fra stedsiden bliver søgeord i profilen; valget af Pro følger med gennem bekræftelsen; og
// oversigtens tragt tæller trinene. Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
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
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-tragt-"));
let php;

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const sql = (s) => JSON.parse(kaldPhp(`$p = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); echo json_encode($p->query(${JSON.stringify(s)})->fetchAll(PDO::FETCH_ASSOC));`));
const post = (sti, data = {}) => fetch(API + sti, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });
// Linket bruges i den browser, der skrev sig op; ellers skal adgangskoden vælges igen (api/bekraeft.php, sikkerhed M2)
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const bekraeft = (email, c = "") => fetch(link(email), { method: "POST", redirect: "manual", headers: { cookie: c } });
const besoeg = (data, ua = "Mozilla/5.0 (Macintosh)") => fetch(API + "besoeg.php", { method: "POST", headers: { "User-Agent": ua, "Content-Type": "text/plain" }, body: JSON.stringify(data) });
const tragt = () => sql("SELECT side, h, v, kilde, antal FROM tragt ORDER BY side, h, v, kilde");
const besoegI = () => sql("SELECT COALESCE(SUM(antal), 0) AS n FROM besoeg")[0].n;
const mail = (email) => readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((m) => m.startsWith(`To: ${email}\r\n`))
  .map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString()).at(-1);
const link = (email) => mail(email).match(/http\S+bekraeft\.php\?t=[^\s"<]+/)[0];
const vent = () => new Promise((r) => setTimeout(r, 300)); // besoeg.php svarer, før den er helt færdig

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }, { navn: "Lyngby-Taarbæk", slug: "lyngby-taarbaek" }]));
  mkdirSync(join(SITE, "sag")); writeFileSync(join(SITE, "sag", "x.html"), "<!doctype html>");
  writeFileSync(join(SITE, "vagt.html"), "<!doctype html>");
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(API); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("et besøg på en sag fra mandagsmailen tæller besøget og to hændelser: sag set og klik fra mailen", async () => {
  assert.equal((await besoeg({ s: "/sag/x.html", k: "mm" })).status, 204); await vent();
  assert.equal(besoegI(), 1);
  assert.deepEqual(tragt(), [
    { side: "sag", h: "mail-klik", v: "", kilde: "mm", antal: 1 },
    { side: "sag", h: "sag-vist", v: "", kilde: "mm", antal: 1 },
  ]);
});

test("hændelser fra siden tæller kun i tragten, kun fra listen, og ukendte varianter bliver til intet forsøg", async () => {
  const foer = besoegI();
  for (const d of [
    { s: "/vagt.html", k: "sag", h: "tilmeld-vist", v: "b" },
    { s: "/vagt.html", k: "sag", h: "tilmeld-vist", v: "b" },
    { s: "/vagt.html", k: "sag", h: "tilmeld-start", v: "c" },
    { s: "/vagt.html?email=x@example.test#tilmeld", k: "sag", h: "tilmeld-ok" },
  ]) assert.equal((await besoeg(d)).status, 204);
  // Afvises: ukendt hændelse, en hændelse, serveren selv udleder, forkert type, robot, opdigtet side
  for (const [d, ua] of [[{ s: "/vagt.html", h: "slet-alt" }], [{ s: "/vagt.html", h: "sag-vist" }], [{ s: "/vagt.html", h: ["tilmeld-ok"] }],
    [{ s: "/vagt.html", h: "tilmeld-ok" }, "Googlebot/2.1"], [{ s: "/findes-ikke.html", h: "tilmeld-ok" }]]) assert.equal((await besoeg(d, ua)).status, 204);
  await vent();
  assert.equal(besoegI(), foer, "en hændelse er ikke et besøg");
  assert.deepEqual(tragt().filter((r) => r.side === "forside"), [
    { side: "forside", h: "tilmeld-ok", v: "", kilde: "sag", antal: 1 },
    { side: "forside", h: "tilmeld-start", v: "", kilde: "sag", antal: 1 },
    { side: "forside", h: "tilmeld-vist", v: "b", kilde: "sag", antal: 2 },
  ]);
});

test("tragten gemmer kun optællinger: ingen IP-adresse, intet id, ingen adresse ud over sidetypen", () => {
  assert.deepEqual(sql("PRAGMA table_info(tragt)").map((k) => k.name), ["dato", "side", "h", "v", "kilde", "antal"]);
  const alt = JSON.stringify(sql("SELECT * FROM tragt"));
  assert.doesNotMatch(alt, /127\.0\.0\.1|Mozilla|x@example|\/vagt\.html|\/sag\/x/);
  const typer = kaldPhp(`require '_tragt.php'; echo json_encode(array_map('tragt_sidetype', ['/', '/vagt.html', '/sag/a.html', '/kommune/aarhus/sted/b.html', '/emne/trafik.html', '/kommune/aarhus/emne/trafik.html', '/kommune/aarhus.html', '/min/', '/priser.html', '/noget.html']));`);
  assert.deepEqual(JSON.parse(typer), ["forside", "forside", "sag", "sted", "emne", "emne", "kommune", "min", "priser", "andet"]);
});

test("gaden fra stedsiden bliver søgeord i profilen, og valget af Pro følger med gennem bekræftelsen", async () => {
  const m = "gade@example.test";
  const r = await post("tilmeld.php", { email: m, fornavn: "Mette", efternavn: "Testesen", kommuner: "Lyngby-Taarbæk", emner: "Fuglevadsvej",
    kilde: "sted-fuglevadsvej|pakke=pro|v=b", adgangskode: "en-lang-testkode-123", samtykke: true });
  assert.equal(r.status, 200);
  const a = sql(`SELECT kilde, emner, profil FROM abonnenter WHERE email = '${m}'`)[0];
  assert.equal(a.kilde, "sted-fuglevadsvej|pakke=pro|v=b");
  assert.deepEqual(JSON.parse(a.profil).ord, ["Fuglevadsvej"]);
  // Også en ældre tilmelding uden ord i profilen får gaden som søgeord i mailen
  const p = kaldPhp(`require '_mandagsmail_lav.php'; echo json_encode(mm_profil(['kommuner' => 'Lyngby-Taarbæk', 'emner' => 'Trafik og cykler, Fuglevadsvej', 'profil' => '{"navn":"Mette"}'], ['trafik' => ['navn' => 'Trafik og cykler']], ['lyngby-taarbaek']), JSON_UNESCAPED_UNICODE);`);
  assert.deepEqual(JSON.parse(p).ord, ["Fuglevadsvej"]); assert.deepEqual(JSON.parse(p).emner, ["trafik"]);
  // Bekræftelsen i samme browser logger ind og åbner Min avis med Pro valgt
  const b = await bekraeft(m, cookie(r));
  assert.equal(b.status, 303);
  assert.equal(b.headers.get("location"), "../min/#pakke=pro");
});

test("bekræftelsen uden et pakkevalg åbner bare Min avis", async () => {
  const m = "uden@example.test";
  const r = await post("tilmeld.php", { email: m, fornavn: "Test", efternavn: "Testesen", kommuner: "København", kilde: "pakke=pro-falsk", adgangskode: "en-lang-testkode-123" });
  assert.equal(r.status, 200);
  const b = await bekraeft(m, cookie(r));
  assert.equal(b.status, 303); assert.equal(b.headers.get("location"), "../min/");
});

test("oversigtens tragt: trinene i rækkefølge, pr. kildegruppe og pr. variant, kun tal", () => {
  const o = JSON.parse(kaldPhp(`require '_tragt.php'; $db = new PDO('sqlite:' . getcwd() . '/../db.sqlite'); $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    echo json_encode(tragt_oversigt($db, 7, ' AND email NOT IN (?)', ['a@example.test']));`));
  const n = Object.fromEntries(o.trin.map((t) => [t.trin, t.n]));
  assert.deepEqual(o.trin.map((t) => t.trin), ["besoeg", "mail-klik", "sag-vist", "tilmeld-vist", "tilmeld-start", "tilmeld-ok", "oprettet", "bekraeftet", "bestil-klik", "betaler"]);
  assert.deepEqual(n, { besoeg: 1, "mail-klik": 1, "sag-vist": 1, "tilmeld-vist": 2, "tilmeld-start": 1, "tilmeld-ok": 1, oprettet: 2, bekraeftet: 2, "bestil-klik": 0, betaler: 0 });
  assert.equal(o.kilder.mail["sag-vist"], 1);
  assert.equal(o.kilder.sag["tilmeld-vist"], 2);
  assert.equal(o.kilder["sted-fuglevadsvej"].oprettet, 1);
  assert.deepEqual(o.varianter, { b: { "tilmeld-vist": 2 } });
  assert.doesNotMatch(JSON.stringify(o), /@example/);
  assert.equal(kaldPhp(`require '_tragt.php'; echo implode(',', array_map('tragt_gruppe', ['min-avis|pakke=pro|v=b', 'www.google.com', 'kommune-aarhus', 'ven-1a2b', 'mm', '', 'l.facebook.com']));`),
    "min-avis,google,kommune,ven,mail,direkte,facebook");
});

// Efter oversigten, så den ikke tæller denne tilmelding med
test("Pro-valget følger med, også når linket bruges i en anden browser og adgangskoden skal vælges igen", async () => {
  const m = "andenbrowser@example.test";
  assert.equal((await post("tilmeld.php", { email: m, fornavn: "Test", efternavn: "Testesen", kommuner: "København", kilde: "priser-pro|pakke=pro", adgangskode: "en-lang-testkode-123" })).status, 200);
  const b = await bekraeft(m);
  assert.equal(b.status, 303);
  assert.match(b.headers.get("location"), /^\.\.\/min\/adgang\.html\?token=[0-9a-f]{64}#pakke=pro$/);
});

// Folketinget og regionerne i mandagsmailen (12/12-2026): Gratis får regionen for den første kommune, Plus og Pro for alle,
// og pakken kommer fra tilmeldingen (abonnenter.pakke). Samme regler som assets/niveauvalg.js (tests/unit/niveauvalg.test.mjs).
test("mailen på serveren: Gratis får én region, Plus flere, og linkene går til Sagsvagt", () => {
  const n = { regioner: [{ slug: "region-midtjylland", navn: "Region Midtjylland", url: "region/midtjylland/" }, { slug: "region-syddanmark", navn: "Region Syddanmark", url: "region/syddanmark/" }],
    kommuner: { aarhus: "region-midtjylland", herning: "region-midtjylland", odense: "region-syddanmark" },
    sager: [{ id: "ft-1", t: "Om ældre", d: "", u: "Folketinget", dato: "2026-12-12", st: "behandlet", e: ["aeldre"], url: "folketinget/l1.html", k: "https://www.ft.dk/l1", n: "ft", nr: "L 1", r: 0 },
      { id: "rm-1", t: "Sundhed i Midt", d: "", u: "Regionsrådet", dato: "2026-12-11", st: "besluttet", e: ["aeldre"], url: "region/midtjylland/rm-1.html", k: "https://rm.example/1", n: "region", rg: "region-midtjylland", r: 0 },
      { id: "rs-1", t: "Sundhed i Syd", d: "", u: "Regionsrådet", dato: "2026-12-11", st: "besluttet", e: ["aeldre"], url: "region/syddanmark/rs-1.html", k: "https://rs.example/1", n: "region", rg: "region-syddanmark", r: 0 }] };
  const mail = (pakke) => JSON.parse(kaldPhp(`require '_mandagsmail_lav.php';
    $p = mm_profil(['kommuner' => 'Aarhus, Herning, Odense', 'emner' => 'Ældre og sundhed', 'pakke' => ${JSON.stringify(pakke)}], ['aeldre' => ['navn' => 'Ældre og sundhed']], ['aarhus', 'herning', 'odense']);
    $m = mm_lav_mandagsmail(['emner' => ['aeldre' => ['navn' => 'Ældre og sundhed']], 'sager' => [], 'niveauer' => json_decode(${JSON.stringify(JSON.stringify(n))}, true)], $p, '2026-12-14');
    echo json_encode(['pakke' => $p['pakke'], 'html' => $m['html'], 'tekst' => $m['tekst'], 'antal' => $m['antal']], JSON_UNESCAPED_UNICODE);`));
  const gratis = mail(null), plus = mail("plus");
  assert.equal(gratis.pakke, "gratis"); assert.equal(plus.pakke, "plus");
  assert.match(gratis.html, /Region Midtjylland<\/h2>/); assert.doesNotMatch(gratis.html, /Region Syddanmark/);
  assert.match(plus.html, /Region Midtjylland<\/h2>/); assert.match(plus.html, /Region Syddanmark<\/h2>/);
  assert.deepEqual([gratis.antal.niveauer, plus.antal.niveauer], [2, 3]);
  assert.match(plus.html, /href="https:\/\/sagsvagt\.dk\/folketinget\/l1\.html\?fra=mm"/);
  for (const t of [plus.html, plus.tekst]) assert.doesNotMatch(t, /ft\.dk|rm\.example|rs\.example/);
});

// 16/12-2026 blev adresserne pæne (/sag/x i stedet for /sag/x.html), og så talte besøgstælleren kun forsiden og mapperne.
// Mandagsmailen, push og varslerne sendes efter et talt besøg, så de blev også forsinket (fundet 22/12).
test("et besøg på en pæn adresse uden .html tæller på samme række som siden med .html", async () => {
  const foer = besoegI(), sagFoer = tragt().filter((r) => r.side === "sag" && r.kilde === "direkte").reduce((n, r) => n + r.antal, 0);
  assert.equal((await besoeg({ s: "/sag/x" })).status, 204); await vent();
  assert.equal(besoegI(), foer + 1);
  assert.deepEqual(sql("SELECT DISTINCT sti FROM besoeg WHERE sti LIKE '/sag/%'").map((r) => r.sti), ["/sag/x.html"]);
  assert.equal(tragt().filter((r) => r.side === "sag" && r.kilde === "direkte").reduce((n, r) => n + r.antal, 0), sagFoer + 1);
  // Opdigtede sider tælles stadig ikke, heller ikke uden .html, og en mappe er ikke en side
  for (const s of ["/sag/findes-ikke", "/sag", "/api/besoeg", "/sag/../vagt"]) assert.equal((await besoeg({ s })).status, 204);
  await vent();
  assert.equal(besoegI(), foer + 1);
});
