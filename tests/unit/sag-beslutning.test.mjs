// Hvilket afsnit der er mødets beslutning (berig() i avis/byg.mjs). Eksemplerne er rigtige sager fra data/ (9/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig } = await import("../../avis/byg.mjs");

const sag = (mere) => ({ id: "x-1", nr: 1, type: "referat", dato: "2026-10-01", udvalg: "Økonomiudvalget", titel: "Budget 2027-2030", afsnit: [], bilag: [], ...mere });

test("'Beslutning' går forud for 'Beslutningskompetence', også når kompetencen står først (Halsnæs)", () => {
  const s = berig(sag({ kommune: "Halsnæs", titel: "Budget 2027-2030 - 2. behandling af budgettet", afsnit: [
    { titel: "Indstilling", tekst: "Direktionen indstiller, at Økonomi- og Erhvervsudvalget anbefaler 2.\nbehandlingsbudgettet overfor byrådet." },
    { titel: "Beslutningskompetence", tekst: "Byrådet" },
    { titel: "Beslutning", tekst: "Direktionens indstilling anbefales" },
  ] }));
  assert.equal(s.beslutning, "Direktionens indstilling anbefales");
  assert.equal(s.status, "besluttet");
});

test("Lyngby-Taarbæk: kompetencen ('Økonomiudvalget anbefaler. Kommunalbestyrelsen beslutter.') er ikke beslutningen", () => {
  const s = berig(sag({ kommune: "Lyngby-Taarbæk", afsnit: [
    { titel: "Beslutningskompetence", tekst: "Økonomiudvalget anbefaler.\nKommunalbestyrelsen beslutter." },
    { titel: "Beslutning", tekst: "Ad 1-5) Anbefalet." },
  ] }));
  assert.equal(s.beslutning, "Ad 1-5) Anbefalet.");
});

test("København: 'Tidligere beslutninger' før 'Beslutning' giver mødets egen beslutning", () => {
  const s = berig(sag({ kommune: "København", udvalg: "Indre By Lokaludvalg", titel: "Ændring i lokaludvalgets forretningsorden (2. behandling)", afsnit: [
    { titel: "Tidligere beslutninger", tekst: "Ved førstebehandlingen i mødet den 16. april 2026 godkendte lokaludvalget den hidtil gældende forretningsorden." },
    { titel: "Indstilling", tekst: "om,\n\n• at Indre By Lokaludvalg godkender forretningsordenen, som ses i bilaget." },
    { titel: "Beslutning", tekst: "Lokaludvalget godkendte forretningsordenen, som ses i bilaget." },
  ] }));
  assert.equal(s.beslutning, "Lokaludvalget godkendte forretningsordenen, som ses i bilaget.");
});

test("kun 'Tidligere beslutninger' er ikke en beslutning: sagen står som behandlet, ikke besluttet", () => {
  const s = berig(sag({ kommune: "København", udvalg: "Københavns musikudvalg", afsnit: [
    { titel: "Tidligere beslutninger", tekst: "Musikudvalget bevilgede i 2024 en underskudsgaranti på 15.000 kr." },
  ] }));
  assert.equal(s.beslutning, "");
  assert.equal(s.status, "behandlet");
});

test("'BESLUTNINGER' (Aarhus) og 'Indstilling og beslutning' tæller stadig som beslutningen", () => {
  assert.equal(berig(sag({ kommune: "Aarhus", afsnit: [{ titel: "BESLUTNINGER", tekst: "Godkendt." }] })).beslutning, "Godkendt.");
  assert.equal(berig(sag({ kommune: "Furesø", afsnit: [{ titel: "Indstilling og beslutning", tekst: "Godkendt." }] })).beslutning, "Godkendt.");
});

// Rester efter beslutningen (målt til skoleplanen 15/12-2026, rigtige tekster fra data/)
const besl = (kommune, tekst, mere = {}) => berig(sag({ kommune, afsnit: [{ titel: "Beslutning", tekst }], ...mere }));

test("sagens næste afsnit, der er klistret på beslutningen, skæres fra (Middelfart, Silkeborg, Ringsted)", () => {
  assert.equal(besl("Middelfart", "Godkendt.\nLinda Johnsen deltog ikke i sagens behandling (afbud).\nAfbud: Linda Johnsen\n\nPræsentation\nDenne sagsfremstilling giver en status på kommunens kapitalforvaltning.\n\nForvaltningen indstiller\nAt orienteringen bliver taget til efterretning.").statusTekst, "Godkendt.");
  assert.equal(besl("Silkeborg", "Dagsorden godkendt.\nAfbud: Martin Husted, Carsten Baun\n\nBeskrivelse af sagen\nDagsordenen skal godkendes.").beslutning, "Dagsorden godkendt.\nAfbud: Martin Husted, Carsten Baun");
  const r = besl("Ringsted", "Godkendt.\nStedfortræder Jess Friis\n\nAfbud: Aladdin Yildirim (Stedfortræder: Jess Friis)\n\nIndhold\n\nom høring\nOrientering\n\nBY=Byråd, ØK=Økonomiudvalg");
  assert.doesNotMatch(r.beslutning, /om høring|BY=Byråd/);
  assert.equal(r.statusTekst, "Godkendt.");
});

test("kun en overskrift ('Fremstilling', Roskilde) er ingen beslutning: sagen står som behandlet", () => {
  const s = besl("Roskilde", "Fremstilling");
  assert.equal(s.beslutning, "");
  assert.equal(s.status, "behandlet");
  assert.equal(besl("Roskilde", "Drøftet.\n\nFremstilling").beslutning, "Drøftet.");
});

test("Dragør: kun mødets egen beslutning, når alle udvalgenes står i ét afsnit", () => {
  const tekst = ": BY-, MILJØ- OG KLIMAUDVALGET DEN 05-11-2026\nAnbefales over for ØU/KB.\nJerrik Walløe (C) var indkaldt som stedfortræder for Ole Hansen (A).\n\n: ØKONOMIUDVALGET DEN 19-11-2026\nAnbefales over for KB.\nTrine Søe (C) var ikke til stede.\n\nSagsfremstilling:\nEfter at den lokale vandindvinding i Dragør er lukket …";
  const s = besl("Dragør", tekst, { dato: "2026-11-19" });
  assert.equal(s.beslutning, "Anbefales over for KB.\nTrine Søe (C) var ikke til stede.");
  assert.equal(s.statusTekst, "Anbefales over for KB.");
  assert.match(besl("Dragør", tekst, { dato: "2026-11-05" }).beslutning, /^Anbefales over for ØU\/KB\./);
});

test("noter om stedfortrædere og fravær står ikke i kortformen, heller ikke over to linjer (Helsingør, Faxe, Hillerød)", () => {
  assert.equal(besl("Helsingør", "Steen Boldsen (C) var mødt som stedfortræder for Janus Kyhl (C). Harun Avdal (A) var\nmødt som stedfortræder for Menderes Acikel (A).\n-------------------------------Æ stillede ændringsforslag om, at aldersgrænsen skal være 18 år.\nFor stemte: Æ (1) og O (1).\nForslaget blev forkastet.\n-----------------------------Økonomi- og Erhvervsudvalgets indstilling godkendt.\nFraværende:\nMenderes Acikel\nJanus Kyhl").statusTekst, "Økonomi- og Erhvervsudvalgets indstilling godkendt.");
  assert.equal(besl("Faxe", "Godkendt.\nFraværende:\nPeter Munch (V).\nSom stedfortræder deltog Ole Vive (V).").statusTekst, "Godkendt.");
  assert.equal(besl("Hillerød", "Folkeoplysningsudvalget godkendte indstillingen.\nStedfortræder: Morten Meldgaard (C)\nSusanne Sandholt, Michael Albrechtsen, Henriette Døssing (C) og Lotte Reffs.").statusTekst, "Folkeoplysningsudvalget godkendte indstillingen.");
});

test("fravær uden kolon, to navne på samme linje og sidehoveder er heller ikke beslutningen (Skive, Varde, Roskilde, 23/12-2026)", () => {
  assert.equal(besl("Skive", "Fraværende\nKim Jepsen i stedet deltog Lissa Højmose.\nIndstillingen fra Udviklingsudvalget anbefales.").statusTekst, "Indstillingen fra Udviklingsudvalget anbefales.");
  assert.equal(besl("Varde", "Drøftet.\nFraværende\nMikkel Schmidt").statusTekst, "Drøftet.");
  assert.equal(besl("Roskilde", "Kim Raben (F) var fraværende. Mette Truesen (F) mødte som stedfortræder.").statusTekst, "");
  assert.equal(besl("Ringsted", "Taget til efterretning (Stedfortræder: Oliver Larsen).").statusTekst.replace(/\.$/, ""), "Taget til efterretning");
  assert.equal(besl("Odsherred", "Ad 1: Udsat grundet afbud fra oplægsholder.").statusTekst, "Ad 1: Udsat grundet afbud fra oplægsholder.");
});

test("en afgørelse forsvinder aldrig, selvom den nævner stedfortrædere eller inhabilitet (Hillerød, Viborg, Ringsted)", () => {
  assert.equal(besl("Hillerød", "Kommunalbestyrelsen godkendte stedfortræderne.\nStedfortrædere: Stefan S. Madsen (C), Morten Bille (V)").statusTekst, "Kommunalbestyrelsen godkendte stedfortræderne.");
  assert.match(besl("Viborg", "Sagen blev ved mødets start taget af dagsordenen, da Økonomi- og Erhvervsudvalget\ngrundet fravær og inhabilitet ikke var beslutningsdygtigt i sagen.\nFraværende:\nMads Panny\nLone Langballe").statusTekst, /^Sagen blev ved mødets start taget af dagsordenen/);
  assert.match(besl("Ringsted", "Dagsorden og tillægsdagsorden godkendes med bemærkning om, at punkt 16 udsættes,\nidet der er bestilt en ekstern undersøgelse af forholdene omkring inhabilitet.\nEj til stede: Benjamin Pedersen").statusTekst, /^Dagsorden og tillægsdagsorden godkendes/);
  assert.match(besl("Vordingborg", "Fraværende: Ingen\nEt flertal i udvalget bestående af Kristina Themsen (V), Gitte Corell (F) og Camila\nWestengen Bro (I) tiltræder indstillingen.").statusTekst, /^Et flertal i udvalget/);
});
