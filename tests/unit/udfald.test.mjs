// Sagens udfald i et ord (avis/udfald.mjs). Sætningerne er skrevet, som kommunernes referater skriver dem; navnene er opdigtede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { laesUdfald, udfaldEtiket, hovedafstemning, udfaldssaetning, passerTal, erByraad, erHoering, udenHistorik } from "../../avis/udfald.mjs";

const etiket = (beslutning, o = {}) => {
  const om = { titel: o.titel || "Lokalplan for Havnen", udvalg: o.udvalg || "", byraad: o.byraad ?? true, dato: o.dato || "2026-11-05" };
  const laest = laesUdfald(beslutning, { forslag: /medlemsforslag|initiativret/i.test(om.titel), dato: om.dato });
  return udfaldEtiket({ ...om, beslutning, tekst: o.tekst || "", laest, hoved: hovedafstemning(laest, om) });
};
const udvalg = { byraad: false };

test("et ændringsforslag, der falder, gør ikke sagen til Stemt ned", () => {
  const kk = `Alternativet fremsatte følgende ændringsforslag (ÆF1) som erstatning for 1. at-punkt:\n”at der bygges lavere ved kajen.”\n
Det af Alternativet fremsatte ændringsforslag (ÆF1) blev forkastet med 51 stemmer mod 2. Ingen medlemmer undlod at stemme.\n
For stemte: Å\n\nImod stemte: Ø, F, A, C, B, V, I og O\n\nIndstillingen blev herefter godkendt med 51 stemmer mod 2. Ingen medlemmer undlod at stemme.`;
  assert.equal(etiket(kk), "Vedtaget");
  assert.equal(etiket("For ændringsforslaget stemte: 5 (Socialistisk Folkeparti og Enhedslisten)\nImod ændringsforslaget stemte: 23\nIkke godkendt.\nFor indstillingen stemte: 21\nImod indstillingen stemte: 7\nGodkendt."), "Vedtaget");
  assert.equal(etiket("Da samtlige ændringsforslag blev forkastet, blev budgetforslaget for\n2027 sat til afstemning i sin oprindelige form og vedtaget med 19 stemmer for og 2 stemmer imod."), "Vedtaget");
  assert.equal(etiket("Det af Socialdemokratiet fremsatte forslag om udvalgshenvisning til Økonomiudvalget blev forkastet med 40 stemmer mod 15.\nMedlemsforslaget blev herefter vedtaget uden afstemning.", { titel: "Medlemsforslag om en bænk" }), "Vedtaget");
});

test("et mindretal, der er imod, afgør heller ikke sagen", () => {
  assert.equal(etiket("Godkendte indstillingen.\n(F) kunne ikke godkende.\n(Ø) undlod."), "Vedtaget");
  assert.equal(etiket("Godkendt.\nBo Holm Lund kan ikke godkende beslutningen om at omplacere midler fra kollektiv\ntrafik, når der er behov på området."), "Vedtaget");
  assert.equal(etiket("Et flertal af kommunalbestyrelsen bestående af Venstre, Liberal Alliance, Dansk\nFolkeparti og Socialdemokratiet kan tiltræde indstillingen fra\nØkonomiudvalget.\nDanmarksdemokraterne kan ikke tiltræde indstillingen."), "Vedtaget");
  // Aarhus sender sagen "tilbage" til magistratsafdelingen, når byrådet har vedtaget den
  assert.equal(etiket("Tilbagesendes Magistratsafdelingen for Teknik og Miljø med bemærkning, at byrådet i sit\nmøde den 2. december 2026 har vedtaget Magistratens indstilling i overensstemmelse med\nerklæring fra By- og Planudvalget af 25. november\nEnhedslistens byrådsgruppe kunne ikke tiltræde indstillingen."), "Vedtaget");
});

test("en indstilling, der ikke bliver godkendt, står ikke som Vedtaget", () => {
  assert.equal(etiket("Ikke tiltrådt, idet Økonomiudvalget ønsker at fastholde nuværende praksis."), "Ikke godkendt");
  assert.equal(etiket("Der blev stemt om indstillingen:\n15 stemte for: C, I, O, V\n16 stemte imod: A, B, F, Ø\nIndstillingen blev ikke vedtaget."), "Stemt ned");
  assert.equal(etiket("Udvalget besluttede at give afslag på ansøgningen, da projektet ikke lever op til kriterierne.", udvalg), "Afslag");
  assert.equal(etiket("Ansøgningen imødekommes ikke.", udvalg), "Afslag");
  assert.equal(etiket("Indstilles ikke til godkendelse.", udvalg), "Udvalget sagde nej");
  assert.equal(etiket("Lokaludvalget godkendte indstillingen om at give Kulturhuset afslag på en ansøgning om 15.000 kr.", udvalg), "Afslag");
  // men et forbehold eller et citat er ikke et nej
  assert.equal(etiket("Godkendt med forbehold for, at aftalerne falder på plads.", udvalg), "Vedtaget");
  assert.equal(etiket("Godkendt, herunder at familier, der har fået afslag på skolebuskort, får deres sag genbehandlet."), "Vedtaget");
  assert.equal(etiket("Lokaludvalget godkendte arbejdsgruppens indstilling om ikke at indsende et høringssvar.", udvalg), "Vedtaget");
});

test("flere punkter med hvert sit udfald", () => {
  assert.equal(etiket("Punkt 1 godkendt.\nPunkt 2 ikke godkendt."), "Delvist vedtaget");
  assert.equal(etiket("Ad 1. Anbefales godkendt.\nAd 2. Anbefales ikke godkendt.", udvalg), "Udvalget sagde delvist ja");
  assert.equal(etiket("1. Ansøgningen Julemarked fik bevilget 14.475 kr.\n2. Ansøgningen Koncert fik afslag med den begrundelse, at den er for dyr.", udvalg), "Besluttet");
  assert.equal(etiket("Indstillingens 1. at-punkt blev godkendt.\nIndstillingens 2. at-punkt blev taget til efterretning."), "Vedtaget");
});

test("faldt indstillingen, og blev et andet forslag vedtaget, siger siden det", () => {
  const t = "1) Imod: 4 (A, V, T og C)\nFor: 1 (E)\nIkke tiltrådt.\n2) Ændringsforslag: Ordningen kan fortsætte uden kommunalt tilskud.\nÆndringsforslaget blev tiltrådt.";
  assert.equal(etiket(t, udvalg), "Andet forslag vedtaget");
  assert.equal(udfaldssaetning(laesUdfald(t)), "Ikke tiltrådt. Et andet forslag blev vedtaget.");
  // Er sagen selv et forslag, er det overskriften, der blev stemt ned
  assert.equal(etiket("Socialdemokratiet fremsatte følgende ændringsforslag som nyt at-punkt (ÆF1):\n”at kommunen tilkendegiver sin holdning.”\nDet af Socialdemokratiet fremsatte ændringsforslag (ÆF1) blev vedtaget med 43 stemmer mod 12.\nMedlemsforslagets 1. at-punkt blev herefter forkastet med 43 stemmer mod 12.", { titel: "Medlemsforslag om et forbud" }), "Stemt ned");
});

test("udsat, sendt tilbage, taget til efterretning og anbefalet", () => {
  assert.equal(etiket("Sagen blev taget af dagsordenen."), "Udsat");
  assert.equal(etiket("Klima-, Miljø- og Planudvalget vedtog,\nat udsætte sagen.", udvalg), "Udsat");
  assert.equal(etiket("Sagen sendes tilbage til administrationen med henblik på at belyse driftsomkostningerne.", udvalg), "Sendt tilbage");
  assert.equal(etiket("Et samlet udvalg stillede ændringsforslag som erstatning af 1. at-punkt:\n”at sagen sendes tilbage til forvaltningen med henblik på yderligere oplysninger.”\nÆndringsforslaget blev vedtaget uden afstemning.", udvalg), "Sendt tilbage");
  assert.equal(etiket("Klima-, Miljø- og Planudvalget vedtog,\nat tage orienteringen til efterretning.", udvalg), "Taget til efterretning");
  assert.equal(etiket("Ad 1-2. Indstillet.", udvalg), "Udvalget sagde ja");
  assert.equal(etiket("Indstilles til Byrådets godkendelse.", udvalg), "Udvalget sagde ja");
});

test("et forslag, der sendes i udvalg, er ikke vedtaget", () => {
  assert.equal(etiket("Det af Enhedslisten fremsatte forslag om udvalgshenvisning til Klima-, Miljø- og Teknikudvalget blev vedtaget efter afstemning med 44 stemmer for og 8 stemmer imod.", { titel: "Medlemsforslag om affaldssortering" }), "Sendt i udvalg");
  assert.equal(etiket("Medlemsforslaget blev oversendt til Teknik- og Miljøudvalget uden afstemning.", { titel: "Medlemsforslag om en bænk" }), "Sendt i udvalg");
  assert.equal(etiket("Sagen videresendes til Økonomiudvalget.", udvalg), "Sendt videre");
  assert.equal(etiket("Tilbagesendes til Økonomiudvalgets behandling."), "Sendt tilbage");
  assert.equal(etiket("Tilbagesendes Borgmesterens Afdeling med bemærkning, at byrådet i sit\nmøde den 2. december 2026 har vedtaget Magistratens indstilling."), "Vedtaget");
  // "og Ø." slutter listen; "Dennis W." gør ikke
  assert.equal(etiket("Ændringsforslag fra Lokallisten (L): Sagen sendes tilbage til udvalget til fornyet\nbehandling.\nFor: Gruppe F, C, Liste L.\nImod: Gruppe A, B, I og Ø.\nKommunalbestyrelsen godkendte ændringsforslaget."), "Sendt tilbage");
  assert.equal(etiket("Liste T foreslår, at forslaget sendes tilbage til udvalget\nFor stemte: 2\nImod stemte: 13\nFaldet\nAnbefaling fra ØU\nGodkendt."), "Vedtaget");
});

test("råd, der drøfter et afslag eller et bortfald, har ikke sagt nej", () => {
  for (const t of ["Seniorrådet drøftede de henvendelser, der har været vedrørende bortfaldet af det kommunale tilskud.",
    "Udvalget ønsker, at fraværet i 2028 skal være faldet til 7 procent.", "Rådet noterede sig, at forslaget allerede er afvist i den gældende plan."]) assert.doesNotMatch(etiket(t, udvalg), /nej|ned|afslag|afvist|ikke godkendt/i, t);
});

test("siger referatet kun, hvordan der blev stemt, er flertallet i byrådet beslutningen", () => {
  const t = "Afstemning om indstilling fra Teknikudvalget:\nFor stemte: B, C, I, O og V, i alt 17\nImod stemte: A, F, S og Ø, i alt 14";
  assert.equal(etiket(t), "Vedtaget");
  assert.equal(etiket(t, udvalg), "Flertal for");
  assert.equal(etiket("Drøftet."), "Besluttet");
});

test("budgettet er vedtaget ved 2. behandling, også når ændringsforslagene falder undervejs", () => {
  const t = "Ændringsforslag fra Liberal Alliance (bilag 1)\nFor stemte: 2 (Liberal Alliance)\nImod stemte: 29\nIkke godkendt.\nÆndringsforslag fra forligspartierne (bilag 2)\nFor stemte: 29\nImod stemte: 2 (Liberal Alliance)\nGodkendt.";
  const om = { titel: "Budget 2027-2030 - 2. behandling", byraad: true, dato: "2026-10-07" }, laest = laesUdfald(t);
  assert.equal(udfaldEtiket({ ...om, beslutning: t, laest }), "Vedtaget");
  assert.deepEqual(hovedafstemning(laest, om).tal, { for: 29, imod: 2, undlod: null });
});

test("tallene står kun ved siden af et udfald, de passer til", () => {
  assert.equal(passerTal("Vedtaget", { for: 51, imod: 2 }), true);
  assert.equal(passerTal("Vedtaget", { for: 2, imod: 51 }), false);
  assert.equal(passerTal("Stemt ned", { for: 12, imod: 17 }), true);
  assert.equal(passerTal("Delvist vedtaget", { for: 9, imod: 2 }), false);
  assert.equal(passerTal("Vedtaget", null), false);
});

test("flere udvalgs behandlinger efter hinanden: kun mødets egen tæller", () => {
  const t = "Teknikudvalget, 25.08.2026\nIkke godkendt.\nØkonomiudvalget, 07.09.2026\nAnbefales.";
  assert.equal(etiket(t, { ...udvalg, dato: "2026-09-07" }), "Udvalget sagde ja");
  assert.equal(etiket("Indstillingen godkendt\nSagens forløb\n11/08/2026 Kulturudvalget\nIndstillingen ikke godkendt."), "Vedtaget");
});

test("byrådet kendes på navnet, også med kommunen foran eller mødet bagefter", () => {
  for (const u of ["Byrådet", "Aarhus Byråd", "Haderslev Kommunalbestyrelse", "Byrådet - konstituerende møde", "Borgerrepræsentationen", "Regionsrådet"]) assert.ok(erByraad(u), u);
  for (const u of ["Økonomiudvalget", "Ungdomsbyrådets udvalg", "Ældrerådet", "Amager Øst Lokaludvalg"]) assert.ok(!erByraad(u), u);
});

// ---------- Fundet ved gennemlæsning af ca. 900 beslutninger 23/12-2026 ----------
test("et aktivt nej er et nej: \"Udvalget godkendte ikke indstillingen\"", () => {
  assert.equal(etiket("Kultur- og Fritidsudvalget godkendte ikke indstillingen.", udvalg), "Ikke godkendt");
  assert.equal(etiket("Man stemte om indstillingen.\nFor stemte: (C), (A)\nImod: (Ø), (L)\nTiltrådte ikke indstillingen, idet der var stemmelighed.", udvalg), "Stemt ned");
  assert.equal(etiket("Indstillingens punkt 1: Klimaudvalget vedtog ikke indstillingen.\nIndstillingens punkt 2: Klimaudvalget vedtog indstillingen.", udvalg), "Delvist vedtaget");
  assert.equal(etiket("Udvalget imødekommer ikke ansøgningen, men går i dialog med foreningen.", udvalg), "Afslag");
  assert.equal(etiket("Lokaludvalget godkendte indstillingen om at give tilsagn om 10.000 kr. den 9. oktober 2026. Lokaludvalget støtter ikke med det ansøgte beløb på 35.000 kr.", udvalg), "Vedtaget");
  assert.equal(etiket("Reformen er endnu ikke vedtaget.", udvalg), "Besluttet");
});

test("ordlyden af et forslag, der falder, er ikke beslutningen", () => {
  const t = `Socialistisk Folkeparti stillede følgende ændringsforslag:\nat forvaltningens anbefaling ikke tiltrædes,\nat de konkrete placeringer afvises,\nÆndringsforslaget blev sat til afstemning.\nÆNDRINGSFORSLAGET ER HERMED FALDET.\nINDSTILLINGEN FRA PLANUDVALGET BLEV SAT TIL AFSTEMNING.`;
  assert.equal(etiket(t), "Besluttet");
  assert.doesNotMatch(udfaldssaetning(laesUdfald(t)), /placeringer afvises/);
  assert.equal(etiket("Nærdemokraterne stillede følgende procedureforslag:\nat sagen udsættes, indtil økonomien er på plads.\nProcedureforslaget er hermed faldet.\nForvaltningens anbefaling blev hermed godkendt."), "Vedtaget");
  // men vedtages forslaget om at udsætte sagen, er den udsat
  assert.equal(etiket('A, C og V fremsatte følgende ændringsforslag:\n"Sagen udsættes, idet udvalget ønsker at vurdere behovet".\nÆndringsforslaget blev vedtaget med 5 stemmer mod 1.', udvalg), "Udsat");
});

test("udsat er kun udsat, når det er sagen", () => {
  for (const t of ["Lokaludvalget besluttede at holde en byvandring om socialt udsatte.", "Midlerne går til udsatte børn og unge.", "Udvalget ønsker beskrevet, hvordan borgere, der bliver udsat af deres bolig, hjælpes.", "Udvalget beslutter, at besparelsen på kantinen udgår, men at forslag A bliver."]) assert.notEqual(etiket(t, udvalg), "Udsat", t);
  assert.equal(etiket("Orienteringen blev taget til efterretning.\nPunkt 5 udgik på grund af afbud.", udvalg), "Taget til efterretning");
  assert.equal(etiket("Tiltrådte indstillingen, idet udvalget besluttede at udskyde den planlagte drøftelse om strategien.", udvalg), "Vedtaget");
  for (const t of ["Udsættes.", "Punktet er trukket af dagsordenen.", "Udvalget vedtog,\nat genoptage sagen på næste møde.", "Udvalget udskød behandlingen af ansøgningen."]) assert.equal(etiket(t, udvalg), "Udsat", t);
});

test("høringssvarene til efterretning, og lokalplanen anbefales: udvalget sagde ja", () => {
  assert.equal(etiket("Udvalget tog de indkomne høringssvar til efterretning. Lokalplan og kommuneplantillæg\nanbefales godkendt.", udvalg), "Udvalget sagde ja");
  assert.equal(etiket("Fremsendes til byrådet med anbefaling.", udvalg), "Udvalget sagde ja");
  assert.equal(etiket("Sagen sendes videre uden anbefaling.", udvalg), "Besluttet");
  assert.equal(etiket("Forvaltningens anbefaling blev hermed godkendt.", { ...udvalg, tekst: "Forvaltningens anbefaling blev hermed godkendt." }), "Vedtaget");
});

test("får én af flere ansøgninger penge, er sagen ikke et afslag", () => {
  assert.equal(etiket("1. Musikforeningens sæson\nTilskud 30.000 kr.\n2. Koncertsamarbejde\nAfslag", udvalg), "Besluttet");
  assert.equal(etiket("Indstillingen ikke godkendt.\nUdvalget besluttede at imødekomme ansøgningen.", { ...udvalg, titel: "Ansøgning fra Fodboldklubben" }), "Vedtaget");
});

test("et råd, der svarer på en høring, siger hverken ja eller nej til sagen", () => {
  assert.ok(erHoering("Handicaprådet", "Høring: Forslag til Budget 2027"));
  assert.ok(!erHoering("Byrådet", "Høring om skolestruktur") && !erHoering("Kulturudvalget", "Høringssvar til budgettet"));
  const h = { ...udvalg, udvalg: "Vesterbro Lokaludvalg", titel: "Naboorientering om opførelse af en bygning" };
  assert.equal(etiket("Lokaludvalget besluttede, at høringssvaret skal udtrykke, at lokaludvalget ikke støtter byggeriet.", h), "Besluttet");
  assert.equal(etiket("Lokaludvalget godkendte høringssvaret.", h), "Vedtaget");
});

test("økonomiudvalget sender sagen til byrådet: endnu ikke vedtaget", () => {
  assert.equal(etiket("Økonomiudvalget besluttede at oversende indstillingen med udvalgets erklæring til behandling i Borgerrepræsentationen med 9 stemmer mod 2.", udvalg), "Sendt videre");
});

test("to indstillinger til samme sag: den, der blev godkendt, gælder", () => {
  const t = "Administrationens indstilling blev sat til afstemning:\nIndstillingen blev forkastet.\nØkonomiudvalgets indstilling blev sat til afstemning:\nIndstillingen blev godkendt.";
  assert.equal(etiket(t), "Vedtaget");
  assert.equal(udfaldssaetning(laesUdfald(t)), "Indstillingen blev godkendt.");
  assert.equal(etiket("Økonomiudvalget anbefaler indstillingen tilføjet ændringsforslaget. Sagens oprindelige indstilling anbefales dermed ikke.", udvalg), "Udvalget sagde ja");
  assert.equal(etiket("Dermed blev hovedforslagets tre indstillinger godkendt.\nDet ekstra punkt 4 er dermed ikke godkendt."), "Vedtaget");
});

test("to afgørelser i én sætning, og et flertal, der stemmer for indstillingen", () => {
  assert.equal(etiket("SF havde stillet følgende ændringsforslag:\nat taksten holdes.\nÆndringsforslaget blev forkastet og indstillingen fra Økonomiudvalget blev godkendt."), "Vedtaget");
  assert.equal(etiket("Liberal Alliance stillede ændringsforslag.\nÆndringsforslaget er dermed bortfaldet, og sagen godkendt som indstillet af Skoleudvalget."), "Vedtaget");
  assert.equal(etiket('Ændringsforslag fra (B) og (I): "Planarbejdet afsluttes".\nÆndringsforslaget bortfalder.\nEt flertal (13) bestående af (C), (A) og (V) stemmer for flertallet i Økonomiudvalgets indstilling.\nEt mindretal (12) bestående af (I) og (B) stemmer imod indstillingen.'), "Vedtaget");
});

test("historikken hører ikke med, heller ikke i statuslinjen", () => {
  const t = "Økonomiudvalget, 07.09.2026\nAd 1: Anbefales ikke.\nByrådet, 15.09.2026\nAd 1: Godkendt.\nAdministrativ tilføjelse\nLoven er ikke godkendt.";
  assert.equal(etiket(t, { dato: "2026-09-15" }), "Vedtaget");
  assert.equal(udenHistorik("Indstillingen godkendt\nSagens forløb\n08/09/2026 Klimaudvalget\nSagen udsættes."), "Indstillingen godkendt");
  assert.equal(etiket("Afstemning om beslutning fra Planudvalget\nFor: A, B (18)\nImod: I, O (4)\nBeslutning fra Planudvalget godkendt.\nTidligere behandlinger\nBeslutning fra Planudvalget, den 25. august 2026, punkt 51:\nIkke godkendt."), "Vedtaget");
});

test("en sætning, PDF'en har brudt, samles, og en ny afgørelse skiller", () => {
  assert.match(udfaldssaetning(laesUdfald("Udvalget besluttede herefter at anbefale over for byrådet:\n\nAt kommunen bliver i netværket.")), /At kommunen bliver i netværket/);
  assert.match(udfaldssaetning(laesUdfald("Økonomiudvalget indstiller til byrådet, at tilskuddet på 37.500 kr. til\n\nen fest for afgangseleverne godkendes.")), /til en fest for afgangseleverne/);
  assert.equal(etiket("Økonomiudvalget anbefaler pkt. 1 og indstiller, at scenarie 1 sendes videre til budgettet for næste år\nØkonomiudvalget anbefaler ikke pkt. 2", udvalg), "Udvalget sagde delvist ja");
});

const saetning = (b, o = {}) => { const u = laesUdfald(b, o); return udfaldssaetning(u, hovedafstemning(u, { titel: o.titel || "", byraad: true })); };

test("ændringsforslag, der stemmes ned ét ad gangen, før indstillingen bliver godkendt", () => {
  const t = "(B) og (F) fremsatte følgende ændringsforslag:\nDet foreslås, at planen ændres.\nAd 1) Lavere byggeri\nFor stemte: (B), (F)\nImod stemte: (A), (C)\nIkke godkendt.\nAd 2) Flere stier\nFor stemte: (B), (F)\nImod stemte: (A), (C)\nIkke godkendt.\nÆndringsforslaget bortfaldt.\nMan stemte om indstillingen\nFor stemte: (A), (C)\nImod stemte: (B), (F)\nGodkendte indstillingen.";
  assert.equal(etiket(t, { titel: "Godkendelse af Kommuneplan 2026-2038" }), "Vedtaget");
  assert.equal(saetning(t), "Godkendte indstillingen.");
  assert.equal(etiket("Ø stillede ændringsforslag.\nÆndringsforslaget bortfaldt.\nHovedforslaget blev godkendt.\nFor stemte 30\nImod stemte 1"), "Vedtaget");
  assert.equal(etiket("Ændringsforslag fra (A) til pkt. 1:\nBeløbet sættes op.\nFor stemte: (A)\nImod stemte: (V), (C)\nÆndringsforlaget blev ikke godkendt.\nPkt. 1: Indstilles godkendt.\nPkt. 2-4: Indstilles godkendt.", udvalg), "Udvalget sagde ja");
});

test("forslagets ordlyd, et forbehold og et parti er ikke mødets svar", () => {
  assert.equal(etiket('At 1: Orientering givet.\n(Ø) og (O) stillede følgende ændringsforslag til "at 2"\nByrådet kan ikke godkende den samlede afrapportering.\nFor stemte 5: (Ø) og (O)\nImod stemte 22: (V) og (A)\nÆndringsforslaget bortfaldt.\nAt 2: Godkendt.\nAt 3: Godkendt.'), "Vedtaget");
  assert.equal(etiket("Udvalget godkendte indstillingen med forbehold for en overførsel i februar.\nSåfremt overførslen ikke godkendes, beder udvalget om en ny sag.", udvalg), "Vedtaget");
  assert.equal(etiket("Punkt 1: Et flertal bestående af V, A og C indstiller ikke F og Ø’s ændringsforslag godkendt. F indstiller det godkendt.\nPunkt 2: Et flertal bestående af V, A og C indstiller budgetaftalen godkendt. F indstiller den ikke godkendt.", udvalg), "Udvalget sagde ja");
  assert.equal(etiket("At 1: Ikke godkendt.\nUdvalget besluttede, at rådets møder sættes på pause, indtil et nyt kommissorium\ner vedtaget."), "Ikke godkendt");
  assert.equal(etiket("Udvalget anbefaler, at takstændringer pr. 1. juli 2026 ikke godkendes.", udvalg), "Udvalget sagde nej");
  assert.equal(etiket("Sagen er drøftet.\nFraværet er faldet ift. sidste måned."), "Besluttet");
});

test("det forslag, der blev vedtaget, står med sin egen ordlyd", () => {
  const t = "Borgmesteren fremsatte forslag om:\nKommunen deltager i cykelløbet i 2027, og de faste udgifter\nhertil finansieres af puljen.\nFor stemte 8: A, B, C, F\nImod stemte 4: O, I, V\nForslaget blev dermed godkendt.";
  assert.equal(saetning(`Indstillingen blev ikke godkendt.\n${t}`), "Indstillingen blev ikke godkendt. Et andet forslag blev vedtaget: Kommunen deltager i cykelløbet i 2027, og de faste udgifter hertil finansieres af puljen.");
  assert.equal(saetning("Forslag fra A:\nSagen sendes tilbage til Teknikudvalget til fornyet behandling.\nFor stemte 15\nImod stemte 4\nForslaget blev vedtaget."), "Sagen sendes tilbage til Teknikudvalget til fornyet behandling.");
  // To forslag er stillet, før der stemmes: så siger siden ikke, hvilket det var
  assert.doesNotMatch(saetning("Indstillingen blev ikke godkendt.\nA foreslår, at skolen lukkes.\nB foreslår, at skolen flyttes.\nFor stemte 8\nImod stemte 4\nForslaget blev godkendt."), /lukkes|flyttes/);
});

test("punktets nummer følger med afgørelsen, og to nøgne afstemninger forklares", () => {
  assert.equal(saetning("Ad A.\nIkke godkendt.\nAd B.\nFor: Gruppe A\nImod: Gruppe F og C\nIkke godkendt.\nAd C.\nGodkendt med ikrafttrædelse 7. september 2026."), "Ad A. Ikke godkendt. Ad B. Ikke godkendt. Ad C. Godkendt med ikrafttrædelse 7. september 2026.");
  assert.equal(saetning("For: B, E, F, Q, T (5)\nImod: A, C, I, V (13)\nIkke tiltrådt\nImod: B, E, F, Q, T (5)\nTiltrådt."), "Første afstemning: ikke tiltrådt med 5 for og 13 imod. Anden afstemning: tiltrådt.");
});

test("et nej til indstillingen kan være et ja til ansøgeren", () => {
  assert.equal(etiket("Indstillingen blev hermed ikke godkendt.\nAnsøgningen fra danserne imødekommes dermed.", { ...udvalg, titel: "Ansøgning om brug af loen" }), "Vedtaget");
  assert.equal(etiket("Udvalget forkaster forvaltningens indstilling og beslutter, at ansøger kan indvinde hele den ansøgte mængde.", udvalg), "Andet forslag vedtaget");
  assert.equal(etiket("Det besluttes, at der ikke ydes et årligt tilskud til foreningen.\nIndstillingspunkt 2-4 bortfalder.", { titel: "Tilskud til handelsforeningen" }), "Afslag");
  assert.equal(etiket("Indstillingen godkendt med bemærkning om, at der ikke gives tilskud til ansøgning nr. 4.", udvalg), "Vedtaget");
});
