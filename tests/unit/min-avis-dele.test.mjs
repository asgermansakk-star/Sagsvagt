// Min avis i forsidens design (Asger 23/12-2026: "samme udseende som forsiden"). Sidehoved, menu, sidefod, bundbjælke, det
// fælles script og kortene i min/index.html er forsidens egne dele: avis/samlet.mjs skriver dem ind mellem mærkerne
// <!-- samlet:navn -->. Testen bygger til en midlertidig mappe og kræver, at filen i repoet er magen til. Er forsidens dele
// ændret, skal `node avis/samlet.mjs` køres, så Min avis følger med.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROD = join(import.meta.dirname, "..", "..");
const T = mkdtempSync(join(tmpdir(), "sv-min-"));
after(() => rmSync(T, { recursive: true, force: true }));
const html = readFileSync(join(ROD, "min", "index.html"), "utf8");
// Listen over kommuner, der ikke er åbne endnu, følger data og ikke designet
const uden = (s) => s.replace(/,L=\[[^\]]*\]/, ",L=[]");

test("Min avis har forsidens egne dele, som avis/samlet.mjs skriver dem", () => {
  const env = { ...process.env, SAMLET_UD: T };
  for (const k of ["SAMLET_LIVE", "SAMLET_FORSIDE", "SAGSBILLEDER", "AKTIER", "SHOP"]) delete env[k]; // kontakterne som i avis/samlet.json
  execFileSync(process.execPath, [join(ROD, "avis", "samlet.mjs")], { env, stdio: "pipe" });
  assert.equal(uden(readFileSync(join(T, "min", "index.html"), "utf8")), uden(html), "kør node avis/samlet.mjs, så Min avis får forsidens dele");
});

test("Min avis bruger forsidens stilark, sidehoved, natkort, piller og kort, og det gamle sidehoved er væk", () => {
  assert.match(html, /<link rel="stylesheet" href="\.\.\/assets\/samlet\.css">/);
  for (const m of ["hoved", "fod", "js", "kort"]) assert.match(html, new RegExp(`<!-- samlet:${m} -->\\n[\\s\\S]+?\\n<!-- /samlet:${m} -->`), `${m} er skrevet ind`);
  assert.match(html, /<header class="tm" id="tm">/); assert.equal(html.match(/<header class="tm"/g).length, 1);
  assert.match(html, /<section class="hilsen" data-visning="forside"/);
  assert.match(html, /class="blok-emne" data-emne=/);
  assert.match(html, /storHtml\(somKort\(s\)/);
  assert.match(html, /kortHtml\(somKort\(s\)/);
  for (const gammelt of ['<header class="sh"', '<aside class="gm"', 'data-menu', 'class="masthead', 'del/glasmenu.html', 'riv.css', 'riv.js', 'montserrat.css', 'class="topband"']) assert.ok(!html.includes(gammelt), `${gammelt} er væk`);
});

test("alle veje fra det gamle glaspanel og Konto findes stadig", () => {
  for (const id of ["push-knap", "lyd-knap", "app-knap", "feedback-knap", "logud", "admin-link", "min-nav"]) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const side of ["forside", "sager", "debat", "gemte"]) assert.match(html, new RegExp(`<a href="#${side}" data-side="${side}"`), side);
  assert.match(html, /<a href="#mandagsmail">Din mandagsmail<\/a>/);
  assert.match(html, /class="gm-p" href="\.\.\/min\/#indstillinger">.*Indstillinger<\/a>/); // 29/12-2026: punkterne om en selv ligger på Indstillinger
  for (const vej of ["index.html", "gade.html", "soeg.html", "moeder.html"]) assert.match(html, new RegExp(`href="\\.\\./${vej.replace(".", "\\.")}"`), vej); // før i ≡
  assert.match(html, /data-visning="indstillinger"[\s\S]*<form class="panel" id="panel"/);
  const moeder = readFileSync(new URL("../../moeder.html", import.meta.url), "utf8"); for (const vej of ["hoeringer.html", "partier.html", "udvalg/"]) assert.ok(moeder.includes(`href="${vej}"`), vej); // høringer og politikere står på Møder
});
