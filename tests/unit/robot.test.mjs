// Robottens workflow (.github/workflows/opdater-avisen.yml) læst som tekst, som android.test.mjs gør:
// rækkefølgen af trinnene er det, der beskytter dagens data og sitet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const ROD = join(import.meta.dirname, "..", "..");
const yml = await readFile(join(ROD, ".github", "workflows", "opdater-avisen.yml"), "utf8");
const salg = await readFile(join(ROD, "salgsbetingelser.html"), "utf8");

// Trinnene i jobbet "opdater" i rækkefølge: navn, id og hele trinnets tekst
function trin(tekst) {
  const job = tekst.slice(tekst.indexOf("\n  opdater:"));
  return job.split(/\n(?=      - )/).slice(1).map((t) => ({
    navn: t.match(/^ {6}- name: (.+)$|^ {8}name: (.+)$/m)?.slice(1).find(Boolean)?.trim() ?? "",
    id: t.match(/^ {8}id: (\S+)$/m)?.[1] ?? "",
    tekst: t,
  }));
}
const alle = trin(yml);
const nr = (navn) => {
  const i = alle.findIndex((t) => t.navn === navn);
  assert.ok(i >= 0, `trinnet "${navn}" findes`);
  return i;
};

test("de hentede data gemmes i repoet, før avisen bygges", () => {
  const gem = alle[nr("Gem hentede data i repoet")];
  assert.ok(nr("Gem hentede data i repoet") < nr("Byg avisen"));
  // efter den sidste hentning
  for (const h of ["Hent nye sager fra kk.dk", "Hent nye sager fra andre kommuner (FirstAgenda)", "Nær dig (radaren i Min avis)"])
    assert.ok(nr(h) < nr("Gem hentede data i repoet"), h);
  assert.match(gem.tekst, /git add -A/);
  assert.match(gem.tekst, /git commit -m "Opdater avisen /);
  assert.match(gem.tekst, /git pull --rebase -X theirs/);
  assert.match(gem.tekst, /git push/);
  assert.match(gem.tekst, /!cancelled\(\)/);
  // Den byggede avis gemmes stadig efter byggeriet, og en data-commit, der ikke kom op, kommer med dér
  const slut = alle[nr("Gem ændringer i repoet")];
  assert.ok(nr("Byg avisen") < nr("Gem ændringer i repoet"));
  assert.match(slut.tekst, /git rev-list --count @\{u\}\.\.HEAD/);
});

// exclude-listen i et upload-trin (én linje pr. mønster)
const udelad = (t) => (t.tekst.match(/exclude: \|\n((?: {12}.+\n?)+)/)?.[1] ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
const upload = (id) => {
  const t = alle.find((x) => x.id === id);
  assert.ok(t, `upload-trinnet ${id} findes`);
  return t;
};

test("sagssiderne lægges op først og forsiderne, del/ og feeds til sidst", () => {
  const plads = (id) => alle.indexOf(upload(id));
  // 16 bidder sagssider (S) og 16 sags-json (J); hver bid skal kunne nå at blive færdig og gemt i én kørsel (17/12-2026)
  const sager = ["S", "J"].flatMap((p) => Array.from({ length: 16 }, (_, i) => `upload${p}${String(i + 1).padStart(2, "0")}`));
  for (const id of sager) {
    const t = upload(id);
    assert.match(t.tekst, /continue-on-error: true/, id);
    assert.match(t.tekst, new RegExp(`state-name: \\.ftp-state-${id[6] === "S" ? "sag" : "json"}-${id.slice(7)}\\.json`), id);
    assert.deepEqual(udelad(t), udelad(upload(id + "b")), `${id} og sit nye forsøg lægger det samme op`);
    assert.match(alle[nr("Tjek uploaden")].tekst, new RegExp(`steps\\.${id}b\\.outcome`), id);
  }
  for (const id of sager) {
    assert.ok(plads(id) < plads(id + "b"), `${id} før sit nye forsøg`);
    assert.ok(plads(id + "b") < plads("upload0"), `${id} før de øvrige filer`);
  }
  assert.ok(plads("upload0b") < plads("upload9"), "de øvrige filer før forsiderne");
  assert.ok(plads("upload9") < plads("upload9b"));
  assert.ok(plads("upload9b") < nr("Tjek uploaden"));
  // Ingen anden bid lægger noget op efter forsiderne
  for (const t of alle.slice(plads("upload9b") + 1)) assert.doesNotMatch(t.tekst, /FTP-Deploy-Action/, t.navn);
});

test("api/, .htaccess og de fælles filer lægges op før sagssiderne; af HTML-sider kun salgsbetingelserne (10/12-2026)", () => {
  const plads = (id) => alle.indexOf(upload(id));
  assert.ok(plads("uploadF") < plads("uploadFb"));
  assert.ok(plads("uploadFb") < plads("uploadS01"), "før den første sagsbid");
  // Under en pause (avis/aabning.json, 24/12-2026) skal undskyldningerne og listen over åbne kommuner op sammen med .htaccess, som sender
  // læserne derhen; de linker kun til forsiden og tilmeldingen. Når alle kommuner er åbne igen, skal linjen "!kommune/*" ud af begge bidder.
  const lukket = JSON.parse(readFileSync(join(ROD, "avis", "aabning.json"), "utf8")).aabne === "alle" ? [] : ["!kommune/*"];
  for (const id of ["uploadF", "uploadFb"]) {
    const t = upload(id);
    assert.deepEqual(udelad(t), ["**", "!.htaccess", "!api/**", "!assets/*", "!assets/fonts/**", "!salgsbetingelser.html", ...lukket, "!adresseprove/**"]);
    // Salgsbetingelserne linker kun til faste sider, ikke til sager, der måske ikke er oppe endnu
    assert.deepEqual(udelad(t).filter((m) => /\.html|\*\*$/.test(m) && m !== "**" && !m.startsWith("!api/") && !m.startsWith("!assets/") && m !== "!adresseprove/**"), ["!salgsbetingelser.html"]);
    assert.match(t.tekst, /local-dir: \.\/_deploy\/\n/);
    assert.match(t.tekst, /state-name: \.ftp-state-foerst\.json/);
    assert.match(t.tekst, /continue-on-error: true/);
  }
  assert.match(upload("uploadFb").tekst, /if: steps\.uploadF\.outcome == 'failure'/);
  // Prøven af adresser uden .html (adresseprove/) har sin egen .htaccess, som skal med op, selv om dotfiler ellers bliver hjemme
  assert.match(alle[nr("Saml de offentlige filer")].tekst, /--include '\/adresseprove\/\.htaccess'[^\n]*\n[^\n]*--exclude '\.\*'/);
  const links = [...salg.matchAll(/href="([^"#:]+)"/g)].map((m) => m[1]).filter((h) => !/^(assets|favicon|apple-touch|site\.webmanifest)/.test(h));
  for (const h of links) assert.match(h, /^(priser|privatliv|erhverv|salgsbetingelser)\.html$|^min\/$/, `salgsbetingelserne linker til ${h}`);
  assert.match(alle[nr("Tjek uploaden")].tekst, /steps\.uploadFb\.outcome/);
});

test("forsiderne er i deres egen bid og ikke i de øvrige filer", () => {
  const forsider = ["index.html", "vagt.html", "del/**", "feed/**", "sitemap*.xml"];
  for (const id of ["upload0", "upload0b"]) {
    const u = udelad(upload(id));
    for (const m of ["sag/**", "assets/sager/**", ...forsider]) assert.ok(u.includes(m), `${id} udelader ${m}`);
  }
  for (const id of ["upload9", "upload9b"]) {
    const t = upload(id);
    // Alt udelades, undtagen forsiderne, som tages med igen med !
    assert.deepEqual(udelad(t), ["**", ...forsider.map((m) => "!" + m)]);
    assert.match(t.tekst, /local-dir: \.\/_deploy\/\n/);
    assert.match(t.tekst, /state-name: \.ftp-state-forsider\.json/);
  }
  // Forsiderne venter, til sagerne og de øvrige filer er oppe
  assert.match(upload("upload9").tekst, /if: env\.FTP_SERVER != '' && steps\.sideroppe\.outputs\.ok == 'true'/);
  const oppe = alle.find((t) => t.id === "sideroppe");
  const bidder = ["upload0", ...["S", "J"].flatMap((p) => Array.from({ length: 16 }, (_, i) => `upload${p}${String(i + 1).padStart(2, "0")}`))];
  for (const id of bidder) assert.match(oppe.tekst, new RegExp(`steps\\.${id}\\.outcome \\}\\}/\\$\\{\\{ steps\\.${id}b\\.outcome`), id);
  // Tjek uploaden kender den nye bid
  assert.match(alle[nr("Tjek uploaden")].tekst, /steps\.upload9b\.outcome/);
});

test("flere planlagte kørsler, så mindst én lander om morgenen", () => {
  const tider = [...yml.matchAll(/^ {4}- cron: "(\d+) (\d+) \* \* \*"$/gm)].map(([, m, t]) => ({ m: +m, t: +t }));
  assert.ok(tider.length >= 5, "mindst fem tider");
  // Kørsler før 07 UTC (08 dansk vintertid), selvom GitHub ofte er timer forsinket
  assert.ok(tider.filter((x) => x.t < 7).length >= 3);
  // De fleste på skæve minutter (fuld time og kvart over er travle hos GitHub)
  assert.ok(tider.filter((x) => x.m % 15 !== 0).length >= 3);
});

test("kun én robot ad gangen, og en upload stoppes aldrig midt i", () => {
  // Køen sidder på jobbet "opdater"; intet sted må stoppe en kørsel, der er i gang
  assert.doesNotMatch(yml, /cancel-in-progress: true/);
  const job = yml.slice(yml.indexOf("\n  opdater:"), yml.indexOf("\n    steps:"));
  assert.match(job, /\n {4}concurrency:\n {6}group: opdater-avisen\n {6}cancel-in-progress: false\n/);
});

test("alle hentetrin fortsætter ved fejl, og en opsummering til sidst viser, hvad der fejlede", async () => {
  const { KILDER, ANDRE } = await import("../../.github/scripts/hentestatus.mjs");
  for (const k of KILDER) {
    const t = upload(k.id);
    assert.match(t.tekst, /continue-on-error: true/, k.id);
    // Loggen gemmes til opsummeringen, og trinnet fejler stadig, når scriptet fejler (pipefail)
    assert.match(t.tekst, /set -o pipefail/, k.id);
    assert.match(t.tekst, new RegExp(`2>&1 \\| tee "\\$RUNNER_TEMP/hent/${k.id}\\.log"`), k.id);
  }
  for (const id of Object.keys(ANDRE)) assert.match(upload(id).tekst, /continue-on-error: true/, id);
  const sidst = alle.at(-1);
  assert.equal(sidst.navn, "Opsummering af hentningen");
  assert.match(sidst.tekst, /run: node \.github\/scripts\/hentestatus\.mjs/);
  assert.match(sidst.tekst, /STEPS: \$\{\{ toJSON\(steps\) \}\}/);
  assert.match(sidst.tekst, /!cancelled\(\)/);
});

// 17/12-2026: en fuld genupload af sagssiderne (~37.000 filer, ~6½ time) når ikke igennem på 350 minutter. Jobbet blev
// stoppet midt i "m-q" efter 61 minutter, så den bid gemte intet, og de øvrige filer og forsiderne kom aldrig op.
test("en sags- eller json-bid startes kun, hvis den kan nå at blive færdig", () => {
  assert.equal(alle[0].navn, "Husk starttidspunktet", "starttidspunktet er jobbets første trin");
  assert.match(alle[0].tekst, /JOBSTART=\$\(date \+%s\)" >> "\$GITHUB_ENV"/);
  const script = readFileSync(join(ROD, ".github", "scripts", "uploadtid.sh"), "utf8");
  const graense = +script.match(/^GRAENSE=(\d+)$/m)[1];
  assert.equal(graense, +yml.match(/\n {4}timeout-minutes: (\d+)\n/)[1], "tidsvagten kender jobbets tidsgrænse");
  const sager = ["S", "J"].flatMap((p) => Array.from({ length: 16 }, (_, i) => `${p}${String(i + 1).padStart(2, "0")}`));
  for (const k of sager) {
    const tid = upload(`tid${k}`), vent = upload(`vent${k}`);
    assert.ok(alle.indexOf(tid) === alle.indexOf(upload(`upload${k}`)) - 1, `tidsvagten lige før upload${k}`);
    assert.match(tid.tekst, /run: sh \.github\/scripts\/uploadtid\.sh \d+ "/);
    assert.match(upload(`upload${k}`).tekst, new RegExp(`if: env\\.FTP_SERVER != '' && steps\\.tid${k}\\.outputs\\.ok == 'true'`));
    assert.match(vent.tekst, /sleep 120\n {10}sh \.github\/scripts\/uploadtid\.sh \d+ "/);
    assert.match(upload(`upload${k}b`).tekst, new RegExp(`if: steps\\.upload${k}\\.outcome == 'failure' && steps\\.vent${k}\\.outputs\\.ok == 'true'`));
  }
  // Den store m-q-bid (~67 min) får mere tid end de andre
  assert.match(upload("tidS10").tekst, /uploadtid\.sh 80 /);
});

test("tidsvagten siger nej, når der ikke er tid nok tilbage, og ja ellers", () => {
  const mappe = mkdtempSync(join(tmpdir(), "uploadtid-"));
  const svar = (jobstart, minutter) => {
    const ud = join(mappe, "output");
    writeFileSync(ud, "");
    const env = { ...process.env, GITHUB_OUTPUT: ud };
    delete env.JOBSTART;
    if (jobstart !== undefined) env.JOBSTART = String(jobstart);
    execFileSync("sh", [join(ROD, ".github", "scripts", "uploadtid.sh"), String(minutter), "Upload sagssider m-q"], { env, stdio: "pipe" });
    return readFileSync(ud, "utf8").trim();
  };
  const nu = Math.floor(Date.now() / 1000);
  assert.equal(svar(nu, 50), "ok=true", "lige startet");
  assert.equal(svar(nu - 200 * 60, 80), "ok=false", "150 min tilbage er for lidt til 80 + reserven");
  assert.equal(svar(nu - 200 * 60, 50), "ok=true", "150 min tilbage er nok til 50 + reserven");
  // Reserven skal kunne rumme de øvrige filer efter en stor ændring (op til ~7.000 filer, ~75 min) og forsiderne
  assert.ok(+readFileSync(join(ROD, ".github", "scripts", "uploadtid.sh"), "utf8").match(/^RESERVE=(\d+)$/m)[1] >= 80);
  assert.equal(svar(undefined, 50), "ok=true", "uden starttidspunkt startes bidden");
});

// 27/12-2026: pressesiden blev tændt i avis/samlet.json, men robotten udelod stadig assets/presse, så logoerne gav 404 på sagsvagt.dk
test("en del, der er tændt i samlet.json, får også sine filer lagt op", async () => {
  const valg = JSON.parse(await readFile(join(ROD, "avis", "samlet.json"), "utf8"));
  for (const [del, mappe] of [["presse", "presse"], ["shop", "shop"], ["aktier", "sektorer"]])
    if (valg[del]) assert.ok(!yml.includes(`--exclude '/assets/${mappe}'`), `${del} er tændt, men robotten udelader assets/${mappe}`);
});
