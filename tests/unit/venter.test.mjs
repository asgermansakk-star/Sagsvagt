// Repoet er offentligt: aktievurderinger og hvert selskabs skat må først ligge her, når juristen har set dem (avis/venter/ er lokal)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const laes = (f) => JSON.parse(readFileSync(new URL(`../../avis/${f}.json`, import.meta.url), "utf8"));
test("repoets udgaver af filerne, der venter på juristen, er tomme", () => {
  assert.deepEqual(laes("aktie-tekster").tekster, {}); assert.deepEqual(laes("bjarvik-udvalg").analyser, []); assert.deepEqual(laes("skat").selskaber, {});
  for (const s of laes("bjarvik-sektorer").sektorer) assert.deepEqual([s.snit, s.aktier], [0, []], s.slug);
});
