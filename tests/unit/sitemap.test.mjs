import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { delSitemap, skrivSitemap, MAKS } from "../../avis/sitemap.mjs";

test("ingen fil i sitemappet har over 50.000 adresser", () => {
  assert.ok(MAKS <= 50000);
  const sager = Array.from({ length: 95001 }, (_, i) => `sag/s${i}.html`);
  const filer = delSitemap({ sider: ["", "om.html"], sager });
  assert.deepEqual(filer.map(([n]) => n), ["sitemap-sider.xml", "sitemap-sager-1.xml", "sitemap-sager-2.xml", "sitemap-sager-3.xml"]);
  assert.ok(filer.every(([, l]) => l.length <= MAKS));
  assert.equal(filer.slice(1).reduce((n, [, l]) => n + l.length, 0), sager.length);
});

test("mange sider deles også, og få sager får stadig et nummer", () => {
  const filer = delSitemap({ sider: ["a", "b", "c"], sager: ["x"] }, 2);
  assert.deepEqual(filer.map(([n]) => n), ["sitemap-sider-1.xml", "sitemap-sider-2.xml", "sitemap-sager-1.xml"]);
});

test("sitemap.xml er et indeks, og gamle delfiler slettes", async () => {
  const rod = await mkdtemp(join(tmpdir(), "sitemap-"));
  try {
    await writeFile(join(rod, "sitemap-sager-9.xml"), "gammel");
    await writeFile(join(rod, "andet.xml"), "bliver");
    await skrivSitemap(rod, "https://sagsvagt.dk/", { sider: ["", "erhverv.html"], sager: ["sag/a.html"] }, "2026-12-04");
    const indeks = await readFile(join(rod, "sitemap.xml"), "utf8");
    assert.match(indeks, /<sitemapindex /);
    assert.match(indeks, /<loc>https:\/\/sagsvagt\.dk\/sitemap-sider\.xml<\/loc><lastmod>2026-12-04<\/lastmod>/);
    assert.match(indeks, /sitemap-sager-1\.xml/);
    assert.match(await readFile(join(rod, "sitemap-sider.xml"), "utf8"), /<loc>https:\/\/sagsvagt\.dk\/erhverv\.html<\/loc>/);
    assert.deepEqual((await readdir(rod)).sort(), ["andet.xml", "sitemap-sager-1.xml", "sitemap-sider.xml", "sitemap.xml"]);
  } finally {
    await rm(rod, { recursive: true, force: true });
  }
});
