// Luftfotos må ikke holde bygningen fast, når tjenesten afviser nøglen eller ikke svarer (27/12-2026: en halv time og mere)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bygLuftfotos } from "../../avis/grafik.mjs";
test("efter tre fejl i træk prøves resten ikke i denne kørsel", async () => {
  const MAPPE = mkdtempSync(join(tmpdir(), "luft-")), fetch0 = globalThis.fetch, vent0 = globalThis.setTimeout, planer = new Set(); let kald = 0;
  mkdirSync(join(MAPPE, "avis")); cpSync(new URL("../../avis/fonte/", import.meta.url), join(MAPPE, "avis", "fonte"), { recursive: true });
  process.env.DATAFORSYNINGEN_TOKEN = "prøve"; globalThis.fetch = async (u) => { kald++; planer.add(String(u).match(/planid(?:=|%3D)(\d+)/)?.[1]); return { ok: false, status: 403 }; }; globalThis.setTimeout = (f, ms, ...a) => vent0(f, ms >= 2000 ? 0 : ms, ...a);
  try { const ud = await bygLuftfotos(new Map(Array.from({ length: 9 }, (_, i) => [`s${i}`, { fil: `assets/plankort/x-${100 + i}.jpg`, status: "V", plannavn: `Plan ${i}` }])), { ROD: MAPPE }); assert.equal(ud.size, 0); assert.equal(planer.size, 3); assert.equal(kald, 9); }
  finally { globalThis.fetch = fetch0; globalThis.setTimeout = vent0; delete process.env.DATAFORSYNINGEN_TOKEN; rmSync(MAPPE, { recursive: true, force: true }); }
});
