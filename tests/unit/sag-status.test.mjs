// Statuslinjen i "Kort fortalt" på sagssiden (berig() og kortFortalt() i avis/byg.mjs): udfaldet, ikke de første 520 tegn
// og ikke rester fra kommunens PDF eller hjemmeside. Teksterne er fra data/lolland.json og data/aalborg.json (9/12-2026).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.BYG_SOM_MODUL = "1";
process.env.IDAG = "2026-12-09";
const { berig, kortFortalt } = await import("../../avis/byg.mjs");

const TABEL = "\n\nBehandlingsplan\n\nBehandlingsplan\nBy\n\nØke\n\nBskf\n\nKtm\n\nSa\n\nSæ\n\nstk. 4\n\nIndstilling om høring\nOrientering\nDrøftelse\n\nx\nx\n\n"
  + "By=Byrådet - Øke=Økonomi- og erhvervsudvalget - Bskf=Børne-, skole-, kultur- og\nFritidsudvalget - Ktm=Klima-, teknik- og miljøudvalget - Sa=Social- og arbejdsmarkedsudvalget\n"
  + "- Sæ=Sundheds- og ældreudvalget - § 17, stk. 4=Borgerinddragelsesudvalget";
const sag = (kommune, beslutning, mere = {}) => ({ id: "x-1", nr: 7, type: "referat", dato: "2026-11-26", kommune, udvalg: "Byrådet", titel: "Sagen", bilag: [],
  afsnit: [{ titel: "Indstilling", tekst: "Administrationen indstiller, at sagen godkendes." }, { titel: "Beslutning", tekst: beslutning }], ...mere });
const status = (s) => {
  const b = berig(s);
  return kortFortalt({ ...b, punkter: [], naeste: "" }).match(/<dt>Status<\/dt><dd>([\s\S]*?)<\/dd>/)[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
};

test("Lolland, 40 MW elkedel: udfaldet står i status, ikke ændringsforslagene foran det", () => {
  const t = status(sag("Lolland", `Fraværende: Ditlev Friderichsen
Enhedslisten fremsatte følgende ændringsforslag:
Ændringsforslag 1:
”Byrådet pålægger Lolland Vand og Energi A/S at belyse hvilke konsekvenser Energinets
nye 220 kV-kabel kan få for projektet. Her tænkes bl.a. på det merkøb til kedlen der skal
stabilisere elnettet”
For ændringsforslag 1 stemte Enhedslisten.
Cecilie Louise Stabell, Socialistisk Folkeparti, undlod at stemme.
Det øvrige byråd stemte imod.
Ændringsforslag 1 faldt.

Ændringsforslag 2:
”Byrådet pålægger Lolland Vand og Energi A/S at leverer en revisorudtalelse der
bedømmer lovligheden af den påtænkte selskabskonstruktion”
For ændringsforslag 2 stemte Enhedslisten.
Det øvrige byråd stemte imod.
Ændringsforslag 2 faldt.

Sagens oprindelige indstilling:
Godkendt.${TABEL}`, { titel: "Lolland Vand og Energi A/S - etablering af 40 MW elkedel" }));
  assert.match(t, /^Besluttet\. Sagens oprindelige indstilling: Godkendt\./);
  assert.doesNotMatch(t, /Enhedslisten fremsatte/);
  assert.match(t, /Læs hele beslutningen/); // resten kan stadig læses længere nede
});

test("Lolland: tabellen 'Behandlingsplan' (By, Øke, Bskf …) er ikke en del af beslutningen", () => {
  const s = sag("Lolland", `Indstilles godkendt.\nImod stemte Birthe Lauridsen${TABEL}`, { udvalg: "Økonomi- og erhvervsudvalget" });
  assert.equal(berig(s).beslutning, "Indstilles godkendt.\nImod stemte Birthe Lauridsen");
  const t = status(s);
  assert.doesNotMatch(t, /Behandlingsplan|Bskf|Borgerinddragelsesudvalget/);
  assert.match(t, /^Besluttet\. Indstilles godkendt\./);
});

test("Aalborg: 'Læs sagsbeskrivelsen til punkt 9 (PDF)' og 'Video til punkt 9' fjernes", () => {
  const s = sag("Aalborg", "Anbefales.\n\nLæs sagsbeskrivelsen til punkt 9 (PDF)\n\nVideo til punkt 9", { udvalg: "Økonomiudvalget" });
  assert.equal(berig(s).beslutning, "Anbefales.");
  assert.equal(status(s), "Besluttet. Anbefales.");
});

test("Aalborg, budget med flere afstemninger: status viser det sidste udfald, ikke det første ændringsforslag", () => {
  const t = status(sag("Aalborg", "Ændringsforslag til budgetforslag 2027 og overslagsår 2028-2030\n\nÆndringsforslag fra Liberal Alliance og Danmarksdemokraterne (bilag 1)\n\nFor stemte: 2 (Liberal Alliance)\n\nImod stemte: 29\n\nIkke godkendt.\n\nÆndringsforslag fra forligspartierne (bilag 2)\n\nFor stemte: 29\n\nImod stemte: 2 (Liberal Alliance)\n\nGodkendt.\n\nFinansiering (selvbudgettering/statsgaranti) og skatteudskrivning.\n\nGodkendt, idet statsgaranti er valgt for budgetår 2027.\n\nDen kirkelige ligning\n\nGodkendt\n\nLæs sagsbeskrivelsen til punkt 3 (PDF)\n\nVideo til punkt 3"));
  assert.match(t, /^Besluttet\. Godkendt\b/);
  assert.doesNotMatch(t, /Læs sagsbeskrivelsen/);
});

test("en almindelig beslutning uden ændringsforslag vises som før", () => {
  const s = sag("Viborg", "Teknisk Udvalg besluttede, at der arbejdes videre med at belyse scenarier for en skyliner på ø30 m, herunder evt. indarbejdelse af blomsterkummer og et mindre antal træer samt økonomiske konsekvenser. Sagen behandles på kommende møde.", { udvalg: "Teknisk Udvalg" });
  assert.match(status(s), /herunder evt\. indarbejdelse af blomsterkummer/);
});
