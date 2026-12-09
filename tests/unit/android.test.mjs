// Google Play-appen (android/twa-manifest.json) åbner sagsvagt.dk i Chrome uden adresselinje. Det virker kun, når
// .well-known/assetlinks.json på sitet nævner samme pakke og nøglens fingeraftryk, og filen kommer med i uploaden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const ROD = join(import.meta.dirname, "..", "..");
const json = async (sti) => JSON.parse(await readFile(join(ROD, sti), "utf8"));

test("assetlinks.json nævner appens pakke og gyldige SHA-256-fingeraftryk", async () => {
  const [link] = await json(".well-known/assetlinks.json"), twa = await json("android/twa-manifest.json");
  assert.deepEqual(link.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(link.target.namespace, "android_app");
  assert.equal(link.target.package_name, twa.packageId);
  assert.ok(link.target.sha256_cert_fingerprints.length >= 1);
  for (const f of link.target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test("appen starter i Min avis på sagsvagt.dk med sitets farver", async () => {
  const twa = await json("android/twa-manifest.json"), web = await json("site.webmanifest");
  assert.equal(twa.host, "sagsvagt.dk");
  assert.equal(twa.startUrl, web.start_url);
  assert.equal(twa.themeColor, web.theme_color);
  assert.equal(twa.backgroundColor, web.background_color);
  assert.ok(Number.isInteger(twa.appVersionCode) && twa.appVersionCode >= 1);
});

test("robotten uploader assetlinks.json, men ikke android/", async () => {
  const yml = await readFile(join(ROD, ".github", "workflows", "opdater-avisen.yml"), "utf8");
  assert.match(yml, /--include '\/\.well-known\/' --include '\/\.well-known\/assetlinks\.json'/);
  assert.match(yml, /--exclude '\/android'/);
});
