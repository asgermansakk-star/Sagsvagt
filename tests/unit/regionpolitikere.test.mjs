import { test } from "node:test";
import assert from "node:assert/strict";
import { efterFejl } from "../../avis/hent-politikere-regioner.mjs";

// 22/12-2026: regionsyddanmark.dk gav timeout, og den tomme liste slettede regionens politikersider
test("regionpolitikere: en fejl ved hentningen beholder den sidste gode liste", () => {
  const gammel = { navn: "Region Syddanmark", kilde: "https://x", medlemmer: [{ navn: "A" }, { navn: "B" }] };
  const ny = efterFejl(gammel, "Region Syddanmark", "https://x", "UND_ERR_CONNECT_TIMEOUT");
  assert.deepEqual(ny.medlemmer, gammel.medlemmer);
  assert.equal(ny.fejl, "UND_ERR_CONNECT_TIMEOUT");
  const tom = efterFejl(undefined, "Region Syddanmark", "https://x", "fejl");
  assert.deepEqual(tom, { navn: "Region Syddanmark", kilde: "https://x", medlemmer: [], fejl: "fejl" });
  assert.deepEqual(efterFejl({ medlemmer: [] }, "R", "k", "f").medlemmer, []);
});
