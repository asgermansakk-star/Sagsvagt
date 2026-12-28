// Bygger avisen (forside, en side pr. sag, udvalgs- og bydelssider, sitemap)
// ud fra data/*.json. Kør: npm run byg
import { TEMA } from "./tema.mjs";
import { listeDek } from "./tekst.mjs";
import { bygEmnesider } from "./soegesider.mjs";
import { bygAlleSider } from "./allesider.mjs";
import { bygPresse } from "./presse.mjs";
import { skrivFakta } from "./fakta.mjs";
import { alleAabne, erAaben, sagErAaben, skrivHtaccess } from "./aabning.mjs";
import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { EMNER, emnerFor, deltagere, stemmetal, indstillingPunkter, videreTil, afstemninger, hoeringsfrist, iHoering, forklar } from "./beriget.mjs";
import { bygDelebilleder } from "./delebilleder.mjs";
import { bygPlankort, plankortFigur } from "./plankort.mjs";
import { bygStedkort, stedkortFigur } from "./stedkort.mjs";
import { MINDST, eneret, laesTegninger, tegningFigur } from "./tegninger.mjs";
import { passerPartier, tjekkede } from "./stemmetjek.mjs";
import { bygSagskort } from "./sagskort.mjs";
import { emneBillede, emneId, emneFil } from "./emnebilleder.mjs";
import { lavBilledvalg } from "./billedvalg.mjs";
import { KORTKILDE } from "./kortbase.mjs";
import { bygSmaa, smaaAttr } from "./smaabilleder.mjs";
import { stemmeMini } from "./stemmegrafik.mjs";
import { sagsside, udfaldOrd } from "./sagsside.mjs";
import { hoeringsMaerke, laesLaeserfotos, laeserfotoFigur, fotoSideIndhold, bygLuftfotos, luftfotoFigur } from "./grafik.mjs";
import { spoergeskemaIndhold } from "./spoergeskema.mjs";
import { findSteder, stedLinks, bygSteder, delRad, DEL_SCRIPT } from "./steder.mjs";
import { bygBokse } from "./boks.mjs";
import { forsideDele, forsideTal, aktiveKommuner } from "./forside.mjs";
import { bygGader, gadeIndhold } from "./gader.mjs";
import { nyForside, glasMenu } from "./nyforside.mjs";
import { bygLanding } from "./landing.mjs";
import { bygAvisen } from "./avisen.mjs";
import { findSelskaber, hold, selskabsside } from "./selskaber.mjs";
import { bygKommunekassen, medSkat } from "./kommunekassen.mjs";
import { moedeListe } from "./moedeliste.mjs";
import { bygKommuner } from "./kommuner.mjs";
import { ERHVERV_AABEN, naarAaben, skrivErhverv } from "./erhverv-kontakt.mjs";
import { erhvervHenvis } from "./erhverv-henvis.mjs";
import { soegIndhold, unikTitel, findKommuneSteder } from "./udgave.mjs";
import { laesForenklet } from "./forenklet.mjs";
import { laesResume, medResume, resumeBoks } from "./resume.mjs";
import { laesPerspektiv, hverdagBoks, forImodBoks } from "./perspektiv.mjs";
import { skrivSitemap } from "./sitemap.mjs";
import { APPAVIS, FORSIDE_LIVE, LIVE, SAGSBILLEDER, VIS_PRESSE, VIS_SKAT } from "./samlet-valg.mjs";
import { sagTitler, sagDatoer, skalNoindex } from "./seo.mjs";
import { bygNiveauer, laesFolketinget, laesRegioner, regionAdresser } from "./niveauer.mjs";
import { bygSkole } from "./skole.mjs";
import { tidligereSider, gemForsvundne, skrivForsvundne } from "./adresser.mjs";
import { aktualitet } from "./aktualitet.mjs";
import { medBeslutning } from "./beslutning.mjs";
import { laesUdfald, hovedafstemning, udfaldEtiket, passerTal, erByraad, erSideforslag, udfaldssaetning, udenHistorik, erBudget, erBudget2, ER_FORSLAG } from "./udfald.mjs";
import { bygPolitikere, kbhPartiLinks } from "./politikere.mjs";
import { sagensVej, vejBoks, bygPartier, bygHoeringer, bygKalendere, bygFeeds, kalenderLink, feedLink } from "./ekstra.mjs";

const ROD = join(import.meta.dirname, "..");
const SITE_URL = (process.env.SITE_URL || "https://sagsvagt.dk/").replace(/\/?$/, "/");
const IDAG = process.env.IDAG || new Date().toISOString().slice(0, 10);

// Logoet lægges direkte i hver side som et SVG-symbol, så det ikke afhænger af en separat billedfil
// (Simplys bot-beskyttelse kan blokere billedfiler for nogle browsere).
const LOGO_SVG = await readFile(join(ROD, "assets", "sagsvagt-vandret-kalk.svg"), "utf8");
// Andre kommuner end København (data/<kommune>.json, hentet med hent-firstagenda.mjs) får sagssider og en side under
// kommune/, men indgår ikke i Københavns forside, udvalg, bydele, emner, Min avis eller boksene.
const KOMMUNE = Object.fromEntries(JSON.parse(await readFile(join(ROD, "avis", "kommuner.json"), "utf8")).map((k) => [k.navn, k]));
const erKK = (s) => !s.kommune || s.kommune === "København";
// Regionsrådene (avis/niveauer.mjs) hedder "Region Midtjylland", ikke "Region Midtjyllands Kommune"
const kommunensNavn = (s) => KOMMUNE[s.kommune]?.kommune || (/^Region /.test(s.kommune || "") ? s.kommune : `${s.kommune}s Kommune`);
const LOGO_VB = LOGO_SVG.match(/viewBox="([^"]+)"/)[1];
const LOGO_SYMBOL = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="logo" viewBox="${LOGO_VB}" preserveAspectRatio="xMinYMid meet">${
  LOGO_SVG.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "").replace(/<title>[\s\S]*?<\/title>/, "")}</symbol></svg>`;
const logo = (w, h) => `<svg viewBox="${LOGO_VB}" preserveAspectRatio="xMinYMid meet" width="${w}" height="${h}" role="img" aria-label="Sagsvagt"><use href="#logo"/></svg>`;

// ---------- Hjælpere ----------
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa")
  .normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const DAGE = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const d = (iso) => new Date(iso + "T12:00:00Z");
const datoTekst = (iso) => `${d(iso).getUTCDate()}. ${MDR[d(iso).getUTCMonth()]} ${d(iso).getUTCFullYear()}`;
const kortDato = (iso) => `${d(iso).getUTCDate()}. ${MDR[d(iso).getUTCMonth()]}`;
const ugedag = (iso) => DAGE[d(iso).getUTCDay()];
// Sætter rod foran hver selektor i et stilark (også inde i @media), så reglerne kun gælder inde i rod
const kunInde = (css, rod) => css.replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[{}])(\s*)([^{}@]+?)(\s*\{)/g, (m, f, ws, sel, b) => `${f}${ws}${sel.split(",").map((x) => `${rod} ${x.trim()}`).join(", ")}${b}`);
const afsnitTilHtml = (tekst) => tekst.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");
// Forkorter til hele sætninger. Den første sætning må gerne være lidt længere end max, hellere end at blive klippet over.
// En sætning slutter ved . ? ! efterfulgt af stort bogstav (så "jf." og "bl.a." ikke tæller).
const saetninger = (t, max) => {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const slut = [...s.matchAll(/[.?!](?=\s+[A-ZÆØÅ"”]|$)/g)].map((m) => m.index + 1);
  const inden = slut.filter((i) => i <= max).pop();
  if (inden && inden > max * 0.4) return s.slice(0, inden);
  if (slut[0] && slut[0] <= max * 1.6) return s.slice(0, slut[0]);
  return s.slice(0, max).replace(/\s+\S*$/, "") + " …";
};
// Fjerner den indledning, der står i næsten alle resuméer ("Borgerrepræsentationen skal tage stilling til …"),
// fordi udvalget allerede står over overskriften.
const reRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const renDek = (t, udvalg) => {
  const ud = t.replace(new RegExp(`^(?:${reRe(udvalg)}|Udvalget|Lokaludvalget|Borgerrepræsentationen|Økonomiudvalget)\\s+(?:skal|bedes)\\s+(?:tage stilling til|orienteres om)\\s+(?![,]?\\s*(?:om|hvorvidt|hvordan)\\b)`, "i"), "")
    .replace(/^Det foreslås,?\s*•?\s*at\s+/i, "");
  return ud === t ? t : ud.replace(/^./, (c) => c.toUpperCase());
};

// ---------- Udvælgelse ----------
const STOEJ = /^(godkendelse af (dagsorden|referat)|referat og godkendelse|eventuelt|evt\.?$|meddelelser|orientering$|orientering fra|sager til orientering|kommende sager|næste møde|åben spørgetid|borgernes tid|aflæggerbordet|beslutning på fortrolige|fremlæggermappe|rokering i udvalg|borgerbesøg|spørgetid|underskrift)/i;
// Mødeteknik hos de andre kommuner (underskriftsside, gensidig orientering, mødeplan, huskeliste …). Sammen med STOEJ, der
// hos dem først rammer, når "Beslutningssag - " er skåret fra titlen ("Godkendelse af dagsorden"), er det rutine: siden
// udgives stadig, men står ikke som nyhed på forsiderne eller i "Kort nyt".
const MOEDETEKNIK = /gensidig orientering|beslutningsprotokol|underskriftss?ide|underskriftsark|mødeplan|mødekalender|godkendelse af dagsorden|bemærkninger til dagsorden|konferencer,? (møder|kurser)|^(digital(t)? underskrift|huskeliste|orienteringer$|orienteringssager$|åbne meddelelser|mundtlige meddelelser|meddelelser til|nyt fra|siden sidst|formandens orientering|aktuelle sager$|mødedatoer|dagsorden$|deltagelse i ekstraordinære aktiviteter|kursus- og konference|punkter til (kommende|næste))/;
// Rutinesager publiceres, men kommer ikke på forsiden
const RUTINE = new RegExp([/(forretningsorden|regnskab|økonomi efter budget|bydelspulje|puljeansøgning|status på bydelsplan|mødekalender)|^(henvendelser|henvendelse til|puljeansøgning|ansøgninger til|beslutning om (pulje)?ansøgning|anerkendelsespris|punkter til dagsorden|mødeplan|ændring af forretningsorden|forretningsorden|.*studietur|regnskab|anden regnskabsprognose|aflæggelse af|årsplan|udpegning af|valg af|godkendelse af referat|tredje sag om bevillings|teknisk tilpasning)/.source, MOEDETEKNIK.source, STOEJ.source].join("|"), "i");
const renTitel = (t) => t.replace(/^§\s*12\s*[-–]\s*/, "").replace(/^[A-ZÆØÅ]-sag:\s*/, "").replace(/^[A-ZÆØÅ]\.\s+/, "")
  // Andre kommuners udvalgsvej foran titlen ("PBU/ØU/KB - Beslutning om …", "B-sag - …") er intern; den skæres fra
  .replace(/^[A-ZÆØÅ]{1,6}(?:\/[A-ZÆØÅ]{1,6})+\s*[-–]\s*/, "").replace(/^[A-ZÆØÅ]-sag\s*[-–]\s*/, "").replace(/^Beslutning om\s+/i, "")
  .replace(/^Beslutning(:| vedr\.?)\s+/i, "").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
// Sagstypen foran titlen ("Beslutningssag - …", "Orientering: …", "Temadrøftelse - …") og bagved ("(Orienteringssag)") og
// udvalgets forkortelse ("KB - Spørgetid", "TMB – …") er kommunens interne mærker. En forkortelse skæres kun fra, når
// kommunen bruger den foran mindst tre titler (KODER, fyldes i main()), så "DI - undersøgelse af …" og "DTU - …" beholder
// navnet. Det sker i berig() og ikke i kommuneTitel(), så "Beslutningssag - Godkendelse af dagsorden" stadig udgives.
const KODE = /^([A-ZÆØÅ]{2,5})\s+[-–]\s+/;
const KODER = new Map();
export const udenPraefiks = (t, koder = new Set()) => {
  const k = t.match(KODE)?.[1];
  const u = (k && koder.has(k) ? t.slice(t.match(KODE)[0].length) : t)
    .replace(/^(?:Beslutningssag|Orienteringssag|Drøftelsessag|Temasag|Beslutning|Orientering|Drøftelse|Temadrøftelse|Godkendelse|Tema)\s*(?:[-–]|:)\s+(?=\S{3})/i, "")
    .replace(/\s*\((?:Beslutnings|Orienterings|Drøftelses)sag\)\s*$/i, "").trim();
  return u.length > 2 ? u.replace(/^./, (c) => c.toUpperCase()) : t;
};
const erLokaludvalg = (u) => /Lokaludvalg$/.test(u);
const bydel = (u) => u.replace(/\s*Lokaludvalg$/, "").replace(/^Christianshavns$/, "Christianshavn");
const VAEGT = { "Borgerrepræsentationen": 3, "Økonomiudvalget": 3, "Rådet for Visuel Kunst": 0 };

// Kommunens sager slutter med underskrifter ("Mikkel Boje / Janus Rønholt Hansen"), som hænger fast i det sidste afsnit.
// De fjernes, så de ikke ender i "Næste skridt" o.l. Et afsnit regnes for underskrift, hvis det kun er navne med stort.
const NAVN = /^[\s/]*[A-ZÆØÅ][a-zæøåéü.-]*(?:[\s/]+[A-ZÆØÅ][a-zæøåéü.-]*){1,9}[\s/]*$/;
function udenUnderskrift(t) {
  const dele = t.split(/\n\s*\n/);
  while (dele.length && NAVN.test(dele.at(-1).trim()) && dele.at(-1).length < 90) dele.pop();
  return dele.join("\n\n").trim();
}

// Rester efter beslutningen, som PDF-læseren har klistret på (målt til skoleplanen 15/12-2026): sagens næste afsnit står
// efter en tom linje med sin overskrift alene på linjen. Middelfarts "Præsentation", Silkeborgs, Sorøs og Stevns'
// "Beskrivelse af sagen", Roskildes "Fremstilling", Dragørs "Sagsfremstilling:", Ringsteds tabel "Indhold / om høring" og
// Halsnæs' "FRA FAGUDVALG" (de tidligere udvalgs beslutninger).
const AFSNITSHOVED = "(?:Præsentation|Beskrivelse af sagen|Sagsbeskrivelse|Sagsfremstilling|Sagens indhold|Fremstilling|Indhold[ \\t]*\\n+[ \\t]*om høring|Forvaltningen indstiller|Administrationen indstiller|FRA FAGUDVALG)[ \\t]*:?[ \\t]*";
const LIMET = new RegExp(`\\n[ \\t]*\\n[ \\t]*${AFSNITSHOVED}(?:\\n[\\s\\S]*)?$`);
// Står der kun en overskrift (Roskildes "Fremstilling"), har PDF-læseren mistet beslutningen, og sagen vises som behandlet
const KUN_HOVED = new RegExp(`^\\s*${AFSNITSHOVED}$`);
// Dragør skriver alle udvalgenes beslutninger i ét afsnit (": BY-, MILJØ- OG KLIMAUDVALGET DEN 05-11-2026\nAnbefales …
// \n\n: ØKONOMIUDVALGET DEN 19-11-2026\nAnbefales over for KB."). Vi viser kun mødets egen (samme dato), ellers den sidste.
const UDVALGSHOVED = /^[ \t]*:[ \t]*[A-ZÆØÅ][^\n]*? DEN (\d{2})-(\d{2})-(\d{4})[ \t]*$/gm;
export function renBeslutning(t, dato = "") {
  // Helsingørs skillelinjer mellem afstemningerne ("--------------Radikale Venstre stillede …") bliver til linjeskift
  t = t.replace(LIMET, "").replace(/-{5,}/g, "\n");
  if (KUN_HOVED.test(t)) return "";
  const hoveder = [...t.matchAll(UDVALGSHOVED)];
  if (!hoveder.length) return t.trim();
  const blokke = hoveder.map((h, i) => ({ dato: `${h[3]}-${h[2]}-${h[1]}`, tekst: t.slice(h.index + h[0].length, hoveder[i + 1]?.index ?? t.length).trim() }));
  return (blokke.find((b) => b.dato === dato) || blokke.at(-1)).tekst;
}

export function berig(s) {
  // Står mødets beslutning inde i teksten, får den sit eget afsnit først (avis/beslutning.mjs)
  s.afsnit = medBeslutning(s).map((a) => (/beslutning/i.test(a.titel) ? a : { ...a, tekst: udenUnderskrift(a.tekst) }));
  const titel = renTitel(udenPraefiks(s.titel, KODER.get(s.kommune)));
  const find = (re) => s.afsnit.find((a) => re.test(a.titel));
  const resume = find(/^Resumé$/) || find(/^Problemstilling/) || find(/^Indstilling/) || s.afsnit[0];
  // Afsnittet, der hedder "Beslutning" (Aarhus: "BESLUTNINGER"), går forud for afsnit, der bare har ordet i titlen.
  // "Beslutningskompetence" (Halsnæs, Lyngby-Taarbæk) og "Tidligere beslutninger" (København) er ikke mødets beslutning.
  const besl = find(/^beslutning(?:er)?$/i) || find(/^(?!tidligere|principbeslutning|oversigt)(?!.*kompetence).*beslutning/i);
  let beslutning = besl ? besl.tekst.replace(/^[^\n]*beslutning[^\n]*den \d+\.? \w+ \d{4}\s*/i, "").trim() : "";
  // Rester, der ikke er en del af beslutningen: Lollands tabel "Behandlingsplan" (By, Øke, Bskf, x … og forklaringen),
  // der altid står efter beslutningen, og Aalborgs links "Læs sagsbeskrivelsen til punkt 9 (PDF)" og "Video til punkt 9"
  beslutning = beslutning.replace(/\n*^Behandlingsplan[ \t]*$[\s\S]*/m, "")
    .replace(/^[ \t]*(?:Læs sagsbeskrivelsen til punkt \d+ \(PDF\)|Video til punkt \d+)[ \t]*$/gm, "").replace(/\n{3,}/g, "\n\n");
  beslutning = renBeslutning(beslutning, s.dato);
  // Selve udfaldet: "Indstillingen blev godkendt med 37 stemmer mod 12" e.l.
  const UDFALD = "godkendt|vedtaget|anbefalet|tiltrådt|forkastet|nedstemt|udsat|oversendt|taget til efterretning|tilbagesendt|standset|trukket|drøftet";
  // (?<![a-zæøå]) sikrer, at "Ændringsforslaget blev forkastet" ikke læses som "Forslaget blev forkastet"
  const hoved = new RegExp(`(?<![a-zæøå])(Indstillingen|Den således ændrede indstilling|Medlemsforslaget|Forslaget|Sagen)\\b[^.\\n]*\\b(${UDFALD})\\b[^.\\n]*\\.`, "gi");
  const andet = new RegExp(`[^.:”"\\n]*\\b(blev|er|var)\\b[^.\\n]{0,60}\\b(${UDFALD})\\b[^.\\n]*\\.`, "gi");
  // Afstemninger om ændringsforslag kommer ofte før selve afgørelsen og springes over
  // Uden for København står sagsfremstillingen og tidligere møder tit i samme tekst; et udfald dér er ikke mødets
  const egen = erKK(s) ? beslutning : udenHistorik(beslutning);
  let m = [...egen.matchAll(hoved)][0] || [...egen.matchAll(andet)].find((x) => !/ændringsforslag/i.test(x[0]));
  // Andre kommuner skriver beslutninger anderledes, fx flere afstemninger efter hinanden ("Forslaget er dermed
  // forkastet" om et ændringsforslag, derefter budgettet). Der viser vi kun et kort udfald, når der er præcis én
  // afstemning og ingen ændringsforslag; ellers vises beslutningens egen tekst.
  if (!erKK(s) && ([...egen.matchAll(hoved)].length + [...egen.matchAll(andet)].length !== 1 || /ændringsforslag/i.test(egen))) m = null;
  // Andre kommuner skriver stemmerne lige før afgørelsen på samme linje ("(A), (B) og Helge Bo Jensen (Ø) Den samlede
  // indstilling blev godkendt."); navne og partibogstaver foran selve afgørelsen skæres fra
  // PDF-afkrydsningen "X Supplerende sagsfremstilling x" (også "… X X" og uden X) kan også stå foran
  const udenStemmer = (t) => t.replace(/(?:\b[xX]\s+)*Supplerende sagsfremstilling(?:\s+[xX]\b)*\s*/g, "").replace(/^(?:[^().]*\([A-ZÆØÅ]{1,2}\)[,\s]*(?:og\s+)?)+/, "");
  let udfaldTekst = m ? udenStemmer(m[0].trim()).replace(/^./, (c) => c.toUpperCase()) : "";
  // "… sættes på pause, indtil et nyt kommissorium / er vedtaget.": midt i en sætning er det ikke et udfald
  if (m && /^\s*\p{Ll}/u.test(m[0]) && !/(?:^|[.:!?)”"])\s*$/.test(egen.slice(0, m.index))) { m = null; udfaldTekst = ""; }
  // Uden et klart udfald: den sidste sætning, der siger, hvad der blev besluttet ("Godkendte indstillingen."). Den første
  // er tit et ændringsforslag eller et mindretal ("(Ø) kunne ikke godkende"), så dem springer vi over.
  // En tom linje skiller også sætninger (Aalborgs "Takster …\n\nGodkendt" uden punktum), og en sætning slutter kun før
  // et stort bogstav, så "evt." og "den 16. november" ikke skærer den over.
  const sidsteUdfald = (t) => t.replace(/(?:\b[xX]\s+)*Supplerende sagsfremstilling(?:\s+[xX]\b)*\s*/g, "").split(/\n\s*\n/).flatMap((p) => p.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-ZÆØÅ"”])/))
    .map((x) => udenStemmer(x).trim()).filter((x) => x.length < 260 && /\b(godkend|vedt[ao]g|anbefal|tiltr[åa]d|forkast|nedstem|oversend|taget til efterretning|besluttede)/i.test(x)
      && !/ændringsforslag|^\(|^(?:vi|jeg|vores|min|mindretal\w*|protokol\w*|stemmeforklaring)\b|kunne ikke|stemte (imod|for)|undlod/i.test(x)).at(-1)?.replace(/^./, (c) => c.toUpperCase()) || "";
  const fremtid = s.dato >= IDAG;
  const status = s.type === "referat" && beslutning ? "besluttet" : fremtid ? "kommer" : "behandlet";
  // Udfaldet og, uden for København, afstemningerne læst af beslutningen (avis/udfald.mjs og avis/stemmer.mjs). Tallene
  // bruges kun, når de passer til udfaldet
  const om = { titel, byraad: erByraad(s.udvalg), dato: s.dato };
  const laest = status === "besluttet" ? laesUdfald(beslutning, { forslag: ER_FORSLAG.test(titel), dato: s.dato, budget: erBudget2(titel, s.udvalg) }) : null;
  const hovedstemme = laest && !erKK(s) ? hovedafstemning(laest, om) : null;
  // Er der også stemt om andet, er det beslutningen om selve sagen, der vises, og ikke det første forslag, der faldt
  // ("Det … fremsatte forslag om udvalgshenvisning … blev forkastet med 36 stemmer mod 18")
  // Er der flere nummererede punkter, end der er læst en afgørelse om, vises beslutningen i stedet, så intet punkt bliver væk
  const NR = /^\s*(?:ad|at|punkt|pkt|indstillingspunkt|indstillingens punkt)\.?\s*\d/gim, punkter = laest ? egen.split("\n").filter((x) => x.match(NR) && !/afstemning/i.test(x)).length : 0;
  const mangler = punkter > 1 && !laest.side && laest.saetninger.filter((x) => x.match(NR)).length < punkter;
  const omSagen = laest && !mangler && (laest.stemmer.length || laest.side || laest.iUdvalgOrd || laest.udsatOrd) ? udfaldssaetning(laest, hovedstemme) : "";
  // eller et partis egne ord ("Partierne arbejder for en fossilfri havn, som det er vedtaget af et flertal")
  const kendt = (t) => laest.saetninger.some((x) => x.replace(/\s+/g, " ").includes(t.replace(/\s+/g, " ").slice(0, 50)));
  // "Indstillingens 1. at-punkt blev godkendt …": punktummet efter tallet skar begyndelsen af, så der stod "At-punkt blev godkendt"
  if (/^at-punkt/i.test(udfaldTekst)) udfaldTekst = (laest && udfaldssaetning(laest, hovedstemme)) || beslutning.match(/(?:Indstillingens?|Medlemsforslagets?) \d+\.(?:\s*(?:-|–|og|,)\s*\d+\.)*\s+at-punkt[^.\n]*\./i)?.[0] || udfaldTekst;
  // Budgettet er vedtaget, også når det er et ændringsforslag, der gjorde det; så siger borgmesterens "budget 2027-2030 nu er vedtaget" mere
  const budget = laest && erBudget(titel, om.byraad, s.dato);
  if (udfaldTekst && omSagen && !(budget && !erSideforslag(udfaldTekst)) && (laest.andetForslag || erSideforslag(udfaldTekst) || !kendt(udfaldTekst))) udfaldTekst = omSagen;
  // Faldt et af punkterne, står det også ("1. Taget til efterretning. 2. Ikke godkendt.")
  if (udfaldTekst && laest?.nej && laest.saetninger.length > 1 && kendt(udfaldTekst) && (laest.ja || laest.anbefalet || !/\bikke\b|forkast|afvis|afsl|fald|nedstem/i.test(udfaldTekst))) udfaldTekst = udfaldssaetning(laest, hovedstemme);
  const etiket = laest ? udfaldEtiket({ ...om, udvalg: s.udvalg, beslutning, tekst: udfaldTekst, laest, hoved: hovedstemme }) : "";
  const taelt = hovedstemme && passerTal(etiket, hovedstemme.tal) ? hovedstemme.tal : null;
  // København: står der flere afstemninger om sagen med forskellige tal (et at-punkt ad gangen), er ingen af dem sagens
  const sagstal = laest ? laest.stemmer.filter((v) => v.slags === "sag" && v.tal).map((v) => `${v.tal.for}-${v.tal.imod}`) : [];
  const kkTal = () => { const t = stemmetal(beslutning.slice(Math.max(0, beslutning.indexOf(udfaldTekst.slice(0, 60))))); return t && new Set(sagstal).size < 2 && passerTal(etiket, t) ? t : null; };
  // Partiernes stemmer står lige efter afgørelsen: "For: Ø, F og A\nImod: Å" eller "For stemte: …\nImod stemte: …"
  const hovedAfst = !erKK(s) ? taelt && { for: hovedstemme.for?.hvem || [], imod: hovedstemme.imod?.hvem || [], undlod: hovedstemme.undlod?.hvem || [] }
    : udfaldTekst ? tjekkede(afstemninger(beslutning), stemmetal, s.udvalg).find((a) => a.om && (udfaldTekst.includes(a.om.slice(0, 40)) || m?.[0].includes(a.om.slice(0, 40)) && udfaldTekst.slice(0, 40) === udenStemmer(m[0].trim()).slice(0, 40))) : null;
  const navne = (l) => l.map((x) => x.b || x.navn).join(", ");
  // Stemmetallet hentes fra selve afgørelsen; tidligere afstemninger i referatet kan være om ændringsforslag
  const tal = !erKK(s) ? taelt : status === "besluttet" && /stemmer i?mod/i.test(udfaldTekst) ? kkTal() : null;
  // Tallet og partierne skal være fra samme afstemning: står der to i afgørelsen, kan tallet være fra den ene og partierne fra den anden
  const stemmer = new Set(sagstal).size < 2 && hovedAfst && (hovedAfst.for.length || hovedAfst.imod.length) && (!erKK(s) || passerPartier(hovedAfst, tal, s.udvalg))
    ? { for: navne(hovedAfst.for), imod: navne(hovedAfst.imod), undlod: navne(hovedAfst.undlod) } : null;
  const laengde = s.afsnit.reduce((n, a) => n + a.tekst.length, 0);
  const vaegt = !erKK(s)
    ? (/^(Byrådet|Kommunalbestyrelsen|Økonomi)/i.test(s.udvalg) ? 3 : /(råd|rådet|nævn)$/i.test(s.udvalg) ? 1 : 2)
    : VAEGT[s.udvalg] ?? (/musikudvalg|Rådet for|kunst|legat/i.test(s.udvalg) ? 0 : erLokaludvalg(s.udvalg) ? 1 : 2);
  const alder = Math.max(0, (d(IDAG) - d(s.dato)) / 864e5);
  const rutine = RUTINE.test(titel);
  // Vægten (byrådet 3, udvalg 2, lokaludvalg og råd 1) halveres på ca. fem dage, så en ny udvalgssag slår en byrådssag
  // efter 2-3 dage og ikke først efter 17 (Asger 9/12-2026: noget nyt hver dag). Byrådet vejer stadig mest de første dage.
  const score = vaegt * 10 * Math.exp(-alder / 7) + Math.min(laengde / 800, 8) + (beslutning ? 3 : 0) - alder * 0.6 - (rutine ? 25 : 0);
  const dek = resume ? saetninger(renDek(resume.tekst.replace(/^Indstilling[^\n]*\n*/i, "").trim(), s.udvalg), 300) : "";
  const indst = find(/^Indstilling/)?.tekst || "";
  const videre = find(/^Videre proces/i);
  return {
    ...s, titel, beslutning, udfald: udfaldTekst, stemmer, status, vaegt, score, rutine, dek,
    // Kort beslutning til mails og Min avis, når der ikke er et klart udfald (mest andre kommuner)
    kortBesl: status === "besluttet" && !udfaldTekst ? udenStemmer(omSagen || sidsteUdfald(egen) || kortBeslutning(beslutning, 180, erKK(s) ? undefined : taelt)).replace(/^./, (c) => c.toUpperCase()) : "",
    // Statuslinjen på sagssiden uden et klart udfald: beslutningen forkortet, men begynder den med ændringsforslag, den
    // sidste sætning, der siger, hvad der blev besluttet. Før viste Lollands elkedel "Enhedslisten fremsatte følgende
    // ændringsforslag …", og udfaldet ("Sagens oprindelige indstilling: Godkendt.") blev skåret væk efter 520 tegn.
    statusTekst: status === "besluttet" && !udfaldTekst ? (() => {
      if (omSagen) return `${omSagen}${taelt && !/\d+\s+(?:for|i?mod|stemmer)\b/i.test(omSagen) ? ` ${taelt.for} stemte for, ${taelt.imod} imod${taelt.undlod ? ` og ${taelt.undlod} undlod at stemme` : ""}.` : ""}`;
      const k = kortBeslutning(erKK(s) ? beslutning : udenHistorik(beslutning), 520, erKK(s) ? undefined : taelt).replace(/^(?:[xX]\s+)*Supplerende sagsfremstilling(?:\s+[xX]\b)*\s*/, "");
      if (!/ændringsforslag/i.test(k.slice(0, 80))) return k;
      // Kun ændringsforslaget er afgjort i teksten (Varde sætter krydser i en tabel, der ikke kan læses): så siger siden det og
      // viser hverken forslagets ordlyd eller et mindretals udtalelse, som var de beslutningen
      return sidsteUdfald(egen) || (laest.side === "nej" && !laest.klar && !laest.sideJa && !/\bbeslut(?:tede|ter|tet)\b/i.test(beslutning) ? "Ændringsforslaget faldt. Referatet siger ikke klart, hvad der så blev besluttet." : k);
    })() : "",
    tal,
    emner: emnerFor(`${titel} ${dek}`), emnerTitel: emnerFor(titel),
    punkter: indstillingPunkter(indst), videre: videreTil(indst), naeste: videre ? saetninger(videre.tekst, 260) : "",
    afstemninger: s.type !== "referat" ? [] : erKK(s) ? tjekkede(afstemninger(beslutning), stemmetal, s.udvalg)
      : (laest?.stemmer || []).map((v) => ({ om: v.om, vandt: v.vandt, aendring: v.slags === "side", tal: v.tal, for: v.for?.hvem || [], imod: v.imod?.hvem || [], undlod: v.undlod?.hvem || [], hoved: v === hovedstemme })),
    laest, hovedstemme,
    frist: hoeringsfrist(s.afsnit.map((a) => a.tekst).join("\n")), hoering: iHoering(`${indst}\n${videre?.tekst || ""}\n${beslutning}`),
    url: `sag/${slug(s.id)}.html`,
    udvalgUrl: !erKK(s) ? `kommune/${KOMMUNE[s.kommune]?.slug || slug(s.kommune)}/${slug(s.udvalg)}.html`
      : `${erLokaludvalg(s.udvalg) ? "bydel" : "udvalg"}/${slug(erLokaludvalg(s.udvalg) ? bydel(s.udvalg) : s.udvalg)}.html`,
  };
}
const publicerbar = (s) => !STOEJ.test(renTitel(s.titel)) && !/fortrolig/i.test(s.titel) && s.afsnit.reduce((n, a) => n + a.tekst.length, 0) > 250;
// En sag, der allerede har haft en side: kun kravet om tekstens længde springes over
const udgivetFoer = (s) => !STOEJ.test(renTitel(s.titel)) && !/fortrolig/i.test(s.titel);

// ---------- Skabeloner ----------
// Menuen er den fælles bjælke øverst og fanerne nederst på telefonen (glasMenu i avis/nyforside.mjs), Asger 27/12-2026.
// TOPRAAD: kommunens øverste råd ("Byrådet" eller "Kommunalbestyrelsen"), der står, hvor København har Borgerrepræsentationen.
const TOPRAAD = new Map();
const cur = (on) => (on ? ' aria-current="page"' : "");
// data-id kun i de fælles filer (rod "/"), hvor siden selv markerer sit punkt; sider med eget hoved er uændrede
const did = (rod, id) => (rod === "/" ? ` data-id="${id}"` : "");
// Ikoner i avisens egne sider (fx "Find din kommune")
const IKON = {
  hjem: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  emner: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  soeg: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  ugen: '<rect x="5" y="8" width="14" height="12" rx="2"/><path d="M7.5 5h9"/>',
  kalender: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  sted: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  mere: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  erhverv: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8v1.7"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
};
const ikon = (n) => `<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${IKON[n]}</svg>`;
// Kommunevælgeren: siden har kun København, den aktuelle kommune og "Alle kommuner". Resten af de åbne kommuner hentes
// fra kommune/aabne.json, første gang vælgeren åbnes (se side()), så en ny kommune ikke ændrer alle ~17.000 sider.
// data-kommune bruges til at huske valget.
const kommuneValg = (rod, k) => [{ navn: "København", slug: "koebenhavn" }, ...(k && k.slug !== "koebenhavn" ? [k] : [])].map((u) =>
  `<a href="${rod}${u.slug === "koebenhavn" ? "index.html" : `kommune/${u.slug}.html`}" data-kommune="${u.slug}"${cur((k?.slug || "koebenhavn") === u.slug)}>${esc(u.navn)}</a>`)
  .join("") + `<a href="${rod}kommune/" data-alle>Alle kommuner</a>`;

// Avishovedet og sidefoden. På de fleste sider sætter serveren dem ind fra en fælles fil (del/, server-side include),
// så en ændring i menuen kun kræver én fil uploadet pr. kommune i stedet for alle sider. Forsiderne har dem stadig selv,
// fordi deres hoved viser dagens dato. Serveren skal kunne sætte filerne ind (.htaccess: Options +Includes),
// og del/ skal ligge på serveren, før siderne bruger dem; derfor skrives del/ altid, og siderne bruger dem kun, når
// SIDER_MED_FAELLES er sand. FAELLES=0/1 i miljøet tilsidesætter den (fx FAELLES=0 for at bygge alle sider som før).
const SIDER_MED_FAELLES = true;
const FAELLES = process.env.FAELLES ? process.env.FAELLES !== "0" : SIDER_MED_FAELLES;
const delteHoveder = new Map();
// assets/konto.js (2/12-2026): login foran avisen og linjen "Bekræft din e-mail" øverst, når man er logget ind uden at have bekræftet.
const rivPapir = (rod) => `<script src="${rod}assets/konto.js" defer></script>
`; // Riv op-åbningen (papir og lyd) er fjernet 6/12-2026; kun kontoscriptet er tilbage
const avishoved = (rod, aktiv, kommune) => `${rivPapir(rod)}${LOGO_SYMBOL}${glasMenu({ rod, aktiv: rod === "/" ? "" : aktiv, k: kommune, did: (id) => did(rod, id), esc })}
`;
const sidefod = (rod) => `<footer class="foot">
  <div class="wrap">
    ${logo(110, 34)}
    <p>Sagsvagt bygger på kommunernes offentlige dagsordener og referater. Læs altid den originale sag.</p>
    <nav aria-label="Om Sagsvagt"><a href="${rod}om.html">Om Sagsvagt</a><a href="${rod}priser.html">Priser</a>${naarAaben(`<a href="${rod}erhverv.html">Erhverv</a>`)}<a href="${rod}boks.html">Sæt Sagsvagt på din hjemmeside</a><a href="${rod}salgsbetingelser.html">Salgsbetingelser</a><a href="${rod}privatliv.html">Privatliv</a></nav>
    <p>Sagsvagt · CVR 46841514 · Ørestads Boulevard 59C, 2. 226, 2300 København S</p>
  </div>
</footer>
`;
// De fælles filer: ét hoved pr. kommune, der har sider, og én sidefod. Links går fra roden (/), så de virker i alle mapper.
let forsidePapir = null; // papirforsidens to dele, sat af byg() (avis/forside.mjs)
async function bygFaelles() {
  await rm(join(ROD, "del"), { recursive: true, force: true });
  await mkdir(join(ROD, "del"), { recursive: true });
  for (const [slugK, k] of delteHoveder) await writeFile(join(ROD, "del", `hoved-${slugK}.html`), avishoved("/", "", k));
  // Min avis (min/index.html) henter det fælles glaspanel herfra
  await writeFile(join(ROD, "del", "glasmenu.html"), glasMenu({ rod: "/", aktiv: "min", esc }) /* "min": Mig er tændt */);
  // Kommunernes midte (hovedbyen fra avis/natkort-steder.json), så adresseforslagene i Min avis kommer fra læserens kommune først
  try { const st = JSON.parse(await readFile(join(ROD, "avis", "natkort-steder.json"), "utf8"));
    await writeFile(join(ROD, "assets", "kommune-midte.json"), JSON.stringify(Object.fromEntries(Object.entries(st).map(([k, v]) => [k, [+v.lat.toFixed(4), +v.lon.toFixed(4)]])))); } catch {}
  await writeFile(join(ROD, "del", "fod.html"), sidefod("/"));
  // Menuen nederst på sagsvagt.dk's forside (vagt.html): avisen og alle kommuner står først
  await writeFile(join(ROD, "del", "menu.html"), glasMenu({ rod: "/", esc, nat: false, top: false }) /* samme fire faner på telefonen; forsiden har ingen nattilstand, så knappen er der ikke (Testpipeline 7/12-2026) */);
  if (forsidePapir) for (const [navn, html] of Object.entries(forsidePapir)) await writeFile(join(ROD, "del", `forside-${navn}.html`), html);
  // Forsidens (vagt.html) stilark sat direkte ind i siden, så browseren ikke skal hente fire filer, før den kan tegne (Testpipeline 7/12-2026:
  // ca. 300 ms hver på mobil). Filerne i assets/ er stadig dem, man retter i; adresserne i url() gøres absolutte, fordi siden ligger i roden.
  // stil-foer kommer før sidens egen <style>, stil-efter efter den, så rækkefølgen er som før.
  const indlejr = async (filer) => `<style>\n${(await Promise.all(filer.map(async (f) => (await readFile(join(ROD, f), "utf8"))
    // Relative url() bliver absolutte, så de virker fra vagt.html. En data-URI springes helt over: url() inde i den (fx SVG-filteret
    // url(%23n) i riv.css) peger på noget i selve billedet og må ikke røres (Testpipeline 8/12-2026: flaget blev sort uden korn).
    .replace(/url\((["'])data:.*?\1\)|url\((["']?)(?![a-z]+:|\/|#|%23)([^)"']+)\2\)/gi, (hel, _d, q, u) => u === undefined ? hel : `url(${q}/${f.slice(0, f.lastIndexOf("/") + 1)}${u}${q})`)))).join("\n")}</style>\n`;
  await writeFile(join(ROD, "del", "vagt-stil-foer.html"), await indlejr(["assets/fonts/montserrat.css", "assets/riv.css"]));
  await writeFile(join(ROD, "del", "vagt-stil-efter.html"), await indlejr(["assets/forside.css", "assets/stilren.css", "assets/gadesoeg.css"]));
  // Prøveside til at tjekke, at serveren sætter filerne ind: https://sagsvagt.dk/del/proeve.html skal vise sidefoden
  await writeFile(join(ROD, "del", "proeve.html"), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Prøve</title>\n<!--#include virtual="/del/fod.html" -->\n`);
  console.log(`Fælles filer: ${delteHoveder.size} avishoveder og én sidefod i del/ (${FAELLES ? "siderne bruger dem" : "siderne bruger dem ikke endnu"})`);
}

// Avisen kræver login (Asger 2/12-2026). login: har browseren ikke været logget ind, dækkes siden af et login-lag som en
// betalingsmur. Siden bliver liggende i stedet for at sende videre til login, så Google stadig kan finde avisens forsider
// (3/12-2026). Laget står i selve HTML'en og vises af CSS, så snart det lille script har sat "laast" (før siden tegnes):
// bygget af det udskudte assets/konto.js kom det sent og gjorde Lighthouses LCP ustabil (5,1 s hver anden gang, 3/12-2026).
// konto.js gør kun resten af siden utilgængelig for tastatur og skærmlæser og viser laget, hvis sessionen er udløbet.
// Hvilket sidehoved (Asger 6/12-2026): "ude" på alle sider, når browseren ikke er logget ind. Så viser avis.css design ét
// (logo, menuen og Log ind i én række som på sagsvagt.dk's forside); logget ind står avisens hoved i to etager.
// Nattilstand (sv-tema) sættes af TEMA i avis/tema.mjs, før siden tegnes; uden eget valg er siden lys.
const UDE = `<script>try{localStorage.getItem("sv-inde")||document.documentElement.classList.add("ude")}catch(e){}</script>`;
// Login-væggen med lukkeknap og smagsprøve (Asger 7/12-2026): krydset (eller Escape) lukker væggen, og så kan man læse
// den første del af avisen. Under den toner siden ud, og samme kort står der igen med Log ind, Skriv dig op og mandagsmailen
// med kun e-mail. Lukket huskes i fanen (sessionStorage "sv-smag"), så næste side straks viser smagsprøven. konto.js gør resten.
// Kortet følger avisens Apple-stil (variablerne fra avisforside.css, med de lyse farver som reserve på de ældre sider).
const LOGIN_FOER = `<script>try{localStorage.getItem("sv-inde")||document.documentElement.classList.add(sessionStorage.getItem("sv-smag")?"smag":"laast")}catch(e){}</script>
<style>html.laast,html.laast body{overflow:hidden}html.laast body::after{content:"";position:fixed;inset:0;z-index:90;background:rgba(14,15,20,.42);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.login-lag{display:none}html.laast .login-lag{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto}
html.smag main{position:relative;max-height:max(900px,140vh);overflow:clip}
html.smag main::after{content:"";position:absolute;left:0;right:0;bottom:0;height:300px;background:linear-gradient(to bottom,transparent,var(--bund,#EEE8DE) 85%);pointer-events:none}
html.smag .login-lag.flyttet{display:flex;justify-content:center;position:relative;z-index:2;margin:-120px 0 64px;padding:0 16px}
.ll-kort{position:relative;width:min(420px,100%);margin:auto;background:var(--flade,#FCFBF8);color:var(--tekst,#0E0F14);border-radius:22px;padding:36px 24px 24px;box-shadow:inset 0 0 0 1px var(--kant,rgba(14,15,20,.08)),0 30px 80px -24px rgba(0,0,0,.55);text-align:center;font:16px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,"Segoe UI",sans-serif}
html.smag .ll-kort{box-shadow:inset 0 0 0 1px var(--kant,rgba(14,15,20,.08)),0 20px 50px -30px rgba(0,0,0,.35)}
.login-lag h2{margin:0 8px 22px;font:700 1.75rem/1.12 ui-rounded,"SF Pro Rounded",-apple-system,system-ui,sans-serif;letter-spacing:-.025em;color:inherit;text-wrap:balance}
html.laast .ll-smag,html.smag .ll-mur,html.smag .ll-luk{display:none}
.ll-knapper{display:flex;flex-direction:column;gap:10px}
.ll-knapper a{display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:999px;font:600 1rem ui-rounded,"SF Pro Rounded",-apple-system,system-ui,sans-serif;text-decoration:none;background:var(--tekst,#0E0F14);color:var(--flade,#FCFBF8)}
.ll-knapper a.linje{background:transparent;color:inherit;box-shadow:inset 0 0 0 1.5px currentColor}
.ll-knapper a:hover{background:var(--vin,#8A2430);color:var(--paa-vin,#FCFBF8);box-shadow:none}
.ll-luk{position:absolute;top:10px;right:10px;width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:inherit;cursor:pointer}
.ll-luk:hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.ll-mail{margin-top:22px;padding-top:20px;border-top:1px solid var(--kant,rgba(14,15,20,.1));text-align:left}
.ll-mail>label:not(.ll-ja){display:block;margin:0 4px 8px;font-weight:600;font-size:.9375rem}
.ll-rad{display:flex;gap:8px}
.ll-rad input{flex:1;min-width:0;height:46px;padding:0 16px;border:0;border-radius:999px;background:var(--flade-2,#F6F3EE);box-shadow:inset 0 0 0 1px var(--kant,rgba(14,15,20,.12));color:inherit;font:inherit}
.ll-rad button{height:46px;padding:0 18px;border:0;border-radius:999px;background:var(--vin,#8A2430);color:var(--paa-vin,#FCFBF8);font:600 1rem ui-rounded,"SF Pro Rounded",-apple-system,system-ui,sans-serif;cursor:pointer}
.ll-ja{display:flex;gap:10px;align-items:flex-start;margin:8px 4px 0;font-size:.8125rem;line-height:1.4;color:var(--graa,#56535A);cursor:pointer}
.ll-ja input{flex:none;width:20px;height:20px;margin:0;accent-color:var(--vin,#8A2430)}
.ll-svar{margin:10px 4px 0;font-size:.875rem;font-weight:600}.ll-svar:empty{display:none}.ll-svar.fejl{color:var(--vin,#8A2430)}
.login-lag a:focus-visible,.login-lag button:focus-visible,.login-lag input:focus-visible{outline:3px solid var(--vin,#8A2430);outline-offset:2px}
@media print{.login-lag,html.laast body::after,html.smag main::after{display:none}html.smag main{max-height:none}}</style>`;
const SAMTYKKE = "Ja tak, Sagsvagt må sende mig mandagsmailen og andre informationer på mail om nye funktioner, Plus, Pro og arrangementer. Jeg kan sige nej igen når som helst.";
// Teksten ved fluebenet er den samme som i tilmeldingen (vagt.html) og SAMTYKKE_TEKST i api/_bootstrap.php
const loginLag = (sti, kommune = "København") => `<div class="login-lag" id="login-lag" role="dialog" aria-modal="true" aria-labelledby="login-lag-h"><div class="ll-kort">`
  + `<button class="ll-luk" type="button" aria-label="Luk og se et udsnit af avisen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`
  + `<h2 id="login-lag-h"><span class="ll-mur">Log ind for at læse avisen</span><span class="ll-smag">Læs resten af avisen</span></h2>`
  + `<div class="ll-knapper"><a href="/min/?til=${encodeURIComponent("/" + sti)}">Log ind</a><a class="linje" href="/vagt.html?fra=avis#tilmeld">Skriv dig op</a></div>`
  + `<form class="ll-mail" data-kommune="${kommune.replace(/"/g, "")}" novalidate><label for="ll-email">Eller få ugens sager i ${kommune} på mail om mandagen</label>`
  + `<div class="ll-rad"><input id="ll-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="Din e-mail" required><button type="submit">Send</button></div>`
  + `<input type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">`
  + `<label class="ll-ja"><input type="checkbox" name="samtykke"><span>${SAMTYKKE}</span></label><p class="ll-svar" role="status" aria-live="polite"></p></form></div></div>\n`;
// Standard-delebilledet: 1200×630 JPEG på 32 KB. Den gamle PNG (1920×1080, 652 KB) var for tung til WhatsApp (teknisk gennemgang, fund 8).
const OG_BILLEDE = "assets/og-billede.jpg";
function side({ titel, beskrivelse, sti, rod, indhold, aktiv = "", ogType = "website", ogBillede = "", kommune = null, noindex = false, login = false, jsonld = null }) {
  const canonical = SITE_URL + sti;
  const udgave = kommune?.navn || "";
  const kanDele = aktiv !== "forside" && aktiv !== "k-forside", faelles = FAELLES && kanDele;
  if (kanDele) delteHoveder.set(kommune?.slug || "koebenhavn", kommune);
  return `<!doctype html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${UDE}${login ? `\n${LOGIN_FOER}` : ""}${noindex ? '\n<meta name="robots" content="noindex">' : ""}
<title>${esc(titel)}</title>
<meta name="description" content="${esc(beskrivelse)}">
<link rel="canonical" href="${canonical}">
${TEMA}
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(titel)}">
<meta property="og:description" content="${esc(beskrivelse)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE_URL}${ogBillede || OG_BILLEDE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta property="og:locale" content="da_DK">
<link rel="icon" href="${rod}favicon.ico" sizes="48x48">
<link rel="icon" href="${rod}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${rod}apple-touch-icon.png">
<link rel="manifest" href="${rod}site.webmanifest">
<link rel="preload" href="${rod}assets/fonts/montserrat-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${rod}assets/fonts/montserrat.css">
<link rel="stylesheet" href="${rod}assets/avis.css">
<link rel="stylesheet" href="${rod}assets/grafik.css">
<script>try{if(!/^(localhost|127[.])/.test(location.hostname)&&navigator.doNotTrack!=="1"){var f=new URLSearchParams(location.search).get("fra"),r=document.referrer&&new URL(document.referrer).hostname;fetch("/api/besoeg.php",{method:"POST",keepalive:true,headers:{"Content-Type":"text/plain"},body:JSON.stringify({s:location.pathname,k:(f||(r&&r!==location.hostname?r:"")).slice(0,60)})}).catch(function(){})}}catch(e){}</script>
<link rel="alternate" type="application/rss+xml" title="Sagsvagt: København" href="${SITE_URL}feed/alle.xml">${jsonld ? `\n<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body${faelles && aktiv ? ` data-aktiv="${esc(aktiv)}"` : ""}>
${login ? loginLag(sti, kommune?.navn) : ""}<a class="spring" href="#indhold">Spring til indholdet</a>
${faelles ? `<!--#include virtual="/del/hoved-${kommune?.slug || "koebenhavn"}.html" -->\n` : avishoved(rod, aktiv, kommune)}<main id="indhold">
${indhold}
</main>
${faelles ? `<!--#include virtual="/del/fod.html" -->\n` : sidefod(rod)}<script>${faelles && aktiv ? `/* Menuen kommer fra den fælles fil: tænd den fane, siden hører til */
(function(){var a=document.body.dataset.aktiv;document.querySelectorAll("[data-id]").forEach(function(x){if(x.dataset.id.split(" ").indexOf(a)>=0)x.setAttribute("aria-current","page")})})();
` : ""}/* "Vis flere" under forsidens gitter: de næste sager; knappen forsvinder, når alle er vist */
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".vis-flere");if(!b)return;var l=b.previousElementSibling.querySelectorAll(".gk[hidden]");for(var i=0;i<l.length&&i<+b.dataset.vis;i++)l[i].hidden=false;if(l.length<=+b.dataset.vis)b.remove()});
/* Lange lister (flereListe i avis/byg.mjs): de første sager vises, resten skjules her med en klasse bag "Vis 20 mere af 143".
   Uden JavaScript står alle sager der. Et #anker til en skjult sag viser listen frem til den. */
(function(){var T=function(b,n){var t=+b.dataset.trin;b.textContent=n>t?"Vis "+t+" mere af "+n:n>1?"Vis de sidste "+n:"Vis den sidste"};
function vis(l,n){var s=l.querySelectorAll(":scope>.flere-skjult"),b=l.nextElementSibling;for(var i=0;i<s.length&&i<n;i++)s[i].classList.remove("flere-skjult");if(s.length<=n)b.remove();else T(b,s.length-n);return s[0]}
document.querySelectorAll(".flere-liste").forEach(function(l){var v=+l.dataset.vis,k=l.children;if(k.length<=v)return;for(var i=v;i<k.length;i++)k[i].classList.add("flere-skjult");var b=document.createElement("button");b.type="button";b.className="flere-knap";b.dataset.trin=v;l.after(b);T(b,k.length-v)});
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".flere-knap");if(!b)return;var f=vis(b.previousElementSibling,+b.dataset.trin),a=f&&f.querySelector("h2 a, h3 a");if(a)a.focus({preventScroll:true})});
function anker(){var e=location.hash&&document.getElementById(decodeURIComponent(location.hash.slice(1))),h=e&&e.closest(".flere-skjult");if(!h)return;var l=h.parentNode;vis(l,[].indexOf.call(l.querySelectorAll(":scope>.flere-skjult"),h)+1);e.scrollIntoView()}
addEventListener("hashchange",anker);anker()})();
/* "Mere" (menu og tab-bjælke) lukker ved klik udenfor, på et punkt eller med Escape */
document.addEventListener("click",function(e){document.querySelectorAll("details.mere[open],details.tab-mere[open]").forEach(function(d){if(!d.contains(e.target)||e.target===d||e.target.closest("div a"))d.open=false})});
document.addEventListener("keydown",function(e){if(e.key==="Escape")document.querySelectorAll("details.mere[open],details.tab-mere[open]").forEach(function(d){d.open=false;d.querySelector("summary").focus()})});
/* Kommunevælgeren henter de åbne kommuner fra kommune/aabne.json første gang, den åbnes (toggle bobler ikke, derfor capture) */
document.addEventListener("toggle",function(e){var d=e.target,a=d.open&&!d.dataset.hentet&&d.querySelector&&d.querySelector("a[data-alle]");if(!a)return;d.dataset.hentet=1;var rod=a.getAttribute("href").slice(0,-8),nu=d.querySelector("a[data-kommune][aria-current]");nu=nu&&nu.dataset.kommune;fetch(rod+"kommune/aabne.json").then(function(r){return r.json()}).then(function(l){d.querySelectorAll("a[data-kommune]").forEach(function(x){x.remove()});l.forEach(function(u){var x=document.createElement("a");x.href=rod+(u.slug==="koebenhavn"?"index.html":"kommune/"+u.slug+".html");x.dataset.kommune=u.slug;x.textContent=u.navn;if(u.slug===nu)x.setAttribute("aria-current","page");a.parentNode.insertBefore(x,a)})}).catch(function(){d.dataset.hentet=""})},true);
/* Husk kommunen (valgt i kommunevælgeren eller åbnet på dens forside); Københavns forside viser så vejen dertil */
try{var K="svKommune";document.addEventListener("click",function(e){var a=e.target.closest("a[data-kommune]");if(a)localStorage.setItem(K,JSON.stringify({s:a.dataset.kommune,n:a.textContent}))});${aktiv === "k-forside" ? `
localStorage.setItem(K,${JSON.stringify(JSON.stringify({ s: kommune.slug, n: kommune.navn }))});` : ""}${aktiv === "forside" ? `
var v=JSON.parse(localStorage.getItem(K)||"null");if(v&&/^[a-z-]+$/.test(v.s)&&v.s!=="koebenhavn"){var p=document.createElement("p"),l=document.createElement("a");p.className="wrap din-kommune";l.href="kommune/"+v.s+".html";l.textContent="Gå til din kommune: "+v.n;p.appendChild(l);document.querySelector("main").prepend(p)}` : ""}}catch(e){}</script>
</body>
</html>
`;
}

const kicker = (s, rod, medUdvalg = true) => {
  const st = s.status === "besluttet" ? `<span class="status besluttet">Besluttet ${kortDato(s.dato)}</span>`
    : s.status === "kommer" ? `<span class="status kommer">På dagsordenen ${kortDato(s.dato)}</span>`
    : `<span class="status">Behandlet ${kortDato(s.dato)}</span>`;
  const hvor = !erKK(s) ? `${s.udvalg}, ${s.kommune}` : erLokaludvalg(s.udvalg) ? `${bydel(s.udvalg)} Lokaludvalg` : s.udvalg;
  return `<p class="kicker">${st}${medUdvalg ? `, <a href="${rod}${s.udvalgUrl}">${esc(hvor)}</a>` : ""}${hoeringsMaerke(s, IDAG)}</p>`;
};
const hvorNavn = (u) => (erLokaludvalg(u) ? `${bydel(u)} Lokaludvalg` : u);
const stor = (t) => t.replace(/^./, (c) => c.toUpperCase());
// Emnet linker til emnesiden i sagens egen kommune (København: emne/, fx Viborg: kommune/viborg/emne/)
const emneSti = (s) => (erKK(s) ? "emne/" : `kommune/${KOMMUNE[s.kommune]?.slug || slug(s.kommune)}/emne/`);
const emneLinks = (s, rod) => s.emner.length
  ? `<p class="emner">${s.emner.map((id) => `<a class="emne-tag ${EMNER[id].f}" href="${rod}${emneSti(s)}${id}.html">${esc(EMNER[id].navn)}</a>`).join("")}</p>` : "";

// Afstemning: bjælke med stemmetal og partierne med navn. Alle partier vises ens (partineutralt).
// Et klik på partiet fører til partiets side om sagen: medlemmerne i Borgerrepræsentationen og det, partiet har sagt om sagen
// i kommunens referat (Asger 15/12-2026). Kun i København, ikke i lokaludvalgene.
const KBH_PARTI = kbhPartiLinks();
const partiLink = (s) => (erKK(s) && !erLokaludvalg(s.udvalg) ? (b) => KBH_PARTI(s, b) : () => "");
const partiListe = (tekst, s) => deltagere(tekst).map((p) => {
  const href = partiLink(s)(p.b), ind = `${p.b ? `<b>${esc(p.b)}</b> ` : ""}${esc(p.navn)}`;
  return href ? `<a class="parti parti-link" href="${href}" title="Partiet om sagen og dets medlemmer">${ind}</a>` : `<span class="parti">${ind}</span>`;
}).join("");
function afstemning(s) {
  const t = s.tal, st = s.stemmer;
  if (!t && !st) return "";
  const bjaelke = t && t.for + t.imod + (t.undlod || 0) > 0
    ? `<div class="afst-bar" role="img" aria-label="${t.for} for, ${t.imod} imod${t.undlod ? `, ${t.undlod} undlod` : ""}"><span class="for" style="flex:${t.for}"></span><span class="imod" style="flex:${t.imod}"></span>${t.undlod ? `<span class="undl" style="flex:${t.undlod}"></span>` : ""}</div>`
      + `<p class="afst-tal"><span><b>${t.for}</b> for</span><span><b>${t.imod}</b> imod</span>${t.undlod != null ? `<span><b>${t.undlod}</b> undlod</span>` : ""}</p>` : "";
  return `<div class="afst">${bjaelke}${st ? `<dl class="afst-p"><div><dt>For</dt><dd>${partiListe(st.for, s)}</dd></div><div><dt>Imod</dt><dd>${partiListe(st.imod, s)}</dd></div>${st.undlod ? `<div><dt>Undlod</dt><dd>${partiListe(st.undlod, s)}</dd></div>` : ""}</dl>` : ""}</div>`;
}

// Statuslinjen for en besluttet sag: AI-resuméets status, udfaldet eller beslutningen forkortet, og et link til hele
// beslutningen, når den er forkortet. Bruges i "Kort fortalt" og i Status og næste skridt på sagssiden (avis/sagsside.mjs).
export function statusDel(s) {
  if (s.status !== "besluttet") return { tekst: "", link: "" };
  const tekst = s.resumeStatus || s.udfald || s.statusTekst || kortBeslutning(s.beslutning, 520, erKK(s) ? undefined : s.tal);
  return { tekst, link: s.resumeStatus ? `<span class="kf-forkortet"><a class="kf-mere-link" href="#beslutning">Læs hele beslutningen</a></span>` : helBeslutning(s, tekst) };
}
// Kort fortalt: forslaget, hvem der beslutter, hvornår, status og næste skridt, øverst på sagen
export function kortFortalt(s) {
  const r = [];
  if (s.punkter.length && !s.resume) r.push(["Forslaget", `<ul>${s.punkter.slice(0, 3).map((p) => `<li>${esc(saetninger(p, 240))}</li>`).join("")}</ul>${s.punkter.length > 3 ? `<p class="kf-mere">Og ${s.punkter.length === 4 ? "ét punkt" : `${s.punkter.length - 3} punkter`} mere i indstillingen herunder.</p>` : ""}`]);
  r.push(["Hvem", `${esc(erKK(s) ? hvorNavn(s.udvalg) : `${s.udvalg}, ${kommunensNavn(s)}`)}${s.videre ? `<span class="kf-videre">Går videre til ${esc(s.videre)}</span>` : ""}`]);
  r.push(["Hvornår", `${stor(ugedag(s.dato))} ${datoTekst(s.dato)}`]);
  r.push(["Status", s.status === "besluttet" ? `<b class="status besluttet">Besluttet.</b> ${esc(statusDel(s).tekst)}${statusDel(s).link}`
    : s.status === "kommer" ? `<b class="status kommer">På dagsordenen.</b> Politikerne tager stilling til sagen på mødet.` : `<b class="status">Behandlet.</b> ${s.type === "referat" ? "Politikerne har haft sagen på mødet, men vi kunne ikke læse beslutningen i referatet." : "Politikerne har haft sagen på mødet, men vi har ikke fået referatet endnu."}`]);
  if (s.naeste) r.push(["Næste skridt", esc(s.naeste)]);
  // Mærket og kilden (Asger 9/12-2026, efter citymeetings.nyc): "AI-resumé" ved overskriften, når teksten er skrevet med AI,
  // og nederst én linje med det præcise punkt hos kommunen. Uden resumé er teksten kommunens egen, og så står kun kilden.
  const maerke = s.resume ? `<span class="ai-maerke">AI-resumé</span>` : "";
  const kilde = s.kilde ? `<p class="ai-kilde">${s.resume ? "Skrevet i almindeligt sprog af Sagsvagt med hjælp fra AI ud fra" : "Fra"} ${/^Region /.test(s.kommune || "") ? "regionens" : "kommunens"} ${s.type === "referat" ? "referat" : "dagsorden"}. <a href="${esc(s.kilde)}" rel="nofollow">Punkt ${esc(String(s.nr))} hos kommunen <span aria-hidden="true">↗</span></a></p>` : "";
  return `<section class="kf" aria-labelledby="kf-h"><h2 id="kf-h">Kort fortalt${maerke}</h2>${resumeBoks(s, esc)}<dl>${r.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>${s.status === "besluttet" ? afstemning(s) : ""}${kilde}</section>`;
}

// Beslutningen i kort form, når der ikke er et klart udfald ("Indstillingen blev godkendt …"). Lokaludvalg skriver ofte
// først, hvem der forlod mødet, og bagefter lange navnelister; noterne springes over, og listerne bliver til tal.
const PROCEDURE = /forlader mødet|forlod mødet|forlader lokalet|deltog ikke|deltager ikke|var fraværende|er fraværende|inhabil|ankom|kom til mødet|deltog fra|deltog under|(?:deltog|deltager|mødt|indkaldt) som stedfortræder|som (?:stedfortræder|suppleant) delt(?:og|ager)|deltog i mødet som|(?:mødte|deltog) som (?:stedfortræder|suppleant)|som (?:stedfortræder|suppleant) for|ikke til stede|ej til stede|^afbud fra\b|\b(?:er|var) afbud fra\b|^i stedet (?:deltog|deltager|mødte|møder)\b|i stedet deltog|delt(?:og|ager) i stedet|(?:havde|har) (?:meldt )?(?:forfald|afbud)|ikke tilstede|ikke var til stede|fraværende med afbud|ønsker sin habilitet prøvet/i;
const LISTE = /^(?:følgende stemte for|for stemte|stemte for|for|imod stemte|stemte imod|imod|undlader|undlod(?: at stemme)?|hverken for eller imod)(?:\s*\(?\d{1,2}\)?)?\s*:\s*/i;
// En linje med kun navne og partibogstaver: "Peter Munch (V)." eller "Henriette Døssing (C), Susanne Due Kristensen (A) og Dan Riise (V)."
const NAVNELINJE = /^(?:[A-ZÆØÅ][\wæøåÆØÅéü.-]*(?:\s+[A-ZÆØÅ][\wæøåÆØÅéü.-]*)*(?:\s*\([A-ZÆØÅ]{1,2}\))?(?:,\s*|\s+og(?:\s+|$))?)+\.?$/;
// En sætning, der siger, hvad der blev besluttet, er aldrig en mødenote, selvom den nævner inhabilitet eller stedfortrædere
const AFGOERELSE = /\b(godkend|vedt[ao]g|anbefal|tiltr[æå]d|forkast|efterretning|besluttede|udsæt|udsat\b|af dagsordenen|beslutningsdygtig|udgår|trukket)/i;
// optalt: afstemningen om selve sagen, når den er læst (de andre kommuner), eller null, når tallene ikke kendes. Uden optalt tælles
// Københavns navnelister her.
function kortBeslutning(t, max = 520, optaltTal) {
  const tal = { for: new Set(), imod: new Set(), undlod: new Set() };
  const lister = { for: 0, imod: 0, undlod: 0 }; // flere lister af samme slags = flere afstemninger, så tæller vi ikke
  let liste = null, note = false;
  const linjer = [];
  // En sætning, der fortsætter på næste linje ("Harun Avdal (A) var\nmødt som stedfortræder"), samles først, så noten kan
  // springes over som én sætning
  t = t.replace(/([^.!?:\n])[ \t]*\n[ \t]*(?=[a-zæøå(])/g, "$1 ").replace(/(?:,?[ \t]*(?:\p{Lu}[\p{L}.-]*[ \t]+){1,4}|[ \t]*)\((?:Stedfortræder|Suppleant):[^)\n]*\),?/gu, "").replace(/^[ \t]*UDVALGTE[ \t]*$/gm, "");
  for (const l of t.split("\n").map((x) => x.trim())) {
    const m = l.match(LISTE);
    if (m) {
      liste = /imod/i.test(m[0]) && !/hverken/i.test(m[0]) ? "imod" : /undl|hverken/i.test(m[0]) ? "undlod" : "for";
      lister[liste]++;
      const rest = l.slice(m[0].length);
      if (rest) rest.split(/,|\sog\s/).map((x) => x.trim()).filter(Boolean).forEach((n) => tal[liste].add(n));
      continue;
    }
    // Navne, der fortsætter listen på de næste linjer ("Shayan Shojaei, Helga Mark, …")
    if (liste && l && /^[A-ZÆØÅ][^.:!?]*$/.test(l) && l.includes(",")) { l.split(",").map((x) => x.trim()).filter(Boolean).forEach((n) => tal[liste].add(n)); continue; }
    if (!l) { liste = null; linjer.push(""); continue; }
    liste = null;
    // Mødenoter som "Fraværende: Henrik Hertz (C)" eller "Afbud: …" er ikke en del af beslutningen
    // Navnelisten kan fortsætte på næste linje ("Fraværende:\nPeter Munch (V)."), og den springes også over
    if (/^(?:fraværende|fravær|afbud|forfald|ikke til ?stede|ej til ?stede|stedfortrædere?)\b[^:]{0,60}:|^stedfortræder\b/i.test(l)) { note = /:\s*$/.test(l) ? "tom" : "liste"; continue; }
    // Skive og Varde skriver "Fraværende" uden kolon på en linje for sig, og Faaborg-Midtfyn "Afbud Kim, Steen, Marianne"
    if (/^(?:fraværende|fravær|afbud)(?: med afbud)?$/i.test(l)) { note = "tom"; continue; }
    if (/^(?:fraværende|afbud) \p{Lu}/iu.test(l) && NAVNELINJE.test(l.replace(/^\p{L}+ /u, "")) && !AFGOERELSE.test(l)) { note = "liste"; continue; }
    // Kun navne (med partibogstav, eller lige efter en overskrift som "Fraværende:" uden navne), aldrig en afgørelse
    if (note && NAVNELINJE.test(l) && !AFGOERELSE.test(l) && (note === "tom" || /\([A-ZÆØÅ]{1,2}\)/.test(l))) continue;
    // Navne, der ikke hører til en sætning: "Drøftet." og så "Maja Højgaard (A), John Hansen (A), …"
    if (/\([A-ZÆØÅ]{1,2}\)/.test(l) && NAVNELINJE.test(l) && /[.!?]$/.test(linjer.at(-1) || "")) continue;
    if (/^Rådets\/Udvalgets beslutning$/i.test(l)) continue; // Region Østdanmarks overskrift
    note = false;
    // Sætning for sætning, for beslutningen og noten kan stå på samme linje ("Tiltrådte indstillingen. X deltog ikke.")
    // (et forbogstav som "Stefan S. Madsen" slutter ikke en sætning)
    const ren = l.split(/(?<=[^A-ZÆØÅ][.!?])\s+/).filter((x) => !(PROCEDURE.test(x) && x.length < 200 && !AFGOERELSE.test(x) && !/^orientering|\borienterede\b|\boplyste\b/i.test(x))).join(" ");
    if (ren && !(ren !== l && NAVNELINJE.test(ren))) linjer.push(ren); // "Mark Hjorth (O)." er tilbage, når "I stedet deltog …" er væk
  }
  const tekst = saetninger(linjer.join("\n").replace(/\n{2,}/g, "\n").trim().replace(/^[:;,]\s*/, ""), max).replace(/,\s*$/, "").replace(/([^.!?…:”"])$/, "$1.");
  // Partiforkortelser ("For: A, B, Ø") er ikke navnelister; dem viser afstemningen i forvejen
  const navne = (l) => [...l].filter((n) => n.length > 3 && !/^ingen\.?$/i.test(n)).length;
  // Begge lister skal være der, og hver kun én gang: uden listen over dem, der stemte imod, ved vi ikke, hvor mange de var
  const n = optaltTal !== undefined ? optaltTal : lister.for === 1 && lister.imod === 1 && lister.undlod < 2 && navne(tal.for) + navne(tal.imod) > 2
    ? { for: navne(tal.for), imod: navne(tal.imod), undlod: navne(tal.undlod) } : null;
  // Står stemmetallet allerede i teksten ("6 for, 1 imod", "med 10 stemmer mod 1"), tæller vi ikke selv
  const optalt = n && !/\d+\s+(for|imod|stemmer)\b/i.test(tekst)
    ? ` ${n.for} stemte for, ${n.imod} imod${n.undlod ? ` og ${n.undlod} undlod at stemme` : ""}.` : "";
  return (tekst + optalt).trim();
}
// Link til hele beslutningen længere nede, når kortformen ikke har det hele med
// Jakob fra Amager Vest troede, at teksten var skåret af ved en fejl, så linket siger nu, at den er forkortet
// Et link til et afsnit i den sammenfoldede sagstekst ("Læs hele beslutningen") folder den ud først
const AABN_SCRIPT = `<script>function aabnSag(){var e=location.hash&&document.getElementById(decodeURIComponent(location.hash.slice(1))),d=e&&e.closest("details");if(d&&!d.open){d.open=true;e.scrollIntoView()}}addEventListener("hashchange",aabnSag);aabnSag()</script>`;
const helBeslutning = (s, vist) => s.beslutning.replace(/\s+/g, " ").length > vist.length + 40 ? `<span class="kf-forkortet">Beslutningen er forkortet her. <a class="kf-mere-link" href="#beslutning">Læs hele beslutningen</a></span>` : "";

// "Er noget forkert?" under Kort fortalt (som Ground News' "Does this summary seem wrong?"): en mail til redaktionen
// med sagens titel og adresse udfyldt. Ingen formular og intet gemt på serveren.
const fejlLink = (s) => `<p class="ret-fejl">Er noget forkert her? <a href="mailto:mansa@sagsvagt.dk?subject=${encodeURIComponent(`Fejl i sagen: ${s.titel}`.slice(0, 150))}&amp;body=${encodeURIComponent(`${SITE_URL}${s.url}\n\nDet er forkert:\n`)}">Skriv til os</a></p>`;
// Forsidernes tophistorie i én spalte (som Berlingske): stort billede, overskrift og beslutningen i én sætning.
// Billedet er sidens største element (LCP) og hentes derfor med høj prioritet, før gitterets billeder (se sagGitter).
const topHistorie = (s, rod, billede) => `<article class="lead">
    <a class="lead-billede" href="${rod}${s.url}" tabindex="-1" aria-hidden="true"><img class="emnebillede" src="${rod}${billede(s)}" alt="" fetchpriority="high"></a>
    ${kicker(s, rod)}
    <h1 class="hl"><a href="${rod}${s.url}">${esc(s.titel)}</a></h1>
    ${s.status === "besluttet" && s.udfald ? `<p class="udfald">${esc(s.udfald)}</p>` : s.status === "kommer" ? `<p class="udfald kommer">Til beslutning ${ugedag(s.dato)} ${datoTekst(s.dato)}.</p>` : ""}
  </article>`;
// Gitteret under tophistorien (som TV2): billede, emne og overskrift. De første VIS sager vises, og "Vis flere" viser VIS mere ad gangen.
// Billederne hentes med lav prioritet, så de ikke konkurrerer med tophistoriens billede. Uden det fik Chrome nogle gange
// givet dem høj prioritet, og så tog Aarhus-siden 5,1 s i stedet for 3,5 s om at vise tophistorien (kørsel 47029890238, 3/12-2026).
const VIS = 12;
// Lange lister (emne-, bydels- og udvalgssider): alle sager står i HTML'en, så søgemaskiner og browsere uden JavaScript
// ser dem alle. Scriptet i side() skjuler alt efter de første FLERE med en klasse og sætter en "Vis 20 mere af 143"-pille
// under listen. Et #anker til en sag i den skjulte del viser listen frem til den. elementer: én HTML-streng pr. sag.
const FLERE = 20;
const flereListe = (elementer) => elementer.length > FLERE + 5 ? `<div class="flere-liste" data-vis="${FLERE}">${elementer.join("\n")}</div>` : elementer.join("\n");
const sagGitter = (liste, rod, billede) => liste.length ? `<section class="gitter" aria-label="Flere sager"><div class="gk-liste">${liste.map((s, i) => `<article class="gk"${i >= VIS ? " hidden" : ""}><a class="gk-billede" href="${rod}${s.url}" tabindex="-1" aria-hidden="true"><img src="${rod}${billede(s)}" alt="" loading="lazy" fetchpriority="low"></a>${s.emner.length ? `<span class="emne-tag ${EMNER[s.emner[0]].f}">${esc(EMNER[s.emner[0]].navn)}</span>` : ""}<h2 class="hl"><a href="${rod}${s.url}">${esc(s.titel)}</a></h2></article>`).join("")}</div>${liste.length > VIS ? `<button type="button" class="vis-flere" data-vis="${VIS}">Vis flere</button>` : ""}</section>` : "";
// Mandagsmailen er et tilvalg til avisen, ikke det man skriver sig op til (Asger 6/12-2026): boksen sender til Min avis, hvor
// man slår den til. Er man ikke logget ind, beder Min avis om login først.
// fra og kommune følger med (min/?fra=sag&kommune=…), så "Skriv dig op" på Min avis' login sender videre til tilmeldingen
// med kilden og kommunen, og tilmeldingen gemmer, hvor læseren kom fra (abonnenter.kilde).
// "Følg" øverst på sagen (Asger 9/12-2026): den, der kommer fra Google, får en vej videre i første skærm. Pillen folder ud til
// et felt med kun e-mail og fluebenet, som på login-væggen (api/tilmeld.php, kun: "mail"). Stedet bliver søgeord i profilen,
// så mailen følger vejen (mm_ord_fra_tekst). Uden sted følger man kommunen. Kun for den, der ikke er logget ind (html.ude);
// assets/konto.js sender formularen.
const KLOKKE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
const foelgKnap = (sted, kommune) => {
  const hvad = sted || kommune, id = "foelg-email";
  return `<div class="foelg"><button class="foelg-knap" type="button" aria-expanded="false" aria-controls="foelg-form">${KLOKKE}Følg ${esc(hvad)}</button>`
    + `<form class="foelg-form" id="foelg-form" data-kommune="${esc(kommune)}" data-sted="${esc(sted || "")}" hidden novalidate>`
    + `<label class="foelg-h" for="${id}">Få besked, når ${esc(hvad)} er på dagsordenen</label>`
    + `<div class="foelg-rad"><input id="${id}" name="email" type="email" autocomplete="email" inputmode="email" placeholder="Din e-mail" required><button type="submit">Følg</button></div>`
    + `<input type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">`
    + `<label class="foelg-ja"><input type="checkbox" name="samtykke"><span>${SAMTYKKE}</span></label><p class="foelg-svar" role="status" aria-live="polite"></p></form></div>`;
};
const vagtBoks = (rod, fra = "", kommune = "") => {
  const q = [fra && `fra=${encodeURIComponent(fra)}`, kommune && `kommune=${encodeURIComponent(kommune)}`].filter(Boolean).join("&amp;");
  return `<aside class="paa-mail">
  <h2 class="rubrik">Vil du også have ugens sager på mail?</h2>
  <a href="${rod}min/${q ? `?${q}` : ""}#mandagsmail">Slå mandagsmailen til</a>
</aside>`;
};
// "Hvad kan du gøre?": kun det, sagen og reglerne dækker. Byrådets møder er offentlige (styrelseslovens § 10),
// udvalgenes er lukkede (§ 20). Høringsfristen står i sagen. Uden noget at gøre vises boksen ikke.
// Nogle kommuner sætter navnet foran ("Herning Byråd", "Odense Byråd")
// Åbne høringer og de sager, de hører til (avis/hoering-sag.json). avis/naerhed.mjs henter høringerne
const HOERINGER = await Promise.all([readFile(join(ROD, "assets", "naerhed.json"), "utf8"), readFile(join(ROD, "avis", "hoering-sag.json"), "utf8")]).then(([n, k]) => { const kob = JSON.parse(k); return (JSON.parse(n).hoeringer || []).filter((h) => kob[h.id] && h.start && h.frist).map((h) => ({ ...h, re: new RegExp(kob[h.id], "i") })); }).catch(() => []);
const BYRAAD = /^(Borgerrepræsentationen|Kommunalbestyrelsen|Byrådet)$|Byråd$/i;
function hvadKanDuGoere(s) {
  const web = KOMMUNE[s.kommune || "København"]?.web || "https://www.kk.dk/";
  const kort = (u) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const lnk = (u) => `<a href="${esc(u)}" rel="nofollow">${esc(kort(u))}</a>`;
  const hoering = erKK(s) ? "https://blivhoert.kk.dk" : web;
  const naar = `${ugedag(s.dato)} ${datoTekst(s.dato)}`;
  // Ældre sager er sandsynligvis afgjort videre oppe eller færdighørt, så dér lover vi ikke noget
  const siden = (Date.parse(IDAG) - Date.parse(s.dato)) / 864e5, forkastet = !!s.laest?.nej && !s.laest.ja && !s.laest.anbefalet; // sagen selv, ikke et ændringsforslag (avis/udfald.mjs)
  const r = [], aabenH = erKK(s) && HOERINGER.find((h) => s.dato >= new Date(Date.parse(h.start) - 75 * 864e5).toISOString().slice(0, 10) && s.dato <= h.frist && h.start <= IDAG && h.frist >= IDAG && h.re.test(`${s.titel} ${s.kommunensTitel || ""}`));
  // "Alle kan svare" kun, når sagen selv siger offentlig høring; mange høringer er kun for bestemte parter (fx skolebestyrelser)
  const offentlig = /offentlig\s+høring/i.test(s.afsnit.map((a) => a.tekst).join(" "));
  if (aabenH && !forkastet) r.push(["Svar i høringen", `Høringen er åben. Du kan svare til og med ${ugedag(aabenH.frist)} ${datoTekst(aabenH.frist)} på <a href="${esc(aabenH.url)}" rel="nofollow">Bliv hørt</a>.`]);
  else if (s.frist && s.frist >= IDAG) r.push(offentlig
    ? ["Svar i høringen", `Alle kan sende et høringssvar, før forslaget bliver endeligt vedtaget. Fristen er ${ugedag(s.frist)} ${datoTekst(s.frist)}, og du svarer på ${lnk(hoering)}.`]
    : ["Høringsfrist", `Sagen nævner en høringsfrist ${ugedag(s.frist)} ${datoTekst(s.frist)}. Læs i sagen, hvem høringen er for.`]);
  else if (s.hoering && offentlig && !s.frist && siden <= 60 && !forkastet) r.push(["Sig din mening i høringen", `Forslaget lægger op til en offentlig høring, hvor alle kan svare. Se, om den er åben, på ${lnk(hoering)}.`]);
  if (s.status === "kommer") {
    if (BYRAAD.test(s.udvalg)) r.push(["Sid med til mødet", `Byrådets møder er offentlige, så du kan selv sidde med, når sagen behandles ${naar}.`]);
    else if (erLokaludvalg(s.udvalg)) r.push(["Mød op", `Lokaludvalgets møder er som regel åbne for alle i bydelen. Sagen behandles ${naar}.`]);
    else r.push(["Skriv til politikerne", `Udvalgets møder er lukkede, men du kan skrive til medlemmerne før mødet ${naar}. Du finder dem på ${lnk(web)}.`]);
  } else if (s.videre && !BYRAAD.test(s.udvalg) && siden <= 30 && !forkastet) {
    r.push(["Sagen er ikke slut", `Den skal videre til ${esc(s.videre)}. Indtil den er afgjort, kan du skrive til politikerne. Du finder dem på ${lnk(web)}.`]);
  }
  if (!r.length) return "";
  return `<section class="kf goer" aria-labelledby="goer-h"><h2 id="goer-h">Hvad kan du gøre?</h2><dl>${r.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></section>`;
}

// Én linje pr. sag: overrubrik med hvor og dato, derunder overskriften
const notits = (s, rod = "") => `<li><span class="nh-hvor">${esc(erLokaludvalg(s.udvalg) ? bydel(s.udvalg) : s.udvalg.replace(/udvalget$/, "udvalget"))} <span class="nh-dato">${kortDato(s.dato)}</span></span> <a href="${rod}${s.url}">${esc(s.titel)}</a></li>`;

// Redaktionen: din leder, dine overskrifter og ugens tophistorie (avis/redaktion.json, redigeres med avis/redaktion.html)
// "Det skrev medierne": artikler fra lokale medier, som avis/medier.mjs har koblet til en sag (sag-id → artikler, nyeste først)
async function laesMedier() {
  let d;
  try { d = JSON.parse(await readFile(join(ROD, "data", "medier.json"), "utf8")); } catch { return new Map(); }
  const m = new Map();
  for (const [link, a] of Object.entries(d.artikler || {})) if (a.sag && /^https:\/\//.test(link)) (m.get(a.sag) || m.set(a.sag, []).get(a.sag)).push({ ...a, link });
  for (const l of m.values()) l.sort((x, y) => y.dato.localeCompare(x.dato));
  return m;
}
// Kun overskrift, medie, dato og link, som aftalen med Folketidende (§ 2.2)
const medieBoks = (s, MEDIER) => {
  const l = MEDIER.get(s.id);
  return l ? `<section class="medier" aria-labelledby="medier-h"><h2 id="medier-h">Det skrev medierne</h2><ul>${l.map((a) => `<li><a href="${esc(a.link)}" rel="nofollow noopener">${esc(a.titel)}</a><span>${esc(a.medie)}, ${kortDato(a.dato)}</span></li>`).join("")}</ul></section>` : "";
};
async function laesRedaktion() {
  try { return JSON.parse(await readFile(join(ROD, "avis", "redaktion.json"), "utf8")); } catch { return {}; }
}

// FirstAgenda-PDF'er (fx Herning) har afdelingernes fordelingsliste og sagsbehandleren midt i teksten:
// "Kommunikation\n\nDIR\n\nBFU …\n\nX\n\nSagsbehandler: Navn\nØvrige sagsbehandlere: …". Den skæres fra.
const FORDELING = /(?:Kommunikation\s+)?(?:(?<=^|\s)[A-ZÆØÅ]{2,4}\s+){3,}(?:X\s+)*Sagsbehandler:[^\n]*?(?:\n|(?=Øvrige sagsbehandlere:))\s*(?:Øvrige sagsbehandlere:\s*)?/g;
const udenFordeling = (t = "") => t.replace(FORDELING, "\n").trim();

// Kommunernes interne mærker i titlen: punktnummer (kun når hele kommunen nummererer), Høje-Taastrups "I - "/"A - "
// og " - ØU", Lyngby-Taarbæks "(Beslutning)" og en dato til sidst ("- 2026-10-01")
// Titler med versaler (Guldborgsunds "BESLUTNINGSSAG: …") skrives med små bogstaver; ord, der står med stort
// begyndelsesbogstav i sagens egen tekst (stednavne, firmaer), beholder det.
const VERSALSAG = /^(?:BESLUTNINGSSAG|ORIENTERINGSSAG|DRØFTELSESSAG|TEMASAG)\s*:\s*/;
function udenVersaler(t, tekst = "") {
  if (t.length < 12 || t !== t.toUpperCase() || !/[A-ZÆØÅ]{4}/.test(t)) return t;
  // Ord fra sagens tekst: står ordet nogensinde med lille, er det et almindeligt ord; ellers beholdes stavningen
  const smaa = new Set(), store = new Map(), versal = new Set();
  for (const o of tekst.match(/[A-Za-zÆØÅæøåé]+(?:-[A-Za-zÆØÅæøåé]+)*/g) || []) {
    if (o === o.toLowerCase()) smaa.add(o);
    else if (o === o.toUpperCase() && o.length > 1) versal.add(o);
    else store.set(o.toUpperCase(), o);
  }
  const u = t.replace(VERSALSAG, "").split(/(\s+)/).map((o) => {
    if (/^\s+$/.test(o) || !/[A-ZÆØÅ]/.test(o)) return o;
    const ren = o.replace(/[^A-ZÆØÅÉ-]/g, ""), lille = ren.toLowerCase();
    if (versal.has(ren) && ren.length > 1 && !smaa.has(lille)) return o; // forkortelser, der også står med versaler i teksten
    if (store.has(ren) && !smaa.has(lille)) return o.replace(ren, store.get(ren));
    return o.toLowerCase();
  }).join("");
  return u.replace(/^./, (c) => c.toUpperCase());
}

// Punktnumre og koder, som kun er kommunens egen orden i titlerne (22/12-2026: 1.000 titler begyndte med "5. ", og 1.400 endte
// på "(B)"). koder: bogstavkoder sidst i titlen, som kommunen bruger fast (Slagelse, Vejen, Ikast-Brande: B, D, E, O, C; Struer og
// Ringsted: ØK, SA, KU, BU). Partibogstaver i enkelte titler ("Vivi Nør Jacobsen (F)") er ikke faste og bliver stående.
// punktnumre: kommunen nummererer mange af titlerne. "1. behandling" og "2. budgetopfølgning" er ikke punktnumre.
const ORDENSTAL = /^\d+\.\s+(?:(?:og|-|–)\s*\d+\.\s+)?(?:behandling|budget(?:opfølgning|revision|kontrol|seminar|forslag|vurdering|reguler)|kvartal|halvår|total|økonomi|opfølgning|bevilling|delår|etape|udkast|runde|revision|regnskab|version|prioritet|fase|forhandling|år|samling|møde|rettelse|tillæg|finansiel|status(?:redegørelse|rapport)|forventet|forventede|klasse|del\b|jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)/i;
const SLUTKODE = /\s+\(([A-ZÆØÅ]{1,2})\)\s*$/;
// Sagens vej gennem udvalgene sidst i titlen: "– TU-ØU-KB" (Samsø), "(TMK - ØK - BY)" (Struer), "(ULBTM, SKFU)" (Ringsted) og "– ØU"
// (Høje-Taastrup). Et udvalg ender på U eller er ØK, KB eller BY. En enkelt kode skæres kun fra, når kommunen bruger den igen og
// igen, og når titlen ikke selv forklarer den: "Særligt Tilrettelagt Ungdomsuddannelse (STU)" og "(BNBO)" bliver stående.
const UDVALGSVEJ = /(?:\s+[-–]\s*|\s*\(\s*)([A-ZÆØÅ]{2,6}(?:\s*[-–\/,]\s*[A-ZÆØÅ]{2,6})*)\s*\)?\s*$/;
const erUdvalg = (k) => (/U$/.test(k) && !/^(?:STU|FGU|EGU|EU)$/.test(k)) || /^(?:ØK|KB|BY|BR)$/.test(k);
const forklaret = (foran, k) => { const f = (foran.match(/[A-Za-zÆØÅæøå]+/g) || []).slice(-k.length).map((o) => o[0].toUpperCase()).join(""); return f === k; };
// Egedal, Stevns og Rudersdal skriver sagstypen bagest ("… - beslutning"). Er der næsten intet foran ("UNESCO - orientering"), bliver den stående
const udenType = (t) => { const u = t.replace(/\s+[-–]\s*(?:beslutning|orientering|drøftelse|genoptagelse)\s*$/i, ""); return u.length > 11 ? u : t; };
export const titelRegler = (titler) => {
  titler = titler.map(udenType);
  const n = {}, enkelt = {}, antal = titler.length || 1;
  for (const t of titler) { const k = t.match(SLUTKODE)?.[1]; if (k) n[k] = (n[k] || 0) + 1; }
  for (const t of titler) { const k = t.match(UDVALGSVEJ)?.[1]; if (k && /^\p{L}+$/u.test(k)) enkelt[k] = (enkelt[k] || 0) + 1; }
  return { koder: new Set(Object.entries(n).filter(([, a]) => a >= 12 && a >= 0.025 * antal).map(([k]) => k)),
    udvalg: new Set(Object.entries(enkelt).filter(([k, a]) => a >= 5 || (a >= 2 && erUdvalg(k))).map(([k]) => k)),
    punktnumre: titler.filter((t) => /^\d+\.\s/.test(t) && !ORDENSTAL.test(t)).length > 0.08 * antal };
};
export const kommuneTitel = (t, nummereret, tekst, { koder = null, udvalg = null, punktnumre = false, punkt = 0 } = {}) => {
  const nr = +(t.match(/^(\d+)\.\s/)?.[1] || 0), kode = t.match(SLUTKODE)?.[1];
  if (nr && (punktnumre || nr === punkt) && !ORDENSTAL.test(t)) nummereret = true;
  if (kode && koder?.has(kode)) t = t.replace(SLUTKODE, "");
  // " *" og "#" er kommunens mærke for et bilag eller en lukket del, og "(20 min. kl. 13.35-13.55)" er dagsordenens tidsplan
  const rens = (x) => x.replace(/\s*[*#¤]+\s*$/, "").replace(/\s*\(?(?:\d{1,3}\s*min\.?\s*,?\s*)?[Kk]l\.?\s*\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?\s*\)?\s*$/, "").replace(/\s*\(\d{1,3}\s*min\.?\)\s*$/i, "");
  const helt = t; t = udenType(rens(t));
  const vej = t.match(UDVALGSVEJ), led = vej?.[1].split(/\s*[-–\/,]\s*/) || [], foran = vej ? t.slice(0, vej.index) : "";
  if (foran.length > 5 && (led.length > 1 ? led.every((k) => erUdvalg(k) || udvalg?.has(k)) : led.length && udvalg?.has(led[0]) && !forklaret(foran, led[0]))) t = foran;
  // "Orientering (ÆOS)" og "Evt. - kl. 16:20" bliver stående: uden tilføjelsen er det mødeteknik, og så forsvandt en side, der er udgivet
  const ud = rensTitel(t, nummereret, tekst);
  if (t === helt || !STOEJ.test(ud)) return ud;
  const hel = rensTitel(helt, nummereret, tekst); return STOEJ.test(hel) ? ud : hel;
};
const rensTitel = (t, nummereret, tekst) => {
  let u = udenVersaler(nummereret ? t.replace(/^\d+\.\s+/, "") : t, tekst);
  u = u.replace(/^(?:Beslutning|Orientering|Drøftelse|Indstilling|Efterretning)\.\s+(?=[A-ZÆØÅ])/, "")
    // Klokkeslæt foran ("17.05 - 17.25 Handicappolitik", "Kl. 10.30 - Status på …") og en parentes, der er klippet over ("… (B9")
    .replace(/^(?:[Kk]l\.?\s*)?\d{1,2}[.:]\d{2}\s*(?:[-–]\s*(?:[Kk]l\.?\s*)?\d{1,2}[.:]\d{2})?\s*[-–:.]?\s+(?=[A-ZÆØÅ])/, "").replace(/\s*\([^)]{0,4}$/, "");
  u = u.replace(/^[A-ZÆØÅ]\s+[-–]\s+/, "").replace(/^(?:Beslutningssag|Orienteringssag|Drøftelsessag|Temasag)\s*:\s*/i, "").replace(/^Beslutning\s*[-–;:]\s+/, "")
    .replace(/\s*\((?:Beslutning|Orientering|Drøftelse|Godkendelse|Indstilling)\)\s*$/i, "")
    // Allerød skriver "Genoptagelse: Beslutning – …" foran og "Genoptagelse" bagved
    .replace(/^Genoptagelse\s*[.:]\s*(?:Beslutning\s*(?:[-–:]\s*)?)?(?=\S{3})/i, "").replace(/\s*\((?:genoptagelse|genoptaget)\)\s*$|\s+Genoptagelse\s*$/i, "").replace(/[\s,;:–-]+$/, "")
    .replace(/\s+[-–]\s+(?:\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4})\s*$/, "")
    .replace(/\s+[-–]\s+(?:ØU|TU|KB|BR|PMU|ISU|ÆSU|FKU|SBU|BMU|ByR|KMU|BU|SU|EU|AU)\s*$/, "");
  return u.trim() || t;
};

// ---------- Sider ----------
async function main() {
  // folketinget.json (avis/hent-ft.mjs) bygges af avis/niveauer.mjs, ikke som en kommune
  const filer = (await readdir(join(ROD, "data"))).filter((f) => f.endsWith(".json") && f !== "folketinget.json");
  const alle = [];
  for (const f of filer) {
    // data/ har også andre filer end kommunernes sager (fx udbud.json og erhverv-foerst-set.json); de springes over
    const indhold = JSON.parse(await readFile(join(ROD, "data", f), "utf8"));
    if (!indhold.sager) continue;
    const sg = Object.values(indhold.sager);
    // Nogle kommuner nummererer alle punkter i titlen ("4. Beslutning - …", Hvidovre og Høje-Taastrup). Kun når
    // næsten alle titler i kommunen har nummer, skæres det fra; ellers ville "2. behandling af budget" miste sit tal.
    const nummereret = f !== "kk.json" && sg.filter((s) => /^\d+\.\s/.test(s.titel)).length > 0.8 * sg.length;
    // Udvalgenes forkortelser foran titlen ("KB - …"), som kommunen bruger mindst tre gange (se udenPraefiks)
    if (f !== "kk.json" && sg.length) {
      const n = {};
      for (const s of sg) { const k = s.titel.replace(/^\d+\.\s+/, "").match(KODE)?.[1]; if (k) n[k] = (n[k] || 0) + 1; }
      KODER.set(sg[0].kommune, new Set(Object.keys(n).filter((k) => n[k] >= 3)));
    }
    const regler = titelRegler(sg.map((s) => s.titel));
    alle.push(...(f === "kk.json" ? sg : sg.map((s) => ({ ...s, titel: kommuneTitel(s.titel, nummereret, (s.afsnit || []).map((a) => a.tekst).join("\n"), { ...regler, punkt: +(s.id.match(/-(\d+)$/)?.[1] || 0) }), afsnit: (s.afsnit || []).map((a) => ({ ...a, tekst: udenFordeling(a.tekst) })) }))));
  }
  const red = await laesRedaktion();
  const FORENKLET = await laesForenklet(); // "Forklar sagen enkelt" (avis/forenklet.mjs)
  const RESUME = await laesResume(); // Resumé i almindeligt sprog (avis/resume.mjs)
  const MEDIER = await laesMedier(); // "Det skrev medierne" (avis/medier.mjs)
  const PERSPEKTIV = await laesPerspektiv(); // "Hvad betyder det for dig?" og "For og imod" (avis/perspektiv.mjs)
  // Faste adresser (avis/adresser.mjs): en sag, der havde en side i sidste kørsel, får en side igen, også hvis referatet
  // har kortere tekst end dagsordenen (så linket i en lektion eller en mail ikke giver fejl 404)
  const tidligere = await tidligereSider(join(ROD, "sag"));
  const alleSager = alle.filter((s) => publicerbar(s) || (tidligere.has(slug(s.id)) && udgivetFoer(s))).map(berig).map((s) => {
    s = { ...s, titel: s.titel.replace(/^B-sag\b[.:]?\s*(?=\p{L})/u, "").replace(/\s*[-–]\s*EFTER HØRING\s*$/, "") }; // kommunens egne mærker siger ikke læseren noget
    const r = red.sager?.[s.id];
    return medResume(r?.overskrift ? { ...s, kommunensTitel: s.titel, titel: r.overskrift.trim(), dek: (r.underrubrik || s.dek).trim() } : s, RESUME);
  }).sort((a, b) => b.dato.localeCompare(a.dato) || a.nr - b.nr);
  // Københavns avis bygges af Københavns sager; de andre kommuner får sagssider og deres egen kommuneside
  const sager = alleSager.filter(erKK), andre = alleSager.filter((s) => !erKK(s));
  // De andre kommuner: øverste råd (til menuen) og steder og byer i sagerne (til sagssiderne og kommune/<navn>/sted/ og bydel/)
  const KSTED = new Map();
  for (const navn of new Set(andre.map((s) => s.kommune))) {
    const egne = andre.filter((s) => s.kommune === navn);
    const top = [...new Set(egne.map((s) => s.udvalg))].find((u) => BYRAAD.test(u));
    if (top) TOPRAAD.set(navn, top);
    if (KOMMUNE[navn]) KSTED.set(navn, await findKommuneSteder(KOMMUNE[navn], egne, ROD));
  }
  console.log(`${alle.length} punkter, ${sager.length} publiceres i København${andre.length ? `, ${andre.length} i andre kommuner` : ""}`);

  // Natkortet bag referatet på sagssiden: kommunens eget (assets/natkort/<slug>.jpg); regionerne har intet og får den mørke flade
  const NATKORT = new Set((await readdir(join(ROD, "assets", "natkort"))).filter((f) => f.endsWith(".jpg")));
  const natkort = (s) => { const k = erKK(s) ? "koebenhavn" : KOMMUNE[s.kommune]?.slug; return k && NATKORT.has(`${k}.jpg`) ? `/assets/natkort/${k}.jpg` : ""; };
  const H = { ROD, IDAG, SITE_URL, esc, side, sagsside, statusDel, udfaldOrd: (s) => { const { tekst } = statusDel(s); return udfaldOrd(s, /\p{L}{3}/u.test(tekst) ? tekst : ""); }, natkort, kicker, emneLinks, hvorNavn, stor, kortDato, datoTekst, ugedag, slug, saetninger, erLokaludvalg, bydel, vagtBoks, notits, topHistorie, sagGitter, flereListe, EMNER, MDR, d };
  const { prSted, stederFor } = await findSteder(sager, ROD); // gader, pladser og parker (avis/steder.mjs)
  // Grafik: plankort (lokalplaner), stedkort (gader og steder), luftfoto (kun med nøgle), godkendte læserfotos.
  // Hvad der står øverst på sagen, vælger avis/billedvalg.mjs.
  const plankort = await bygPlankort(alleSager, H, KOMMUNE);
  const stedKort = await bygStedkort(alleSager, H, KOMMUNE, (s) => (erKK(s) ? stederFor(s) : KSTED.get(s.kommune)?.stederFor(s) || []));
  // Billedet øverst på sagen og i listerne (avis/billedvalg.mjs, Asger 21/12-2026): plankortet, ellers et af Asgers fotos,
  // et tjekket frit billede (identitet/billeder-sager.json) eller kortet over stedet; de sidste kommer på billedlisten
  // Har sagen en af avisens egne tegninger (avis/tegninger.json), står den øverst, og kortet rykker ned under Overblik
  const tegninger = laesTegninger(ROD);
  // To sager har aldrig det samme billede: kortene gives til den vigtigste sag om stedet eller planen. Sager med egen tegning får dem kun,
  // når ingen andre skal bruge dem
  const karakter = (s) => aktualitet({ t: s.titel, u: s.udvalg, dato: s.dato, st: s.status, tal: s.tal, e: s.emner, v: s.vaegt, r: s.rutine ? 1 : 0 }, IDAG);
  const luftfotos = await bygLuftfotos(plankort, H), vaegtning = (s) => karakter(s) - (tegninger.has(s.id) ? 10 : 0), kbh = alleSager.filter(erKK);
  const planejer = eneret(kbh, (s) => plankort.get(s.id)?.fil, vaegtning), luftejer = eneret(kbh, (s) => luftfotos.get(s.id)?.fil, vaegtning);
  for (const s of kbh) {
    if (plankort.has(s.id) && !planejer.has(s)) plankort.set(s.id, { ...plankort.get(s.id), fil: "" });
    if (luftfotos.has(s.id) && !luftejer.has(s)) luftfotos.delete(s.id);
  }
  const bvValg = { ROD, tegninger, karakter, plankort, stedKort, stederFor: (s) => (erKK(s) ? stederFor(s) : KSTED.get(s.kommune)?.stederFor(s) || []), erKK, KOMMUNE, emneId, emneFil, KORTKILDE };
  const fotos = lavBilledvalg(bvValg); await fotos.forbered(kbh); // hvem har et foto, som ingen andre har
  // København: sagen får sit eget tegnede kort (avis/sagskort.mjs) i stedet for stedets mørke kort. Har den allerede et billede, får den ikke noget kort
  const sagskort = await bygSagskort(ROD, kbh.filter((s) => stedKort.has(s.id) && !tegninger.has(s.id) && !plankort.get(s.id)?.fil && !luftfotos.has(s.id) && !["asger", "fri"].includes(fotos.valg(s).type) && !s.rutine && karakter(s) >= MINDST)
    .sort((a, b) => karakter(b) - karakter(a) || b.dato.localeCompare(a.dato) || a.id.localeCompare(b.id)).map((s) => ({ s, noegle: `101|${stedKort.get(s.id).sted}` })));
  for (const s of kbh) if (stedKort.has(s.id)) stedKort.set(s.id, { ...stedKort.get(s.id), ...(sagskort.get(s.id) || { fil: "" }) });
  const BV = lavBilledvalg(bvValg);
  await BV.forbered(alleSager);
  const billedeSti = (s) => BV.valg(s).fil;
  H.billedeFil = (s) => billedeSti(s) || undefined; // b i sager.json (Min avis og appen); udeladt, når sagen ikke har et billede
  const laeserfotos = await laesLaeserfotos(ROD);
  H.billedeSti = (s) => billedeSti(s) || "assets/natkort/koebenhavn.jpg"; // de gamle forsider (avis/forside.mjs, nyforside.mjs) skal altid have et billede
  H.stedkort = (s) => (BV.valg(s).type === "kort" && stedKort.get(s.id)?.fil === BV.valg(s).fil ? stedKort.get(s.id) : null); // forsidens kortlinje (avis/forside.mjs)
  H.plankort = plankort; // kommunernes forsider (avis/kommuner.mjs → nyForside)
  // Har sagen et luftfoto med planens grænse, er det sagens eneste kort (Asger 6/12-2026: ikke to kort af samme område)
  // Slået fra (avis/samlet.json: sagsbilleder) står det samme billede som før det nye design, så sagssiderne ikke skal lægges op igen
  // København: egen tegning, ellers et foto fra stedet, ellers kortet, ellers intet (Asger 28/12-2026). De lukkede kommuner er uændrede
  const emnetop = (s, rod) => (erKK(s) ? "" : `<figure class="emne-figur">${emneBillede(s, rod, { lazy: false })}</figure>`);
  const topFoer = (s, rod) => (erKK(s) && ["asger", "fri"].includes(BV.valg(s).type) ? BV.figur(s, rod, esc) : "") || stedkortFigur(s, stedKort, rod, esc) || emnetop(s, rod);
  const topBillede = (s, rod) => tegningFigur(s, tegninger, rod, esc) || (luftfotos.has(s.id) ? "" : plankortFigur(s, plankort, rod, esc) || (!SAGSBILLEDER ? topFoer(s, rod) : H.stedkort(s) ? stedkortFigur(s, stedKort, rod, esc) : BV.figur(s, rod, esc)));
  const kortNede = (s, rod) => (tegninger.has(s.id) ? luftfotoFigur(s, luftfotos, rod, esc, plankort.get(s.id)) || plankortFigur(s, plankort, rod, esc) || stedkortFigur(s, stedKort, rod, esc) : "");
  const flereBilleder = (s, rod) => (tegninger.has(s.id) ? "" : luftfotoFigur(s, luftfotos, rod, esc, plankort.get(s.id))) + laeserfotoFigur(s, laeserfotos, rod, esc);
  // Listernes miniaturer bruger små udgaver af billedet (avis/smaabilleder.mjs); width/height holder pladsen, til billedet er hentet
  const smaa = await bygSmaa(ROD, sager.map(billedeSti));
  const lilleBillede = (s, rod) => !billedeSti(s) ? "" : `<a class="kort-billede" href="${rod}${s.url}" tabindex="-1" aria-hidden="true"><img class="emnebillede lille" ${smaaAttr(billedeSti(s), rod, smaa)} width="128" height="72" alt="" loading="lazy"></a>`;
  // Sider for sager, der ikke kommer igen, læses, før mappen tømmes, og skrives som "flyttet" efter sagssiderne
  const forsvundne = await gemForsvundne(join(ROD, "sag"), tidligere, new Set(alleSager.map((s) => slug(s.id))));
  // En lukket kommunes sager kan ingen åbne (.htaccess sender dem til undskyldningen), så de bliver stående, som de er. Ellers skal ~40.000 filer
  // lægges op igen, hver gang designet ændres, og forsiden venter på dem. De bygges på ny, når kommunen åbner; LUKKEDE_SAGER=1 bygger dem alligevel
  const [harSide, harDel] = await Promise.all(["sag", "assets/sager"].map(async (m) => new Set(await readdir(join(ROD, m)).catch(() => []))));
  const laast = new Set(process.env.LUKKEDE_SAGER === "1" ? [] : alleSager.filter((s) => !sagErAaben(s)).map((s) => s.url.slice(4)).filter((f) => harSide.has(f) && harDel.has(f)));
  const toem = async (m, filer) => { await mkdir(join(ROD, m), { recursive: true }); await Promise.all([...filer].filter((f) => !laast.has(f)).map((f) => rm(join(ROD, m, f), { recursive: true, force: true }))); };
  if (laast.size) console.log(`${laast.size} sager i lukkede kommuner bliver stående`);
  await toem("sag", harSide); await toem("assets/sager", harDel);
  for (const dir of ["udvalg", "bydel", "emne"]) { await rm(join(ROD, dir), { recursive: true, force: true }); await mkdir(join(ROD, dir), { recursive: true }); }

  // Forside
  const afholdt = sager.filter((s) => s.status !== "kommer");
  const nyheder = afholdt.filter((s) => s.vaegt > 0 && !s.rutine).sort((a, b) => b.score - a.score);

  // Tophistorien vælger redaktionen, ellers den vigtigste sag
  const top = sager.find((s) => s.id === red.tophistorie) || nyheder[0];
  // Samme sag behandles ofte i flere udvalg; på forsiden står hver overskrift kun én gang
  const tt = (s) => s.titel.toLowerCase();
  // Kort over sagerne: Københavns sager fra de sidste 120 dage med et sted, som nåle (kort.html + assets/kort-sager.json)
  const paaKort = sager.filter((s) => stedKort.get(s.id)?.lat != null && (d(IDAG) - d(s.dato)) / 864e5 <= 120)
    .map((s) => { const k = stedKort.get(s.id); return { lat: +k.lat.toFixed(5), lon: +k.lon.toFixed(5), sted: k.sted, titel: s.titel, url: s.url, dato: s.dato, status: s.status, hvor: hvorNavn(s.udvalg), emne: emneId(s) }; });
  // Under tophistorien: de nyeste vigtige sager i et gitter med "Vis flere" (som TV2), nyeste først
  const gitter = unikTitel(nyheder.filter((s) => s !== top && tt(s) !== tt(top))).sort((a, b) => b.dato.localeCompare(a.dato) || b.score - a.score).slice(0, 72);
  // Lederen vises i ti dage efter, den er skrevet
  const leder = red.leder?.tekst?.trim() && Math.abs(d(IDAG) - d(red.leder.dato || IDAG)) / 864e5 <= 10 ? red.leder : null;

  // Forsiden i én spalte som Berlingske: tophistorien med stort billede, gitteret og tilmeldingen
  const forside = `<div class="wrap forside">
  ${leder ? `<section class="leder" aria-labelledby="leder-h">
    <p class="rubrik">Leder</p>
    <div><h2 id="leder-h">${esc(leder.overskrift || "Ugens overblik")}</h2>${afsnitTilHtml(leder.tekst.trim())}<p class="byline">${esc(leder.navn || "")}${leder.titel ? `, ${esc(leder.titel)}` : ""}</p></div>
  </section>` : ""}
  ${topHistorie(top, "", billedeSti)}
  ${sagGitter(gitter, "", billedeSti)}
  ${vagtBoks("")}
</div>`;
  const forsideArg = {
    titel: "Sagsvagt – nyt fra byråd og udvalg i København",
    beskrivelse: "Det, politikerne i Københavns Kommune har besluttet og skal tage stilling til. Fra Borgerrepræsentationen, udvalgene og lokaludvalgene, hentet fra de officielle referater.",
    sti: "index.html", rod: "", indhold: forside, aktiv: "forside", login: true,
  };
  // Bjarvik: pengene bag byen (avis/selskaber.mjs, 24/12-2026): selskaberne i det seneste års sager. Forsiden, bjarvik.html og appen
  // læser den samme liste, så et nyt selskab kommer med alle steder, næste gang siden bygges.
  const selskaber = (VIS_SKAT ? medSkat : (l) => l)(findSelskaber(sager, JSON.parse(await readFile(join(ROD, "avis", "selskaber.json"), "utf8")), { siden: `${+IDAG.slice(0, 4) - 1}${IDAG.slice(4)}` })).map((x) => ({ ...x, tekst: hold(x.tekst) }));
  await writeFile(join(ROD, "assets", "selskaber.json"), JSON.stringify({ opdateret: IDAG, selskaber }));
  await writeFile(join(ROD, "bjarvik.html"), side({ titel: "Bjarvik: pengene bag byen – Sagsvagt", beskrivelse: "Selskaberne i Københavns Kommunes egne sager.", sti: "bjarvik.html", rod: "", indhold: selskabsside(selskaber, H.esc) }));

  // Avisforsiden i Apple-stil (avis/nyforside.mjs, 6/12-2026). Hovedet (titel, deling, login-laget, besøgstælleren) er det samme som på
  // de andre sider; kun avisens skrift og stilark skiftes ud med assets/avisforside.css. NYFORSIDE=0 giver den gamle forside.
  if (process.env.NYFORSIDE === "0") await writeFile(join(ROD, "index.html"), side(forsideArg));
  else {
    const gammel = side({ ...forsideArg, indhold: "" });
    const hoved = gammel.slice(gammel.indexOf("<head>") + 6, gammel.indexOf("</head>")).replace(/<link rel="(preload|stylesheet)"[^>]*>\n?/g, "").trim();
    const jsonFilF = (sti) => readFile(join(ROD, sti), "utf8").then(JSON.parse).catch(() => ({}));
    await writeFile(join(ROD, "index.html"), await nyForside({
      sager, nyheder, top, idag: IDAG, selskaber, valg: await jsonFilF("avis/forside.json"), plankort, raab: (s) => red.sager?.[s.id]?.raab, H,
      hoved, krop: loginLag("index.html"), efter: '<script src="assets/konto.js" defer></script>',
    }));
  }

  // Papirforsiden på sagsvagt.dk (vagt.html): Dagens sag, collagen og seks nye sager (avis/forside.mjs). Skrives i del/ af bygFaelles.
  const jsonFil = (sti) => readFile(join(ROD, sti), "utf8").then(JSON.parse).catch(() => ({}));
  forsidePapir = forsideDele({ sager, gitter, top, idag: IDAG, hoeringer: (await jsonFil("assets/naerhed.json")).hoeringer, valg: await jsonFil("avis/forside.json"), H, flere: unikTitel(nyheder.filter((s) => s !== top && tt(s) !== tt(top))) });
  // "kommuner læst hver dag" tæller kun kommuner, robotten har hentet de seneste to dage (kommune/ ryddes af kommuner.mjs)
  const aabneK = await jsonFil("kommune/aabne.json"), opdateret = {};
  // erhverv.html skriver "N kommuner i arkivet" i kilden, så tallet også passer uden JavaScript (Asger 23/12-2026): hold det lig
  // antallet af kommuner med sager. tests/unit/erhverv-finish.test.mjs tjekker, at de to er ens.
  if (Array.isArray(aabneK) && aabneK.length) {
    const eh = join(ROD, "avis", "erhverv-salg.html"), foer = await readFile(eh, "utf8").catch(() => ""), efter = foer.replace(/(<b class="n-aabne">)\d+(<\/b>)/, `$1${aabneK.length}$2`);
    if (efter !== foer) await writeFile(eh, efter);
  }
  for (const k of Array.isArray(aabneK) ? aabneK : []) opdateret[k.slug] = (await jsonFil(`data/${k.slug === "koebenhavn" ? "kk" : k.slug}.json`)).opdateret || "";
  const aktive = aktiveKommuner({ aabne: (Array.isArray(aabneK) ? aabneK : []).filter((k) => erAaben(k.slug)), opdateret, idag: IDAG });
  H.opdateret = opdateret; // til "Senest hentet 14. december" på kommunernes sider (avis/friskhed.mjs)
  await writeFile(join(ROD, "assets", "aktive-kommuner.json"), JSON.stringify({ antal: aktive.length, dato: IDAG, kommuner: aktive.map((k) => k.slug) }));
  forsidePapir.tal = forsideTal({ sager: alleSager.filter((s) => sagErAaben(s)), kommuner: aktive.length, idag: IDAG });

  // Sagssider
  const prUdvalg = new Map();
  for (const s of sager) { if (!prUdvalg.has(s.udvalg)) prUdvalg.set(s.udvalg, []); prUdvalg.get(s.udvalg).push(s); }
  const vej = sagensVej(alleSager, H);
  const delebilleder = await bygDelebilleder(sager, H, billedeSti);
  // "Mere fra …" under sagen: samme udvalg i samme kommune
  const prKommuneUdvalg = new Map();
  for (const s of alleSager) { const k = `${s.kommune}|${s.udvalg}`; if (!prKommuneUdvalg.has(k)) prKommuneUdvalg.set(k, []); prKommuneUdvalg.get(k).push(s); }
  const seo = sagTitler(alleSager, kommunensNavn); // titel og beskrivelse med kommune, dato og udvalg, så ingen to sagssider er ens (avis/seo.mjs)
  for (const s of alleSager) {
    if (laast.has(s.url.slice(4))) continue;
    const krop = s.afsnit.filter((a) => a.titel !== "Resumé" && !/beslutning/i.test(a.titel));
    const relateret = prKommuneUdvalg.get(`${s.kommune}|${s.udvalg}`).filter((x) => x !== s).slice(0, 5);
    // Sagssiden som i Nordnet (avis/sagsside.mjs): faner, referatet, status, nøgletal, partierne og hele sagen
    const ss = sagsside(s, {
      esc, idag: IDAG, link: partiLink(s), natkort: natkort(s), forenklet: FORENKLET[s.id]?.type === s.type ? FORENKLET[s.id] : null,
      vej: vej.get(s.id), udfaldOrd: H.udfaldOrd,
      status: statusDel(s), hvor: erKK(s) ? hvorNavn(s.udvalg) : s.udvalg, sted: kommunensNavn(s), kildeNavn: "kommunens", ugedag, datoTekst,
      overblik: hverdagBoks(s, PERSPEKTIV, esc) + hvadKanDuGoere(s) + vejBoks(s, vej, H) + kortNede(s, "../") + medieBoks(s, MEDIER)
        + erhvervHenvis(s, { rod: "../", kommune: erKK(s) ? "koebenhavn" : KOMMUNE[s.kommune]?.slug, navn: s.kommune || "København", esc }) + fejlLink(s),
      partier: forImodBoks(s, PERSPEKTIV, esc),
      hel: forklar(krop.map((a) => `<h2>${esc(a.titel)}</h2>\n${afsnitTilHtml(a.tekst)}`).join("\n") + (s.status === "besluttet" ? `<h2 id="beslutning">Beslutning</h2>\n${afsnitTilHtml(s.beslutning)}` : ""), esc)
        + (s.bilag.length ? `<h2>Bilag</h2><ul class="files">${s.bilag.map((b) => `<li>${/^https?:\/\//i.test(b.url || "") ? `<a href="${esc(b.url)}" rel="nofollow">${esc(b.navn)}</a>` : esc(b.navn)}</li>`).join("")}</ul>` : ""),
    });
    // Article til søgemaskinerne: billede, Sagsvagt som forfatter og udgiver, og datoer, der aldrig ligger i fremtiden (avis/seo.mjs)
    const sagsvagt = { "@type": "Organization", "@id": "https://sagsvagt.dk/#organisation", name: "Sagsvagt", url: SITE_URL };
    const jsonld = { "@context": "https://schema.org", "@type": "Article", headline: s.titel.slice(0, 110), ...sagDatoer(s, IDAG), inLanguage: "da", isBasedOn: s.kilde,
      mainEntityOfPage: SITE_URL + s.url, image: SITE_URL + (delebilleder.get(s.id) || OG_BILLEDE), author: sagsvagt,
      publisher: { ...sagsvagt, logo: { "@type": "ImageObject", url: `${SITE_URL}icon-512.png`, width: 512, height: 512 } } };
    const artikel = `<article>
      <header>
        ${kicker(s, "../")}
        <h1 class="hl">${esc(s.titel)}</h1>
        ${emneLinks(s, "../")}
        <!--foelg-->
        ${topBillede(s, "../")}
        ${flereBilleder(s, "../")}
      </header>
      <div class="body">
        ${ss.krop}
        <p class="source">Kilde: ${esc(kommunensNavn(s))}, ${esc(s.udvalg)}, ${s.type === "referat" ? "referat" : "dagsorden"} fra mødet ${ugedag(s.dato)} ${datoTekst(s.dato)}, punkt ${s.nr}. <a href="${esc(s.kilde)}" rel="nofollow">Læs den originale sag hos kommunen</a>.${s.kommunensTitel ? ` Kommunens titel: ${esc(s.kommunensTitel)}.` : ""}</p>
        ${erKK(s) ? stedLinks(stederFor(s), "../", H) : (() => { const ks = KSTED.get(s.kommune), m = `kommune/${KOMMUNE[s.kommune]?.slug}/`; return ks ? stedLinks(ks.byFor(s), "../", H, `${m}bydel/`, "Bydele i sagen:") + stedLinks(ks.stederFor(s), "../", H, `${m}sted/`) : ""; })()}
        <!--del-->
      </div>
    </article>`;
    // Samme artikel som fragment, så Min avis kan vise hele sagen (sag/ og min/ ligger begge ét niveau nede)
    await writeFile(join(ROD, "assets", "sager", s.url.slice(4)), artikel.replace("<!--del-->", "").replace("<!--foelg-->", ""));
    const sted = stedKort.get(s.id)?.sted || (erKK(s) ? stederFor(s) : KSTED.get(s.kommune)?.stederFor(s) || [])[0] || "";
    const indhold = `<div class="wrap">
  <div class="article">
    ${artikel.replace("<!--del-->", delRad(SITE_URL + s.url, s.titel)).replace("<!--foelg-->", foelgKnap(sted, erKK(s) ? "København" : s.kommune))}
    <aside class="side">
      ${vagtBoks("../", "sag", erKK(s) ? "København" : s.kommune)}
      ${relateret.length ? `<h2 class="rubrik">Mere fra ${esc(erLokaludvalg(s.udvalg) ? bydel(s.udvalg) : s.udvalg)}</h2>${relateret.map((x) => `<article class="mini">${kicker(x, "../", false)}<h3 class="hl"><a href="../${x.url}">${esc(x.titel)}</a></h3></article>`).join("")}` : ""}
    </aside>
  </div>
</div>
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>${DEL_SCRIPT}${AABN_SCRIPT}<script src="../assets/sagsside.js" defer></script>`;
    await writeFile(join(ROD, s.url), side({
      titel: seo.get(s).titel, beskrivelse: seo.get(s).beskrivelse,
      sti: s.url, rod: "../", indhold, ogType: "article", ogBillede: delebilleder.get(s.id), kommune: erKK(s) ? null : KOMMUNE[s.kommune],
      noindex: skalNoindex(s), // rutinesager, orienteringspunkter og politikerhåndbogen: tynde sider, som ikke skal i Google
    }));
  }
  // Forsvundne sager: den gamle adresse sender videre til sagens nye id eller fortæller, at sagen er væk (avis/adresser.mjs).
  // Kortet over gamle id'er (assets/adresser.json) bruger Sæt Dagsordenen til sine links.
  const adresseKort = await skrivForsvundne(join(ROD, "sag"), forsvundne, alleSager, { slug });
  await writeFile(join(ROD, "assets", "adresser.json"), JSON.stringify({ opdateret: IDAG, om: "Gamle sags-id'er: nyt id, eller null når sagen er væk hos kommunen. Adressen er sag/<id>.html.", sager: adresseKort }));
  console.log(`Faste adresser: ${Object.values(adresseKort).filter(Boolean).length} sendes videre, ${Object.values(adresseKort).filter((x) => !x).length} sager er væk`);

  // Udvalgs- og bydelssider
  const liste = (s, medUdvalg = false) => `<article class="med-billede">${lilleBillede(s, "../")}<div>${kicker(s, "../", medUdvalg)}<h2 class="hl"><a href="../${s.url}">${esc(s.titel)}</a></h2>${stemmeMini(s, esc)}</div></article>`;
  const udvalg = [...prUdvalg.keys()].filter((u) => !erLokaludvalg(u)).sort((a, b) => (VAEGT[b] ?? 2) - (VAEGT[a] ?? 2) || a.localeCompare(b, "da"));
  const lokal = [...prUdvalg.keys()].filter(erLokaludvalg).sort((a, b) => a.localeCompare(b, "da"));
  for (const u of [...udvalg, ...lokal]) {
    const lu = erLokaludvalg(u); const navn = lu ? bydel(u) : u;
    const sti = `${lu ? "bydel" : "udvalg"}/${slug(navn)}.html`;
    await writeFile(join(ROD, sti), side({
      titel: `${lu ? `${navn}: Nyt fra lokaludvalget` : navn} – Sagsvagt`,
      beskrivelse: `Sager og beslutninger fra ${lu ? `${navn} Lokaludvalg` : `${navn} i Københavns Kommune`}, hentet fra de officielle dagsordener og referater.`,
      sti, rod: "../", aktiv: u === "Borgerrepræsentationen" ? "br" : lu ? "bydel" : "udvalg",
      indhold: `<div class="wrap"><div class="listing"><h1>${esc(lu ? `${navn}` : navn)}</h1><p class="abonner"><a href="${kalenderLink(u, "../", H)}">Føj møderne til din kalender</a> · <a href="${feedLink(u, "../", H)}">RSS</a> · <a href="../boks.html?vis=boks/${lu ? `bydel/${slug(bydel(u))}` : `udvalg/${slug(u)}`}.html">Sæt på din hjemmeside</a></p>${flereListe(prUdvalg.get(u).map((s) => liste(s)))}</div></div>`,
    }));
  }
  // visIntro: false, når introen kun gentager overskriften (den bruges stadig som beskrivelse til søgemaskiner)
  const oversigt = (titel, intro, navne, mappe, aktiv, visIntro = true) => side({
    titel: `${titel} – Sagsvagt`, beskrivelse: intro, sti: `${mappe}/`, rod: "../", aktiv,
    indhold: `<div class="wrap"><div class="listing"><h1>${titel}</h1>${mappe === "udvalg" ? `<ul class="chips pl-link"><li><a href="../kommune/koebenhavn/politikere/">Følg en politiker i Borgerrepræsentationen</a></li></ul>` : ""}<ul class="chips">${navne.map((u) => `<li><a href="${slug(mappe === "bydel" ? bydel(u) : u)}.html">${esc(mappe === "bydel" ? bydel(u) : u)} <span style="opacity:.6">(${prUdvalg.get(u).length})</span></a></li>`).join("")}</ul></div></div>`,
  });
  await writeFile(join(ROD, "udvalg", "index.html"), oversigt("Udvalg i Københavns Kommune", "Borgerrepræsentationen og de stående udvalg.", udvalg, "udvalg", "udvalg", false));
  await writeFile(join(ROD, "bydel", "index.html"), oversigt("Bydele i København", "Hver bydel har et lokaludvalg, som behandler sager om byrum, trafik, puljer og høringer i lokalområdet.", lokal, "bydel", "bydel"));

  // Emnerne (siderne bygges i avis/soegesider.mjs, når assets/sager.json er skrevet)
  const prEmne = Object.fromEntries(Object.keys(EMNER).map((id) => [id, sager.filter((s) => s.emner.includes(id) && !s.rutine)]));

  // Møder: ét møde er et udvalg på en dato. Antallet af punkter tæller hele dagsordenen,
  // listen viser de sager, vi bringer. Dagsordenen hos kommunen er sagens adresse uden "/punkt-N".
  const moeder = new Map();
  for (const s of alle) {
    if (!erKK(s) || /\btest/i.test(s.udvalg)) continue; // mødeoversigten, kalenderne og Min avis er Københavns (testudvalg fra mødesystemet tæller ikke)
    const k = `${s.dato}|${s.udvalg}`;
    if (!moeder.has(k)) moeder.set(k, { dato: s.dato, udvalg: s.udvalg, url: s.kilde.replace(/\/punkt-[^/]+$/, ""), antal: 0, referat: false, sager: [] });
    const m = moeder.get(k); m.antal++; if (s.type === "referat") m.referat = true;
  }
  for (const s of sager) moeder.get(`${s.dato}|${s.udvalg}`)?.sager.push(s);
  for (const m of moeder.values()) m.sager.sort((a, b) => (a.rutine - b.rutine) || a.nr - b.nr);
  const udvalgUrl = (u) => `${erLokaludvalg(u) ? "bydel" : "udvalg"}/${slug(erLokaludvalg(u) ? bydel(u) : u)}.html`;
  const kommendeMoeder = [...moeder.values()].filter((m) => m.dato >= IDAG).sort((a, b) => a.dato.localeCompare(b.dato) || a.udvalg.localeCompare(b.udvalg, "da"));
  const senesteMoeder = [...moeder.values()].filter((m) => m.dato < IDAG && (d(IDAG) - d(m.dato)) / 864e5 <= 21).sort((a, b) => b.dato.localeCompare(a.dato) || a.udvalg.localeCompare(b.udvalg, "da"));
  await writeFile(join(ROD, "moeder.html"), side({
    titel: "Møder – Sagsvagt", beskrivelse: "Kommende og seneste møder i Borgerrepræsentationen, udvalgene og lokaludvalgene i København, med punkterne på dagsordenen.",
    sti: "moeder.html", rod: "", aktiv: "moeder",
    indhold: `<div class="wrap"><div class="listing moeder">
  <h1>Møder</h1>
  ${moedeListe({ kommende: kommendeMoeder, seneste: senesteMoeder, idag: IDAG, esc, kalender: "kalender/alle.ics",
    href: (s) => s.url, billede: (s) => billedeSti(s), billedeAttr: (s) => smaaAttr(billedeSti(s), "", smaa),
    tag: (s) => s.emner.length ? `<span class="emne-tag ${EMNER[s.emner[0]].f}">${esc(EMNER[s.emner[0]].navn)}</span>` : "",
    navn: (m) => prUdvalg.has(m.udvalg) ? `<a href="${udvalgUrl(m.udvalg)}">${esc(hvorNavn(m.udvalg))}</a>` : esc(hvorNavn(m.udvalg)),
    mere: (m) => prUdvalg.has(m.udvalg) ? `<a href="${udvalgUrl(m.udvalg)}">Se alle sager fra ${esc(hvorNavn(m.udvalg))}</a>` : "",
    veje: [["udvalg/borgerrepraesentationen.html", "Borgerrepræsentationen"], ["udvalg/", "Udvalg"], ["partier.html", "Politikerne"], ["hoeringer.html", "Høringer"]] })}
</div></div>`,
  }));

  // Søgning: søger i assets/sager.json i browseren. Samme søgeside som de andre kommuner (avis/udgave.mjs),
  // med en vælger, så man kan skifte til en anden kommunes sager.
  const udgaver = [...new Set(andre.map((s) => s.kommune))].map((n) => KOMMUNE[n]).filter((k) => k && erAaben(k.slug)).sort((a, b) => a.navn.localeCompare(b.navn, "da"));
  const soegValg = [{ navn: "København", href: "soeg.html" }, ...udgaver.map((k) => ({ navn: k.navn, href: `kommune/${k.slug}/soeg.html` }))];
  await writeFile(join(ROD, "soeg.html"), side({
    titel: "Søg i sagerne – Sagsvagt", beskrivelse: "Søg i alle sager fra Københavns byråd, udvalg og lokaludvalg.", sti: "soeg.html", rod: "", aktiv: "soeg",
    indhold: soegIndhold({ rod: "", data: "assets/sager.json", antal: sager.length, valg: soegValg, aktiv: "København", emner: EMNER, slug: "koebenhavn",
      veje: [["gade.html", "Din gade"], ["emne/", "Emner"], ["kort.html", "Kort"], ["sted/", "Steder"], ["bydel/", "Bydele"], ["region/oestdanmark/", "Region Østdanmark"], ["folketinget/", "Folketinget"]] }),
  }));
  // "Søg din gade": én side til alle gader i alle kommuner (avis/gader.mjs). Forslagene og sagerne bygges til sidst, når
  // kommunernes sager.json er skrevet.
  await writeFile(join(ROD, "gade.html"), side({
    titel: "Søg din gade – Sagsvagt", beskrivelse: "Skriv din gade, og se de sager, politikerne har behandlet om den. Alle kommuner, vi læser, er med.", sti: "gade.html", rod: "", aktiv: "soeg",
    indhold: gadeIndhold({ foelg: foelgKnap("gaden", "København") }),
  }));

  // Partier, høringer, kalendere og RSS (avis/ekstra.mjs)
  await bygPartier(sager, H);
  await bygHoeringer(sager, H, { hoeringer: (await jsonFil("assets/naerhed.json"))?.hoeringer || [] });
  await bygKalendere([...moeder.values()], H);
  await bygFeeds(sager, H);

  // 404: vises af serveren for ukendte adresser (ErrorDocument i .htaccess). Links fra roden, fordi siden kan vises på enhver sti.
  await writeFile(join(ROD, "404.html"), side({
    titel: "Siden findes ikke – Sagsvagt", beskrivelse: "Siden findes ikke på Sagsvagt.", sti: "404.html", rod: "/", noindex: true,
    indhold: `<div class="wrap"><div class="listing prose" style="padding:48px 0 64px">
  <p class="kicker"><span class="status">Fejl 404</span></p>
  <h1>Siden findes ikke</h1>
  <p class="intro">Adressen er forkert, eller sagen er flyttet. Kommunerne lægger nogle gange en sag om, så den får en ny adresse.</p>
  <ul class="chips" style="margin-top:20px">
    <li><a href="/index.html">Til forsiden</a></li>
    <li><a href="/kommune/">Find din kommune</a></li>
    <li><a href="/soeg.html">Søg i sagerne</a></li>
  </ul>
</div></div>`,
  }));

  // Om-side: antallet af åbne kommuner og ét link til listen (ikke en mur af 95 navne, Asger 6/12-2026)
  const aabneTekst = udgaver.length > 1 ? `${udgaver.length} kommuner mere` : udgaver.length ? udgaver[0].navn : "flere kommuner";
  await writeFile(join(ROD, "assets", "kort-sager.json"), JSON.stringify(paaKort));
  await writeFile(join(ROD, "kort.html"), side({
    titel: "Kort over sagerne i København – Sagsvagt", beskrivelse: "Se på kortet, hvad politikerne i København beslutter om din gade, skole og park.", sti: "kort.html", rod: "", aktiv: "kort",
    indhold: `<div class="wrap">
  <h1 class="hl kort-h">Hvad sker der i din gade?</h1>
  <div id="sagskort" class="sagskort" role="region" aria-label="Kort over sagerne"><div class="kort-start"><button class="btn" type="button" id="vis-kort">${ikon("sted")}Vis kortet</button><p>Kortet hentes fra OpenStreetMap, når du trykker. Indtil da sender siden ingenting til andre.</p></div></div>
  <p class="kort-noegle"><span class="kn-kommer">Kommer op</span><span class="kn-besluttet">Besluttet</span></p>
  <details class="kort-liste"><summary>${paaKort.length === 1 ? "Se sagen" : `Se de ${paaKort.length} sager`} som liste</summary><ul>${[...paaKort].sort((a, b) => a.sted.localeCompare(b.sted, "da") || b.dato.localeCompare(a.dato)).map((s) => `<li><a href="${esc(s.url)}">${esc(s.titel)}</a><span>${esc(s.sted)} · ${esc(s.hvor)} · ${s.status === "kommer" ? "Kommer op" : "Besluttet"} ${datoTekst(s.dato)}</span></li>`).join("")}</ul></details>
  <p class="lille">Kort: © <a href="https://www.openstreetmap.org/copyright" rel="nofollow">OpenStreetMap</a>-bidragydere. Stedet er fundet ud fra sagens tekst og kan være upræcist.</p>
</div>
<link rel="stylesheet" href="assets/leaflet/leaflet.css">
<script src="assets/leaflet/leaflet.js"></script>
<script>/* Kortfliserne hentes først fra OpenStreetMap, når man trykker "Vis kortet" (ingen opslag hos andre uden et klik) */
document.getElementById("vis-kort").addEventListener("click",function(){var f=document.getElementById("sagskort");f.innerHTML="";f.classList.add("henter","vist");f.setAttribute("aria-busy","true");
var k=L.map(f,{scrollWheelZoom:false}).setView([55.676,12.568],12);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).on("load",function(){f.classList.remove("henter");f.removeAttribute("aria-busy")}).addTo(k);
function e(t){return String(t).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
fetch("assets/kort-sager.json").then(function(r){return r.json()}).then(function(l){var g=[];l.forEach(function(s){
var m=L.circleMarker([s.lat,s.lon],{radius:8,weight:2,color:"#0E0F14",fillColor:s.status==="kommer"?"#B7BBD8":"#DCA9A5",fillOpacity:1}).addTo(k);
m.bindPopup('<p class="kort-pop-sted">'+e(s.sted)+" · "+e(s.hvor)+'</p><a href="'+e(s.url)+'">'+e(s.titel)+"</a>");g.push([s.lat,s.lon])});
if(g.length)k.fitBounds(g,{padding:[24,24],maxZoom:14})}).catch(function(){var p=document.createElement("p");p.className="besked fejl";p.textContent="Sagerne kunne ikke hentes til kortet lige nu. Prøv igen om lidt.";f.after(p)})},{once:true});</script>`,
  }));
  // Stilarterne til grafikken ligger i avis/stil/*.css og samles i assets/grafik.css
  const stilFiler = (await readdir(join(ROD, "avis", "stil"))).filter((f) => f.endsWith(".css")).sort();
  const grafikCss = (await Promise.all(stilFiler.map((f) => readFile(join(ROD, "avis", "stil", f), "utf8")))).join("\n");
  await writeFile(join(ROD, "assets", "grafik.css"), grafikCss);
  // Samme stilarter til sagsvinduet i Min avis (min/index.html), hvor hver regel kun gælder inde i .laes-indhold.
  // Min avis har sine egne klasser med samme navne (kort-billede, sg-…, felt), som hele grafik.css ville ødelægge.
  await writeFile(join(ROD, "assets", "grafik-laes.css"), kunInde(grafikCss, ".laes-indhold"));
  await writeFile(join(ROD, "foto.html"), side({
    titel: "Send et billede – Sagsvagt", beskrivelse: "Send et billede fra et sted, politikerne beslutter noget om. Vi viser det med dit navn.", sti: "foto.html", rod: "", indhold: fotoSideIndhold(),
  }));
  // Spørgeskemaet til læserne: kun via det personlige link i mailen, så siden skal ikke i Google eller sitemap
  await writeFile(join(ROD, "spoergeskema.html"), side({
    titel: "Hvad synes du om Sagsvagt?", beskrivelse: "Spørgeskema til Sagsvagts læsere.", sti: "spoergeskema.html", rod: "", indhold: spoergeskemaIndhold(), noindex: true,
  }));
  await writeFile(join(ROD, "om.html"), side({
    titel: "Om Sagsvagt", beskrivelse: "Sagsvagt gør det let at følge med i, hvad politikerne i din kommune beslutter.", sti: "om.html", rod: "", aktiv: "om",
    // Til søgemaskiner og AI-tjenester: siden handler om Sagsvagt (organisationen er beskrevet på forsiden, vagt.html)
    jsonld: { "@context": "https://schema.org", "@type": "AboutPage", url: `${SITE_URL}om.html`, name: "Om Sagsvagt", inLanguage: "da", about: { "@type": "Organization", "@id": "https://sagsvagt.dk/#organisation", name: "Sagsvagt", url: SITE_URL } },
    indhold: `<div class="wrap"><div class="listing prose"><h1>Om Sagsvagt</h1>
<p>Sagsvagt er en gratis lokalavis${alleAabne() ? " for hele Danmark" : ""}. Vi gør det let at følge med i, hvad politikerne i din kommune beslutter. Hver dag læser vi de dagsordener og referater, kommunen selv offentliggør, og samler sagerne ét sted, så du ikke skal lede i udvalgenes dokumenter.</p>
<h2>Hvor kommer sagerne fra?</h2>
<p>Alt på Sagsvagt kommer fra kommunernes offentligt tilgængelige dagsordener og referater. Vi er startet i Københavns Kommune med Borgerrepræsentationen, udvalgene og de 12 lokaludvalg${alleAabne() ? ` og har åbnet ${aabneTekst}. Flere kommuner følger efter, hvor flest skriver sig op.` : `. Lige nu er avisen kun åben i ${["København", ...udgaver.map((k) => k.navn)].join(", ").replace(/, ([^,]*)$/, " og $1")}, mens vi gør den færdig. Snart åbner den i kommunerne igen.`} Hver sag linker til den originale side hos kommunen.</p>
<p class="om-kommuner"><a class="btn" href="kommune/">${ikon("sted")}Find din kommune</a></p>
<h2>Hvordan bliver teksterne lavet?</h2>
<p>De fleste overskrifter, "Kort fortalt", "Hvad betyder det for dig?" og argumenterne for og imod er skrevet af en AI ud fra kommunens egen tekst. AI kan tage fejl, så teksterne er mærket på sagen. Indstillinger, beslutninger, stemmer og resten af sagen er kommunens egne ord, som vi henter automatisk fra dagsordener og referater. Læs altid den originale sag hos kommunen, før du handler på den.</p>
<h2>Hvem står bag?</h2>
<p>Sagsvagt drives af Asger Christian Mansa (CVR 46841514). Sagsvagt er partineutral: alle partier vises ens og efter de samme regler, sagerne udvælges efter emne og ikke efter parti, og vi skriver ikke holdninger ind i sagerne. Debatindlæg bringes under skribentens eget navn.</p>
<h2>Hvad er "Besluttet" og "På dagsordenen"?</h2>
<p>"Besluttet" betyder, at referatet fra mødet er offentliggjort, og at vi viser udvalgets beslutning. "På dagsordenen" betyder, at sagen skal behandles på et kommende møde.</p>
<h2>Fejl og rettelser</h2>
<p>Ser du en fejl, eller er en sag gengivet forkert, så skriv til os, så retter vi det hurtigst muligt. Læs altid den originale sag, før du handler på den.</p>
<h2>Kontakt</h2>
<p><a href="mailto:mansa@sagsvagt.dk">mansa@sagsvagt.dk</a></p>
</div></div>`,
  }));

  // Data til søgningen og Min avis (min/index.html, lukket indtil login): en kompakt udgave af alle publicerede sager.
  // e er sagens emner, et emnerne i overskriften, x en kort tekst fra sagen til søgning, a aktualiteten 1–5 (avis/aktualitet.mjs).
  await writeFile(join(ROD, "assets", "sager.json"), JSON.stringify({
    opdateret: IDAG,
    emner: Object.fromEntries(Object.entries(EMNER).map(([id, e]) => [id, { navn: e.navn, f: e.f }])),
    moeder: [...kommendeMoeder, ...senesteMoeder].map((m) => ({ dato: m.dato, u: m.udvalg, url: m.url, n: m.antal, referat: m.referat })),
    sager: sager.map((s) => ({
      id: s.id, t: s.titel, kt: s.kommunensTitel, d: listeDek(s.dek), u: s.udvalg, dato: s.dato, st: s.status, ud: s.udfald, kb: s.kortBesl || undefined, sm: s.stemmer, tal: s.tal,
      e: s.emner, et: s.emnerTitel, url: s.url, k: s.kilde, v: s.vaegt, r: s.rutine ? 1 : 0, b: H.billedeFil(s), bk: BV.kredit(s), x: saetninger(s.afsnit.map((a) => a.tekst).join(" "), 600),
    })).map((k) => ({ ...k, a: aktualitet(k, IDAG) })),
  }));

  // Bokse til andres hjemmesider og siden boks.html, hvor man henter koden (avis/boks.mjs)
  // Emnesiderne i appens design, også dem til det, folk søger på (avis/soegesider.mjs)
  const soegesider = await bygEmnesider(IDAG);
  console.log(`Emnesider: ${Object.keys(EMNER).length} faste og ${soegesider.length} til søgninger`);
  const antalBokse = await bygBokse({ sager, udvalg, lokal, prUdvalg, prEmne }, H);
  // En side for hver af de 98 kommuner (avis/kommuner.mjs)
  const { kommuner, kommuneSider } = await bygKommuner({ sager, andre, alle, soegValg, KSTED, TOPRAAD }, H);

  // Folketinget og regionsrådene (avis/niveauer.mjs): egne sider under folketinget/ og region/ og assets/niveauer.json
  const regionSager = (await laesRegioner(ROD)).map((s) => ({ ...s, titel: kommuneTitel(s.titel, false, (s.afsnit || []).map((a) => a.tekst).join("\n")), afsnit: (s.afsnit || []).map((a) => ({ ...a, tekst: udenFordeling(a.tekst) })) }))
    .filter(publicerbar).map(berig).map(regionAdresser).sort((a, b) => b.dato.localeCompare(a.dato) || a.nr - b.nr);
  const ft = await laesFolketinget(ROD, IDAG);
  const niveauUrls = await bygNiveauer({ ft, regionSager, kommuner: Object.values(KOMMUNE) }, { ...H, afsnitTilHtml, kortFortalt, fejlLink, DEL_SCRIPT, delRad });
  console.log(`Folketinget: ${ft.sager.length} sager. Regionerne: ${regionSager.length} sager`);
  // Skolereferatet til Sæt Dagsordenens undervisning (avis/skole.mjs): assets/skole.json, uden AI
  const skole = await bygSkole(ROD, { kommuneSager: alleSager, ftSager: ft.sager, regionSager, perspektiv: PERSPEKTIV, resumeer: RESUME, idag: IDAG, site: SITE_URL,
    filnavn: (x) => (x.niveau === "ft" ? "folketinget" : x.niveau === "region" ? slug(x.kommune) : KOMMUNE[x.kommune]?.slug || slug(x.kommune)) });
  console.log(`Skolereferater: ${skole.length} sager, ${skole.filter((x) => x.sikker).length} med sikker beslutning`);
  // Politikere, man kan følge (avis/politikere.mjs): Folketinget, Borgerrepræsentationen og regionsrådene
  const politikerUrls = await bygPolitikere({ ft, kkSager: sager, regionSager }, H);
  console.log(`Politikere: ${politikerUrls.length} sider`);

  // Sitemap og robots
  const stedUrls = await bygSteder(prSted, H);
  console.log(`${stedUrls.length - 1} stedsider`);
  // Når sagsvagt.dk/ er den nye forside, har tilmeldingen og København deres egne adresser
  const sideUrls = [...stedUrls, "", ...(FORSIDE_LIVE ? ["vagt.html", "kommune/koebenhavn.html"] : ["index.html"]), "om.html", "boks.html", "kort.html", ...(ERHVERV_AABEN ? ["erhverv.html"] : []), "soeg.html", "gade.html", "moeder.html", "partier.html", "hoeringer.html", "kommunekassen.html", "oversigt.html", ...(VIS_PRESSE ? ["presse.html"] : []), "udvalg/", "bydel/", "emne/", ...Object.keys(EMNER).map((id) => `emne/${id}.html`), ...soegesider.map(([, sti]) => sti), ...[...udvalg].map((u) => `udvalg/${slug(u)}.html`), ...lokal.map((u) => `bydel/${slug(bydel(u))}.html`), "kommune/", ...kommuner.filter((k) => k.slug !== "koebenhavn").map((k) => `kommune/${k.slug}.html`), ...kommuneSider, ...niveauUrls, ...politikerUrls];
  // Pressesiden og siden med links til alle de andre (avis/presse.mjs og avis/allesider.mjs), og hvor avisen er åben (avis/fakta.mjs)
  const naer = (await jsonFil("assets/naerhed.json")) || {};
  if (!VIS_PRESSE) await rm(join(ROD, "presse.html"), { force: true });
  const pressetal = !VIS_PRESSE ? [] : await bygPresse({ sager, hoeringer: naer.hoeringer || [], hentet: naer.opdateret?.slice(0, 10), idag: IDAG, erLokaludvalg });
  const antalSider = await bygAlleSider({
    emner: [...soegesider, ...Object.entries(EMNER).map(([id, e]) => [e.navn, `emne/${id}.html`])],
    udvalg: udvalg.map((u) => [u, `udvalg/${slug(u)}.html`]), bydele: lokal.map((u) => [bydel(u), `bydel/${slug(bydel(u))}.html`]),
    steder: [...prSted].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "da")).map(([n]) => [n, `sted/${slug(n)}.html`]),
  });
  await skrivFakta(ROD);
  console.log(`Pressesiden: ${pressetal.map((x) => x.tal).join(", ")}. Alle sider: ${antalSider} links`);
  // sitemap.xml er et indeks over flere filer, fordi der højst må stå 50.000 adresser i hver (avis/sitemap.mjs)
  const sitemaps = await skrivSitemap(ROD, SITE_URL, { sider: sideUrls, sager: alleSager.filter((s) => sagErAaben(s) && !skalNoindex(s)).map((s) => s.url) }, IDAG);
  console.log(`Sitemap: ${sitemaps.map(([n, l]) => `${n} (${l.length})`).join(", ")}`);
  const gader = await bygGader(ROD, { idag: IDAG });
  console.log(`Søg din gade: ${gader.gader} gader og steder i ${gader.kommuner} kommuner`);
  await bygFaelles();
  await skrivErhverv(ROD); // salgssiden, links og serverens kontakt til Erhverv (avis/erhverv-kontakt.mjs)
  await skrivHtaccess(ROD); // sender lukkede kommuners sager og undersider til deres undskyldning (avis/aabning.mjs)
  await writeFile(join(ROD, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /del/\nSitemap: ${SITE_URL}sitemap.xml\n`);
  // Billedlisten til Asgers næste fototur og fordelingen af billeder (avis/billedvalg.mjs)
  const billedliste = await BV.skrivListe(IDAG, (s) => s.url);
  console.log(`Billeder: ${Object.entries(BV.fordeling(alleSager)).map(([k, n]) => `${k} ${n}`).join(", ")}; billedlisten har ${billedliste.length} steder`);
  // Det nye design (avis/samlet.mjs) lægger sin forside og sine kommunesider oven på de gamle, når det er slået til i avis/samlet.json
  if (LIVE) await import("./samlet.mjs");
  // Avisen som i appen (avis/avisen.mjs) afløser forsiden fra avis/samlet.mjs
  if (APPAVIS) await bygAvisen(IDAG, { slug });
  // Landingssiden viser dagens avis på en computer og appen på telefoner (avis/landing.mjs), så den kommer efter avisen
  await bygLanding(IDAG);
  // Kommunekassen: hvor pengene kommer fra, hvad de går til, og hvad kommunen køber (avis/kommunekassen.mjs)
  await bygKommunekassen(IDAG);
  console.log(`Byggede forside, ${sager.length} sager, ${udvalg.length} udvalg, ${lokal.length} bydele, ${Object.keys(EMNER).length} emner, ${antalBokse} bokse`);
}

// Unittestene (tests/unit/sagsside.test.mjs m.fl.) importerer berig() og de andre hjælpere uden at bygge hele avisen
if (!process.env.BYG_SOM_MODUL) main().catch((e) => { console.error(e); process.exit(1); });
