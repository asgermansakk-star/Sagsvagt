// .htaccess læst som tekst: viderestillinger, cache-regler og sikkerhedsreglerne. Reglerne er prøvet på en lokal
// Apache 2.4 (9/12-2026), men Simply kan ikke testes herfra, så testen holder fast i det, der virkede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { BEHOLD } from "../../avis/rene-adresser.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const rod = await readFile(join(ROD, ".htaccess"), "utf8");
const api = await readFile(join(ROD, "api", ".htaccess"), "utf8");
// Uden kommentarer, så en regel ikke tæller, bare fordi den er nævnt i en kommentar
const regler = (t) => t.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
const R = regler(rod), A = regler(api);

// Cache-Control, som Apache ville sende for en adresse: <FilesMatch> (på filnavnet) i rækkefølge, derefter <If>
// (på hele adressen); den sidste regel, der passer, vinder.
function cache(uri) {
  const navn = uri.split("?")[0].split("/").pop();
  let svar = null;
  for (const [, re, cc] of R.matchAll(/<FilesMatch "([^"]+)">\s*\n\s*Header set Cache-Control "([^"]+)"/g))
    if (new RegExp(re).test(navn)) svar = cc;
  for (const [, betingelse, cc] of R.matchAll(/<If "([^"]+)">\s*\n\s*Header set Cache-Control "([^"]+)"/g)) {
    const krav = [...betingelse.matchAll(/%\{REQUEST_URI\} (=~|!~) m#(.+?)#(?= &&|$)/g)];
    assert.ok(krav.length, `forstår betingelsen ${betingelse}`);
    if (krav.every(([, op, re]) => new RegExp(re).test(uri.split("?")[0]) === (op === "=~"))) svar = cc;
  }
  return svar;
}
const maxAge = (cc) => Number(cc?.match(/max-age=(\d+)/)?.[1] ?? NaN);

test("www.sagsvagt.dk sendes videre til https://sagsvagt.dk med sti og forespørgsel (301)", () => {
  assert.match(R, /<If "tolower\(%\{HTTP_HOST\}\) == 'www\.sagsvagt\.dk'">\s*\n\s*Redirect 301 "https:\/\/sagsvagt\.dk%\{REQUEST_URI\}"\s*\n\s*<\/If>/);
});

// Pæne adresser (16/12-2026): mod_rewrite i .htaccess kræver FollowSymLinks og giver ellers 403 på hele sitet (derfor
// stod her før, at der slet ingen RewriteRule måtte være). Nu: kun med FollowSymLinks, kun i <IfModule>, og 301 kun på
// det, browseren selv bad om (THE_REQUEST), så der ikke opstår en løkke.
test("pæne adresser: mod_rewrite kun med FollowSymLinks og uden løkke", () => {
  assert.match(R, /^Options \+FollowSymLinks -MultiViews$/m);
  const blok = R.match(/<IfModule mod_rewrite\.c>([\s\S]*?)<\/IfModule>/)?.[1] ?? "";
  assert.ok(blok, "reglerne står i <IfModule mod_rewrite.c>");
  assert.equal(R.replace(/<IfModule mod_rewrite\.c>[\s\S]*?<\/IfModule>/, "").match(/Rewrite\w+/g), null, "ingen Rewrite-linjer uden for blokken");
  // Hver 301 bygger på THE_REQUEST (eller er skråstreg-reglen, der kun gælder noget, der ikke er en mappe)
  const regler = blok.split(/(?<=RewriteRule [^\n]+)\n/).filter((r) => /RewriteRule/.test(r));
  for (const r of regler.filter((r) => /R=301/.test(r))) assert.match(r, /THE_REQUEST|REQUEST_FILENAME\} !-d/, r);
  // Forsiden, offline-siden og fejlsiden beholder .html (samme liste som BEHOLD i avis/rene-adresser.mjs)
  const [, liste] = blok.match(/%1 !\^\(\?:([^)]+)\)\$/) ?? [];
  assert.deepEqual(liste?.split("|").map((x) => `${x}.html`).sort(), [...BEHOLD].sort());
  // DirectorySlash slås kun fra, når der findes en side med samme navn som mappen (prøve 3, 16/12-2026)
  assert.match(R, /<If "-f '%\{REQUEST_FILENAME\}\.html'">\s*\n\s*DirectorySlash Off\s*\n\s*<\/If>/);
  assert.equal(R.match(/DirectorySlash/g).length, 1, "DirectorySlash står kun ét sted");
});

test("den gamle Københavnside sendes med 301 til samme sted som dens meta refresh", { skip: !BEHOLD.has("kommune/koebenhavn.html") && "det nye design er live: København er en rigtig side" }, async () => {
  const [, maal] = R.match(/^\s*Redirect 301 \/kommune\/koebenhavn\.html (\S+)$/m) ?? [];
  assert.equal(maal, "/index.html");
  // avis/kommuner.mjs skriver siden med meta refresh til ../index.html (set fra kommune/)
  const kommuner = await readFile(join(ROD, "avis", "kommuner.mjs"), "utf8");
  assert.match(kommuner, /http-equiv="refresh" content="0; url=\.\.\/index\.html"/);
});

// Forsiden er landingssiden (start.html, 27/12-2026). Mangler den på serveren, mens robotten lægger op, vises tilmeldingen som før
test("sagsvagt.dk/ er landingssiden, og de andre indgange er urørte", async () => {
  assert.match(R, /^DirectoryIndex start\.html vagt\.html index\.html$/m);
  assert.match(R, /!\^\(\?:index\|start\|vagt\|offline\|404\|kommune\/koebenhavn\)\$/); assert.ok(BEHOLD.has("start.html"));
  assert.match(R, /'www\.sagsvagt\.dk'/); assert.match(R, /RedirectMatch 410 \^\/assets\/politikere\/foto\//);
  const start = await readFile(join(ROD, "start.html"), "utf8"), vagt = await readFile(join(ROD, "vagt.html"), "utf8");
  assert.match(start, /<link rel="canonical" href="https:\/\/sagsvagt\.dk\/">/); assert.doesNotMatch(start, /noindex|"\.\.\//);
  assert.match(vagt, /<link rel="canonical" href="https:\/\/sagsvagt\.dk\/vagt\.html">/);
  for (const h of [start, vagt]) assert.equal(h.match(/"@id":"https:\/\/sagsvagt\.dk\/#organisation","name"/g).length, 1);
});

test("billeder og skrift caches længe, CSS/JS moderat og sider og data slet ikke", () => {
  for (const u of ["/assets/emner/budget.jpg", "/assets/luftfoto/11339768.jpg", "/assets/natkort/aarhus.jpg", "/assets/fonts/montserrat-latin.woff2", "/assets/leaflet/marker-icon.png"]) {
    assert.match(cache(u), /immutable/, u);
    assert.ok(maxAge(cache(u)) >= 30 * 86400, u);
  }
  // Faste navne, der kan skifte indhold: højst et døgn og ikke immutable
  for (const u of ["/assets/del/kk-2026-12-08-oekonomiudvalget-2.jpg", "/favicon.ico", "/icon-192.png", "/assets/og-billede.png", "/assets/sagsvagt-vandret-nat.svg", "/assets/nyt/luftfoto.webp", "/assets/video/forside.mp4"]) {
    assert.doesNotMatch(cache(u), /immutable/, u);
    assert.ok(maxAge(cache(u)) <= 86400, u);
  }
  for (const u of ["/assets/avis.css", "/assets/konto.js"]) {
    assert.match(cache(u), /must-revalidate/, u);
    assert.ok(maxAge(cache(u)) > 0 && maxAge(cache(u)) <= 86400, u);
  }
  for (const u of ["/index.html", "/kommune/aarhus.html", "/sag/kk-2026-12-08-oekonomiudvalget-2.html", "/assets/sager.json", "/feed/alle.xml", "/sw.js", "/site.webmanifest"])
    assert.equal(cache(u), "no-cache", u);
  // Serverens standard-cache kan ikke sende et Expires, der modsiger reglerne
  assert.match(R, /<IfModule mod_expires\.c>\s*\n\s*ExpiresActive Off\s*\n\s*<\/IfModule>/);
});

test("api/ caches ikke", () => {
  // Ingen af rod-reglerne rammer et PHP-svar, heller ikke et billede fra api/flise.php
  for (const u of ["/api/soeg.php?q=skole", "/api/flise.php?z=1&x=2&y=3", "/api/login.php", "/api/admin/drift.php"]) assert.equal(cache(u), null, u);
  assert.match(A, /<IfModule mod_expires\.c>\s*\n\s*ExpiresActive Off\s*\n\s*<\/IfModule>/);
  assert.match(A, /Header always setifempty Cache-Control "no-store"/);
});

test("sikkerhedsreglerne er der stadig", () => {
  // Punktum-filer (uploadens tilstandsfiler) og PHP's fejllog kan ikke hentes; assetlinks.json kan
  const [, skjult] = R.match(/<FilesMatch "([^"]+)">\s*\n\s*Require all denied/) ?? [];
  assert.equal(skjult, "^(\\..+|error_log)$");
  for (const f of [".ftp-deploy-sync-state.json", ".ftp-state-forsider.json", ".htaccess", "error_log"]) assert.match(f, new RegExp(skjult), f);
  assert.doesNotMatch("assetlinks.json", new RegExp(skjult));
  // api/_*.php og eksempelkonfigurationen er lukket, og der er ingen mappeoversigt
  assert.match(A, /<FilesMatch "\^\(_\.\*\|konfig\\\.eksempel\\\.php\)\$">\s*\n\s*Require all denied/);
  assert.match(A, /Options -Indexes/);
  // Server-side includes uden #exec (siderne bruger kun include virtual)
  assert.match(R, /^Options -Includes \+IncludesNOEXEC$/m);
  assert.match(R, /^AddOutputFilter INCLUDES \.html$/m);
  // Clickjacking-beskyttelsen og HSTS
  assert.match(R, /Header always set X-Frame-Options "SAMEORIGIN"/);
  assert.match(R, /Header always set Strict-Transport-Security/);
});
