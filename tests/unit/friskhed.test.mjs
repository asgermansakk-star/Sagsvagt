// "Senest hentet 14. december" på de kommuner, robotten ikke har hentet fra i flere dage (avis/friskhed.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { sidstHentet, hentetLinje, dagsdato } from "../../avis/friskhed.mjs";
import { moedeListe } from "../../avis/moedeliste.mjs";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

test("datoen vises først, når der er gået mere end to dage siden sidste hentning", () => {
  assert.equal(sidstHentet("2026-12-14T21:44:36.950Z", "2026-12-22"), "2026-12-14");
  assert.equal(sidstHentet("2026-12-20T05:00:00Z", "2026-12-22"), "", "én tabt dag er ikke nok");
  assert.equal(sidstHentet("2026-12-22T05:00:00Z", "2026-12-22"), "");
  assert.equal(sidstHentet("", "2026-12-22"), "");
  assert.equal(sidstHentet(undefined, "2026-12-22"), "");
  assert.equal(dagsdato("2026-12-04"), "4. december");
});

test("linjen viser vej til kommunen og er væk, når der er hentet", () => {
  const l = hentetLinje({ hentet: "2026-12-14", hvem: "Aarhus Kommune", web: "https://aarhus.dk/", esc });
  assert.match(l, /Senest hentet 14\. december\./);
  assert.match(l, /href="https:\/\/aarhus\.dk\/"[^>]*>Se nyere dagsordener hos Aarhus Kommune</);
  assert.equal(hentetLinje({ hentet: "", hvem: "Aarhus Kommune", web: "", esc }), "");
});

test("mødelisten siger ikke, at kommunen ikke har offentliggjort noget, når vi bare ikke har hentet det", () => {
  const o = { kommende: [], idag: "2026-12-22", esc, href: () => "", billede: () => "", tag: () => "", navn: (m) => m.udvalg, mere: () => "",
    seneste: [{ dato: "2026-12-16", udvalg: "Byrådet", url: "https://x.dk", antal: 3, referat: false, sager: [] }] };
  const uden = moedeListe({ ...o, hentet: hentetLinje({ hentet: "2026-12-14", hvem: "Aarhus Kommune", web: "https://aarhus.dk/", esc }) });
  assert.match(uden, /Senest hentet 14\. december/);
  assert.match(uden, /Vi har ikke fået referatet endnu/);
  assert.doesNotMatch(uden, /ikke offentliggjort|ingen offentliggjorte/);
  assert.match(moedeListe(o), /ingen offentliggjorte dagsordener til kommende møder/, "er kilden frisk, ved vi det");
});
