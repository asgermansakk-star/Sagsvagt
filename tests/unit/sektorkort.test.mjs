// Sektorkortene (avis/sektorkort.mjs, Asger 21/12-2026: "stigning for sektoren inden for en måned istedet"). Der er endnu
// ingen lovlig kurskilde, så tallene her er TESTTAL; uden avis/sektor-maaned.json viser kortet Bjarviks snit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sektorKort, procent, note, tal, kortStil } from "../../avis/sektorkort.mjs";
import { FORSIDE_FIL, UDEN_AKTIER } from "../kontakt.mjs";

const SF = JSON.parse(readFileSync(new URL("../../avis/sektor-farver.json", import.meta.url)));
const SEK = JSON.parse(readFileSync(new URL("../../avis/bjarvik-sektorer.json", import.meta.url))).sektorer;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TESTTAL = { kilde: "TESTTAL <ikke rigtige kurser>", fra: "2026-11-21", til: "2026-12-21", sektorer: { [SEK[0].slug]: 0.042, [SEK[1].slug]: -0.013, [SEK[2].slug]: 0.0004 } };
const kort = (x, maaned) => sektorKort({ x, farver: SF, maaned, tv: { [x.slug]: ["OMXCOP:TEST", "Testindeks"] }, sti: "sektor/", rod: "", esc });

test("procent: fortegn foran, komma og én decimal; minus er et rigtigt minustegn", () => {
  assert.equal(procent(0.042), "+4,2 %");
  assert.equal(procent(-0.013), "−1,3 %");
  assert.equal(procent(0.0004), "0,0 %");
  assert.equal(procent(0.1), "+10,0 %");
});

test("med månedens tal: perioden står over tallet, retningen står som tegn og pil, og skærmlæsere får en sætning", () => {
  const op = kort(SEK[0], TESTTAL), ned = kort(SEK[1], TESTTAL), nul = kort(SEK[2], TESTTAL);
  assert.match(op, /<small class="ak-maerke">21\. nov\.–21\. dec\.<\/small>/);
  assert.match(op, /data-retning="op"><b aria-hidden="true"><svg class="ak-pil"[^]*?<\/svg>\+4,2 %<\/b>/);
  assert.match(op, /<span class="skjult">Sektoren steg 4,2 % fra 21\. nov\. til 21\. dec\.<\/span>/);
  assert.match(ned, /data-retning="ned"><b aria-hidden="true"><svg class="ak-pil"[^]*?<\/svg>−1,3 %<\/b>/);
  assert.match(ned, /Sektoren faldt 1,3 %/);
  assert.doesNotMatch(nul, /data-retning|ak-pil/);
  assert.match(nul, /Sektoren stod stille 0,0 %/);
  assert.doesNotMatch(op, /Bjarviks snit/);
});

test("uden månedens tal (ingen lovlig kilde endnu) viser kortet Bjarviks snit som før", () => {
  for (const m of [null, { ...TESTTAL, sektorer: {} }]) {
    const h = tal(SEK[3], m);
    assert.match(h, new RegExp(`Bjarviks snit · ${SEK[3].antal} aktier`));
    assert.match(h, new RegExp(`<span class="ak-tal snit"><b>${SEK[3].snit}</b>`));
  }
  assert.equal(note(null, esc), "");
});

test("noten nævner kun kilden (escaped), uden forklaring og råd", () => {
  const n = note(TESTTAL, esc);
  assert.equal(n, "Kilde: TESTTAL &lt;ikke rigtige kurser&gt;. ");
  assert.doesNotMatch(n, /køb|sælg|anbefal/i);
  assert.match(note({ ...TESTTAL, kilde_url: "https://eksempel.dk/a?b=1&c=2" }, esc), /href="https:\/\/eksempel\.dk\/a\?b=1&amp;c=2"/);
});

test("kortet: sektorens farve, ringens farve og fladens farve står på kortet, sammen med foto, navn og knap", () => {
  const h = kort(SEK[0], null);
  assert.match(h, new RegExp(`<li class="ak" style="--ak-f:#[0-9A-F]{6};--ak-ring:#[0-9A-F]{6};--ak-scene:#[0-9A-F]{6};--v:${SEK[0].snit}">`));
  assert.doesNotMatch(h, /--akf/);
  assert.match(h, /<img class="ak-foto" src="assets\/sektorer\/[a-z-]+-480\.webp"/);
  assert.match(h, new RegExp(`<b class="ak-titel">${esc(SEK[0].navn)}</b>`));
  assert.match(h, /<span class="ak-knap">Se aktierne<\/span>/);
  assert.doesNotMatch(h, /ak-ramme|ak-teaser/);
  // Med månedens tal er der ingen ring: tallet er en procent, ikke point ud af 100
  assert.doesNotMatch(kort(SEK[0], TESTTAL), /--v:/);
  assert.match(kort(SEK[3], TESTTAL), new RegExp(`--v:${SEK[3].snit}"`), "sektorer uden månedstal beholder ringen");
  assert.throws(() => kortStil({}, SF), /mangler forloeb/);
});

// Asger 22/12-2026: "Gratis fra trading view for nu". TradingViews widget viser månedens graf, men tallet i den er dagens
// ændring. Derfor står "I dag" over tallet og "En måned" under grafen, og månedens procent står ikke som tal.
test("med TradingView: grafen er en måned, tallet er mærket I dag, og månedens procent står ikke som tal", () => {
  const h = kort(SEK[3], null);
  assert.match(h, /<small class="ak-dag">I dag<\/small><span class="ak-tv" data-sym="OMXCOP:TEST" data-tema="dark" data-h="144" aria-hidden="true"><\/span><small class="ak-idx"><b>En måned<\/b> · Testindeks<\/small>/);
  assert.doesNotMatch(h, /\d\s?%/, "kortet må ikke vise en procent, vi selv har skrevet");
  assert.doesNotMatch(h, /ak-tal maaned/);
  // Uden symbol til sektoren: ingen graf og ingen mærker
  const uden = sektorKort({ x: SEK[3], farver: SF, maaned: null, tv: {}, sti: "sektor/", rod: "", esc });
  assert.doesNotMatch(uden, /ak-dag|ak-tv|ak-idx/);
});

test("siden henter månedens graf (dateRange 1M) og bruger ikke avis/sektor-maaned.json endnu", UDEN_AKTIER, () => {
  const forside = readFileSync(new URL(`../../${FORSIDE_FIL}`, import.meta.url), "utf8");
  const css = readFileSync(new URL("../../assets/samlet.css", import.meta.url), "utf8");
  assert.match(forside, /"mini-symbol-overview",\{symbol:d\.sym,[^}]*dateRange:"1M"/);
  assert.equal(new Set(forside.match(/<small class="ak-dag">I dag<\/small>/g)).size, 1);
  assert.equal(forside.match(/<small class="ak-dag">/g).length, forside.match(/class="ak-tv"/g).length, "hvert kort med graf har mærket I dag");
  assert.doesNotMatch(forside, /ak-tal maaned/, "månedens procent må ikke stå som tal");
  // Mærkerne og grafen er skjult, til læseren har sagt ja til TradingView
  assert.match(css, /\.ak-tv,\.ak-idx,\.ak-dag,\.s-dag,[^{]*\{display:none\}/);
  assert.match(css, /\.tv \.ak-dag\{display:block/);
  const sektor = readFileSync(new URL("../../sektor/byggeri.html", import.meta.url), "utf8");
  assert.match(sektor, /<small class="s-dag">I dag<\/small><div class="s-tv-graf"/);
  assert.match(sektor, /<b class="s-maaned">En måned<\/b>/);
});
