// Min avis sender en, der lige har logget ind, tilbage til siden i ?til= (min/index.html). Kun stier på vores egen side må
// bruges, ellers kan et ægte Sagsvagt-link sende læseren videre til en falsk side (sikkerhedsgennemgangen 9/12-2026, M1).
// Funktionen hentes fra selve siden; Node's URL tolker adresser efter samme standard som browseren.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const html = readFileSync(join(import.meta.dirname, "..", "..", "min", "index.html"), "utf8");
const kilde = html.match(/const egenSti = (\(til, origin\) => \{.*\});\n/)?.[1];
const egenSti = new Function(`return ${kilde};`)();
const ORIGIN = "https://sagsvagt.dk";
// Som siden: værdien fra adresselinjen (URLSearchParams afkoder %-tegn)
const fra = (sp) => egenSti(new URLSearchParams(sp).get("til") || "", ORIGIN);

test("siden bruger egenSti til ?til=", () => {
  assert.ok(kilde, "funktionen findes i min/index.html");
  assert.match(html, /const til = egenSti\(new URLSearchParams\(location\.search\)\.get\("til"\) \|\| "", location\.origin\);\n\s+if \(server && til\) \{ location\.replace\(til\); return; \}/);
});

test("stier på vores egen side virker som før", () => {
  assert.equal(fra("til=%2Findex.html"), "/index.html");
  assert.equal(fra("til=%2Fkommune%2Faarhus.html"), "/kommune/aarhus.html");
  assert.equal(fra("til=%2Fsag%2Fx.html%3Fa%3D1%23beslutning"), "/sag/x.html?a=1#beslutning");
  assert.equal(fra("til=%2F%252F%252Fond.example"), "/%2F%2Fond.example", "kodede skråstreger er stadig en sti hos os");
});

test("adresser, der fører væk fra siden, afvises", () => {
  for (const sp of [
    "til=%2F%09%2Fevil.example",          // tabulator mellem skråstregerne
    "til=%2F%0A%2Fevil.example",          // linjeskift
    "til=%2F%0D%2Fevil.example",          // vognretur
    "til=%2F%09%5Cevil.example",          // tabulator og omvendt skråstreg
    "til=%2F%2Fevil.example",             // //evil.example
    "til=%2F%5Cevil.example",             // /\evil.example
    "til=%5C%5Cevil.example",             // \\evil.example
    "til=%09%2F%2Fevil.example",          // tabulator foran
    "til=%20%2F%2Fevil.example",          // mellemrum foran
    "til=%2F.%2F%2Fevil.example",         // /.//evil.example bliver til stien //evil.example
    "til=%2F..%2F%2Fevil.example",        // /..//evil.example
    "til=https%3A%2F%2Fevil.example%2F",  // fuld adresse
    "til=%2F%2F%2Fevil.example",          // ///evil.example
    "til=javascript%3Aalert(1)",
    "til=",
    "",
  ]) assert.equal(fra(sp), null, sp);
});

test("resultatet er altid en sti, der ikke starter med to skråstreger", () => {
  for (const t of ["/a", "/\t/x", "/./\\x", "/%09/x", "/a/../..//x", "/\n\\x"]) {
    const r = egenSti(t, ORIGIN);
    if (r !== null) { assert.match(r, /^\/(?![\/\\])/, t); assert.equal(new URL(r, ORIGIN).origin, ORIGIN, t); }
  }
});
