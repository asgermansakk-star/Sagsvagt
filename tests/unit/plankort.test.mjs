// Plankort, når Plandata er nede (10/12-2026): byggeriet ventede ~37 sek. pr. lag og kommune, og E2E-jobbet brugte
// sine 20 min på det. Nu springes Plandata over efter første netfejl, og sagerne beholder sidste kørsels kort.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bygPlankort, nulstilPlandata } from "../../avis/plankort.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const KOMMUNE = { Aarhus: { kode: 751 }, Odense: { kode: 461 }, Vejle: { kode: 630 } };
const sag = (id, kommune) => ({ id, kommune, dato: "2026-12-01", titel: `Forslag til lokalplan ${id} for Testvej` });

let rod, kald, ægteFetch;
beforeEach(async () => {
  nulstilPlandata();
  rod = await mkdtemp(join(tmpdir(), "plankort-"));
  await mkdir(join(rod, "avis"), { recursive: true });
  await symlink(join(ROD, "avis", "fonte"), join(rod, "avis", "fonte"));
  const mappe = join(rod, "assets", "plankort");
  await mkdir(mappe, { recursive: true });
  await writeFile(join(mappe, "111.jpg"), "jpg");
  await writeFile(join(mappe, "index.json"), JSON.stringify({
    planer: { 111: { plannavn: "Lokalplan 1 Testvej", status: "F", datoopdt: 1, doklink: "https://example.dk/", kommune: "Aarhus" } },
    sager: { a: "111", gammel: "111" },
  }));
  kald = 0;
  ægteFetch = globalThis.fetch;
  globalThis.fetch = async () => { kald++; throw new TypeError("fetch failed"); };
});
afterEach(async () => { globalThis.fetch = ægteFetch; nulstilPlandata(); await rm(rod, { recursive: true, force: true }); });

test("Plandata nede: ét lag prøves (3 forsøg), resten springes over, og sagen beholder sit gamle kort", async () => {
  const kort = await bygPlankort([sag("a", "Aarhus"), sag("b", "Odense"), sag("c", "Vejle")], { ROD: rod }, KOMMUNE);
  assert.equal(kald, 3, "kun det første lag i den første kommune prøves");
  assert.deepEqual([...kort.keys()], ["a"]);
  assert.equal(kort.get("a").fil, "assets/plankort/111.jpg");
  const indeks = JSON.parse(await readFile(join(rod, "assets", "plankort", "index.json"), "utf8"));
  assert.deepEqual(indeks.sager, { a: "111", gammel: "111" }, "koblingerne bevares, mens Plandata er nede");
});

test("Plandata svarer: koblingerne skrives forfra ud fra denne kørsel", async () => {
  globalThis.fetch = async () => { kald++; return new Response(JSON.stringify({ features: [] }), { status: 200 }); };
  const kort = await bygPlankort([sag("a", "Aarhus")], { ROD: rod }, KOMMUNE);
  assert.equal(kort.size, 0);
  const indeks = JSON.parse(await readFile(join(rod, "assets", "plankort", "index.json"), "utf8"));
  assert.deepEqual(indeks.sager, {});
});
