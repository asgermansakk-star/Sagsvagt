// Sagsvagt Erhverv: rapporter med tidlige signaler om byggeri, planer, grunde, infrastruktur og energi fra kommunernes egne
// dagsordener og referater. Én rapport pr. kunde (eller pr. kommune til demo), bygget af sager.json, som avisen allerede laver.
//
// Kør:  node avis/signaler.mjs                         alle rapporter i plan/erhverv/kunder.json
//       node avis/signaler.mjs koebenhavn vejle greve  én demorapport pr. kommune (tidlige signaler)
//       node avis/signaler.mjs --energi aabenraa vejen én energiradar for de kommuner
//       node avis/signaler.mjs --eksempel                det offentlige eksempel til erhverv.html: data til kundens overblik
//                                                        og sager-side med rigtige signaler fra Trekantområdet, eller fra
//                                                        København, når avisen er lukket for en tid i de andre kommuner
//                                                        (erhverv/overblik-eksempel.json, se EKSEMPLER og bygEksempel)
//       node avis/signaler.mjs --indeks                  signalindekset for alle åbne kommuner til kundernes rapportside og
//                                                        erhvervsmailen (api/_erhverv-signaler.json, se api/_erhverv.php)
//
// Rapporterne er til kunderne og må ikke ligge offentligt: de skrives til plan/erhverv/rapporter/ (plan/ uploades ikke).
// Billeder og links peger på sagsvagt.dk, så rapporten kan sendes som én fil. Bilag gengives ikke (ophavsretsloven § 9);
// vi refererer kort og linker til kommunens eget dokument. Partier og stemmer fremhæves ikke, kun udfaldet.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { raaSager, kortPasser, udenGaet } from "./erhverv-fakta.mjs";

const ROD = join(import.meta.dirname, "..");
const SITE = (process.env.SITE_URL || "https://sagsvagt.dk/").replace(/\/?$/, "/");
let UD = join(ROD, "plan", "erhverv", "rapporter");
const IDAG = new Date().toISOString().slice(0, 10);
const DAGE_TILBAGE = 90;
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const dato = (d) => { const [, m, dg] = d.split("-"); return `${Number(dg)}. ${MDR[m - 1]}`; };
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dageSiden = (d) => (Date.parse(IDAG) - Date.parse(d)) / 864e5;

// ---------- Hvad er et signal? ----------
// Typerne i den rækkefølge, de står i rapporten. Første type, der passer, vinder. Ordene er valgt ud fra 21.500 sager i 82
// kommuner (okt. 2026) og en mærket stikprøve på 150 signaler (26/10, salg/kvalitet/): "Infrastruktur" kræver noget, der
// ligger i gaden (vej, sti, kryds, plads), og "Boliger og byggeri" kræver et byggeord, så de ikke bliver skraldespande for alt
// med en anlægsbevilling eller ordet "boliger". Vand og kloak er klima. \b forhindrer fx "Vindmøllevej" i at blive til energi.
const GADE = "vej|vejen|sti|stier|broen|kryds|torv|plads|pladsen|p-plads|parkering|havn|station|gade|byrum|trafiksikkerhed";
const BYGNING = "skole|børnehus|børnehave|daginstitution|vuggestue|hal\\b|hallen|plejehjem|plejecenter|bygning|rådhus|bibliotek|svømmehal|idrætsanlæg|botilbud";
const TYPER = {
  signaler: [
    { id: "plan", navn: "Byudvikling og lokalplaner", om: "Nye bydele, lokalplaner og tillæg: hvad der kan bygges, hvor, og hvornår.",
      rx: /lokalplan|kommuneplantillæg|kommuneplan\b|byplan|planforslag|helhedsplan|byudvikling|byomdannelse|udviklingsplan|masterplan|planstrategi/ },
    { id: "grund", navn: "Grunde og ejendomme", om: "Salg, køb og udbud af kommunens grunde, arealer og bygninger.",
      rx: /grundsalg|salg af (grund|areal|ejendom|bygning)|køb af (grund|areal|ejendom)|udbud af (grund|areal|ejendom)|erhvervsgrund|erhvervsjord|erhvervsareal|byggegrund|byggefelt|byggemodning|jordkøb|arealoverdragelse|mageskifte|grunde til salg|udvidelse af (bolig|erhvervs)område/ },
    { id: "energi", navn: "Klima og energi", om: "Sol, vind, varme, biogas, vand og klimatilpasning.",
      rx: /solcelle|solpark|solenergi|\bvindmølle|vindmøller|energipark|biogas|geotermi|overskudsvarme|\bptx\b|power-to-x|varmepumpe|fjernvarme|vedvarende energi|ve-anlæg|skybrud|klimatilpasning|klimasikring|stormflod|kystsikring|oversvømmelse|spildevand|regnvand|separatkloak|kloakering|vådområde|lavbund|udtagning af|udtagningsprojekt|stenrev|elkedel|batteripark/ },
    { id: "infra", navn: "Infrastruktur", om: "Veje, cykelstier, kollektiv trafik, havne og byrum.",
      rx: new RegExp(`vejanlæg|vejprojekt|\\bletbane|\\bmetro\\b|cykelsti|trafikplan|(ny|nye|anlæg af|renovering af|udskiftning af|etablering af) .{0,20}\\bbro|motorvej|rundkørsel|krydsombygning|havneudvidelse|parkeringshus|stationsområde|projektforslag (for|af|til) .{0,40}(${GADE})|(anlægsbevilling|anlægsmidler|ombygning|renovering|udvidelse|etablering|anlæg) .{0,60}(${GADE})`) },
    { id: "bolig", navn: "Boliger og byggeri", om: "Nybyggeri, almene boliger, renoveringer og byggeprojekter.",
      rx: new RegExp(`skema [abc]\\b|almene? (familie|ungdoms|senior|ældre)?boliger|(opfør|byg|etabler|nye|flere|\\d+) .{0,30}boliger|nybyggeri|byggeprojekt|\\bbyggeri\\b|opførelse af|tilbygning|udbygning af|totalentreprise|hovedentreprise|entrepriseform|licitation|udbudsform|udbudsstrategi|ungdomsbolig|seniorbolig|plejeboliger|friplejehjem|nyt plejehjem|ny (skole|daginstitution|børnehave|hal)|(anlægsbevilling|anlægsmidler|ombygning|renovering|modernisering) .{0,80}(${BYGNING})|(udvidelse|udbygning) af .{0,25}(${BYGNING})|(${BYGNING}).{0,40}(ombygning|renovering|nybyg)`) },
    { id: "anlaeg", navn: "Andre anlæg", om: "Anlægsbevillinger, renoveringer og nedrivninger, der ikke passer i de andre typer.",
      rx: /anlægsbevilling|anlægsmidler|anlægsprojekt|renovering|nedrivning|områdefornyelse|landsbyfornyelse|byfornyelse|asfalt|facade/ },
  ],
  energi: [
    { id: "sol", navn: "Sol og batterier", om: "Solparker, solceller og batterier.", rx: /solcelle|solpark|solenergi|batteripark|elkedel/ },
    { id: "vind", navn: "Vind", om: "Vindmøller og vindmølleparker.", rx: /\bvindmølle|vindmøller|kystnær vind/ },
    { id: "gas", navn: "Biogas og PtX", om: "Biogas, PtX og brint.", rx: /biogas|\bptx\b|power-to-x|brint|metanol/ },
    { id: "varme", navn: "Varme", om: "Fjernvarme, varmepumper og varmeplaner.", rx: /fjernvarme|varmepumpe|varmeplan|overskudsvarme|geotermi/ },
    { id: "plan", navn: "Energiplaner og -parker", om: "Energiparker, temaplaner og VE-anlæg i kommuneplanen.", rx: /energipark|vedvarende energi|ve-anlæg|temaplan|energiplan|energistrategi/ },
  ],
};
// Sager, der ligner, men ikke er signaler. Testes kun på titlen: resuméer nævner ofte "personale" eller "budgetopfølgning"
// i rigtige projekter. Mønstrene fra stikprøven 26/10: dispensationer til enkeltejendomme, besøg og studieture,
// bevaringsvurderinger, bevillingsteknik og politisk proces. Dispensationer blokeres, medmindre de gælder boliger
// (fx "dispensation fra lokalplan til almene ungdomsboliger"). Fra stikprøve 3 (28/10): tilskudsansøgninger,
// evalueringer, hastighedsændringer og byer, der udgår af varmeplanen.
const IKKE =/indkvartering|takst|gebyr|tilsynsrapport|ansættelse|personale|klagesag|enkeltsag|ejendomsskat|lønpolitik|budgetopfølgning|regnskab|kunstværk|\bkunst\b|skulptur|navngivning|udsmykning|dispensation.{0,80}(tilbygning|udestue|drivhus|skur\b|fladt tag|grøn rabat|terrænregulering|carport|garage)|lovliggør|afstandskrav til skel|rundvisning|studietur|inspirationstur|besøg (af|hos|på|og)|årligt dialogmøde|bevaringsværdi|^statusorientering$|^orienteringspunkter|bevillingsmæssige ændringer|sammenlægning af bevillinger|^budgetforslag |svar på forslag fra|henvendelse til partierne|^intro(duktion)? til |begrebsafklaring|brugertilfredshed|handicappris|kommunikation om|specialkørsel|kørsel af|stomi|affaldsindsamling|sagsbehandlingstid|inddragelse af omverden|høringsperioden|dialogmøde og bilaterale|plejeboliganalyse|fjernvarmeoplag|fjernvarmekommunikation|stop for konvertering|bosætningsstrategi|bosætningsindsats|kulturarv|arkitekturpris|boligsocial|social masterplan|sociale masterplan|udtrædelse|udtræden|introduktion af|brugerinddragelse|p-fond|lovforslag|udlejningsaftale|delebil|beregningsværktøj|vejnavn|kontrollør|tilskudsmodel|venteliste|lukning af|gadealtan|samværstilbud|aktivitetstilbud|musikforløb|proces og tidsplan|opstart af planstrategi|politikken\b|\bpolitik for|målsætning|omprioritering|revisionsberetning|^budget \d|byggetilladelse|enfamiliehus|dispensation(?!.{0,80}(almen|boliger|ungdomsbolig|etagebolig))|facadeskilt|ansøgning om tilskud|^evaluering af|hastighedsændring|hastighedsgrænse|udgår som|\bskilt|spørgsmål ift|borgerdrevne|opfølgningsrapport|beredskab/;

// Stadiet læses af kommunens egne ord. Rækkefølgen er projektets livsløb, så de tidligste står først i rapporten.
// "Endelig" i titlen vinder over "forslag". "Vedtaget" kræver, at udfaldet eller teksten siger det; ellers "Behandlet".
const STADIER = [
  { id: "endelig", navn: "Til endelig vedtagelse", om: "Forslaget er tilbage efter høring og skal vedtages endeligt.", rx: /endelig vedtagelse|endeligt vedtag|endelig godkendelse|\bendelig\b/ },
  { id: "ide", navn: "Idé", om: "Tidlige drøftelser, indledende høring, forundersøgelse og markedsdialog, før der ligger et forslag.",
    rx: /indledende høring|igangsætning af (lokalplan|planlægning)|igangsættelse af (lokalplan|planlægning)|forundersøgelse|markedsdialog|idéoplæg|ideoplæg|principbeslutning|principper for|drøftelse|vision|strategi|screening|igangsættelse af planlægning|planlægning for/ },
  { id: "forslag", navn: "Forslag", om: "Et konkret forslag eller projekt er til politisk behandling.", rx: /forslag til|projektforslag|planforslag|dispositionsforslag|skitseforslag|skema a\b/ },
  { id: "hoering", navn: "Høring", om: "Forslaget er i offentlig høring eller naboorientering.", rx: /offentlig høring|i høring|høringssvar|naboorientering|høring om|høring af/ },
  { id: "igang", navn: "I gang", om: "Anlæg, udbud eller byggeri er sat i gang.", rx: /anlægsbevilling|frigivelse af|udbud|licitation|byggestart|igangsætning|igangsat|påbegyndt|anlægsarbejde|kontrakt|status på|statusorientering|skema [bc]\b/ },
  { id: "vedtaget", navn: "Vedtaget", om: "Besluttet eller godkendt.", rx: /vedtog|vedtaget|besluttede|godkendt|godkendte|tiltrådt|tiltrådte|anbefalet|anbefalede/ },
  { id: "behandlet", navn: "Behandlet", om: "Behandlet på et møde, uden at referatet siger, hvad der blev besluttet.", rx: /./ },
];
const RAEKKE = ["ide", "forslag", "hoering", "endelig", "vedtaget", "igang", "behandlet"];

const EMNEBILLEDER = ["aeldre", "affald", "bolig", "budget", "byggeri", "erhverv", "klima", "kultur", "skole", "social", "trafik", "unge"];
const TYPEBILLEDE = { plan: "byggeri", grund: "byggeri", bolig: "bolig", infra: "trafik", anlaeg: "byggeri", energi: "klima", sol: "klima", vind: "klima", gas: "klima", varme: "klima" };
const billede = (s, type) => SITE + (s.b || `assets/emner/${TYPEBILLEDE[type] || [...(s.e || [])].find((e) => EMNEBILLEDER.includes(e)) || "generel"}.svg`);

// Administrative punkter (valg af medlemmer, repræsentanter, mødeplaner) nævner ofte lokalplaner uden selv at være et signal.
// "Valg af entrepriseform" og "udpegning af udviklingsområder" er derimod signaler.
const ADMIN = /valg af (medlem|repræsentant|formand|næstformand|forperson|stedfortræder|suppleant)|generel orientering|forperson|formand|repræsentant|gå-hjem|mødeplan|mødekalender|arbejdsgruppe|udpegning af (medlem|repræsentant)|kommissorium|evaluering af (processen|arbejdet)|deltagelse i|invitation|meddelelser|forespørgsel|spørgsmål til/;
function klassificer(s, segment) {
  const titel = `${s.t} ${s.kt || ""}`.toLowerCase(), tekst = `${titel} ${s.d || ""}`.toLowerCase();
  if (IKKE.test(titel) || ADMIN.test(titel)) return null;
  // Overskriften afgør typen; beskrivelsen kun, når overskriften ikke siger noget om det
  const type = TYPER[segment].find((t) => t.rx.test(titel)) || TYPER[segment].find((t) => t.rx.test(tekst));
  if (!type) return null;
  // Titlen vejer tungest: "Endelig vedtagelse af lokalplan" er til endelig vedtagelse, også hvis resuméet nævner høringen.
  // Vedtaget læses af udfaldet (ud/kb) eller teksten; kommende sager er forslag, indtil de er behandlet.
  const ord = (x) => !["vedtaget", "behandlet"].includes(x.id);
  let stadie = STADIER.find((x) => ord(x) && x.rx.test(titel)) || STADIER.find((x) => ord(x) && x.rx.test(tekst));
  if (!stadie) {
    const udfald = `${s.ud || ""} ${s.kb || ""} ${s.d || ""}`.toLowerCase();
    stadie = STADIER.find((x) => x.id === (s.st === "kommer" ? "forslag" : STADIER.find((y) => y.id === "vedtaget").rx.test(udfald) ? "vedtaget" : "behandlet"));
  }
  return { type, stadie };
}

// Titlen siger, hvad mødet skulle tage stilling til. Er det godkendt dér, er projektet kommet videre: et planforslag går i høring, og en endelig
// vedtagelse eller et projektforslag er vedtaget. Et lokaludvalg eller et råd svarer kommunen; det vedtager ikke projektet
export const RAAD = /lokaludvalg|(?<!by)r[åa]d(et)?$/i;
export function stadiet(s, id) {
  if (RAAD.test(s.u) && ["vedtaget", "igang"].includes(id)) return "behandlet";
  // "Anlægsbevilling til …" på en kommende dagsorden er ikke i gang, før der er stemt. En status eller et skema C er om noget, der er i gang
  if (s.st === "kommer" && ["vedtaget", "igang"].includes(id) && !/\bstatus|skema c\b/i.test(`${s.t} ${s.kt || ""}`)) return "endelig";
  if (RAAD.test(s.u) || s.st === "kommer" || !["endelig", "forslag"].includes(id) || !/godkend|vedtag/i.test(`${s.ud || ""} ${s.kb || ""}`) || /ikke|anbefal|udsat|udsk[uy]d/i.test(s.ud)) return id;
  return id === "forslag" && /lokalplan|kommuneplan|plantillæg|planforslag/i.test(`${s.t} ${s.kt || ""}`) ? "hoering" : "vedtaget";
}

// ---------- Data ----------
async function hentKommune(slug, navne) {
  const f = slug === "koebenhavn" ? join(ROD, "assets", "sager.json") : join(ROD, "kommune", slug, "sager.json");
  const d = JSON.parse(await readFile(f, "utf8"));
  return { slug, navn: navne[slug] || slug, sager: d.sager, moeder: d.moeder || [] };
}

// Samme sag på tværs af udvalg og møder: titlen uden "Forslag til" o.l. (også nøglen, kunderne følger en sag med)
const sagsNoegle = (s) => (s.kt || s.t).toLowerCase().replace(/\s+/g, " ").replace(/^(forslag til|endelig vedtagelse af|vedtagelse af)\s+/, "").slice(0, 90);
function signaler(k, segment) {
  const valgt = k.sager.filter((s) => (s.st === "kommer" && s.dato >= IDAG) || (s.st !== "kommer" && dageSiden(s.dato) <= DAGE_TILBAGE));
  // Samme sag behandles ofte i flere udvalg: den nyeste behandling bliver signalet, de andre står som "sagens vej"
  const prSag = new Map();
  for (const s of valgt) {
    const kl = klassificer(s, segment); if (!kl) continue;
    const noegle = sagsNoegle(s);
    const g = prSag.get(noegle) || { behandlinger: [] };
    g.behandlinger.push(s);
    if (!g.s || s.dato > g.s.dato) Object.assign(g, { s, ...kl });
    prSag.set(noegle, g);
  }
  return [...prSag.values()].map((g) => ({ ...g, behandlinger: g.behandlinger.sort((a, b) => a.dato.localeCompare(b.dato)) }));
}

// ---------- Rapporten ----------
const link = (s) => SITE + s.url;
function signalKort(g) {
  const s = g.s, kommende = s.st === "kommer";
  const tekst = s.d && s.d.length > 320 ? `${s.d.slice(0, 317).replace(/\s\S*$/, "")} …` : s.d || "";
  const vej = g.behandlinger.length > 1
    ? `<p class="vej">Sagens vej: ${g.behandlinger.map((b) => `<a href="${esc(link(b))}">${esc(b.u)} ${dato(b.dato)}</a>`).join(" → ")}</p>` : "";
  return `<article class="signal">
  <a class="sb" href="${esc(link(s))}" tabindex="-1" aria-hidden="true"><img src="${esc(billede(s, g.type.id))}" alt="" loading="lazy"></a>
  <div>
    <p class="kicker">${esc(g.type.navn)} · <span class="st st-${g.stadie.id}">${esc(g.stadie.navn)}</span>${kommende ? ` · <span class="kom">På dagsordenen ${dato(s.dato)}</span>` : ""}</p>
    <h3><a href="${esc(link(s))}">${esc(s.kt || s.t)}</a></h3>
    <p class="meta">${esc(s.u)} · ${kommende ? "møde" : "behandlet"} ${dato(s.dato)}${s.ud && !kommende ? ` · ${esc(s.ud.length > 120 ? s.ud.slice(0, 117) + " …" : s.ud)}` : ""}</p>
    ${tekst ? `<p class="dek">${esc(tekst)}</p>` : ""}
    ${vej}
    <p class="kilder"><a href="${esc(link(s))}">Læs sagen på Sagsvagt</a>${s.k ? ` · <a href="${esc(s.k)}" rel="nofollow">Kommunens dokument</a>` : ""}</p>
  </div>
</article>`;
}

function rapportHtml({ titel, undertitel, segment, kommuner, alle, eksempel }) {
  const typer = TYPER[segment];
  const antal = (f) => alle.filter(f).length;
  const kommende = alle.filter((g) => g.s.st === "kommer").sort((a, b) => a.s.dato.localeCompare(b.s.dato));
  const sektioner = typer.map((t) => {
    const l = alle.filter((g) => g.type.id === t.id).sort((a, b) => RAEKKE.indexOf(a.stadie.id) - RAEKKE.indexOf(b.stadie.id) || b.s.dato.localeCompare(a.s.dato));
    return l.length ? `<section class="type" id="${t.id}"><div class="type-h"><h2>${esc(t.navn)} <span>${l.length}</span></h2><p>${esc(t.om)}</p></div>${l.map(signalKort).join("\n")}</section>` : "";
  }).join("\n");
  const natkort = /^[a-z-]+$/.test(kommuner[0]?.slug || "") ? `url(${SITE}assets/natkort/${kommuner[0].slug}.jpg)` : "none";
  return `<!doctype html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(titel)} – Sagsvagt Erhverv</title>
<link rel="stylesheet" href="${SITE}assets/fonts/montserrat.css">
<style>
:root{--nat:#0E0F14;--blaek:#0C1430;--indigo:#28377A;--bordeaux:#3E0E14;--vin:#8A2430;--rubin:#B04A50;--rosen:#DCA9A5;--lyng:#B7BBD8;--kalk:#E6DFD3;--kalk-lys:#EEE8DE;--kalk-mork:#D9D1C3;--muted:#56535A;
  --sans:-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,"Segoe UI",sans-serif;--serif:ui-serif,"New York","Iowan Old Style",Georgia,serif;--rund:ui-rounded,"SF Pro Rounded",-apple-system,system-ui,sans-serif;
  --a-bund:#F2EEE7;--a-flade:#FCFBF8;--a-flade-2:#F6F3EE;--a-kant:rgba(14,15,20,.08);--rule:rgba(14,15,20,.1);--skygge-kort:inset 0 0 0 1px var(--a-kant),0 18px 40px -30px rgba(14,15,20,.45);--natkort:linear-gradient(180deg,rgba(14,15,20,.35),rgba(14,15,20,.72))}
*{box-sizing:border-box}body{margin:0;background:var(--a-bund);color:var(--nat);font:400 16px/1.55 var(--sans);letter-spacing:-.011em;-webkit-font-smoothing:antialiased}
h1,h2,h3,p{margin:0}a{color:var(--indigo);text-underline-offset:3px}.wrap{max-width:1000px;margin:0 auto;padding:0 24px}
.top{color:var(--kalk);margin:16px auto 34px;max-width:1240px;width:calc(100% - 32px);border-radius:32px;overflow:hidden;padding:28px 0 32px;background:var(--natkort),var(--nat) ${natkort} 60% 45%/cover}
.brand{display:flex;justify-content:space-between;align-items:center;font:600 14px var(--rund);opacity:.9}.brand span{font:700 11px var(--rund);letter-spacing:.12em;text-transform:uppercase;color:var(--rosen)}
.top .k{margin-top:40px;font:700 12px var(--rund);letter-spacing:.1em;text-transform:uppercase;color:var(--rosen)}
.top h1{font:700 clamp(36px,1.5rem + 3.2vw,60px)/1.02 var(--serif);letter-spacing:-.03em;margin:8px 0 12px -.04em}
.top p.u{color:rgba(230,223,211,.85);max-width:44em}
.tal{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:28px;border-top:1px solid rgba(230,223,211,.22)}
.tal div{padding:14px 0 0}.tal div+div{border-left:1px solid rgba(230,223,211,.22);padding-left:16px}
.tal b{display:block;font:700 34px/1 var(--rund);font-variant-numeric:tabular-nums}.tal span{display:block;margin-top:6px;font-size:12.5px;color:rgba(230,223,211,.78)}
main{padding:8px 0 64px}.note{font-size:13px;color:var(--muted);border-radius:16px;padding:14px 18px;background:rgba(252,251,248,.6);box-shadow:inset 0 0 0 1px var(--a-kant);margin-bottom:32px}
.kommende{background:var(--a-flade);border-radius:22px;box-shadow:var(--skygge-kort);padding:20px 22px;margin-bottom:40px}
.kommende h2{font:700 20px var(--serif);margin-bottom:10px}.kommende li{margin:6px 0}.kommende ul{margin:0;padding-left:18px}
.type{margin-top:44px}.type-h{padding-bottom:10px;margin-bottom:8px}
.type-h h2{font:700 28px/1.15 var(--serif);letter-spacing:-.02em}.type-h h2 span{font:700 14px var(--rund);color:var(--muted);margin-left:6px}.type-h p{color:var(--muted);font-size:14px;margin-top:4px}
.signal{display:grid;grid-template-columns:160px minmax(0,1fr);gap:20px;padding:20px 22px;margin-bottom:12px;background:var(--a-flade);border-radius:22px;box-shadow:var(--skygge-kort)}
.sb img{display:block;width:160px;aspect-ratio:16/9;object-fit:cover;border-radius:14px;background:var(--a-flade-2)}
.kicker{font:700 11.5px/1.5 var(--rund);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}
.st{color:var(--rubin)}.st-ide,.st-forslag{color:var(--indigo)}.kom{color:var(--vin)}
.signal h3{font:700 19px/1.3 var(--serif);letter-spacing:-.015em;margin-bottom:4px}.signal h3 a{color:var(--nat);text-decoration:none}.signal h3 a:hover{text-decoration:underline}
.meta{font-size:13px;color:var(--muted)}.dek{font-size:14.5px;margin-top:8px}.vej{font-size:12.5px;color:var(--muted);margin-top:8px}.kilder{font:600 13px var(--sans);margin-top:8px}
footer{background:var(--nat);color:rgba(230,223,211,.72);font-size:13px;padding:28px 0;margin:48px auto 16px;max-width:1240px;width:calc(100% - 32px);border-radius:28px}
@media (max-width:640px){.tal{grid-template-columns:1fr 1fr;gap:14px 0}.tal div:nth-child(3){border-left:0;padding-left:0}.signal{grid-template-columns:1fr;padding:16px}.sb img{width:100%}.top,footer{width:calc(100% - 20px);margin-top:10px;border-radius:26px}}
@media print{.top{margin:0;width:auto;border-radius:0;background:var(--nat)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.signal{break-inside:avoid}}
</style>
</head>
<body>
<header class="top"><div class="wrap">
  <div class="brand"><span>Sagsvagt Erhverv</span>${esc(dato(IDAG))} ${IDAG.slice(0, 4)}</div>
  <p class="k">${segment === "energi" ? "Energiradar" : "Tidlige signaler"}</p>
  <h1>${esc(titel)}</h1>
  <p class="u">${esc(undertitel)}</p>
  <div class="tal">
    <div><b>${alle.length}</b><span>signaler i alt</span></div>
    <div><b>${antal((g) => ["ide", "forslag"].includes(g.stadie.id))}</b><span>idé eller forslag</span></div>
    <div><b>${antal((g) => g.stadie.id === "hoering")}</b><span>i høring</span></div>
    <div><b>${kommende.length}</b><span>på kommende møder</span></div>
  </div>
</div></header>
<main><div class="wrap">
  <p class="note">${eksempel ? `Eksempel på en rapport fra Sagsvagt Erhverv, bygget ${esc(dato(IDAG))} af de rigtige sager. <a href="${SITE}erhverv.html">Se produkterne og priserne</a>.` : "Til kunden og efter aftale. Ikke til offentliggørelse."} Signalerne er fundet automatisk i kommunernes egne dagsordener og referater; tal, datoer og navne står i kommunens dokument, som hvert signal linker til. Bilag er ikke gengivet. Typer og stadier er Sagsvagts læsning, ikke kommunens betegnelse.</p>
  ${kommende.length ? `<section class="kommende"><h2>På kommende møder</h2><ul>${kommende.slice(0, 12).map((g) => `<li><b>${dato(g.s.dato)}</b> · ${esc(g.s.u)}: <a href="${esc(link(g.s))}">${esc(g.s.kt || g.s.t)}</a></li>`).join("")}</ul></section>` : ""}
  ${sektioner || `<p>Ingen signaler i perioden.</p>`}
</div></main>
<footer><div class="wrap">Sagsvagt Erhverv · CVR 46841514 · mansa@sagsvagt.dk · Kilder: ${esc(kommuner.map((k) => `${k.navn} Kommune`).join(", "))}, dagsordener og referater ${DAGE_TILBAGE} dage tilbage og kommende møder.</div></footer>
</body>
</html>`;
}

async function bygRapport({ fil, titel, segment = "signaler", kommuner: slugs, eksempel = false }, navne) {
  const kommuner = await Promise.all(slugs.map((s) => hentKommune(s, navne)));
  const alle = kommuner.flatMap((k) => signaler(k, segment).map((g) => ({ ...g, kommune: k.navn })));
  const hvor = kommuner.map((k) => k.navn).join(", ").replace(/, ([^,]*)$/, " og $1");
  const undertitel = segment === "energi"
    ? `Sager om sol, vind, biogas, varme og energiplaner i ${hvor}: de seneste ${DAGE_TILBAGE} dage og kommende møder.`
    : `Sager om byudvikling, lokalplaner, grunde, byggeri og infrastruktur i ${hvor}: de seneste ${DAGE_TILBAGE} dage og kommende møder. De tidligste står først.`;
  await mkdir(UD, { recursive: true });
  await writeFile(join(UD, fil), rapportHtml({ titel: titel || hvor, undertitel, segment, kommuner, alle, eksempel }));
  return { fil, antal: alle.length };
}

// ---------- Ét projekt, én linje ----------
// Et projekt kommer op igen og igen: i fagudvalget, i høring, i lokaludvalgene og i byrådet, med hver sin titel. Kunden skal se det
// én gang. Projektkortet giver projektet et navn (f.projekt). Den nyeste behandling i et udvalg, der beslutter, står for projektet;
// de andre bliver til linjer i dets vej. n er projektets nøgle, og gn de gamle nøgler (kommune og titel), så det, kunder allerede
// følger, stadig findes (er_noegler i api/_erhverv.php). Kortets er_projekt = false er et svar, en udpegning eller en lille pulje.
export function samlProjekter(l) {
  const navn = (x) => (x.f?.er_projekt === false ? "" : (x.f?.projekt || "").toLowerCase().replace(/\s+/g, " ").trim());
  return [...Map.groupBy(l, (x) => (navn(x) ? `${x.k}|projekt:${navn(x)}` : x.id))].map(([n, g]) => {
    if (!navn(g[0])) return g[0];
    const nyest = g.toSorted((a, b) => b.dato.localeCompare(a.dato)), h = nyest.find((x) => !RAAD.test(x.u)) || nyest[0];
    const vej = new Map(g.flatMap((x) => (x.vej.length ? x.vej : [[x.u, x.dato, x.url]])).map((b) => [b[2], b])), f = { ...h.f };
    for (const felt of ["bygherre", "hvor", "se_efter"]) f[felt] ??= nyest.find((x) => x.f[felt])?.f[felt] ?? null;
    f.muligheder = [...new Set(g.flatMap((x) => x.f.muligheder || []))];
    const geo = h.geo || nyest.find((x) => x.geo)?.geo, rv = Math.max(0, ...g.map((x) => x.rv || 0));
    return { ...h, n, gn: [...new Set(g.map((x) => x.n))], ty: Object.assign({}, ...g.map((x) => x.ty)), f, ...(geo && { geo }), ...(rv && { rv }),
      vej: vej.size > 1 ? [...vej.values()].sort((a, b) => a[1].localeCompare(b[1])) : [] };
  });
}
// Er det, kunden skulle holde øje med, overstået? "Høringen slutter 5. februar" er det den 6. februar, "i foråret 2027" den 1. juni og
// "i 2027" ved nytår. En dag uden år er den første efter sagen (fra). Uden en tid bliver det stående
const SLUT = { "starten af": 4, "begyndelsen af": 4, "midten af": 8, "slutningen af": 12, foråret: 5, sommeren: 8, efteråret: 11, vinteren: 12, "første halvår": 6, "andet halvår": 12, "1. kvartal": 3, "2. kvartal": 6, "3. kvartal": 9, "4. kvartal": 12, "første kvartal": 3, "andet kvartal": 6, "tredje kvartal": 9, "fjerde kvartal": 12 };
export function overstaaet(tekst, fra, idag) {
  const t = String(tekst || "").toLowerCase(), M = MDR.join("|"), iso = (a, m, d) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, tider = [];
  const rest = t.replace(new RegExp(`(\\d{1,2})\\. (${M})(?: (20\\d\\d))?`, "g"), (_, d, m, a) => {
    const nr = MDR.indexOf(m) + 1, aar = a || (iso(fra.slice(0, 4), nr, d) < fra ? Number(fra.slice(0, 4)) + 1 : fra.slice(0, 4)); tider.push(iso(aar, nr, d)); return " "; })
    .replace(new RegExp(`(${M})(?: måned)? (20\\d\\d)`, "g"), (_, m, a) => { tider.push(iso(a, MDR.indexOf(m) + 1, 31)); return " "; })
    .replace(new RegExp(`(${Object.keys(SLUT).join("|").replace(/\./g, "\\.")})(?: af| i)? (20\\d\\d)`, "g"), (_, o, a) => { tider.push(iso(a, SLUT[o], 31)); return " "; });
  for (const [, a] of rest.matchAll(/\b(20\d\d)\b/g)) tider.push(`${a}-12-31`);
  return tider.length > 0 && tider.sort().at(-1) < idag;
}

// ---------- Hvor langt er det for den, der vil have arbejdet? ----------
// Stadiet læses af titlen, og det er politikernes. "Anlægsbevilling til parkbroerne" hedder i gang, selv om arbejdet begynder i 2027, og
// en lånegaranti hedder vedtaget, selv om huset er ved at blive bygget. Projektkortet er læst af hele sagen og ved bedre (en ny agent
// prøvede appen som tegnestue 29/12-2026 og troede, at 112 plejeboliger var en ny mulighed)
const BYGGES = /\b(byggeri(et)?|nybyggeri(et)?|renovering(en|erne)?|ombygning(en)?|anlægsarbejdet|arbejdet|huset|projektet)( på \S+)? (er|var) (nu |allerede )?(i gang|under opførelse|ved at blive (opført|bygget|renoveret))/i;
const BEGYNDER = /(anlægsstart|byggestart|begynde|sættes i gang|udføres)/i;
export function stadieForJer(sd, f, dato, idag) {
  const t = [f?.tidsplan, f?.se_efter].filter(Boolean);
  if (t.some((x) => BYGGES.test(x)) || BYGGES.test(f?.hvad || "")) return "igang";
  if (sd !== "igang") return sd;
  // "fra 2027 til 2029" begynder i 2027
  const led = t.flatMap((x) => x.split(/[,;]\s|\.\s+(?=[A-ZÆØÅ])/)).filter((x) => BEGYNDER.test(x)).map((x) => x.replace(/(20\d\d)\s*(?:-|–|til)\s*20\d\d/g, "$1"));
  return led.some((x) => /20\d\d/.test(x) && !overstaaet(x, dato, idag)) ? "vedtaget" : sd;
}
// "lån på 318,1 mio. kr. til renoveringen og 125,2 mio. kr. til de nye boliger" er et projekt til 443,3 mio. Kortets beløb er kun det
// største af dem. Kun når hele teksten er sådan en liste; står der "heraf", "ellers" eller "ca.", er tallene ikke dele af det samme
export function samletBeloeb(tekst) {
  const t = String(tekst || "").replace(/^lån på /i, "").replace(/, afsat i [^,]*$/, ""), del = /^((?:\d[\d.]*(?:,\d+)?(?: og )?)+) (mio|mia)\. kr\. til (?!\d)[^,;]+?(?:,? og (?=\d)|, (?=\d)|$)/;
  if (/heraf|ellers|\bca\.|inkl|samlet|\bfra\b|mere/i.test(t)) return null;
  let rest = t, sum = 0, n = 0;
  for (let m; rest && (m = rest.match(del)); rest = rest.slice(m[0].length)) for (const x of m[1].split(" og ")) { sum += Number(x.replace(/\./g, "").replace(",", ".")) * (m[2] === "mia" ? 1e9 : 1e6); n++; }
  return !rest && n > 1 ? Math.round(sum) : null;
}
// Har nogen vundet udbuddet om projektet, siden sagen var på mødet, er det det nye. Kun byggearbejder, hvor udbuddet nævner projektet ved
// navn, og hvor sagen selv venter på en entreprenør. ub: de udbud, der nævner projektet, nyeste først
export function medUdbud(x, udbud) {
  const ord = (t) => ` ${String(t || "").toLowerCase().replace(/[^a-zæøåéü0-9]+/g, " ").trim()} `, navn = ord(x.f?.projekt);
  if (navn.length < 8) return x;
  const l = udbud.filter((u) => u.k.includes(x.k) && !u.er && ord(u.titel).includes(navn)).sort((a, b) => b.dato.localeCompare(a.dato));
  if (!l.length) return x;
  const v = l.find((u) => u.art === "vundet" && u.vinder.length && u.g.includes("bygge") && u.dato >= x.dato);
  const venter = /entrepren|udbud|licitation|kontrakt/i.test(`${x.f.se_efter || ""} ${x.f.naeste || ""}`);
  return { ...x, ub: l.map((u) => u.id), ...(v && venter && { sd: "igang", f: { ...x.f, se_efter: `${v.vinder[0]}${v.vinder.length > 1 ? " og andre" : ""} har fået opgaven`, naeste: null } }) };
}

// ---------- Indekset til serveren ----------
// Alle signaler fra alle åbne kommuner, begge segmenter, i én fil, som api/_erhverv.php filtrerer pr. kunde. Filen ligger i
// api/ med _ foran, så den ikke kan hentes udefra (api/.htaccess), og er i .gitignore, så den ikke kommer i det offentlige repo.
// "set" er den dag, robotten første gang så signalet (data/erhverv-foerst-set.json); den afgør, hvad der er nyt i ugens mail.
// Med gem = false skrives intet (eksemplet bruger indekset for én kommune uden at røre "først set").
async function bygIndeks(aabne, { gem = true } = {}) {
  const setFil = join(ROD, "data", "erhverv-foerst-set.json");
  let set = null;
  // Linjeskift fjernes før læsning, så en fil med linjeskift midt i en nøgle (fejlen 1/12-2026) stadig kan læses
  try { set = JSON.parse((await readFile(setFil, "utf8")).replace(/\n/g, "")); } catch {}
  const foersteGang = !set; set ||= {};
  // Projektkortene (avis/erhverv-fakta.mjs) og kommunernes EU-udbud (avis/udbud.mjs), hvis de findes
  let fakta = {}, udbud = { udbud: [], grupper: [] };
  try { fakta = JSON.parse(await readFile(join(import.meta.dirname, "erhverv-fakta.json"), "utf8")); } catch {}
  try { udbud = JSON.parse(await readFile(join(ROD, "data", "udbud.json"), "utf8")); } catch {}
  let kontakter = {};
  try { kontakter = JSON.parse(await readFile(join(ROD, "api", "_udbud-kontakt.json"), "utf8")); } catch {}
  let steder = {};
  try { steder = JSON.parse((await readFile(join(import.meta.dirname, "erhverv-steder.json"), "utf8")).replace(/\n/g, "")); } catch {}
  // Claude Haiku 5.5's bedømmelse af relevans 1–3 (avis/erhverv-relevans.mjs); mangler den, vises signalet som hidtil
  let relevans = {};
  try { relevans = JSON.parse(await readFile(join(import.meta.dirname, "erhverv-relevans.json"), "utf8")); } catch {}
  const signalerUd = new Map(), forkastet = new Set();
  for (const { slug, navn } of aabne) {
    let k; try { k = await hentKommune(slug, { [slug]: navn }); } catch { continue; }
    const raa = await raaSager(slug), moeder = Map.groupBy(raa.values(), (r) => `${r.dato} ${r.udvalg}`);
    for (const segment of ["signaler", "energi"]) for (const g of signaler(k, segment)) {
      const s = g.s, id = s.id || s.url;
      const x = signalerUd.get(id) || {
        id, k: slug, kn: navn, t: s.kt || s.t, u: s.u, dato: s.dato, kom: s.st === "kommer" ? 1 : 0,
        d: s.d && s.d.length > 320 ? `${s.d.slice(0, 317).replace(/\s\S*$/, "")} …` : s.d || "",
        ud: s.ud && s.st !== "kommer" ? (s.ud.length > 140 ? s.ud.slice(0, 137) + " …" : s.ud) : "",
        url: s.url, kl: s.k || "", b: billede(s, g.type.id).slice(SITE.length), sd: stadiet(s, g.stadie.id), ty: {}, n: `${slug}|${sagsNoegle(s)}`,
        vej: g.behandlinger.length > 1 ? g.behandlinger.map((b) => [b.u, b.dato, b.url]) : [],
      };
      x.ty[segment] = g.type.id;
      // Første gang filen laves, regnes alt, der allerede er behandlet, som set den dag, det blev behandlet
      set[id] ||= foersteGang && s.st !== "kommer" && s.dato < IDAG ? s.dato : IDAG;
      x.set = set[id];
      if (relevans[id]) { x.rv = relevans[id].r; x.rg = relevans[id].g; }
      // Punkterne får nye numre, når en dagsorden bliver til et referat, så kortet kan være skrevet til en anden sag (se kortPasser)
      const r = raa.get(id);
      if (fakta[id] && !kortPasser(fakta[id], r, moeder.get(`${r?.dato} ${r?.udvalg}`))) forkastet.add(id);
      else if (fakta[id]) {
        const { lavet, ...f } = udenGaet(fakta[id], r), p = f.hvor && steder[`${slug}|${f.hvor}`];
        if (overstaaet(f.se_efter, s.dato, IDAG)) f.se_efter = null;
        x.f = f; if (p) x.geo = [p.lat, p.lon];
        if (f.overskrift && f.relevans) x.rv = f.relevans; // læst af hele sagen, ikke kun af titlen
      }
      signalerUd.set(id, x);
    }
  }
  const samlet = samlProjekter([...signalerUd.values()]).filter((x) => x.f?.er_projekt !== false).map((x) => {
    if (!x.f) return x;
    const kr = samletBeloeb(x.f.beloeb_tekst);
    return medUdbud({ ...x, sd: stadieForJer(x.sd, x.f, x.dato, IDAG), f: kr ? { ...x.f, beloeb_kr: kr } : x.f }, udbud.udbud);
  });
  for (const x of samlet) { const p = !x.geo && x.f?.hvor && steder[`${x.k}|${x.f.hvor}`]; if (p) x.geo = [p.lat, p.lon]; } // stedet kan komme fra en anden af projektets sager
  if (forkastet.size) console.log(`Projektkort: ${forkastet.size} passer ikke til sagens egen tekst og vises ikke`);
  // Signaler, der er faldet ud af vinduet, glemmes efter et halvt år
  for (const [id, d] of Object.entries(set)) if (!signalerUd.has(id) && dageSiden(d) > 180) delete set[id];
  const typer = Object.fromEntries(Object.entries(TYPER).map(([seg, l]) => [seg, l.map(({ id, navn, om }) => ({ id, navn, om }))]));
  const indeks = {
    genereret: new Date().toISOString(), dage: DAGE_TILBAGE, typer, raekke: RAEKKE,
    stadier: STADIER.map(({ id, navn, om }) => ({ id, navn, om })), kommuner: aabne.map(({ slug, navn }) => ({ slug, navn })),
    signaler: samlet.sort((a, b) => b.dato.localeCompare(a.dato)),
    udbud: udbud.udbud.map((u) => (gem && kontakter[u.id] ? { ...u, ko: kontakter[u.id] } : u)), udbudGrupper: udbud.grupper, udbudHentet: udbud.hentet || null,
  };
  if (!gem) return indeks;
  await writeFile(join(ROD, "api", "_erhverv-signaler.json"), JSON.stringify(indeks));
  await writeFile(setFil, "{\n" + Object.entries(set).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
  console.log(`Signalindeks: ${indeks.signaler.length} signaler i ${aabne.length} kommuner, ${indeks.signaler.filter((x) => x.f?.hvad).length} med projektkort (${signalerUd.size - indeks.signaler.length} samlet eller uden et projekt), ${indeks.udbud.length} udbud`);
  return indeks;
}

// ---------- Eksemplet til erhverv.html ----------
// Eksemplet er kundens egen brugerflade: erhverv/overblik.html (natkortet med sagerne som nåle) og erhverv/sager.html (signaler,
// pipeline og udbud). Uden nøgle i adressen henter begge sider erhverv/overblik-eksempel.json, som bygges her af de rigtige
// signaler, projektkort og udbud fra ét af EKSEMPLER. Data har samme form som api/erhverv.php's svar på "rapport",
// plus "eksempel" (siderne viser mærket og gemmer intet) og "kort" (natkortet, som nålene sættes på). Ét sted at vedligeholde:
// ret brugerfladen i overblik.html og sager.html, ikke her. erhverv/eksempel.html sender gamle links videre til overblikket.
// Kør: node avis/signaler.mjs --eksempel (eller --eksempel vejle kolding for andre kommuner inden for kortet)
const PIPELINE = { undersoeger: "Undersøger", kontakt: "I kontakt", byder: "Byder", vundet: "Vundet", tabt: "Tabt", droppet: "Droppet" }; // = ER_PIPELINE i api/_erhverv.php
const BRANCHER = ["rådgiver", "entreprenør"];
// I den rækkefølge, de foretrækkes: er avisen lukket for en tid i en af kommunerne (avis/aabning.json), bruges det næste.
// kort er et mørkt natkort af OpenStreetMap-fliser i zoom z. ox/oy er billedets øverste venstre hjørne i fliseverdenens pixels, så
// nålene kan regnes ud fra lat/lon (se sted() i overblik.html). erhverv.html henter <kort>-1200.webp på telefonen.
const KILDE = "Kort: © OpenStreetMap-bidragydere";
export const EKSEMPLER = [
  { kommuner: ["vejle", "fredericia", "kolding", "middelfart", "hedensted"], // Trekantområdet
    kort: { fil: "../assets/erhverv/kort-trekant.jpg", z: 10, ox: 137158, oy: 81575, W: 2000, H: 1150, kilde: KILDE } },
  { kommuner: ["koebenhavn"],
    kort: { fil: "../assets/erhverv/kort-koebenhavn.jpg", z: 13, ox: 1120714, oy: 655742, W: 2000, H: 1400, kilde: KILDE } },
];
// Uden navne: det første eksempel, hvis kommuner alle er åbne. Med navne: det eksempel, de hører til. Ellers Trekantområdet
export const vaelgEksempel = (aabne, navne = []) => EKSEMPLER.find(({ kommuner }) =>
  (navne.length ? navne.every((s) => kommuner.includes(s)) : kommuner.every((s) => aabne.includes(s)))) || EKSEMPLER[0];
async function bygEksempel(kommuner, kort) {
  const i = await bygIndeks(kommuner, { gem: false });
  const slugs = kommuner.map((k) => k.slug);
  const signalerne = i.signaler.filter((s) => s.ty.signaler).map((s) => ({ ...s, ty: { signaler: s.ty.signaler } }));
  const udbud = (i.udbud || []).filter((u) => u.k.some((k) => slugs.includes(k)));
  // To signaler i pipelinen, så fanen viser, hvordan den bruges: de vigtigste med projektkort, der stadig er tidligt i forløbet
  // (lokaludvalgenes faste punkt "Nyt fra fagudvalgene" er ikke et projekt)
  const vigtige = signalerne.filter((s) => s.rv === 3 && s.f?.hvad && !/^nyt fra /i.test(s.t)).sort((a, b) => RAEKKE.indexOf(a.sd) - RAEKKE.indexOf(b.sd) || b.dato.localeCompare(a.dato));
  const pipeline = vigtige.slice(0, 2).map((s, n) => ({ ref: `s:${s.n}`, titel: s.t, status: n ? "kontakt" : "undersoeger", note: "", ansvarlig: "", opdateret: i.genereret }));
  const data = {
    eksempel: true,
    kunde: { firma: "Eksempel", produkt: "signaler", produktnavn: "Tidlige signaler", kommuner, ord: [], brancher: BRANCHER,
      status: "eksempel", proeve_slut: null, mail: 1, varsel: 1, modtagere: [], forrige: null },
    meta: { genereret: i.genereret, dage: i.dage, raekke: i.raekke, stadier: i.stadier, typer: { signaler: i.typer.signaler } },
    kort,
    signaler: signalerne,
    foelger: pipeline.map((p) => ({ noegle: p.ref.slice(2), titel: p.titel, dato: signalerne.find((s) => `s:${s.n}` === p.ref).dato, ny: 0 })),
    udbud, pipeline, pipelineStatus: PIPELINE,
    udbudGrupper: { alle: i.udbudGrupper || [], produkt: ["bygge", "raadgivning", "ejendom"], hentet: i.udbudHentet },
    vurderinger: {},
  };
  const json = JSON.stringify(data);
  await writeFile(join(ROD, "erhverv", "overblik-eksempel.json"), json);
  // Udsnittet på erhverv.html viser samme natkort; navnet skrives i siden (#u-kort-stil), så det er rigtigt, før filen er hentet
  const side = join(ROD, "erhverv.html"), foer = await readFile(side, "utf8"), efter = foer.replace(/(?<=url\()assets\/erhverv\/kort-[a-z]+/g, kort.fil.replace(/^\.\.\/|\.jpg$/g, ""));
  if (efter !== foer) await writeFile(side, efter);
  console.log(`erhverv/overblik-eksempel.json: ${signalerne.length} signaler (${signalerne.filter((s) => s.geo).length} på kortet), ${udbud.length} udbud, ${(json.length / 1024).toFixed(0)} KB`);
}

async function main() {
  const aabne = JSON.parse(await readFile(join(ROD, "kommune", "aabne.json"), "utf8"));
  const navne = Object.fromEntries(aabne.map((k) => [k.slug, k.navn]));
  if (process.argv.includes("--indeks")) return bygIndeks(aabne);
  const args = process.argv.slice(2), energi = args.includes("--energi"), eksempel = args.includes("--eksempel"), slugs = args.filter((a) => !a.startsWith("--"));
  // Eksemplet er reklame og må gerne ligge offentligt; de rigtige kunderapporter bliver i plan/
  if (eksempel) {
    const { kommuner, kort } = vaelgEksempel(Object.keys(navne), slugs), valgte = slugs.length ? slugs : kommuner, ukendte = valgte.filter((s) => !navne[s]);
    if (ukendte.length) throw new Error(`--eksempel: ukendte eller lukkede kommuner: ${ukendte.join(", ")}`);
    return bygEksempel(valgte.map((slug) => ({ slug, navn: navne[slug] })), kort);
  }
  let rapporter;
  if (slugs.length) {
    const ukendte = slugs.filter((s) => !navne[s]);
    if (ukendte.length) throw new Error(`ukendte eller lukkede kommuner: ${ukendte.join(", ")}`);
    rapporter = energi ? [{ fil: `energiradar-${slugs.join("-")}.html`, segment: "energi", kommuner: slugs }]
      : slugs.map((s) => ({ fil: `signaler-${s}.html`, segment: "signaler", kommuner: [s], titel: navne[s] }));
  } else {
    rapporter = JSON.parse(await readFile(join(ROD, "plan", "erhverv", "kunder.json"), "utf8")).rapporter;
  }
  for (const r of rapporter) { const ud = await bygRapport(r, navne); console.log(`${ud.fil}: ${ud.antal} signaler`); }
}

// Klassifikationen kan importeres (fx til kvalitetsmåling); main kører kun, når filen startes direkte
export { klassificer };
if (import.meta.filename === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
