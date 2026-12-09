import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { lilleSti, skalerNed, bygSmaa, smaaAttr, BREDDER } from "../../avis/smaabilleder.mjs";

const ROD = join(import.meta.dirname, "..", "..");

test("de små udgaver har faste stier: emnetegningerne som WebP, kortene som JPEG", () => {
  assert.equal(lilleSti("assets/emner/aeldre-2.jpg", 240), "assets/smaa/emner/aeldre-2-240.webp");
  assert.equal(lilleSti("assets/plankort/123.jpg", 480), "assets/smaa/plankort/123-480.jpg");
  assert.equal(lilleSti("assets/stedkort/nat/101-amagerbro.jpg", 240), "assets/smaa/stedkort/nat/101-amagerbro-240.jpg");
});

test("hver emnetegning har sine små udgaver i repoet", () => {
  const tegninger = readdirSync(join(ROD, "assets", "emner")).filter((f) => f.endsWith(".jpg"));
  assert.ok(tegninger.length > 20);
  for (const f of tegninger) for (const w of BREDDER) assert.ok(existsSync(join(ROD, lilleSti(`assets/emner/${f}`, w))), `${f} mangler ${w} px`);
});

test("skalerNed tager gennemsnittet af de punkter, der dækkes", () => {
  // 4×2 billede: venstre halvdel sort, højre halvdel hvid → 2×1 giver en sort og en hvid prik
  const data = Buffer.from([0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
  const ud = skalerNed({ data, width: 4, height: 2 }, 2);
  assert.equal(ud.width, 2); assert.equal(ud.height, 1);
  assert.deepEqual([...ud.data], [0, 0, 0, 255, 255, 255, 255, 255]);
  // 3 → 2 punkter: det midterste deles ligeligt
  const tre = skalerNed({ data: Buffer.from([0, 0, 0, 255, 90, 90, 90, 255, 180, 180, 180, 255]), width: 3, height: 1 }, 2);
  assert.deepEqual([...tre.data], [30, 30, 30, 255, 150, 150, 150, 255]);
});

test("bygSmaa laver små JPEG'er af kortene, og miniaturen får srcset; uden lille udgave bruges det store billede", async () => {
  const rod = await mkdtemp(join(tmpdir(), "smaa-"));
  try {
    await mkdir(join(rod, "assets", "plankort"), { recursive: true });
    const w = 1200, h = 800, data = Buffer.alloc(w * h * 4, 128);
    await writeFile(join(rod, "assets", "plankort", "1.jpg"), jpeg.encode({ data, width: w, height: h }, 80).data);
    const klar = await bygSmaa(rod, ["assets/plankort/1.jpg", "assets/plankort/1.jpg", "assets/emner/findes-ikke.jpg"]);
    assert.deepEqual([...klar], ["assets/plankort/1.jpg"]);
    const lille = jpeg.decode(await readFile(join(rod, "assets/smaa/plankort/1-240.jpg")));
    assert.equal(lille.width, 240); assert.equal(lille.height, 160);
    assert.equal(jpeg.decode(await readFile(join(rod, "assets/smaa/plankort/1-480.jpg"))).width, 480);
    assert.equal(smaaAttr("assets/plankort/1.jpg", "../", klar),
      'src="../assets/smaa/plankort/1-240.jpg" srcset="../assets/smaa/plankort/1-240.jpg 240w, ../assets/smaa/plankort/1-480.jpg 480w" sizes="(min-width: 640px) 128px, 96px"');
    assert.equal(smaaAttr("assets/emner/findes-ikke.jpg", "../", klar), 'src="../assets/emner/findes-ikke.jpg"');
  } finally {
    await rm(rod, { recursive: true, force: true });
  }
});
