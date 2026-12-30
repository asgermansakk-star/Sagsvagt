// Sproget på sagssiden (Asger 27/12-2026: "Alle 2 stemt ned er grammatisk forkert")
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afstemninger, deltagere } from "../../avis/beriget.mjs";
import { aendringTal, holdNavn, naesteEfterMoedet } from "../../avis/sagsside.mjs";
import { stemmeMini } from "../../avis/stemmegrafik.mjs";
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

test("forslag om ændringer siger, hvad der skete med dem alle", () => {
  assert.deepEqual([[2, 0, 2], [1, 1, 2], [0, 2, 2], [0, 3, 3], [3, 0, 3], [7, 5, 12], [1, 1, 3], [1, 0, 3, 2]].map((x) => aendringTal(...x)),
    ["Begge blev vedtaget", "1 vedtaget, 1 stemt ned", "Begge blev stemt ned", "Alle 3 blev stemt ned", "Alle 3 blev vedtaget", "7 vedtaget, 5 stemt ned", "3 forslag", "1 vedtaget, 2 afvist"]);
});

test("Radikale Venstre står aldrig delt over to linjer, og kun teksten røres", () => {
  assert.equal(holdNavn('<p title="Radikale Venstre">SF, Radikale Venstre og Venstre</p>'), '<p title="Radikale Venstre">SF, <span class="rv">Radikale Venstre</span> og Venstre</p>');
  // Appen (Sidelaeser.udenSmaat) læser partiets navn som ren tekst i .p-navn; en <span> dér gav "Radikale Venstre5 medlemmer"
  const navn = '<span class="p-navn">Radikale Venstre<small>5 medlemmer</small></span>'; assert.equal(holdNavn(navn), navn);
});

// Læser de byggede sider: sagen om kolonihaver (12 ændringsforslag) og sagen om lussinger (et forslag, der lå uden for sagen)
const side = (f) => readFileSync(new URL(`../../sag/${f}.html`, import.meta.url), "utf8");
test("et delt parti står med navne i begge grupper, og forslagets egne ord er med", () => {
  const h = side("kk-2026-12-17-borgerrepraesentationen-56");
  assert.match(h, /Liberal Alliance<\/span> \(Joanne Bywater\)/); assert.match(h, /Liberal Alliance<\/span> \(Alexander Ryle og Lasse Mandal\)/);
  assert.match(h, /<strong>7 vedtaget, 5 stemt ned<\/strong>/); assert.match(h, /<blockquote>At lejekontrakten om nyttehaver er tidsubegrænset/);
});
test("står et parti både under for og imod uden navne, siger siden, at det er referatet, der skriver det", () => {
  const h = side("kk-2026-05-21-borgerrepraesentationen-52");
  assert.match(h, /Kommunens referat skriver Socialdemokratiet under både For og Imod uden at forklare hvorfor\./);
  assert.doesNotMatch(side("kk-2026-12-17-borgerrepraesentationen-71"), /uden at forklare hvorfor/); // dér står medlemmets navn
});
test("flere afstemninger i samme sag blandes ikke sammen til én", () => {
  const a = afstemninger("Lergravsvej: (13 for, 7 imod, ingen undlod)\nFor stemte: Anna Holm, Bo Lund\nImod stemte: Carl Bæk\nØresundsvej, trafik ( 7 for, 10 imod, 3 undlod)\nFor stemte: Carl Bæk\nImod stemte: Anna Holm\nUndlod: Bo Lund\nSkolen (15 for, ingen imod, 5 undlod)\nFor stemte: Bo Lund");
  assert.equal(a[1].om, "Øresundsvej, trafik (7 for, 10 imod, 3 undlod)");
  assert.equal(stemmeMini({ afstemninger: a }, (x) => x).replace(/<[^>]+>/g, ""), "3 afstemninger"); // listerne viser ikke kun den sidste afstemning
  assert.match(stemmeMini({ afstemninger: a.slice(0, 1) }, (x) => x), /Vedtaget 13–7/);
  assert.deepEqual(a.map((x) => [x.vandt, x.for.length, x.imod.length, x.undlod.length]), [["for", 2, 1, 0], ["imod", 1, 1, 1], ["for", 1, 0, 0]]);
});
test("et ændringsforslag, der lå uden for sagen, står som afvist og ikke som vedtaget", () => {
  const h = side("kk-2026-06-18-borgerrepraesentationen-31"), boks = h.match(/Ændring fra Det Konservative Folkeparti<svg.*?<strong>([^<]*)/)?.[1];
  assert.equal(boks, "Afvist"); assert.match(h, /stemte for at afvise forslaget/);
});
test("hver boks under Nøgletal har et udråbstegn med en forklaring", () => {
  const h = side("kk-2026-12-17-borgerrepraesentationen-56"), id = [...h.matchAll(/class="ss-hvad"[^>]*aria-controls="(h-\d+)"/g)].map((m) => m[1]);
  assert.equal(id.length, [...h.matchAll(/class="ss-kort ss-tal"/g)].length); assert.ok(id.length >= 5);
  for (const x of id) assert.match(h, new RegExp(`id="${x}"[^>]*hidden><p>[^<]{20,}</p>`));
});

test("lange ord i sagens overskrift deles med bindestreg på alle skærme", () => {
  const css = readFileSync(new URL("../../assets/avis.css", import.meta.url), "utf8");
  const regel = css.match(/^main > \.wrap > \.article > article > header > h1\.hl \{ grid-row[^}]*\}/m)?.[0] || "";
  assert.match(regel, /(?<!-)hyphens: auto/); // uden den blev det "medborgerskabspolitikk / en" ved 1280 px
});
