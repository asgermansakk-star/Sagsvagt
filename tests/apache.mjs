// Prøver sitet på en rigtig Apache (den, der følger med macOS), præcis som robotten lægger det op: .htaccess, server-side includes, de
// pæne adresser og viderestillingerne. Testserveren (tests/server.mjs) kender ikke .htaccess, så fejl dér ses kun her. 22/12-2026 var
// alle andre test grønne, mens lanceringsscriptet lod serveren sende Københavns nye side til forsiden.
//
// Kør: node tests/apache.mjs   (kun på en Mac, uden administrator; 127.0.0.1:4420 og en midlertidig mappe, der slettes igen; ~2 min.)
// Kør den før hver ændring af .htaccess, avis/rene-adresser.mjs. PHP kører ikke her (tests/integration/).
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { APPAVIS, LANDING, LIVE, TRIN1 } from "./kontakt.mjs";

const ROD = join(import.meta.dirname, ".."), T = mkdtempSync(join(tmpdir(), "apache-")), SITE = join(T, "site"), PORT = Number(process.env.APACHE_PORT || 4420), B = `http://127.0.0.1:${PORT}`;
const FORSIDE_NY = LIVE && !TRIN1; // sagsvagt.dk/ er den nye forside
let fejl = 0, httpd = null;
const ok = (navn, v, mere = "") => { console.log(v ? "ok  " : "FEJL", navn, mere); if (!v) fejl++; };

try {
  // 1. Mappen, som robotten laver den: samme rsync-linje og samme omskrivning af adresserne
  mkdirSync(SITE);
  const rsync = readFileSync(join(ROD, ".github", "workflows", "opdater-avisen.yml"), "utf8").match(/rsync -a --delete[\s\S]*?\.\/ _deploy\//)[0].replace(/\\\n/g, " ").replace("./ _deploy/", `./ "${SITE}/"`);
  execFileSync("/bin/sh", ["-c", rsync], { cwd: ROD, stdio: "inherit" });
  console.log(execFileSync(process.execPath, [join(ROD, "avis", "rene-adresser.mjs"), SITE], { encoding: "utf8" }).trim());

  // 2. Apache med de moduler, .htaccess bruger
  const MODULER = { mpm_event: 0, authz_core: 0, unixd: 0, mime: 0, dir: 0, include: 0, rewrite: 0, alias: 0, headers: 0, expires: 0, negotiation: 0 };
  writeFileSync(join(T, "httpd.conf"), [`ServerRoot "/usr"`, `Listen 127.0.0.1:${PORT}`, `ServerName 127.0.0.1`, `PidFile "${T}/pid"`, `ErrorLog "${T}/fejl.log"`, `Mutex default:${T}`,
    ...Object.keys(MODULER).map((m) => `LoadModule ${m}_module libexec/apache2/mod_${m}.so`), `TypesConfig /private/etc/apache2/mime.types`, `AddType image/webp .webp`, `AddType font/woff2 .woff2`, `AddType application/json .json`,
    `DocumentRoot "${SITE}"`, `<Directory "${SITE}">`, `  AllowOverride All`, `  Require all granted`, `</Directory>`, ""].join("\n"));
  httpd = spawn("/usr/sbin/httpd", ["-f", join(T, "httpd.conf"), "-D", "FOREGROUND"], { stdio: "inherit" });
  for (let i = 0; i < 50 && !(await fetch(`${B}/robots.txt`).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 100));

  // 3. De vigtige adresser: status og, for en viderestilling, hvor den går hen
  const NY = APPAVIS ? /Avisen for København/ : /det, politikerne beslutter/, OP = /politik, der rammer din hverdag/;
  for (const [sti, status, vent] of [
    ["/", 200, LANDING ? /avisen om din by/ : FORSIDE_NY ? NY : OP], ["/index.html", 200, LIVE ? NY : /./], ["/vagt.html", 200, OP], ["/vagt", 200, OP],
    ...(FORSIDE_NY ? [["/kommune/koebenhavn", 200, /København/], ["/kommune/koebenhavn.html", 301, "/kommune/koebenhavn"]] : [["/kommune/koebenhavn", 301, "/index.html"], ["/kommune/koebenhavn.html", 301, "/index.html"]]),
    ["/kommune/aarhus", 200, /Aarhus/], ["/kommune/aarhus.html", 301, "/kommune/aarhus"], ["/kommune/koebenhavn/politikere/", 200, /Borgerrepræsentationen/], ["/gade.html?k=aarhus&g=Vestergade", 301, "/gade?k=aarhus&g=Vestergade"],
    ["/priser", 200, /Priser/], ["/priser/", 301, "/priser"], ["/kommune/koebenhavn/", 301, "/kommune/koebenhavn"], ["/udvalg/", 200, /./], ["/presse", 200, /Presse/], ["/assets/presse/sagsvagt-lys.svg", 200, /Sagsvagt/], ["/assets/presse/sagsvagt-lys.png", 200, /./], ["/udvalg/index.html", 301, "/udvalg/"], ["/min/", 200, /Min avis/], ["/erhverv", 200, /Erhverv/], ["/findes-ikke", 404, /Siden findes ikke/],
    ["/assets/politikere/foto/x.jpg", 410, /./], ["/.htaccess", 403, /./],
  ]) {
    const r = await fetch(B + sti, { redirect: "manual" }), t = await r.text();
    ok(sti, r.status === status && (typeof vent === "string" ? r.headers.get("location") === B + vent : vent.test(t.match(/<title>([^<]*)/)?.[1] ?? t)), `${r.status} ${r.headers.get("location")?.slice(B.length) ?? ""}`);
    if (t.includes("<!--#include")) ok(`${sti}: includes`, false, "serveren satte dem ikke ind");
  }

  // 4. Læserens vej i en browser, og alle links på hovedsiderne, som de ser ud efter scripts
  const br = await chromium.launch(), felt = APPAVIS ? "#gade-q" : LIVE ? "#kommune" : "#fk", side0 = APPAVIS ? "/gade" : LIVE ? "/index.html" : "/";
  for (const [navn, w] of [["mobil", 375], ["computer", 1280]]) {
    const c = await br.newContext({ viewport: { width: w, height: 812 }, isMobile: w < 700, hasTouch: w < 700, reducedMotion: "reduce" }), p = await c.newPage(), js = [], sti = () => p.url().slice(B.length);
    p.on("pageerror", (e) => js.push(e.message)); p.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(B) && !r.url().includes("/api/")) js.push(`${r.status()} ${r.url().slice(B.length)}`); });
    await p.goto(`${B}/?fra=fb-test#tilmeld`); await p.locator("#tilmeld").waitFor(); ok(`${navn}: sagsvagt.dk/?fra=…#tilmeld åbner tilmeldingen`, sti() === `${FORSIDE_NY || LANDING ? "/vagt.html" : "/"}?fra=fb-test#tilmeld`, sti());
    if (LANDING) { // filmens link: forsiden, avisen og en sag, hele vejen med koden
      await p.goto(`${B}/vagt?fra=proeve1`); await p.waitForURL(`${B}/?fra=proeve1`); await p.getByRole("link", { name: "Læs avisen" }).click(); await p.waitForURL(/index\.html\?via=proeve1|\/index\?via/); await p.locator("#av-top .a-top-sag").click(); await p.waitForURL(/\/sag\/[^.]+\?via=proeve1$/); ok(`${navn}: filmens link fører gennem avisen til en sag med koden`, true, sti());
    }
    await p.goto(B + side0); await p.locator(felt).click(); await p.locator(felt).pressSequentially("Vejle"); await p.locator('[role="option"]').first().click(); await p.waitForURL(/kommune\/vejle/); ok(`${navn}: kommunen fra søgefeltet`, sti() === "/kommune/vejle", sti());
    if (FORSIDE_NY) { await p.locator(".sh-logo").click(); await p.waitForLoadState("networkidle"); ok(`${navn}: logoet fører til forsiden med Vejle`, sti() === "/" && /Vejle/.test(await p.locator("[data-moede]").textContent()), sti()); }
    await p.goto(`${B}/gade?k=koebenhavn&g=N%C3%B8rrebrogade`); const s = p.locator("#gade-sager article h2 a").first(); await s.waitFor(); await s.click(); await p.waitForLoadState("domcontentloaded"); ok(`${navn}: fra gaden til en sag`, /^\/sag\/[^.]+$/.test(sti()), sti());
    ok(`${navn}: ingen fejl i browseren`, js.length === 0, [...new Set(js)].slice(0, 5).join(" · ")); await c.close();
  }
  const p = await br.newPage(), links = new Map(), svar = {};
  for (const s of ["/", "/index.html", "/vagt.html", "/kommune/", "/kommune/koebenhavn", "/kommune/aarhus", "/gade", "/hoeringer", "/moeder", "/soeg", "/partier", "/om", "/priser", "/erhverv", "/kort", "/boks", "/foto", "/folketinget/", "/region/", "/privatliv", "/salgsbetingelser", "/min/"]) {
    await p.goto(B + s); await p.waitForTimeout(200);
    for (const h of await p.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => String(a.href)))) if (h.startsWith(B) && !h.includes("/api/")) { const u = h.split("#")[0]; if (!links.has(u)) links.set(u, s); }
  }
  const l = [...links];
  for (let i = 0; i < l.length; i += 20) await Promise.all(l.slice(i, i + 20).map(async ([u, fra]) => { const { status } = await fetch(u); svar[status] = (svar[status] || 0) + 1; if (status >= 400) ok(`link til ${u.slice(B.length)} (fra ${fra})`, false, status); }));
  console.log(`${l.length} links på hovedsiderne: ${JSON.stringify(svar)}`);
  await br.close();
} finally {
  httpd?.kill(); await new Promise((r) => (httpd && httpd.exitCode === null ? httpd.once("exit", r) : r()));
  rmSync(T, { recursive: true, force: true });
}
console.log(fejl ? `${fejl} fejl` : "Alt er i orden på Apache."); process.exitCode = fejl ? 1 : 0;
