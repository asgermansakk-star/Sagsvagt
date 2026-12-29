// Sagsvagt Erhverv, kundens overblik (skitse D): api/erhverv.php's rapport har tilJer, maaske, aaben og kommuner ud over de
// gamle nøgler. Kører på en kopi af api/ med sin egen SQLite-database, sit eget lille signalindeks og to kommuners sager.json.
// Det rigtige api/_erhverv-signaler.json kopieres ikke med og røres ikke. Kræver php på stien.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const ROD = join(import.meta.dirname, "..", "..");
const PORT = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const URL_ = `http://127.0.0.1:${PORT}/`;
const SITE = mkdtempSync(join(tmpdir(), "sagsvagt-overblik-"));
let php, noegle;

const kaldPhp = (kode) => execFileSync("php", ["-r", kode], { cwd: join(SITE, "api") }).toString();
const PHP = "require '_bootstrap.php'; require '_erhverv.php'; er_tabeller(db());";
const post = (data) => fetch(URL_ + "api/erhverv.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });

// Datoerne regnes fra i dag i dansk tid, som serveren (er_idag)
const IDAG = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const dag = (n) => { const d = new Date(IDAG + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const NAVNE = { vejle: "Vejle", kolding: "Kolding" };
const signal = (id, k, t, dato, mere = {}) => ({
  id, k, kn: NAVNE[k], t, u: "Teknisk Udvalg", dato, kom: dato > IDAG ? 1 : 0, d: "", ud: "", url: `sag/${id}.html`, kl: "https://example.test/",
  b: "assets/emner/generel.svg", sd: "forslag", ty: { signaler: "anlaeg" }, n: `${k}|${t.toLowerCase()}`, vej: [], set: dato > IDAG ? IDAG : dato, ...mere,
});
const kort = (f) => ({ hvad: "Et projekt", relevans: 3, muligheder: ["rådgiver"], kilde: "claude-haiku-5-5", beloeb_kr: null, naeste: "", ...f });

const SIGNALER = [
  // Skal blive "til jer": relevans 3 begge steder, rådgiver, forslag, og næste skridt er et udbud
  signal("til-jer", "vejle", "Forslag til lokalplan 1234 for Havnen", dag(-5), { rv: 3, f: kort({ beloeb_kr: 40e6, naeste: "Udbud af totalrådgivning i foråret" }) }),
  // Samme sag ved endelig vedtagelse: kun én pr. sag
  signal("til-jer-igen", "vejle", "Lokalplan 1234 for Havnen", dag(-2), { rv: 3, sd: "endelig", f: kort({}) }),
  // Relevans 3, men kun for energi: ikke til en rådgiver
  signal("forkert-branche", "kolding", "Solcellepark ved Vonsild", dag(-8), { rv: 3, sd: "ide", f: kort({ muligheder: ["energi"], beloeb_kr: 10e6 }) }),
  // Beløbet er fundet med tekstsøgning: tæller ikke i "Åbent for jer"
  signal("regex-beloeb", "vejle", "Ny skole i Bredballe", dag(-10), { rv: 2, f: kort({ relevans: 2, beloeb_kr: 500e6, kilde: "regex" }) }),
  // Kommende uden projektkort med skema A i titlen: måske til jer
  signal("skema-a", "vejle", "Godkendelse af skema A for 24 almene familieboliger", dag(5), { rv: 2 }),
  // Kommende med "ophævelse": lokalplan for boliger (3) minus 4 for ophævelse, plus 1 for forslag, er under 3
  signal("ophaevelse", "kolding", "Ophævelse af lokalplan for boliger ved Skovvej", dag(7), { rv: 2 }),
  // Kommende med anlægsbevilling og institution (3 point) i Kolding: kommer før Vejles anden sag (én pr. kommune først)
  signal("kolding-bevilling", "kolding", "Anlægsbevilling til daginstitution i Bramdrup", dag(6), { sd: "" }),
  // Skema A, men mødet er om mere end 14 dage
  signal("skema-a-senere", "vejle", "Skema A for ældreboliger i Jelling", dag(20), { rv: 2 }),
];
const INDEKS = {
  genereret: new Date().toISOString(), dage: 90,
  typer: { signaler: [{ id: "anlaeg", navn: "Anlæg og byggeri" }] },
  raekke: ["ide", "forslag", "hoering", "endelig", "vedtaget", "igang", "behandlet"],
  stadier: ["ide", "forslag", "hoering", "endelig", "vedtaget", "igang", "behandlet"].map((id) => ({ id, navn: id })),
  kommuner: [{ slug: "vejle", navn: "Vejle" }, { slug: "kolding", navn: "Kolding" }],
  signaler: SIGNALER, udbud: [], udbudGrupper: {}, udbudHentet: null,
};
// Kommunernes sager.json (som robotten lægger dem på siden): møderne og en sag med kundens søgeord, der ikke er i indekset
const SAGER = {
  vejle: {
    emner: {},
    sager: [{ id: "vejle-ord", t: "Skema A og helhedsplan for havnebadet", d: "Havnebadet ved Kanalbyen.", u: "Teknisk Udvalg", dato: dag(4), st: "kommer", url: "sag/vejle-ord.html", k: "https://example.test/", b: "assets/emner/generel.svg" }],
    moeder: [{ dato: dag(1), u: "Ældrerådet" }, { dato: dag(3), u: "Teknisk Udvalg" }, { dato: dag(2), u: "Handicaprådet" }, { dato: dag(-3), u: "Byrådet" }],
  },
  kolding: { emner: {}, sager: [], moeder: [{ dato: dag(9), u: "Byrådet" }, { dato: dag(-1), u: "Teknik- og Miljøudvalget" }] },
};

before(async () => {
  cpSync(join(ROD, "api"), join(SITE, "api"), { recursive: true, filter: (f) => !/\/_(konfig\.php|aabning\.json|ord-[^/]*|loft|fotos|erhverv-signaler\.json)$/.test(f) });
  writeFileSync(join(SITE, "api", "_erhverv-signaler.json"), JSON.stringify(INDEKS));
  for (const [k, s] of Object.entries(SAGER)) {
    mkdirSync(join(SITE, "kommune", k), { recursive: true });
    writeFileSync(join(SITE, "kommune", k, "sager.json"), JSON.stringify(s));
  }
  // Robotten lagde Vejles sager op 28/11 kl. 12 dansk tid: det er "laest"
  utimesSync(join(SITE, "kommune", "vejle", "sager.json"), new Date("2026-11-28T11:00:00Z"), new Date("2026-11-28T11:00:00Z"));
  writeFileSync(join(SITE, "kommune", "aabne.json"), JSON.stringify([{ navn: "Vejle", slug: "vejle" }, { navn: "Kolding", slug: "kolding" }]));
  writeFileSync(join(SITE, "api", "_konfig.php"), `<?php return ['site_url' => '${URL_}', 'admins' => ['a@example.test'], 'tilmeldinger_til' => 'a@example.test', 'db' => ['driver' => 'sqlite', 'fil' => __DIR__ . '/../db.sqlite'], 'mail' => ['metode' => 'fil', 'mappe' => __DIR__ . '/../mails', 'fra' => 'post@example.test', 'fra_navn' => 'Test', 'svar_til' => 'a@example.test']];`);
  // Testkunden: rådgiver og entreprenør i Vejle, Kolding og Læsø (som robotten ikke læser), med søgeordet "havnebad"
  noegle = kaldPhp(`${PHP} db()->exec("INSERT INTO erhverv_kunder (firma, email, produkt, kommuner, ord, status, brancher, oprettet) VALUES ('Testfirma', 'kunde@example.test', 'signaler', 'vejle,kolding,laesoe', 'havnebad', 'aktiv', 'rådgiver,entreprenør', '2026-11-01T00:00:00Z')");
    echo er_noegle(db()->query('SELECT * FROM erhverv_kunder ORDER BY id DESC LIMIT 1')->fetch());`).trim();
  php = spawn("php", ["-S", `127.0.0.1:${PORT}`, "-t", SITE], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(URL_ + "api/"); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("php -S startede ikke");
});
after(() => { php?.kill(); rmSync(SITE, { recursive: true, force: true }); });

let rapport;
const hent = async () => {
  if (rapport) return rapport;
  const r = await post({ k: noegle, handling: "rapport" });
  assert.equal(r.status, 200);
  return (rapport = await r.json());
};

test("de gamle nøgler er der stadig, så kortsiden og listen virker som før", async () => {
  const d = await hent();
  for (const n of ["kunde", "meta", "signaler", "foelger", "udbud", "pipeline", "pipelineStatus", "udbudGrupper", "vurderinger"]) assert.ok(n in d, n);
  assert.deepEqual(d.kunde.kommuner.map((k) => k.slug), ["vejle", "kolding", "laesoe"]);
  // Søgeordssagen fra sager.json er med i signalerne
  assert.ok(d.signaler.some((s) => s.id === "vejle-ord" && s.ty.ord === "havnebad"));
});

test("kortsidens natkort: flisenøglen giver adgang til api/flise.php, uden nøgle eller med en forkert er der lukket", async () => {
  const d = await hent();
  assert.match(d.fliser, /^\d+\.\d{10}\.[a-f0-9]{32}$/);
  // Uden for Danmark svarer serveren 404 uden at hente noget hos OpenStreetMap; det viser, at nøglen blev godtaget
  assert.equal((await fetch(URL_ + "api/flise.php?z=10&x=0&y=0&t=" + d.fliser)).status, 404);
  assert.equal((await fetch(URL_ + "api/flise.php?z=10&x=0&y=0")).status, 401);
  assert.equal((await fetch(URL_ + "api/flise.php?z=10&x=0&y=0&t=" + d.fliser.replace(/.$/, (c) => (c === "0" ? "1" : "0")))).status, 401);
});

test("tilJer: højst tre, kun den rigtige sag og kun én gang pr. sag", async () => {
  const d = await hent();
  assert.ok(d.tilJer.length <= 3);
  assert.deepEqual(d.tilJer, [{ id: "til-jer", udsagn: "Se efter udbuddet" }]);
});

test("maaske: skema A og søgeordssagen, ikke ophævelsen, ikke efter 14 dage, helst én pr. kommune", async () => {
  const d = await hent();
  const ids = d.maaske.map((m) => m.id);
  assert.ok(ids.includes("skema-a"));
  assert.ok(!ids.includes("ophaevelse"));
  assert.ok(!ids.includes("skema-a-senere"));
  // Vejles bedste (søgeordssagen, 5 point), så Koldings bedste (3), så Vejles næstbedste (skema A, 4)
  assert.deepEqual(ids, ["vejle-ord", "kolding-bevilling", "skema-a"]);
  assert.equal(d.maaske[0].grund, "Titlen nævner skema A og helhedsplan");
  assert.equal(d.maaske[2].grund, "Titlen nævner skema A");
});

test("aaben: kun beløb fra projektkortet i kundens brancher, ikke tekstsøgningens", async () => {
  const d = await hent();
  assert.deepEqual(d.aaben.ids, ["til-jer"]);
  assert.equal(d.aaben.antal, 1);
  assert.equal(d.aaben.kr, 40e6);
  // Alle kundens sager på et tidligt stadie (søgeordssagen og Koldings bevilling har intet stadie)
  assert.equal(d.aaben.tidlige, 7);
});

test("kommuner: én række pr. kommune med læst, næste møde og stadier; ukendt kommune får laest null", async () => {
  const d = await hent();
  assert.deepEqual(d.kommuner.map((k) => k.slug), ["vejle", "kolding", "laesoe"]);
  const [vejle, kolding, laesoe] = d.kommuner;
  assert.equal(vejle.navn, "Vejle");
  assert.equal(vejle.laest, "2026-11-28");
  // Ældrerådet og Handicaprådet springes over
  assert.deepEqual(vejle.naesteMoede, { dato: dag(3), udvalg: "Teknisk Udvalg" });
  // Byrådet tæller
  assert.deepEqual(kolding.naesteMoede, { dato: dag(9), udvalg: "Byrådet" });
  assert.match(kolding.laest, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(vejle.antal, 6); assert.equal(vejle.tidlige, 5); assert.equal(vejle.besluttet, 0); assert.equal(vejle.behandlet, 0);
  assert.equal(kolding.antal, 3); assert.equal(kolding.tidlige, 2);
  assert.deepEqual(laesoe, { slug: "laesoe", navn: "laesoe", laest: null, naesteMoede: null, antal: 0, tidlige: 0, besluttet: 0, behandlet: 0, kommer: 0, tilJer: 0 });
});

test("bliver to fulgte sager til ét projekt, følges projektet, og et søgeord på en af dem giver ikke en linje mere", async () => {
  const fil = join(SITE, "api", "_erhverv-signaler.json"), foer = readFileSync(fil, "utf8"), rapport = async () => (await post({ k: noegle, handling: "rapport" })).json();
  const kald = async (d) => assert.equal((await post({ k: noegle, ...d })).status, 200, JSON.stringify(d));
  const m5 = (id, t, dato, mere = {}) => signal(id, "vejle", t, dato, { sd: "", ty: { signaler: "anlaeg" }, ...mere });
  try {
    // Før: to sager med hver sin nøgle. Den ene følges, den anden er i pipelinen
    writeFileSync(fil, JSON.stringify({ ...INDEKS, signaler: [m5("bro-1", "Program for broen", dag(-20)), m5("bro-2", "Skema A og helhedsplan for havnebadet", dag(-6))] }));
    await kald({ handling: "foelg", id: "bro-1", til: true });
    await kald({ handling: "pipeline", ref: "s:vejle|program for broen", status: "byder", titel: "Program for broen", note: "Ring" });
    await kald({ handling: "pipeline", ref: "s:vejle|skema a og helhedsplan for havnebadet", status: "kontakt", titel: "Havnebadet", note: "" });
    assert.equal((await rapport()).foelger.length, 2, "det i pipelinen følges selv");
    // Efter: robotten har samlet dem
    writeFileSync(fil, JSON.stringify({ ...INDEKS, signaler: [m5("bro-2", "Skema A og helhedsplan for havnebadet", dag(-6), { n: "vejle|projekt:havnebadet",
      gn: ["vejle|program for broen", "vejle|skema a og helhedsplan for havnebadet"], f: kort({ projekt: "Havnebadet", overskrift: "Nyt havnebad i Vejle" }) })] }));
    let r = await rapport();
    assert.deepEqual(r.foelger.map((f) => [f.noegle, f.id]), [["vejle|projekt:havnebadet", "bro-2"]]);
    assert.deepEqual(r.pipeline.map((p) => p.ref), ["s:vejle|projekt:havnebadet"]);
    assert.equal(r.signaler.filter((x) => /havnebad/i.test(x.t)).length, 1, "søgeordet finder den samme sag i sager.json"); assert.equal(r.signaler.find((x) => x.id === "bro-2").ty.ord, "havnebad");
    // Et nyt valg erstatter begge de gamle, og "følg ikke" fjerner dem
    await kald({ handling: "pipeline", ref: "s:vejle|projekt:havnebadet", status: "vundet", titel: "Nyt havnebad i Vejle", note: "" });
    assert.deepEqual((await rapport()).pipeline.map((p) => p.status), ["vundet"]);
    await kald({ handling: "pipeline", ref: "s:vejle|projekt:havnebadet", status: "" });
    await kald({ handling: "foelg", id: "bro-2", til: false });
    r = await rapport(); assert.deepEqual([r.foelger, r.pipeline], [[], []]);
    await kald({ handling: "foelg", id: "bro-2", til: true });
    r = await rapport(); assert.equal(r.foelger[0].titel, "Nyt havnebad i Vejle", "overskriften, kunden så"); await kald({ handling: "foelg", id: "bro-2", til: false });
  } finally { writeFileSync(fil, foer); }
});

test("er_til_jer_liste: højst tre, kommende møder først og nærmest først, ikke efter 21 dage", () => {
  const s = (id, dato, sd) => signal(id, "vejle", "Sag " + id, dato, { rv: 3, sd, f: kort({}) });
  const liste = [s("om25", dag(25), "vedtaget"), s("om10", dag(10), "vedtaget"), s("tidlig", dag(-4), "forslag"), s("om3", dag(3), "vedtaget"),
    s("om15", dag(15), "vedtaget"), s("vedtaget", dag(-4), "vedtaget")];
  const ud = JSON.parse(kaldPhp(`${PHP} $k = ['brancher' => 'rådgiver']; echo json_encode(er_til_jer_liste($k, json_decode(${JSON.stringify(JSON.stringify(liste))}, true)));`));
  assert.deepEqual(ud, [{ id: "om3", udsagn: "Læs før mødet" }, { id: "om10", udsagn: "Læs før mødet" }, { id: "om15", udsagn: "Læs før mødet" }]);
});

// "Vi vil gerne fortsætte" i prøven: Asger får én mail med kunden som svar-til; prøven, prisen og status røres ikke
test("fortsaet: én mail til Asger pr. døgn, kun i prøven, og prøven ændres ikke", async () => {
  const mails = () => (existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).filter((f) => f.endsWith(".eml")) : []);
  const proeve = kaldPhp(`${PHP} db()->exec("INSERT INTO erhverv_kunder (firma, kontakt, email, produkt, kommuner, status, proeve_slut, oprettet) VALUES ('Prøvefirma', 'Pia Prøve', 'pia@example.test', 'signaler', 'vejle,kolding', 'proeve', '${dag(5)}', '2026-11-25T00:00:00Z')");
    echo er_noegle(db()->query('SELECT * FROM erhverv_kunder ORDER BY id DESC LIMIT 1')->fetch());`).trim();
  const foer = mails().length;
  const r = await post({ k: proeve, handling: "fortsaet" });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  const nye = mails().slice(foer);
  assert.equal(nye.length, 1);
  const eml = readFileSync(join(SITE, "mails", nye[0]), "utf8");
  assert.match(eml, /^To: mansa@sagsvagt\.dk/m);
  assert.match(eml, /^Reply-To: pia@example\.test/m);
  const tekst = Buffer.from(eml.split("Content-Transfer-Encoding: base64\r\n\r\n")[1].split("--")[0].replace(/\s/g, ""), "base64").toString("utf8");
  assert.match(tekst, /Prøvefirma vil gerne fortsætte/);
  assert.match(tekst, /Kommuner: Vejle, Kolding/);
  // Trykker de igen samme dag: ok, men ingen ny mail
  const igen = await post({ k: proeve, handling: "fortsaet" });
  assert.equal(igen.status, 200);
  assert.equal(mails().length, foer + 1);
  // Prøven og status er uændrede, og ønsket står i noterne
  const k = JSON.parse(kaldPhp(`${PHP} echo json_encode(db()->query("SELECT status, proeve_slut, pris, noter FROM erhverv_kunder WHERE firma = 'Prøvefirma'")->fetch());`));
  assert.equal(k.status, "proeve"); assert.equal(k.proeve_slut, dag(5)); assert.equal(k.pris, null);
  assert.match(k.noter, /vil gerne fortsætte/);
  // En aktiv kunde kan ikke bruge knappen
  const aktiv = await post({ k: noegle, handling: "fortsaet" });
  assert.equal(aktiv.status, 400);
  assert.equal(mails().length, foer + 1);
});

// "Vi vil gerne fortsætte" med faktureringsoplysninger: gemmes i erhverv_bestillinger (én pr. kunde), CVR sættes på kunden,
// mailen til Asger har oplysningerne, og hjernens liste (er_bestillinger, api/admin/bestillinger.php) har det, salg.py skal bruge
test("fortsaet med faktureringsoplysninger: gemmes, valideres og kan hentes af hjernen", async () => {
  const k = kaldPhp(`${PHP} db()->exec("INSERT INTO erhverv_kunder (firma, kontakt, email, produkt, kommuner, status, proeve_slut, oprettet) VALUES ('Bestiller ApS', 'Bo Bestil', 'bo@example.test', 'signaler', 'vejle,kolding', 'proeve', '${dag(3)}', '2026-11-26T00:00:00Z')");
    echo er_noegle(db()->query('SELECT * FROM erhverv_kunder ORDER BY id DESC LIMIT 1')->fetch());`).trim();
  const god = { k, handling: "fortsaet", firma: "Bestiller ApS", cvr: "12 34 56 78", fakturamail: "faktura@example.test", kontakt: "Bo Bestil", ean: "", reference: "PO-7", betaling: "aar", kommentar: "Start\u0000 gerne 1/1" };
  for (const [felt, vaerdi, fejl] of [["cvr", "1234", /CVR/], ["fakturamail", "ikke-en-mail", /e-mail/], ["ean", "123", /EAN/], ["betaling", "uge", /måned eller pr\. år/]]) {
    const r = await post({ ...god, [felt]: vaerdi });
    assert.equal(r.status, 400, felt); assert.match((await r.json()).fejl, fejl);
  }
  assert.equal(kaldPhp(`${PHP} echo db()->query('SELECT COUNT(*) FROM erhverv_bestillinger')->fetchColumn();`).trim(), "0");
  assert.equal((await post(god)).status, 200);
  const tilAsger = () => readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")).filter((m) => m.startsWith("To: mansa@sagsvagt.dk\r\n")).length;
  const foerRet = tilAsger();
  assert.equal((await post(god)).status, 200);                                                  // samme oplysninger igen: ingen ny mail
  assert.equal(tilAsger(), foerRet);
  assert.equal((await post({ ...god, reference: "PO-8", betaling: "md" })).status, 200);       // et nyt tryk erstatter, og Asger får de rettede
  assert.equal(tilAsger(), foerRet + 1);
  const liste = JSON.parse(kaldPhp(`${PHP} echo json_encode(er_bestillinger(db()));`));
  const b = liste.find((x) => x.firma === "Bestiller ApS");
  assert.equal(liste.filter((x) => x.firma === "Bestiller ApS").length, 1);
  assert.equal(b.cvr, "12345678"); assert.equal(b.reference, "PO-8"); assert.equal(b.betaling, "md"); assert.equal(b.fakturamail, "faktura@example.test");
  assert.equal(b.kommentar, "Start  gerne 1/1"); assert.deepEqual(b.kommuner, ["Vejle", "Kolding"]); assert.equal(b.produkt, "signaler");
  assert.equal(b.status, "proeve"); assert.equal(b.proeve_slut, dag(3));
  assert.equal(kaldPhp(`${PHP} echo db()->query("SELECT cvr FROM erhverv_kunder WHERE firma = 'Bestiller ApS'")->fetchColumn();`).trim(), "12345678");
  // Rapporten giver kontakt, e-mail og CVR til formularen
  const r = await (await post({ k, handling: "rapport" })).json();
  assert.equal(r.kunde.kontakt, "Bo Bestil"); assert.equal(r.kunde.email, "bo@example.test"); assert.equal(r.kunde.cvr, "12345678");
  // Admin-adressen kræver nøglen
  const a = await fetch(URL_ + "api/admin/bestillinger.php");
  assert.equal(a.status, 403);
});

test("salgssiden: kun for redaktionen, mail sendes fra serveren, sms laves til Beskeder, og formularen kan åbnes fra linket", async () => {
  const saelg = (data, cookie = "") => fetch(URL_ + "api/admin/saelg.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
  assert.equal((await saelg({ handling: "start" })).status, 403);
  const api = (sti, data) => fetch(URL_ + "api/" + sti, { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) });
  const tilA = () => (existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).sort() : []).map((f) => readFileSync(join(SITE, "mails", f), "utf8"))
    .filter((m) => m.startsWith("To: a@example.test\r\n")).map((m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString());
  // Redaktørens adresse (a@example.test er admin i _konfig.php) giver ikke admin ved en tilmelding: ingen konto, før mailen er bekræftet
  const t = await api("tilmeld.php", { email: "a@example.test", fornavn: "Asger", efternavn: "Test", kommuner: "Vejle", adgangskode: "salg-kode-" + PORT, samtykke: true });
  assert.equal(t.status, 200);
  assert.equal((await saelg({ handling: "start" }, t.headers.getSetCookie().map((x) => x.split(";")[0]).join("; "))).status, 403, "tilmeldingen giver ikke admin");
  assert.equal((await api("login.php", { email: "a@example.test", adgangskode: "salg-kode-" + PORT })).status, 401, "koden fra tilmeldingen er ikke gemt");
  // Redaktøren bekræfter adressen via invitationen i sin egen indbakke og vælger adgangskoden der
  assert.equal((await api("admin/start.php", {})).status, 200);
  const token = tilA().map((m) => m.match(/adgang\.html\?token=([a-f0-9]{64})/)?.[1]).filter(Boolean).at(-1);
  assert.ok(token, "invitationen er sendt til redaktionens adresse");
  const sat = await api("adgang.php", { token, handling: "saet", adgangskode: "salg-kode-" + PORT });
  assert.equal(sat.status, 200);
  const c = sat.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const s = await (await saelg({ handling: "start" }, c)).json();
  assert.deepEqual(s.kommuner.map((k) => k.slug), ["vejle", "kolding"]);
  assert.deepEqual(Object.keys(s.produkter), ["signaler", "energi"]);

  const mails = () => existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).map((f) => readFileSync(join(SITE, "mails", f), "utf8")) : [];
  const tekst = (m) => Buffer.from(m.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split("--")[0], "base64").toString();
  const raek = (id) => JSON.parse(kaldPhp(`${PHP} echo json_encode(db()->query('SELECT * FROM erhverv_kunder WHERE id = ${+id}')->fetch());`));

  // Forkerte felter
  for (const [d, fejl] of [[{ til: "abc" }, /mail eller et telefonnummer/], [{ til: "x@" }, /Mailadressen/], [{ kommuner: [] }, /mindst én kommune/],
    [{ kommuner: ["laesoe"] }, /mindst én kommune/], [{ firma: "" }, /firmaets navn/]]) {
    const r = await saelg({ handling: "send", til: "ny@example.test", firma: "Nyt Firma", kommuner: ["vejle"], ...d }, c);
    assert.equal(r.status, 400, JSON.stringify(d)); assert.match((await r.json()).fejl, fejl);
  }

  // Mail: prøven oprettes med 30 dage, og mailen går til kunden med svar til redaktøren
  const foer = mails().length;
  const m = await (await saelg({ handling: "send", til: "Ny@Example.test", firma: "Nyt Firma", kontakt: "Nina Nielsen", kommuner: ["kolding", "vejle"], produkt: "energi", hvad: "proeve" }, c)).json();
  assert.equal(m.hvordan, "mail"); assert.equal(m.sendt, true); assert.equal(m.sms, null); assert.equal(m.ny, true);
  const r1 = raek(m.id);
  assert.equal(r1.status, "proeve"); assert.equal(r1.proeve_slut, dag(30)); assert.equal(r1.produkt, "energi"); assert.equal(r1.kommuner, "kolding,vejle");
  assert.equal(+r1.mail, 0, "ingen signalmails uden flueben"); assert.match(r1.noter, /Fra salgssiden, prøve sendt som mail/);
  const nye = mails().filter((x) => x.startsWith("To: ny@example.test\r\n")); // ingen havde fået mail før
  assert.equal(mails().length, foer + 1);
  assert.equal(nye.length, 1); assert.match(nye[0], /Reply-To: a@example\.test/i);
  assert.match(tekst(nye[0]), /Hej Nina/); assert.match(tekst(nye[0]), /Kolding og Vejle/); assert.ok(tekst(nye[0]).includes(m.link));
  assert.ok(!m.link.includes("&bestil"));

  // Sms med bestilling: intet sendes fra serveren, teksten og linket med &bestil kommer tilbage, og nummeret får +45
  const foer2 = mails().length;
  const sms = await (await saelg({ handling: "send", til: "12 34 56 78", firma: "Sms ApS", kommuner: ["vejle"], hvad: "bestil", mails: true }, c)).json();
  assert.equal(sms.hvordan, "sms"); assert.equal(sms.sendt, false); assert.equal(sms.tlf, "+4512345678"); assert.equal(mails().length, foer2);
  assert.ok(sms.link.endsWith("&bestil")); assert.ok(sms.sms.includes(sms.link)); assert.match(sms.sms, /^Hej\. Tak for snakken/);
  const r2 = raek(sms.id);
  assert.equal(r2.email, ""); assert.equal(r2.tlf, "+4512345678"); assert.equal(+r2.mail, 0, "ingen mails til et telefonnummer");
  // Samme nummer igen: samme kunde, ny note
  const igen = await (await saelg({ handling: "send", til: "+45 12345678", firma: "Sms ApS", kommuner: ["vejle"], hvad: "proeve" }, c)).json();
  assert.equal(igen.id, sms.id); assert.equal(igen.ny, false);
  assert.equal((raek(sms.id).noter.match(/Fra salgssiden/g) || []).length, 2);
  // Kunden udfylder formularen: fakturamailen bliver kundens mail, da der ingen var
  const k = sms.link.match(/k=([0-9a-f-]+)/)[1];
  assert.equal((await post({ k, handling: "fortsaet", firma: "Sms ApS", cvr: "87654321", fakturamail: "bogholderi@example.test", betaling: "md" })).status, 200);
  assert.equal(raek(sms.id).email, "bogholderi@example.test");
  // En aktiv kunde kan ikke få formularen til bestilling
  const aktiv = await saelg({ handling: "send", til: "kunde@example.test", firma: "Testfirma", kommuner: ["vejle"], hvad: "bestil" }, c);
  assert.equal(aktiv.status, 400); assert.match((await aktiv.json()).fejl, /allerede kunde/);
  // Linket går til kortsiden, som åbner formularen, når linket har &bestil; gamle rapport.html-links sendes videre med alt efter #
  assert.match(sms.link, /erhverv\/overblik\.html#k=/);
  assert.match(readFileSync(join(ROD, "erhverv", "overblik.html"), "utf8"), /\(\^\|&\)bestil\(&\|\$\)/);
  assert.match(readFileSync(join(ROD, "erhverv", "rapport.html"), "utf8"), /location\.replace\("overblik\.html" \+ location\.hash\)/);
});

test("salgssiden: brancher gemmes, QR-koden opretter prøven uden at sende noget, og listen viser, om rapporten er åbnet", async () => {
  const saelg = (data, cookie = "") => fetch(URL_ + "api/admin/saelg.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
  const l = await fetch(URL_ + "api/login.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" },
    body: JSON.stringify({ email: "a@example.test", adgangskode: "salg-kode-" + PORT }) });
  assert.equal(l.status, 200);
  const c = l.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const raek = (id) => JSON.parse(kaldPhp(`${PHP} echo json_encode(db()->query('SELECT * FROM erhverv_kunder WHERE id = ${+id}')->fetch());`));
  const antalMails = () => existsSync(join(SITE, "mails")) ? readdirSync(join(SITE, "mails")).length : 0;
  const foer = antalMails();
  const q = await (await saelg({ handling: "send", til: "", firma: "QR Byg", kommuner: ["vejle"], brancher: ["rådgiver", "ukendt", "entreprenør"], qr: true }, c)).json();
  assert.equal(q.hvordan, "qr"); assert.equal(q.sendt, false); assert.equal(q.sms, null); assert.equal(antalMails(), foer);
  const r = raek(q.id);
  assert.equal(r.brancher, "rådgiver,entreprenør"); assert.equal(r.email, ""); assert.equal(r.tlf, ""); assert.match(r.noter, /vist som QR-kode/);
  // Et tryk mere på QR-kode for samme firma giver ikke en kunde mere
  const igen = await (await saelg({ handling: "send", firma: "QR Byg", kommuner: ["vejle"], qr: true }, c)).json();
  assert.equal(igen.id, q.id);
  // Uden QR skal der stadig være en mail eller et nummer
  assert.equal((await saelg({ handling: "send", til: "", firma: "QR Byg", kommuner: ["vejle"] }, c)).status, 400);
  // Kunden åbner rapporten: listen på salgssiden viser besøget, og "Til jer" har brancherne at gå ud fra
  const k = q.link.match(/k=([0-9a-f-]+)/)[1];
  const rap = await (await post({ k, handling: "rapport" })).json();
  assert.ok(Array.isArray(rap.tilJer));
  const s = await (await saelg({ handling: "start" }, c)).json();
  assert.ok(s.brancher.includes("rådgiver"));
  const x = s.seneste.find((y) => +y.id === q.id);
  assert.equal(+x.besoeg, 1); assert.ok(x.sidst_set);
  // Telefonen kigger selv efter nyt (stille): svaret er det samme, men det er ikke et besøg, heller ikke når det forrige er længe siden
  kaldPhp(`${PHP} db()->exec("UPDATE erhverv_kunder SET sidst_set = '2026-01-02T08:00:00Z', forrige_set = '2026-01-01T08:00:00Z' WHERE id = ${+q.id}");`);
  const foerStille = raek(q.id), stille = await (await post({ k, handling: "rapport", stille: true })).json();
  assert.deepEqual(stille.signaler, rap.signaler); assert.equal(stille.kunde.forrige, "2026-01-02T08:00:00Z");
  assert.deepEqual(raek(q.id), foerStille);
  await post({ k, handling: "rapport" }); assert.equal(+raek(q.id).besoeg, 2, "et rigtigt besøg tæller stadig");
});

test("salgssiden: en prøve, der findes i forvejen, får de nye valg; en betalende kunde beholder sin aftale", async () => {
  const saelg = (data, cookie = "") => fetch(URL_ + "api/admin/saelg.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify(data) });
  const l = await fetch(URL_ + "api/login.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" },
    body: JSON.stringify({ email: "a@example.test", adgangskode: "salg-kode-" + PORT }) });
  const c = l.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
  const raek = (id) => JSON.parse(kaldPhp(`${PHP} echo json_encode(db()->query('SELECT * FROM erhverv_kunder WHERE id = ${+id}')->fetch());`));
  // Prøven fra sms-testen (+4512345678, Vejle, signaler)
  const p = await (await saelg({ handling: "send", til: "12345678", firma: "Sms ApS", kommuner: ["kolding"], produkt: "energi", brancher: ["energi"] }, c)).json();
  assert.equal(p.ny, false); assert.deepEqual(p.kommuner, ["Kolding"]); assert.equal(p.produkt, "Energiradar");
  const r = raek(p.id);
  assert.equal(r.kommuner, "kolding"); assert.equal(r.produkt, "energi"); assert.equal(r.brancher, "energi"); assert.equal(r.status, "proeve");
  // Den betalende testkunde: kommuner og produkt ændres ikke, og svaret siger, hvad linket viser
  const a = await (await saelg({ handling: "send", til: "kunde@example.test", firma: "Testfirma", kommuner: ["kolding"], produkt: "energi" }, c)).json();
  assert.equal(a.ny, false); assert.equal(a.status, "aktiv");
  const ra = raek(a.id);
  assert.equal(ra.kommuner, "vejle,kolding,laesoe"); assert.equal(ra.produkt, "signaler"); assert.equal(ra.brancher, "rådgiver,entreprenør");
  assert.deepEqual(a.kommuner, ["Vejle", "Kolding", "laesoe"]);
});

test("login uden link: kundens konto får kundens nøgle, redaktionen en intern kunde uden mails, andre ingen adgang", async () => {
  // Testdatabasen er SQLite; en adresse kan allerede stå der fra en tidligere test
  const konto = (email, bekraeftet = true) => kaldPhp(`${PHP} db()->prepare("INSERT OR REPLACE INTO abonnenter (email, status, oprettet, adgangskode, bekraeftet) VALUES (?, 'aktiv', '2026-12-01T00:00:00Z', ?, ?)")
    ->execute(['${email}', password_hash('hemmelig-kode-1', PASSWORD_DEFAULT), ${bekraeftet ? "'2026-12-01T00:00:00Z'" : "null"}]);`);
  const logInd = async (email) => {
    const r = await fetch(URL_ + "api/login.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify({ email, adgangskode: "hemmelig-kode-1" }) });
    assert.equal(r.status, 200, email);
    return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  };
  const login = (cookie = "") => fetch(URL_ + "api/erhverv.php", { method: "POST", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api", cookie }, body: JSON.stringify({ handling: "login" }) });

  // Ikke logget ind
  assert.equal((await login()).status, 401);
  // Kundens egen e-mail: samme nøgle som linket
  konto("kunde@example.test");
  const k = await login(await logInd("kunde@example.test"));
  assert.equal(k.status, 200);
  assert.equal((await k.json()).k, noegle);
  // En anden konto har ingen adgang
  konto("fremmed@example.test");
  assert.equal((await login(await logInd("fremmed@example.test"))).status, 403);
  // Redaktionen, men ikke bekræftet: ingen adgang, og der oprettes ingen kunde
  konto("a@example.test", false);
  assert.equal((await login(await logInd("a@example.test"))).status, 403);
  // Bekræftet redaktion: en intern kunde med alle åbne kommuner, begge produkter, ingen mails og ingen pris
  kaldPhp(`${PHP} db()->exec("UPDATE abonnenter SET bekraeftet = '2026-12-01T00:00:00Z' WHERE email = 'a@example.test'");`);
  const c = await logInd("a@example.test");
  const a = await login(c);
  assert.equal(a.status, 200);
  const nA = (await a.json()).k;
  const intern = JSON.parse(kaldPhp(`${PHP} echo json_encode(db()->query("SELECT * FROM erhverv_kunder WHERE email = 'a@example.test'")->fetchAll());`));
  assert.equal(intern.length, 1);
  assert.deepEqual([intern[0].kommuner, intern[0].produkt, intern[0].status, +intern[0].mail, intern[0].pris], ["vejle,kolding", "begge", "aktiv", 0, null]);
  // Næste login giver den samme, uden en ny kunde; og nøglen åbner rapporten
  assert.equal((await (await login(c)).json()).k, nA);
  assert.equal(JSON.parse(kaldPhp(`${PHP} echo db()->query("SELECT COUNT(*) FROM erhverv_kunder WHERE email = 'a@example.test'")->fetchColumn();`)), 1);
  assert.equal((await post({ k: nA, handling: "rapport" })).status, 200);
  // Sat på pause i admin: ingen adgang, og den oprettes ikke igen
  kaldPhp(`${PHP} db()->exec("UPDATE erhverv_kunder SET status = 'pause' WHERE email = 'a@example.test'");`);
  assert.equal((await login(c)).status, 403);
  assert.equal(JSON.parse(kaldPhp(`${PHP} echo db()->query("SELECT COUNT(*) FROM erhverv_kunder WHERE email = 'a@example.test'")->fetchColumn();`)), 1);
});
