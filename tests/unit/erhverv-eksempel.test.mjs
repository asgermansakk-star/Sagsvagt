// Eksemplet på Erhverv (avis/signaler.mjs --eksempel) og filteret, der holder en anden sags projektkort ude (kortPasser i
// avis/erhverv-fakta.mjs), også i kundernes overblik. Ingen AI-kald. Hele kørslen testes i tests/integration/erhverv-eksempel.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EKSEMPLER, vaelgEksempel } from "../../avis/signaler.mjs";
import { kortPasser } from "../../avis/erhverv-fakta.mjs";

const [TREKANT, KBH] = EKSEMPLER;

test("uden navne: Trekantområdet, når alle fem kommuner er åbne, ellers København", () => {
  assert.equal(vaelgEksempel(["koebenhavn", "aarhus", ...TREKANT.kommuner]), TREKANT);
  assert.equal(vaelgEksempel(["koebenhavn"]), KBH);
  assert.equal(vaelgEksempel(["koebenhavn", "vejle", "kolding"]), KBH, "tre af Trekantområdets kommuner er stadig lukkede");
  // Er ingen af dem åbne, vælges Trekantområdet, og --eksempel fejler med navnene på de lukkede kommuner som før
  assert.equal(vaelgEksempel(["aarhus"]), TREKANT);
});

test("med navne: det natkort, kommunerne ligger på", () => {
  assert.equal(vaelgEksempel(["koebenhavn", ...TREKANT.kommuner], ["vejle", "kolding"]), TREKANT);
  assert.equal(vaelgEksempel(["koebenhavn", ...TREKANT.kommuner], ["koebenhavn"]), KBH);
  assert.equal(vaelgEksempel(["koebenhavn", "horsens"], ["horsens"]), TREKANT);
});

// Titlerne er fra Borgerrepræsentationens møde 17/12-2026: i dagsordenen var Marmormolen nr. 17, i referatet er nr. 17 letbanen.
// Teksterne og beløbene er opdigtede
const sag = (titel, ...afsnit) => ({ titel, afsnit: afsnit.map((tekst) => ({ titel: "Indstilling", tekst })) });
const LETBANE = sag("Undersøgelse af BRT/letbane på Frederikssundsvej", "Forvaltningen indstiller, at der arbejdes videre med en BRT-løsning på Frederikssundsvej. Undersøgelsen koster 4,5 mio. kr.");
const MARMOR = sag("Endelig vedtagelse af lokalplan Marmormolen Øst og Langelinie Nord med kommuneplantillæg, Østerbro",
  "Lokalplanen muliggør et kontordomicil på Marmormolen og boligbyggeri på Langelinie. Udbygningsaftalen er på 119,9 mio. kr. (2027 p/l).");
const VEJE = sag("Genopretning af vejstrækninger", "Til genopretning frigives 119,9 mio. kr. fra Genopretningsrammen 2029.");
const MOEDET = [LETBANE, MARMOR, VEJE];
const KORT = { hvad: "Endelig vedtagelse af lokalplan Marmormolen Øst og Langelinie Nord, der muliggør kontordomicil og boligbyggeri", beloeb_kr: 119900000, beloeb_tekst: "119,9 mio. kr." };

test("et kort bruges kun på den sag, det er skrevet til", () => {
  assert.ok(kortPasser(KORT, MARMOR, MOEDET));
  assert.ok(!kortPasser(KORT, LETBANE, MOEDET), "punktet har fået et nyt nummer");
  assert.ok(!kortPasser({ ...KORT, beloeb_kr: null }, LETBANE), "også uden et beløb, og når den rigtige sag ikke er på mødet længere");
  assert.ok(!kortPasser(KORT, VEJE, MOEDET), "samme beløb er ikke nok");
  assert.ok(!kortPasser(KORT, undefined), "en sag, vi ikke har teksten til");
});

test("ligner to sager på mødet hinanden, får kun den, kortet passer bedst på, det", () => {
  const plan = sag("Lokalplan for boligområde ved Metalvej i Hårlev", "Forslag til lokalplan for et nyt boligområde ved Metalvej i Hårlev sendes i offentlig høring sammen med tillæg til spildevandsplanen.");
  const vand = sag("Spildevandsplantillæg 4, boligområde ved Metalvej", "Forslag til tillæg til Spildevandsplan 2021-2030 for et nyt boligområde ved Metalvej i Hårlev sendes i offentlig høring.");
  const kort = { hvad: "Forslag til tillæg til Spildevandsplan 2021-2030 for et nyt boligområde ved Metalvej i Hårlev sendes i offentlig høring" };
  assert.ok(kortPasser(kort, vand, [plan, vand]));
  assert.ok(!kortPasser(kort, plan, [plan, vand]));
  assert.ok(kortPasser(kort, plan), "ordene alene er ikke nok til at se forskel");
});

test("beløbet skal stå i sagens tekst, som kommunen skriver det", () => {
  const med = (tekst) => sag("Renovering af Langebro", tekst), staar = (kr, tekst) => kortPasser({ beloeb_kr: kr }, med(tekst));
  assert.ok(staar(3629000, "et lån på 3.629.000 kr."));
  assert.ok(staar(3629000, "et lån på 3.629.000,00 kr."));
  assert.ok(staar(1500000000, "en ramme på 1,5 mia. kr."));
  assert.ok(staar(8395000, "en bevilling på 8.395 t.kr."));
  for (const kr of [400e6, 417e6]) assert.ok(staar(kr, "Nødvendig renovering: 400–417 mio. kr."), String(kr));
  assert.ok(staar(14e6, "vurderes til mellem 14 og 20 mio. kr."));
  // 3.500 m2 er ikke 3,5 mio. kr. (masterplanen for Nordsøkvarterene), og et beløb, AI'en har lagt sammen, kan ikke tjekkes
  assert.ok(!staar(3500000, "Der er behov for 3.500 m2 til en driftsplads"));
  assert.ok(!staar(5000000, "I 2027 3 mio. kr. og i 2028 2 mio. kr. til formålet"));
  assert.ok(!staar(19900000, "119,9 mio. kr. i alt"));
  // Kort uden beløb og uden "hvad" viser intet og må gerne blive
  assert.ok(kortPasser({ kilde: "regex", beloeb_kr: null, beloeb_tekst: null }, LETBANE, MOEDET));
});
