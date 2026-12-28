// Et tegnet kort til hver sag om et sted (avis/sagskort.mjs, Asger 28/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { figurTil, kunStation, maaHaveKort } from "../../avis/sagskort.mjs";
import { udsnit } from "../../avis/sagskort/udsnit.mjs";

const ROD = join(import.meta.dirname, "../.."), KOORD = JSON.parse(readFileSync(join(ROD, "avis/steder-koordinater.json"), "utf8"));
const s = (titel, id = "x") => ({ id, titel });

test("kortet kræver, at overskriften nævner netop det sted", () => {
  assert.ok(maaHaveKort(s("Penge til en træsti i Kirkemosen"), "Kirkemosen"));
  assert.ok(maaHaveKort(s("Badstuestrædes nordlige del bliver gågade"), "Badstuestræde"));
  assert.ok(!maaHaveKort(s("Bedre trafik ved Langebrogade og Lille Langebro"), "Langebro"), "Lille Langebro er en anden bro");
  assert.ok(!maaHaveKort(s("Nye byggeregler for Ørestad Syd"), "Ørestad"));
  assert.ok(!maaHaveKort(s("Penge til annoncer i aviser"), "Nordhavn"), "nævnt inde i sagen er ikke nok");
  assert.ok(maaHaveKort(s("Penge til en park", "y"), "Fælledparken", { y: "parken nævnes i sagen" }));
});
test("krisecentre og herberger får aldrig et kort, heller ikke som undtagelse", () => {
  assert.ok(!maaHaveKort(s("Kommunen overtager krisecenteret Garvergården", "y"), "Garvergården", { y: "x" }));
});
test("et kvarter, vi kun kender som sin station, får ingen nål", () => {
  assert.ok(kunStation(KOORD["101|Ørestad"]) && kunStation(KOORD["101|Nordhavn"])); assert.ok(!kunStation(KOORD["101|Frederikssundsvej"]));
});
test("figuren siger det samme som overskriften, ellers er der ingen", () => {
  assert.equal(figurTil("En hurtig busløsning på Frederikssundsvej"), "bus"); assert.equal(figurTil("Skybrudsprojekter i Lersøparken"), "gravko");
  assert.equal(figurTil("Buskene i parken skal klippes"), "ingen"); assert.equal(figurTil("Billigere parkering for ansatte"), "ingen");
});
test("samme sag giver samme udsnit, og en ny sag om stedet får et andet", () => {
  const k = KOORD["101|Frederikssundsvej"], a = udsnit(k, { id: "a", figur: "bus" }, "b"), b = udsnit(k, { id: "b", figur: "bus" }, "b", [a]);
  assert.deepEqual(udsnit(k, { id: "a", figur: "bus" }, "b"), a); assert.notDeepEqual([b.lon, b.lat, b.figur], [a.lon, a.lat, a.figur]);
});
test("de gemte kort findes, og ingen to er ens", () => {
  const { sager } = JSON.parse(readFileSync(join(ROD, "avis/sagskort.json"), "utf8")), set = new Map(), brugte = JSON.parse(readFileSync(join(ROD, "assets/sager.json"), "utf8")).sager.filter((x) => /sagskort/.test(x.b || ""));
  for (const x of brugte) {
    assert.ok(sager[x.id]?.udsnit, x.id); assert.ok(existsSync(join(ROD, x.b)) && existsSync(join(ROD, x.b.replace("-960", "-1600"))), x.b);
    const h = createHash("sha256").update(readFileSync(join(ROD, x.b))).digest("hex"); assert.ok(!set.has(h), `${x.id} og ${set.get(h)}`); set.set(h, x.id);
  }
});
