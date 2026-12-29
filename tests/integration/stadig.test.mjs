// "Vil du stadig have mandagsmailen?" (Asger 29/12-2026): den, der ikke har logget ind i tre måneder, får ét spørgsmål i stedet
// for ugens mail, derefter tre ugers mails med en påmindelse, og så pause. Ja, login og en ny tilmelding starter mailen igen.
// Kører på en kopi af api/ med sin egen SQLite-database. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", ".."), SITE = mkdtempSync(join(tmpdir(), "sagsvagt-stadig-"));
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const API = `http://127.0.0.1:${PORT}/api/`;
let php;
const dag = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), tid = (n) => dag(n) + "T06:00:00Z";
const kald = (kode, mere = {}) => execFileSync("php", ["-r", `require 'api/_bootstrap.php'; require 'api/_mandagsmail.php'; $db = db(); mm_tabeller($db); ${kode}`], { cwd: SITE, env: { ...process.env, ...mere } }).toString();
const koer = (s) => kald("$db->exec(getenv('S'));", { S: s });
const sql = (s) => JSON.parse(kald("echo json_encode($db->query(getenv('S'))->fetchAll());", { S: s }));
const id = (navn) => sql(`SELECT id FROM abonnenter WHERE email = '${navn}@example.test'`)[0].id;
const ugens = (uge) => Object.fromEntries(JSON.parse(kald("echo json_encode(array_map(fn($m) => [$m['a']['email'], $m], mm_ugens_mails($db, getenv('U'))), JSON_INVALID_UTF8_SUBSTITUTE);", { U: uge })).map(([e, m]) => [e.split("@")[0], m]));
const send = (navn, uge) => kald("foreach (mm_ugens_mails($db, getenv('U')) as $m) if ($m['a']['email'] === getenv('E')) echo mm_send_en($db, (int)$m['a']['id'], $m['a']['email'], getenv('U'), $m['mail']['emne'], $m['mail']['html'], $m['mail']['tekst']);", { U: uge, E: navn + "@example.test" });
const mails = () => { try { return readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")); } catch { return []; } };
const dele = (m) => m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/).slice(1).map((d) => Buffer.from(d.split("--")[0], "base64").toString());
const linkI = (html) => html.match(/href="([^"]*stadig\.php\?id=[^"]*)"/)?.[1].replaceAll("&amp;", "&");
const SPOERG = "Vil du stadig have mandagsmailen?";

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos)$/.test(f) });
  mkdirSync(join(SITE, "kommune")); mkdirSync(join(SITE, "assets"));
  writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "København", slug: "koebenhavn" }]));
  // Én sag om fire uger og én hver uge derimellem, så den almindelige mail altid har noget at fortælle
  const sag = (n) => ({ id: "s" + n, t: "Ny skole på Amager " + n, u: "Børne- og Ungdomsudvalget", dato: dag(n), st: "kommer", e: ["skole"], et: ["skole"], v: 5, r: 0, url: `sag/s${n}.html`, res: "Udvalget tager stilling." });
  writeFileSync(join(SITE, "assets", "sager.json"), JSON.stringify({ emner: { skole: { navn: "Skole" } }, sager: Array.from({ length: 12 }, (_, i) => sag(i * 4)) }));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => 'http://127.0.0.1:${PORT}/', 'admins' => ['red@example.test'], 'tilmeldinger_til' => 'red@example.test', 'db' => ['driver' => 'sqlite', 'fil' => '${SITE}/db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => '${SITE}/mails', 'fra' => 'x@example.test', 'fra_navn' => 'Sagsvagt', 'svar_til' => 'red@example.test']];`);
  kald("require 'api/_pakker.php'; pakker_tabeller($db);");
  // navn, bekræftet, sidst inde, pakke, antal mails, status
  for (const [n, b, s, p, m, st] of [["stille", -200, -91, "", 10, "aktiv"], ["uden", -200, null, "", 10, "tilmeldt"], ["aktiv", -200, -20, "", 10, "aktiv"], ["ny", -60, null, "", 8, "tilmeldt"], ["faa", -200, null, "", 7, "tilmeldt"], ["plus", -200, -150, "plus", 10, "aktiv"], ["login", -200, -120, "", 10, "aktiv"], ["igen", -200, null, "", 10, "tilmeldt"], ["vente", -200, null, "", 10, "tilmeldt"]]) {
    koer(`INSERT INTO abonnenter (email, kommuner, emner, rolle, kilde, status, oprettet, bekraeftet, sidst_inde, samtykke${p ? ", pakke" : ""}) VALUES ('${n}@example.test', '${n === "vente" ? "Odsherred" : "København"}', 'Skole', '', '', '${st}', '${tid(b)}', '${tid(b)}', ${s === null ? "NULL" : `'${tid(s)}'`}, 'ja'${p ? `, '${p}'` : ""})`);
    for (let i = 1; i <= m; i++) koer(`INSERT INTO mandagsmail_sendt (abonnent_id, uge, sendt) VALUES (${id(n)}, 'g${i}', '${tid(-i * 7)}')`);
  }
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(API); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

test("kun de stille læsere spørges, og mailen passer til, om man har en konto", () => {
  const u = ugens(dag(0)), spurgt = Object.keys(u).filter((n) => u[n].mail.emne === SPOERG).sort();
  assert.deepEqual(spurgt, ["igen", "login", "stille", "uden"]);
  for (const n of spurgt) assert.equal(u[n].spring, "", n);
  assert.match(u.stille.mail.tekst, /ikke været logget ind/); assert.match(u.stille.mail.tekst, /eller ved at logge ind/);
  assert.doesNotMatch(u.uden.mail.tekst, /logge/); assert.match(u.uden.mail.tekst, /over tre måneder/);
  assert.match(u.stille.mail.html, /Nej tak, afmeld mig/);
  assert.ok(!linkI(u.stille.mail.html), "forhåndsvisningen kan ikke svare for læseren");
  assert.equal(sql("SELECT COUNT(*) n FROM abonnenter WHERE mail_spurgt IS NOT NULL")[0].n, 0, "og den tæller ikke som et spørgsmål");
});

test("spørgsmålet, tre påmindelser og så pause", async () => {
  for (const n of ["stille", "uden", "login", "igen"]) assert.equal(send(n, dag(0)), "sendt");
  const [html, tekst] = dele(mails().find((m) => m.startsWith("To: stille@"))).reverse();
  assert.ok(linkI(html), "den sendte mail har læserens eget link"); assert.ok(tekst.includes(linkI(html))); assert.doesNotMatch(html + tekst, /proeve=/);
  assert.match(html, /afmeld\.php\?id=/);
  assert.equal(ugens(dag(0)).stille.spring, "har fået ugens mail");
  for (const n of [7, 14, 21]) {
    const m = ugens(dag(n)).stille;
    assert.notEqual(m.mail.emne, SPOERG); assert.equal(m.spring, "", `uge ${n / 7} får mailen`);
    assert.ok(m.mail.html.includes(SPOERG) && m.mail.html.indexOf(SPOERG) < m.mail.html.indexOf("/sag/s"), "påmindelsen står øverst"); assert.match(m.mail.tekst, /VIL DU STADIG/);
  }
  assert.ok(!ugens(dag(7)).aktiv.mail.html.includes(SPOERG), "andre læsere ser ingen påmindelse");
  const p = ugens(dag(28)); assert.match(p.stille.spring, /^på pause/); assert.match(p.uden.spring, /^på pause/); assert.equal(p.aktiv.spring, "");
  assert.match(ugens(dag(400)).stille.spring, /^på pause/, "pausen udløber ikke af sig selv");
});

test("ja, login og en ny tilmelding starter mailen igen", async () => {
  // Svarene kommer dagen efter spørgsmålet
  koer(`UPDATE abonnenter SET mail_spurgt = '${tid(-1)}' WHERE mail_spurgt IS NOT NULL`);
  const link = linkI(dele(mails().find((m) => m.startsWith("To: stille@"))).join(""));
  const forkert = await fetch(link.replace(/t=.{4}/, "t=0000")), side = await forkert.text();
  assert.equal(forkert.status, 400);
  assert.match(side, /href="mailto:mansa@sagsvagt\.dk"/, "vores adresse kan trykkes på"); assert.match(side, /href="\.\.\/">Til forsiden/);
  assert.equal((await fetch(link.replace(/id=\d+/, "id=" + id("uden")))).status, 400, "linket gælder kun ens egen adresse");
  assert.equal((await fetch(API + "stadig.php?proeve=spoerg")).status, 200);
  assert.equal(sql("SELECT COUNT(*) n FROM abonnenter WHERE mail_ja IS NOT NULL")[0].n, 0);
  assert.match(await (await fetch(link)).text(), /Du får stadig mandagsmailen/);
  koer(`UPDATE abonnenter SET sidst_inde = '${tid(0)}' WHERE email = 'login@example.test'`);
  const r = await fetch(API + "tilmeld.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify({ email: "igen@example.test", kommuner: "København", kun: "mail", samtykke: true }) });
  assert.equal(r.status, 200, await r.text());
  const p = ugens(dag(28));
  for (const n of ["stille", "login", "igen"]) { assert.equal(p[n].spring, "", n); assert.ok(!p[n].mail.html.includes(SPOERG), n); }
  assert.match(p.uden.spring, /^på pause/);
  // Et ja gælder et år; derefter spørges der igen
  koer(`INSERT INTO mandagsmail_sendt (abonnent_id, uge, sendt) SELECT ${id("stille")}, 'h' || id, '${tid(1)}' FROM abonnenter`);
  assert.notEqual(ugens(dag(360)).stille.mail.emne, SPOERG); assert.equal(ugens(dag(366)).stille.mail.emne, SPOERG);
});

test("et ja skriver ikke en afmeldt op igen", async () => {
  koer(`UPDATE abonnenter SET mail_afmeldt = '${tid(0)}', status = 'afmeldt', mail_ja = NULL WHERE email = 'uden@example.test'`);
  const link = linkI(dele(mails().find((m) => m.startsWith("To: uden@"))).join(""));
  assert.match(await (await fetch(link)).text(), /Du er afmeldt/);
  assert.equal(sql("SELECT mail_ja FROM abonnenter WHERE email = 'uden@example.test'")[0].mail_ja, null);
});
