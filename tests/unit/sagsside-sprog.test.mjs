// Sproget på sagssiden (Asger 27/12-2026: "Alle 2 stemt ned er grammatisk forkert")
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deltagere } from "../../avis/beriget.mjs";
import { naesteEfterMoedet, stemtNed } from "../../avis/sagsside.mjs";
import { udenModsigelse } from "../../avis/resume.mjs";

test("et komma før og giver ikke partiet navnet 'og V'", () => {
  assert.deepEqual(deltagere("F, C, og V").map((x) => x.b), ["F", "C", "V"]);
});

test("næste skridt fra før mødet passer med byrådets svar", () => {
  const ja = { byraad: true, udfald: "Vedtaget" }, nej = { byraad: true, udfald: "Stemt ned" };
  const t = "Hvis Borgerrepræsentationen godkender indstillingen, vil der gælde de samme regler.";
  assert.equal(naesteEfterMoedet(t, ja), "Nu hvor Borgerrepræsentationen har godkendt indstillingen, vil der gælde de samme regler.");
  assert.equal(naesteEfterMoedet("Når Borgerrepræsentationen har vedtaget lokalplanen, bekendtgør kommunen den.", ja), "Nu hvor Borgerrepræsentationen har vedtaget lokalplanen, bekendtgør kommunen den.");
  assert.equal(naesteEfterMoedet(t, nej), "");
  assert.equal(naesteEfterMoedet("Hvis Socialudvalget godkender indstillingen, går den videre.", ja), "");
  assert.equal(naesteEfterMoedet(t, { byraad: false, udfald: "Udvalget sagde ja" }), t);
  assert.equal(naesteEfterMoedet("Svaret sendes efter mødet.", nej), "Svaret sendes efter mødet.");
});

test("status siger ikke både, hvad der blev besluttet, og at det ikke fremgår", () => {
  assert.equal(udenModsigelse("Udvalget anbefalede planen. Referatet viser ikke, hvad der blev besluttet."), "Udvalget anbefalede planen.");
  assert.equal(udenModsigelse("Referatet viser ikke, hvad der blev besluttet."), "Referatet viser ikke, hvad der blev besluttet.");
  const om = "Udvalget godkendte første del. Referatet viser ikke, hvad der blev besluttet om pengene.";
  assert.equal(udenModsigelse(om), om);
});

test("forslag om ændringer: ingen, begge, alle 3 og 1 af 2", () => {
  assert.deepEqual([[0, 2], [1, 2], [2, 2], [3, 3]].map(([n, alle]) => stemtNed(n, alle)), ["Ingen blev stemt ned", "1 af 2 blev stemt ned", "Begge blev stemt ned", "Alle 3 blev stemt ned"]);
});

test("lange ord i sagens overskrift deles med bindestreg på alle skærme", () => {
  const css = readFileSync(new URL("../../assets/avis.css", import.meta.url), "utf8");
  const regel = css.match(/^main > \.wrap > \.article > article > header > h1\.hl \{ grid-row[^}]*\}/m)?.[0] || "";
  assert.match(regel, /(?<!-)hyphens: auto/); // uden den blev det "medborgerskabspolitikk / en" ved 1280 px
});
