// Sagens udfald i et ord, læst af kommunens egen beslutning (23/12-2026).
//
// Etiketten på sagssiden ("Vedtaget", "Stemt ned" …) blev før fundet ved at lede efter ord i statusteksten. Stod der "forkastet" eller
// "ikke godkende" et sted, blev det til "Stemt ned", også når det var et ændringsforslag, der faldt, eller et mindretal, der var
// imod: lokalplanen for Marmormolen blev godkendt med 51 mod 2, 14-dages tømning i København med 38 mod 17 og Aalborgs budget med
// 29 mod 2, og alle tre sider skrev "Stemt ned". Den anden vej stod der "Vedtaget", hvor indstillingen ikke blev tiltrådt, og hvor
// en ansøgning fik afslag.
//
// Her læses beslutningen sætning for sætning, og hver sætning hører til en af tre ting:
//   hovedsagen     "Indstillingen blev herefter godkendt med 51 stemmer mod 2", "Medlemsforslaget blev forkastet", "Punkt 2: Ikke godkendt"
//   et sideforslag "Ændringsforslaget bortfaldt", "forslag om udvalgshenvisning blev forkastet"; det afgør ikke sagen
//   et mindretal   "Anne Mette Mortensen kunne ikke godkende indstillingen"; det afgør heller ikke sagen
// Kun hovedsagen tæller. Er der ingen klar sætning om den, er udfaldet ukendt, og siden skriver "Besluttet" og viser teksten.

import { stemmelinje, indlejret, stemmetalAf } from "./stemmer.mjs";

const B = "a-zæøåéü"; // små bogstaver
// Det, der står efter mødets egen beslutning: hvad andre udvalg har sagt tidligere, og næste punkts tekst
const HISTORIK = /^[ \t]*(?:Beslutningshistorik|Historisk[ \t]*$|Sagens forløb|Sagsforløb|(?:Kommende )?[Bb]ehandlingsforløb|Tidligere (?:politisk )?(?:beslutning|behandling)(?:er)?|Beslutning fra (?![^\n]*\b(?:godkendt|tiltrådt|vedtaget|forkastet)\b)|Punkt \d{1,3}: Lukket\b|GENOPTAGELSE|Supplerende\s+sagsfremstilling|Adm(?:inistrativ|\.) tilføjelse|Sagsgang|Bilag\b|Behandling i |Gennemgang af sagen|TIL OFFENTLIGGØRELSE|BESLUTNINGSFORSLAG FRA|(?:I )?[A-ZÆØÅ][A-ZÆØÅ ,.&–-]{4,}(?:UDVALG(?:ET)?|BYRÅD(?:ET)?|KOMMUNALBESTYRELSEN|RÅD(?:ET)?)(?: \d{4}-\d{2,4})?(?: DEN\b[ \d-]*)?[ \t]*$)/m;
// Næstved skriver hvert udvalgs behandling efter hinanden med dato: "Kultur-, Forenings- og Lokaldemokratiudvalget, 10.08.2026"
const DATERET = /^[ \t]*(?:[A-ZÆØÅ][^\n]{3,90}(?:udvalget|byrådet|kommunalbestyrelsen|rådet)|Byrådet|Kommunalbestyrelsen), (\d{2})\.(\d{2})\.(\d{4})[ \t]*$/gim;
// Albertslunds afkrydsning øverst i beslutningen er ikke historik
const AFKRYDSET = /^(?:\s*[xX]\b)*\s*Supplerende\s+sagsfremstilling(?:\s*[xX]\b)*\s*/;
// Et længere citat er et partis egne ord (protokolbemærkning, begrundelse) eller ordlyden af et forslag, ikke beslutningen. Tegnene er de
// samme for start og slut, citater kan ligge i hinanden ("om at optage ”Europaplads” i vejnavnebanken.”"), og nogle lukkes aldrig.
// Derfor læses de linje for linje, og en linje med en afgørelse lukker altid et åbent citat.
const TEGN = "[”“\"„»«]", AFGOER = /^(?:Det af |De af |Indstilling|Den således|Medlemsforslag|Ændringsforslag|Forslaget|For stemte|Imod stemte|For ændrings|Imod ændrings|For:|Imod:|Undlod|(?:Ikke )?(?:godkendt|tiltrådt|vedtaget|anbefal\p{L}*)\b|[^”“"]{0,110}\b(?:blev|bliver|er)\b[^”“"]{0,40}\b(?:godkendt|forkastet|vedtaget|tiltrådt|anbefalet)\b|[\p{L}, -]{3,80}(?:udvalget|byrådet|kommunalbestyrelsen|regionsrådet) (?:godkend|tiltr|vedt|anbefal|indstil))/iu;
// Sagen sendes i et udvalg, før der tages stilling: "forslag om udvalgshenvisning … blev vedtaget", "Medlemsforslaget blev oversendt til Klimaudvalget"
const I_UDVALG = /udvalgshenvisning|\bhenvise\p{L}*\b[^.]{0,90}\btil (?:udvalgsbehandling|[^.]{0,60}udvalg)|\b(?:sag(?:en)?|forslaget|medlemsforslaget|punktet|initiativet)\b[^.]{0,40}\b(?:oversend|henvis|videresend|send)\p{L}*\b[^.]{0,60}\btil [^.]{0,60}udvalg/iu;
// "at sagen udsættes, indtil …": forslaget går ud på at udsætte sagen
const UDSAETTER = /\b(?:sag(?:en)?|punktet|behandling(?:en)?|beslutning(?:en)?|stillingtagen)\b[^.]{0,60}\b(?:udsættes|udskydes|udsat|udskudt)\b|\b(?:udsætte|udskyde)\b[^.]{0,40}\b(?:sag(?:en)?|punktet|behandling(?:en)?|beslutning(?:en)?)\b/iu;
const RETUR = /\bsag(?:en)?\b[^.,]{0,40}\b(?:sendes|sendt|sende)\b[^.,]{0,30}\b(?:tilbage|retur)\b|\bat sende\b[^.]{0,80}\btilbage til (?:forvaltningen|administrationen|\p{L}*udvalget)|\bsende (?:\p{L}+ )?sag(?:en)?\b[^.]{0,60}\b(?:tilbage|retur)\b|\bsag(?:en)?\b[^.,]{0,30}\b(?:tilbagesend|returner|hjemvis)\p{L}*/iu;
function udenCitater(t) {
  let inde = false;
  // Citatet er forslagets ordlyd og skæres fra, men går det ud på at sende sagen tilbage eller udsætte den, huskes det
  const maerke = (l) => (!new RegExp(TEGN).test(l) ? "" : RETUR.test(l) ? "[sagen sendes tilbage]\n" : UDSAETTER.test(l) ? "[sagen udsættes]\n" : "");
  return t.split("\n").map((l) => maerke(l) + l).join("\n").split("\n").map((l) => {
    if (l === "[sagen sendes tilbage]" || l === "[sagen udsættes]") return l;
    if (inde && AFGOER.test(l.trim())) inde = false;
    if (inde) { if (new RegExp(`${TEGN}[.,;)]?\\s*$`).test(l)) inde = false; return ""; }
    if (new RegExp(`^\\s*${TEGN}[\\s\\S]{25,}`).test(l)) { inde = !new RegExp(`.${TEGN}[.,;)]?\\s*$`).test(l); return ""; } // hele linjen er citat
    l = l.replace(new RegExp(`${TEGN}[^”“"„»«]{25,}?${TEGN}`, "g"), " ");
    const a = l.match(new RegExp(`(?:[:,]|\\bat)\\s*${TEGN}(?=\\S)[^”“"„»«]*$`)); // "… med stemmeforklaringen: ”C, V og LA kan ikke støtte …" fortsætter på næste linje
    if (a) { inde = true; return l.slice(0, a.index + 1); }
    return l;
  }).join("\n");
}
// En bemærkning fra et parti eller et mindretal: de næste sætninger er deres, indtil der igen står noget om sagen selv
const BEMAERKNING = /^Mindretalsudtalelse\b|^(?:Mindretal\w*|Protokol\w*|Stemmeforklaring|Begrundelse|Bemærkning(?:er)?|Afvigende mening|Udtalelse|Særstandpunkt)\b[^.]{0,60}:|(?:protokol(?:bemærkning|tilførsel|len|lat)|stemmeforklaring|mindretalsudtalelse|afvigende (?:mening|holdning|bemærkning)|følgende (?:bemærkning|begrundelse|udtalelse)|begrundelsen? (?:er|var)|med bemærkningen?\s*:?$)/i;
const LISTE = /^(?:følgende )?(?:for|imod|undlod|undlader|hverken)\b[^.]{0,60}?(?:stemte|stemmer|stemme|:|\d)/i;

const SIDE = /ændrings?fors?lag|\bekstra (?:at-)?punkt|(?<!\p{L})U?ÆF(?!\p{L})|tilføjelsesforslag|tillægsforslag|procedureforslag|udvalgshenvisning|henvise\p{L}*\b[^.]{0,90}\btil (?:udvalgsbehandling|\p{L}*udvalget)|henvisning (?:af sagen|til (?:udvalg|behandling|\p{L}+udvalget))|(?:sende|sendes|sendte|returnere\w*|tilbagesende\w*|hjemvise\w*)\b[^.]{0,30}\b(?:tilbage|retur)|(?:udsætte|udskyde)\w*\b[^.]{0,20}\b(?:sagen|behandling|punktet)|alternativt? forslag|modforslag/iu;
// "Indstillingen godkendt med ændringsforslaget", "inkl. Venstres ændringsforslag", "tilføjet ændringsforslaget fra udvalget": sagen selv
const MED_AENDRING = /\bmed (?:\p{L}+ ){0,3}ændringsforslag|\binkl\p{L}*\.? [^.]{0,60}ændringsforslag|\btilføjet (?:\p{L}+ ){0,3}ændringsforslag|således ændrede|ændringsforslag(?:et)? og (?:\p{L}+ )?\p{L}*indstilling/iu;
const AFGJORT = /\b(?:blev|er|var|bliver)\b[^.]*\b(?:godkendt|vedtaget|tiltrådt|forkastet|nedstemt|faldet|bortfaldet|afvist)\b|\bfaldt\b/i;
const AFVISER = /\b(?:forslaget|sagen|anmodningen)\b[^.]{0,20}\b(?:afvises|forkastes|afslås)\b|\bforslag om ikke at (?:støtte|imødekomme|bevilge|godkende)|\bforslag om (?:at give )?afslag/i;
const FREMSAT = /^(?:det|de|den)\b[^.]{0,60}\b(?:fremsatte|stillede|stillet|fremsat)\b/i; // "Det af X stillede forslag blev forkastet": afgjort og ikke stillet nu
const STILLER = /\b(?:stillede|stiller|stillet|fremsatte|fremsætter|fremsat|foreslog|foreslår|fremlagde|fremlægger)\b/i;
const HOVEDORD = /\b\p{L}*indstilling(?:en|er|erne|ens|ernes)?\b|\bhovedforslag(?:et)?\b|\banbefaling(?:en)? (?:er|blev)\b|\bindstillingspunkt|\bmedlemsforslag(?:et|ets)?\b|\bat-punkt|\b(?:punkt|pkt\.?|ad\.?|dot|indstillingspunkt)\s*\d|^at\s*[\d.,–-]+\s*:|\bansøgning(?:en|erne)?\b/iu;
// Linjer, hvor udfaldet står alene: "Godkendt.", "1.-2. tiltrådt.", "At 2: Ikke godkendt", "Ad A. Anbefales", "Herefter godkendt."
const ALENE = new RegExp("^(?:(?:(?:ad|at|pkt|punkt|punkterne|dot|indstillingspunkt|indstillingens punkt|model|scenarie)[.:]?\\s*)?(?:(?:[\\dA-Ea-e]{1,2}(?=[\\s.,):–-])|[\\s.,&/–-]|og\\b|til\\b)*[).:–-]*\\s*))?"
  + "(?:enstemmigt|alle punkter|samlet|herefter|dermed|dette|punktet|sagen|budgettet|dagsordenen|de øvrige)?\\s*(?:er|blev|bliver)?\\s*(?:enstemmigt |herefter |dermed |hermed )?(?:ikke )?"
  + "(?:godkend|tiltr|vedt|anbefal|forkast|afvis|afsl|indstil|bevilg|imødekom|taget|tages|til |udsat|udsæt|drøft|bortfald|faldt|faldet|nedstem)", "i");

const JA = /\b(?:(?:forhånds)?godkend(?:t|te|er|es|e)?|vedt(?:aget|og|ages|ager|age)|tiltr(?:ådt|ådte|ædes|æder|æde|åde)|bevilg(?:et|ede|es|er|e)|imødekom(?:met|mes|mer|me)?|bifald(?:t|es))\b|\b(?:anbefaling|indstilling)(?:en|er|erne)?\b[^.]{0,70}\bfølges\b|(?<!\bhar )\b(?:beslut\w+|fastsætter|vedtog),? at følge\b[^.]{0,50}\b(?:anbefaling|indstilling)/i;
const ANBEFAL = /\banbefal(?:es|et|er|ede|e)?\b|\bindstill(?:es|er|et|e)?\b[^.]{0,40}\b(?:godkend|vedtag|tiltr)|\bindstill(?:es|er)\b[^.]{0,120}\btil (?:\p{L}+ )?godkendelse|\bindstilles\b(?! til (?:efterretning|orientering))|\bindstiller\b[^.]{0,12}\b(?:til|over ?for)\b|\bat (?:indstille|anbefale)\b|\bmed (?:en |\p{L}+s )?anbefaling\b|\bindstiller\b[^.]{0,90}\bover ?for (?:byrådet|kommunalbestyrelsen|økonomi)|\banbefaling(?:en|er)? indstilles\b|^(?:(?:ad|at|pkt\.?|punkt)\s*[\d.,–-]+[\s.:)]*)?indstillet\b/iu;
// "Faldt", "bortfalder" og "afslag" tæller kun om selve sagen: "fraværet skal være faldet til 7 %", "bortfaldet af tilskuddet" og
// "drøftede praksis ved afslag" er ikke et udfald
const TING = "(?:(?:\\p{L}*indstilling|\\p{L}*forslag)(?: \\d+)?|ansøgning|anmodning|initiativ|anbefaling|punkt(?:et|er)? ?\\d*|dispensation)";
const NEJ = new RegExp([
  `\\b(?:ikke|hverken)\\s+(?:at\\s+)?(?:[${B}]+\\s+){0,2}?(?:godkend|vedtag|tiltr|anbefal|imødekom|bevilg|støtte|efterkom)`,
  "\\b(?:imødekommes?|godkendes?|tiltrædes?|bevilges?|støttes?|anbefales?|vedtages?|efterkommes?)\\s+(?:\\p{L}+\\s+)?ikke\\b", "\\bindstill(?:es|er) (?:\\p{L}+ )?ikke\\b",
  // "støtter ikke med det ansøgte beløb" er et ja til et mindre beløb
  "\\b(?:imødekommer|imødekom|godkender|godkendte|tiltræder|tiltrådte|bevilger|bevilgede|støtter|støttede|anbefaler|anbefalede|vedtager|vedtog|efterkommer|efterkom)\\s+(?:\\p{L}+\\s+)?ikke\\b(?! med det ansøgte)",
  "\\b(?:anbefaling|indstilling)\\p{L}*\\b[^.]{0,40}\\bikke\\b[^.]{0,12}\\bfølges\\b", "\\bforkast", "\\bafvis(?:t|te|es|er)\\b", "\\bafsl(?:ået|og|ås|år)\\b", "\\bnedstemt", "\\bstemt ned\\b",
  "\\b(?:giv\\p{L}*|gav|meddel\\p{L}*|får|fik|til|anbefal\\p{L}*|vedtag\\p{L}*|fastholder)\\b[^.]{0,70}\\bafslag\\b", "^\\P{L}*afslag\\b",
  `\\b${TING}\\p{L}*\\b[^.]{0,60}\\b(?:bort)?fald(?:t|et|er)\\b`, `\\bfald(?:t|et|er) (?:\\p{L}+ )?\\p{L}*${TING}`, "^(?:\\p{L}+ )?(?:er |blev )?(?:dermed |hermed |herefter )?(?:bort)?fald(?:t|et|er)\\b(?! (?:til|fra|i|ift|ifht|med \\d+(?! stem))\\b)",

].join("|"), "iu");
// "skal godkendes", "til endelig godkendelse", "inden det godkendes": endnu ikke besluttet
const FREMTID = /\b(?:skal|kan|bør|inden|før|når|om)\b[^.]{0,30}\b(?:godkend(?:es|e)|vedtages?|tiltrædes?)\b|\btil (?:\p{L}+ ){0,2}(?:godkendelse|vedtagelse)\b/iu;
const AFSLAG = /\bafsl(?:ag|ået|og|ås|år)\b|\b(?:imødekommes?|imødekommer|imødekom|bevilges?|bevilger|støttes?|støtter|efterkommes?|efterkommer) (?:\p{L}+ )?ikke\b(?! med det ansøgte)|\bikke (?:at )?(?:\p{L}+ ){0,2}?(?:imødekom|bevilg|støtte|efterkom)/iu;
// Udsat er sagen, når det er den, punktet eller behandlingen, der udsættes. "Udsatte børn", "borgere, der bliver udsat af deres bolig" og
// "besparelsen på rådhuskantinen udgår" er det ikke
const UD = "(?:udsat|udsættes|udskudt|udskydes|genoptages|udgår|udgik|udgået|tages? af dagsordenen|taget af dagsordenen|trukket (?:tilbage|af dagsordenen|under))";
const SAGEN = "(?:sag(?:en|erne)|punkt(?:et|erne)|(?:punkt|pkt\\.?|ad|at)\\s*\\d+[.:)]*|(?:den |det |\\p{L}+ )?(?:videre |endelige? |politiske? )?(?:behandling|stillingtagen|beslutning|drøftelse|temadrøftelse|afgørelse)(?:en|n)?|emnet)";
const UDSAT = new RegExp([
  `^(?:(?:(?:ad|at|pkt|punkt)\\.?\\s*)?[\\d.,&–-]+[\\s.):–-]*|(?:ad|at|pkt|punkt)\\.?\\s*[\\d.,–-]+[\\s.):–-]*)?(?:drøftet(?:,| og)?\\s+|er\\s+|blev\\s+)?${UD}(?!\\p{L})`,
  `(?:^|\\P{L})${SAGEN}(?!\\p{L})[^.]{0,100}?(?:^|\\P{L})${UD}(?!\\p{L})(?! af (?!dagsordenen))`,
  `(?:(?:^|(?:udvalget|byrådet|rådet|kommunalbestyrelsen|magistraten|flertal|og)\\s+)udsatte|\\b(?:udsætter|udskød|udskyder|udsætte|udskyde|genoptage|genoptager))\\s+(?:(?!og\\b)\\p{L}+\\s+){0,3}?\\p{L}*(?:sag|punkt|behandling|stillingtagen|beslutning|drøftelse|godkendelse)`,
  "\\budsatte (?:sagen|punktet)\\b", "\\btage\\b[^.]{0,20}\\b(?:sagen|punktet)\\b[^\\n]{0,120}\\baf dagsordenen", "\\bfortsætte\\b[^.]{0,30}\\b(?:behandling|drøftelse)(?:en)?\\b[^.]{0,40}\\b(?:næste|kommende|senere)",
].join("|"), "iu");
const EFTERRETNING = /\btil (?:efterretning|orientering)\b|\borientering(?:en)? (?:er |blev )?(?:givet|foretaget|taget)/i;

// Mødets egen beslutning uden det, andre udvalg har sagt tidligere, til statuslinjen
export const udenHistorik = (t) => { const h = String(t || "").replace(AFKRYDSET, "").match(HISTORIK); return h && h.index > 0 ? String(t).replace(AFKRYDSET, "").slice(0, h.index).trim() : String(t || ""); };

// Hvem taler sætningen om? "Anne Mette Mortensen kunne ikke godkende …", "(Ø) kunne ikke godkende" og "Et mindretal …" er ikke udfaldet;
// "Et flertal i udvalget kan ikke tiltræde …", "Kommunalbestyrelsen …" og "Indstillingen kunne ikke godkendes" er.
const UDSAGNSORD = /\b(?:kan|kunne|vil|ville|ønsker|ønskede|mener|mente|støtter|støttede|tiltræder|tiltrådte|anbefaler|anbefalede|godkender|godkendte|besluttede|beslutter|vedtog|blev|bliver|er|var|har|gav|giver|fastholder|stemte|stemmer|fulgte|følger|indstiller|udskød|udskyder|udsatte|udsætter)\b/i;
const FLERTAL = /\b(?:et (?:stort |klart )?fler?tal|flertallet|et (?:samlet|enigt|enstemmigt))\b/i;
const ORGAN = /(?:^|[\s(])(?:[\p{L}-]*(?:udvalget?|byråd(?:et)?|kommunalbestyrelsen?|borgerrepræsentationen|regionsråd(?:et)?|bestyrelsen|kommission(?:en)?|nævn(?:et)?|magistraten)|(?!områd)\p{L}*råd(?:et)?)s?(?=[\s,;)]|$)/iu;
const KUN_NAVNE = /^(?=\p{Lu}[\p{L}.'-]*,? (?:og )?\p{Lu})(?:(?:[A-ZÆØÅ][\p{L}.'-]*|af|de|van|von)(?:\s+|,\s*|\s+og\s+|$))+$/u; // "Peter Lindholt, Peter Larsen og Mikael Simonsen"
const TINGEN = new RegExp(`^(?:\\W*(?:(?:ad|at|pkt|punkt)\\.?\\s*[\\d.,–-]+\\s*[).:]*)?\\s*)?(?:herefter |dermed |derfor )?(?:den |det |de )?(?:(?:samlede|oprindelige|således ændrede|ændrede|første|anden|tredje) )*[${B}-]*(?:indstilling|forslag|sag|punkt|ansøgning|anmodning|budget|dagsorden|plan|vedtægt|takst|dato|regnskab|aftale|strategi|politik)`, "i");
// "Kommunaldirektørens forslag blev godkendt", "Direktionens forslag tiltrådt": forslag fra dem er sagen selv og ikke et ændringsforslag
const EMBEDE = /^(?:[\p{L}-]+ ){0,6}?(?:\p{L}+direktøren|direktionen|borgmesteren|magistraten|administrationen|forvaltningen|\p{L}*udvalget)s (?:\p{L}+ )?(?:forslag|oplæg|anbefaling|indstilling)\b/iu;
// Noget bliver godkendt, vedtaget eller indstillet, og sætningen siger ikke, hvem der gjorde det. "Planen, som blev godkendt i 2024" er historie
const PASSIV = /^(?!.*?\b(?:som|der|efter|siden|inden|når|hvis|at|da|allerede|tidligere|har|havde|skal|kan|bør)\b.*?\b(?:godkendt|godkendes|vedtaget|tiltrådt|tiltrædes|bevilget|bevilges|indstilles|anbefales))([^.]{3,150}?)\s(?:(?:er|blev|bliver)\s)?(?:hermed |dermed |herefter |enstemmigt |ikke )*(?:godkendt|godkendes|vedtaget|tiltrådt|tiltrædes|bevilget|bevilges(?= [^.]*\d)|indstilles|anbefales)(?!\p{L})/iu;
const navngivet = /\([A-ZÆØÅ]{1,3}\)|mindretal|\blist[ae]r? [A-ZÆØÅ]\b|\bgruppe [A-ZÆØÅ]\b|parti|socialdemokrat|enhedslisten|venstre|konservative|radikale|alternativet|liberal alliance|danmarksdemokrat|moderaterne|\bSF\b/i;
const PARTIER = /^(?:(?:[A-ZÆØÅ]|SF|SP|LA|KD|DF|RV|EL)(?:,\s*|\s+og\s+|\s+(?!og\b)))+(?:indstill|stem|kan|kunne|vil|ville|ønsk|støt|godkend|tiltr|anbefal|undl|mener|er|bakker)/u;
function omSagen(l) {
  // Grundleddet: det, der står før udsagnsordet eller afgørelsen ("Økonomiudvalgets indstilling godkendt")
  const v = [l.search(UDSAGNSORD), l.search(NEJ), l.search(JA), l.search(ANBEFAL)].filter((i) => i >= 0), grund = v.length ? l.slice(0, Math.min(...v)) : "";
  if (/^(?:jeg|vi|min|mit|vores)(?!\p{L})/iu.test(l) || PARTIER.test(l)) return false;
  if (/^det (?:indstilles|anbefales|besluttes)\b/i.test(l) || (PASSIV.test(l) && !navngivet.test(l.match(PASSIV)[1]) && !KUN_NAVNE.test(l.match(PASSIV)[1].trim()))) return true;
  if (FLERTAL.test(grund)) return true;
  if (navngivet.test(grund)) return false;
  if (ORGAN.test(grund) || TINGEN.test(l) || EMBEDE.test(l)) return true;
  if (KUN_NAVNE.test(grund.trim())) return false;
  // "Med stemmerne 22 for og 5 imod blev Økonomiudvalgets indstilling godkendt"
  return HOVEDORD.test(grund) || (HOVEDORD.test(l) && /\b(?:blev|bliver|er)\b/i.test(l));
}

// Disse linjer begynder altid noget nyt: et nummereret punkt med udfald, og et parti, der ikke er med
const PUNKT = /^(?:(?:(?:ad|at|pkt|punkt|dot|indstillingspunkt|model|scenarie)\.?\s*)(?:\d{1,2}[a-e]?|[a-e])(?:[.\s]*[-–,&og]+\s*\d{1,2})*\s*[.):]*|(?:\d{1,2}|[a-e])[.)])\s+/i;
// "Sagens oprindelige indstilling anbefales dermed ikke", "Administrationens forslag er hermed bortfaldet"
const OPRINDELIG = /\b(?:oprindelige|administrationens|forvaltningens|direktionens)\b[^.]{0,40}\b(?:indstilling|forslag)[^.]{0,40}\b(?:dermed|hermed|derfor|herefter|bortfald|falder|faldt)/iu;
const NY_LINJE = new RegExp(`${PUNKT.source}(?:ikke |enstemmigt )*(?:godkend|tiltr|vedt|anbefal|indstil|forkast|afvis|afsl|taget|udsat|drøft|til )|^(?:den |det |de )?[^\\s.]*(?:forslag|indstilling|indstillingspunkt|punkt|sag|anmodning|ansøgning)(?:et|en|erne|ene)?(?: [\\d.,–-]+)? (?:blev|er|bliver|falder|faldt|bortfald|vedtag|godkend|anbefal|afvis)`, "i");

// "… oversendes til budget / Økonomiudvalget anbefaler ikke pkt. 2": to sætninger, også uden punktum imellem
const NY_ORGAN = /^\p{Lu}[\p{L}, -]{2,80}(?:udvalget|byrådet|kommunalbestyrelsen|regionsrådet|magistraten) (?:godkend|tiltr|vedt|anbefal|indstil|beslut|imødekom)/iu;
const PARTI_LINJE = new RegExp(`^[^.]{3,120}\\b(?:byrådsgrupper?|parti|venstre|socialdemokratiet|enhedslisten|alternativet|alliance|demokraterne)\\b (?:kan|kunne|vil|ønsker|stem|undlod)`, "i");

// "at sagen udsættes, indtil …", "2. At målsætningen udgår": en linje i et forslag. "1. at godkendt" (Aabenraa) og "At 2: …" er afgørelser
const ORDLYD = /^(?:[”"“»]|\d+[.)]\s*)*at\s+(?!\d|pkt|punkt|(?:indstilles|godkendt|godkendes|taget|tages|blev|er|forkastet|ikke|tiltrådt|anbefales|vedtaget|drøftet|udsat)(?!\p{L}))\p{L}/iu;
const NAESTE = /forslag|indstilling|protokol|punkt|^(?:ad|at)\b/i;
// PDF'en bryder midt i sætninger. Hører linjen l sammen med den forrige f? En ny afgørelse, en ny stemmeliste og et nyt udvalg begynder
// altid en ny sætning, og intet hænger sammen med listen over fraværende
const UFAERDIG = /(?:,|\s(?:og|af|til|for|fra|med|at|om|i|på|en|et|den|det|de|som))$/;
const FRAVAER = /^(?:fravær|afbud|stedfortr|til stede|ikke til ?stede|mødt|deltager)/i;
const AFGOERELSE = /(?<!\p{L})(?:stemte|\p{L}*indstilling\p{L}*|anbefal\p{L}*|godkend\p{L}*|tiltr\p{L}*|vedt\p{L}*|forkast\p{L}*)(?!\p{L})/iu;
function sammen(f, l) {
  if (!f || !l) return false;
  if (/^(?:for|i ?mod|undl)[^:]{0,60}:$/i.test(f)) return /^(?:\p{Lu}[\p{L}.'-]* \p{Lu}|[A-ZÆØÅ]{1,2}(?:[,( ]|$)|Ingen|Alle|Nyt )/u.test(l) && !NAESTE.test(l); // "For stemte:" og navnene på næste linje
  if (/\p{L}\s\p{Lu}\.$/u.test(f) && !/(?:\bog|,|\bgruppe|\bliste)\s\p{Lu}\.$/iu.test(f) && /^\p{Lu}/u.test(l) && !NY_LINJE.test(l) && !ALENE.test(l) && !LISTE.test(l)) return true; // "…, Dennis W." og "Clausen (V)"
  if (/[.!?:]$/.test(f) || (ALENE.test(f) && !UFAERDIG.test(f) && !(f.length >= 60 && /^\p{Ll}/u.test(l) && !LISTE.test(l) && !PUNKT.test(l))) || FRAVAER.test(f) || NY_LINJE.test(l) || NY_ORGAN.test(l)) return false;
  if (PARTI_LINJE.test(l) && !FLERTAL.test(f)) return false;
  if (/^\p{Lu}/u.test(l) && (ALENE.test(l) || (LISTE.test(f) && AFGOERELSE.test(l)))) return false;
  if (new RegExp(`^[${B}(]`).test(l) || (f.length >= 70 && !LISTE.test(l))) return true;
  return /,$|\b(?:og|af|til|for|fra|med|at|om)$/.test(f) && !/^(?:for|i ?mod|undl)\p{L}* (?:stem|at stem|\d|:)/iu.test(l);
}
// En sætning slutter ved punktum, men ikke efter en forkortelse eller et tal ("inkl. Venstres ændringsforslag", "Ad. 3 og 4", "stk. 2")
const FORKORTET = "(?<!(?:^|[\\s(])(?:[Aa]d|[Aa]t|[Ii]nkl|[Ee]kskl|[Jj]f|[Jj]fr|[Vv]edr|[Pp]kt|[Nn]r|pr|ca|kl|hhv|evt|stk|bl\\.a|f\\.eks)\\.)(?<!(?:^|[\\s(])(?:kr|mio|mia|d|den)\\.(?=\\s+\\d))";
const SAETNING = new RegExp(`(?<=[^A-ZÆØÅ\\d][.!?])${FORKORTET}\\s+(?=[A-ZÆØÅ(\\d])|(?<=\\d[.)]?[^\\d.]{3,}[.!?])${FORKORTET}\\s+(?=[A-ZÆØÅ])|(?<=\\b20\\d\\d\\.)\\s+(?=[A-ZÆØÅ])`, "");
// "Ændringsforslaget blev forkastet, og indstillingen fra udvalget blev godkendt": to afgørelser i én sætning
const OG_SAGEN = /(?<=\b(?:forkastet|nedstemt|bortfaldet|bortfaldt|faldt|faldet)),?\s+og\s+(?=(?:sagen|indstillingen|den (?:\p{L}+ )?(?:indstilling|sag)|hovedforslaget|medlemsforslaget|budgettet)(?!\p{L}))/iu;
const HVOREFTER = /,?\s+hvorefter\s+(?=(?:den |det |de )?(?:\p{L}+ )?(?:indstilling|sag|forslag))/iu;
function led(t) {
  const raa = udenCitater(String(t || "").replace(/\r/g, "").replace(/-{5,}/g, "\n")).split("\n").map((x) => x.trim()), ud = [];
  raa.forEach((l, i) => {
    const f = ud.at(-1);
    if (!l && UFAERDIG.test(f || "") && /^[a-zæøå(]/.test(raa.slice(i + 1).find(Boolean) || "")) return; // sideskift midt i en sætning
    if (sammen(f, l)) ud[ud.length - 1] = `${f} ${l}`; else ud.push(l);
  });
  // "Sundheds-, Social- og Forebyggelsesudvalget" er ét navn; kommaet i det skiller ikke sætningen
  return ud.map((l) => l.replace(/-, (?=\p{Lu}[\p{L}-]*(?:-|,| og ))/gu, "- ")).flatMap((l) => l.split(SAETNING)).flatMap((l) => l.split(HVOREFTER)).flatMap((l) => l.split(OG_SAGEN)).map((x) => x.trim()).filter(Boolean);
}
// Selve afgørelsen står før forbeholdet: "Godkendt, idet aktiviteten falder indenfor kriterierne", "Godkendt med den undtagelse, at …"
const FORBEHOLD = /,|;|\bidet\b|\bda\b|\bmen\b|\bdog\b|\bherunder\b|\bsåfremt\b|\bunder forudsætning\b|\bmed (?:den|det(?! ansøgte)|de|følgende|bemærkning\w*|forbehold|tilføjelse)\b/i;
// "Anbefales taget til efterretning" og "indstilles til orientering" er en orientering, ikke et ja til noget
// "endnu ikke godkendt", "politikken er nu vedtaget" og "drøftes, inden der vedtages retningslinjer" er ikke dette mødes afgørelse
const ANDETSTEDS = /\b(?:inden|indtil|før|når)\b[^.]{0,40}\b(?:godkendes|vedtages|tiltrædes|godkendt|vedtaget)\b|\bendnu ikke\b|\bikke\b[^.]{0,20}\bendnu\b|\ber nu (?:blevet )?(?:endeligt )?(?:vedtaget|godkendt)\b/i;
const slags = (t) => (ANDETSTEDS.test(t) ? "" : EFTERRETNING.test(t) && !/godkend|vedtag|tiltr|\bikke\b/i.test(t) ? "efterretning" : NEJ.test(t) ? "nej" : ANBEFAL.test(t) ? "anbefalet" : JA.test(t) ? "ja" : UDSAT.test(t) ? "udsat" : "");

// "Et flertal (13) bestående af (C), (A) og (V) stemmer for Økonomiudvalgets indstilling"
const FLERTAL_FOR = /^et (?:\w+ )?flertal\b[^.]{0,220}\bstem(?:mer|te) for\b[^.]{0,80}\bindstilling/i;
// Nogen får penge: "Tilskud 30.000 kr.", "tildeles Mentornetværket 80.000 kr.", "der ydes tilskud"
const GIVER = /\b(?:der ydes|ydes der|tildeles|der bevilges|bevilges)\b(?! (?:\p{L}+ )?ikke)|^tilskud (?:på )?[\d.]+ ?kr|^(?!.*\bikke\b).*\bimødekommes\b/iu;
// "Udvalget besluttede, at arbejdet med datacenter stoppes": et ja til at stoppe er ikke et ja til sagen
const STOPPES = /\bbeslut\p{L}*\b[^.]{0,80}\b(?:stoppes?|indstilles? arbejdet|opgives?|droppes?|skrinlægges?|henlægges?|ikke går videre)(?!\p{L})/iu;
// Økonomiudvalget sender sagen til byrådet uden at tage stilling: "besluttede at oversende indstillingen med udvalgets erklæring til
// behandling i Borgerrepræsentationen" (København siden efteråret 2026). Der er ikke vedtaget noget endnu
const VIDERE = /\b(?:beslut\p{L}+|vedtog)\s+at\s+(?:over|videre|frem)sende\b[^.]{0,200}(?:borgerrepræsentationen|byrådet|kommunalbestyrelsen|regionsrådet)/iu;
const OVERSENDT = /\b(?:oversend|videresend|fremsend|tilbagesend|udsend|udpeg|konstituer)\w*\b/i;
// Rådet "drøftede de afslag, borgerne får": ordet afslag er emnet og ikke udfaldet
const DROEFT = /\b(?:(?:drøft|bemærk|noter|hæft|orienter|evaluer|konstater|opfordr|vurder|takk|udtrykk?)(?:ede|edes|er|et|es|e|te)?|gennemg(?:ik|år|ået|ås)|finder|fandt|udtrykt|spurgte?|spørger|fortalte|oplyste|oplyser|peger|pegede|efterspurgte|aftalte?|aftaler|havde en|støtter)\b/i;
const BESLUT = /\b(?:beslutt\w*|vedtog|vedtager|godkendte|godkender|tiltrådte|tiltræder|anbefaler|anbefalede|indstiller|afviste|afviser|kan ikke|kunne ikke|ønsker ikke|enig\w* om at)\b/i;
function erDroeftelse(l) {
  const d = l.search(DROEFT), b = l.search(BESLUT), v = [l.search(JA), l.search(ANBEFAL), l.search(NEJ)].filter((i) => i >= 0);
  if (v.length && Math.min(...v) < d) return false; // "Forslaget indstilles til godkendelse med en bemærkning om …"
  return d >= 0 && (b < 0 || (d < b && !new RegExp(`\\b(?:og|samt|men)\\s+(?:\\p{L}+ )?${BESLUT.source}`, "iu").test(l)));
}

// "Ad A.", "Model B:", "1) Afstemning:" på en linje for sig: punktet, som den næste afgørelse hører til
const OVERSKRIFT = /^(?:(?:ad|at|pkt|punkt|model|scenarie|indstillingspunkt|indstillingens punkt)\.?\s*(?:\d{1,2}[a-e]?|[a-e])(?!\p{L})|(?:\d{1,2}|[a-e])\))\s*[.):]*\s*(?:(?:blev |bringes |sættes )?(?:til )?afstemning)?\s*[:.]*$/iu;
// Forslagets ordlyd er skrevet i nutid ("Byrådet kan ikke godkende den samlede afrapportering"), og det er ikke byrådets svar
const ORDLYD_ORGAN = /^(?:(?:byrådet|udvalget|kommunalbestyrelsen|regionsrådet)|[\p{L}, -]{3,60}(?:udvalget|rådet)) (?:kan|beslutter|godkender|tiltræder|finder|konstaterer|ønsker|bekræfter|pålægger|anmoder|vedtager|afviser|anbefaler|indstiller)(?!\p{L})/iu;
// Indstillingen som helhed: "Godkendte indstillingen.", "Indstillingen var herefter anbefalet."
const HELE = /^(?:(?:man|udvalget|byrådet|kommunalbestyrelsen) )?(?:godkendte|tiltrådte|vedtog|anbefalede) (?:\p{L}+ )?indstillingen\b|^(?:den |det )?(?:\p{L}+ )?(?:\p{L}+ )?\p{L}*indstilling(?:en)?(?: fra [\p{L}, -]+)?(?: som helhed)? (?:blev|er|var|bliver)\b(?![^.]*\d)/iu;
// Ordlyden af et forslag, der står lige efter linjen l i referatet ("Borgmesteren fremsatte forslag om: …"), højst to sætninger.
// Citater er skåret ud af det, der læses, så ordlyden hentes i selve teksten
const SLUT_ORDLYD = /\n[ \t]*(?:(?:for|imod|undlod|hverken|følgende|afstemning|resultat|der blev stemt|parti)\b|(?:ændrings|under)?forslaget\b|(?:ikke )?(?:godkendt|vedtaget|tiltrådt|forkastet|anbefalet|faldet)\b|[A-ZÆØÅ][\p{L}]+ [A-ZÆØÅ][\p{L}]+,)|\n[ \t]*\n/iu;
export function ordlydEfter(t, l) {
  const ord = l.trim().split(/\s+/).slice(-6).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), m = t.match(new RegExp(ord));
  if (!m) return "";
  let r = t.slice(m.index + m[0].length).replace(/^\s+/, "\n"); const e = r.slice(1).search(SLUT_ORDLYD); if (e === 0 || SLUT_ORDLYD.test(r.slice(0, 12))) return ""; if (e > 0) r = r.slice(0, e + 1);
  r = r.replace(/\s+/g, " ").trim().replace(new RegExp(`^${TEGN}+|${TEGN}+$`, "g"), "").trim();
  const s = r.split(/(?<=[^\d][.!?])\s+(?=[A-ZÆØÅ])/); let ud = ""; for (const x of s) { if (ud && ud.length + x.length > 260) break; ud += `${ud ? " " : ""}${x}`; }
  return /\p{L}{3}/u.test(ud) && ud.length <= 420 ? ud.replace(/^(?:dog )?(?:således,? )?at (?=\p{L})/iu, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()).replace(/([^.!?…:”"])$/, "$1.") : "";
}

// Hvad beslutningen siger om sagen selv: { ja, nej, anbefalet, udsat, efterretning, klar, foerst, afslag, nejAnbefalet, side }.
// forslag: sagen er selv et forslag (medlemsforslag, initiativret), så "Forslaget blev forkastet" er sagens eget udfald.
// dato: mødets dato, når flere udvalgs behandlinger står efter hinanden (Næstved)
// budget: 2. behandling i et udvalg; de punkter, der falder, er ændringsforslagene
export function laesUdfald(beslutning, { forslag = false, dato = "", budget = false } = {}) {
  let t = String(beslutning || "").replace(AFKRYDSET, "");
  const blokke = [...t.matchAll(DATERET)];
  if (blokke.length > 1 && dato) {
    const i = blokke.findIndex((b) => `${b[3]}-${b[2]}-${b[1]}` === dato);
    if (i >= 0) t = t.slice(blokke[i].index + blokke[i][0].length, blokke[i + 1]?.index ?? t.length);
  }
  const h = t.match(HISTORIK); if (h && h.index > 0) t = t.slice(0, h.index);
  const r = { ja: false, nej: false, anbefalet: false, udsat: false, efterretning: false, klar: false, foerst: "", afslag: false, nejAnbefalet: false, nejFoerste: false, andetForslag: false, retur: false, iUdvalg: false, sideUdsat: false, iStedet: false, stoppet: false, videre: false, side: "", sideJa: "", sideOrd: "", iUdvalgOrd: "", udsatOrd: "", saetninger: [] };
  let aaben = false, bemaerkning = false, andet = false, sendtTilbage = false; // et sideforslag er stillet og ikke afgjort; et partis bemærkning er i gang; et punkt er besluttet uden et af ordene
  const sider = { ja: 0, nej: 0, afvis: false };
  let emne = { retur: false, afvis: false, udsat: false }, omHoved = false; // hvad det åbne sideforslag går ud på; næste "Forslaget" er sagen selv
  let harSide = false, stillet = [], overskrift = ""; const nejer = []; // forslag siden sidste afgørelse; punktet, der er i gang; hvert nej om sagen
  const side = (hvad, l) => {
    // "Liste Vs ændringsforslag bortfalder", fordi et andet lige er vedtaget: det siger ikke noget nyt om sagen
    if (hvad === "nej" && r.side === "ja" && /bortfald/i.test(l)) { spor.push({ t: "O", slags: "side", vandt: "imod", om: l }); stillet = []; aaben = bemaerkning = omHoved = false; return; }
    r.side = hvad; sider[hvad]++; spor.push({ t: "O", slags: "side", vandt: hvad === "nej" ? "imod" : "for", om: l });
    harSide = true;
    // Hvad gik det vedtagne forslag ud på? Kun når der ikke er tvivl om, hvilket af flere forslag det var
    if (hvad === "ja") { const s = stillet.filter((x, i) => !(i < stillet.length - 1 && /:$/.test(x) && x.length < 90)); r.sideOrd = s.length !== 1 ? "" : /:$/.test(s[0]) ? ordlydEfter(t, s[0]) : /\b(?:foreslår|foreslog|forslag om),? at\b/i.test(s[0]) && s[0].length < 420 ? s[0] : ""; }
    stillet = []; if (hvad === "ja") r.sideAnbefalet = !!emne.anbefal || /\banbefal(?:es|et)\b|\bindstilles\b/i.test(l) || /\b(?:indstiller|anbefaler)\b/i.test(r.sideOrd);
    if (hvad === "ja") { const o = r.sideOrd.split(/(?<=[.!?])\s/)[0]; r.sideJa = l; r.iUdvalg = I_UDVALG.test(l) || I_UDVALG.test(o) || emne.iUdvalg; r.retur = emne.retur || RETUR.test(l) || RETUR.test(o); r.sideUdsat = emne.udsat || UDSAETTER.test(l) || UDSAETTER.test(o); if (emne.afvis || AFVISER.test(l)) sider.afvis = true; }
    aaben = bemaerkning = omHoved = false;
  };
  const aabn = (l) => { aaben = harSide = true; omHoved = false; stillet.push(l); emne = { ordlyd: /:$/.test(l) || /\bfølgende\b[^.]{0,40}forslag/i.test(l), retur: RETUR.test(l), afvis: AFVISER.test(l), iUdvalg: I_UDVALG.test(l), udsat: UDSAETTER.test(l) }; };
  const spor = []; // stemmelister (L), afgørelser (O) og andet (H) i den rækkefølge, de står; bliver til afstemningerne til sidst
  const linjer = led(t); let nr = -1;
  const medResten = (l) => { if (!/:$/.test(l)) return l; let u = l; for (const x of linjer.slice(nr + 1)) { if (!x || LISTE.test(x) || BEMAERKNING.test(x) || u.length + x.length > 280) break; u += ` ${x}`; } return u; };
  const saet = (hvad, l0) => {
    // "Ad A." på linjen over: "Ad A. Ikke godkendt."
    const l = overskrift && ALENE.test(l0) && !PUNKT.test(l0) && !HOVEDORD.test(l0) ? `${overskrift} ${l0}` : l0; if (l !== l0) overskrift = "";
    if (hvad === "nej") nejer.push({ l, loes: harSide && ALENE.test(l0) && !HOVEDORD.test(l) && !PUNKT.test(l) });
    if (hvad === "ja" || hvad === "nej" || hvad === "anbefalet") spor.push({ t: "O", slags: "sag", vandt: hvad === "nej" ? "imod" : "for", om: l });
    r[hvad] = r.klar = true; r.foerst ||= hvad; { const x = l === l0 ? medResten(l) : l; if (!r.saetninger.includes(x) && !r.saetninger.some((y) => y.includes(l) && y !== l)) r.saetninger.push(x); } aaben = bemaerkning = false;
    if (hvad === "nej") { const p = l.match(/\b(\d)\.\s*at-punkt/i); r.nejFoerste ||= !p || p[1] === "1"; if (AFSLAG.test(l)) r.afslag = true; if (/anbefal(?!ing)|indstill(?:es|er)\b/i.test(l)) r.nejAnbefalet = true; }
  };
  let foelger = ""; // "Udvalget besluttede:" og så ledsætningerne på hver sin linje
  const AARHUS = /\bbyrådet i sit\s+møde\s+den\s+[^.]{1,6}\.\s+\p{L}+ \d{4}\s+har\s+(ikke\s+)?(?:vedtaget|tiltrådt|godkendt)\b/iu; // "Tilbagesendes … med bemærkning, at byrådet i sit møde den … har vedtaget"
  let bemNaeste = false, udsatLinje = ""; // "Punktet udsættes med henblik på en vurdering af ændringsforslagene": afgør sagen, hvis der ikke kommer andet
  for (const l of linjer) {
    nr++;
    if (bemNaeste) bemaerkning = true;
    bemNaeste = /\bfølgende (?:bemærkning|udtalelse|begrundelse|protokol)\p{L}*\s*:$/iu.test(l);
    const aarhus = l.match(AARHUS); if (aarhus) { saet(aarhus[1] ? "nej" : "ja", l); continue; }
    if (l === "[sagen sendes tilbage]") { if (aaben) emne.retur = true; continue; }
    if (l === "[sagen udsættes]") { if (aaben) emne.udsat = true; continue; }
    if (/^(?:\d+[.)] |[-•·] ?)?at\b/i.test(l) && foelger) { const s = slags(l.split(FORBEHOLD)[0]) || slags(l) || (foelger === "ja" ? "ja" : ""); if (s) saet(foelger === "anbefalet" && s === "ja" ? "anbefalet" : s, foelger === "anbefalet" ? `anbefaler ${l}` : l); continue; }
    if (/^(?:punktet|sagen|behandlingen)\b[^.]{0,25}\b(?:udsættes|udskydes|udsat|udskudt)\b/i.test(l)) udsatLinje = l;
    if (aaben) { if (RETUR.test(l)) emne.retur = true; if (AFVISER.test(l)) emne.afvis = true; if (UDSAETTER.test(l) && !AFGJORT.test(l)) emne.udsat = true; }
    if (OVERSKRIFT.test(l)) { overskrift = l.replace(/\s*(?:(?:blev |bringes |sættes )?(?:til )?afstemning)?\s*[:.]*$/i, (x) => (/^\s*:/.test(x) ? ":" : /^\./.test(x) ? "." : "")).replace(/([^.):])$/, "$1:"); aaben = bemaerkning = false; continue; }
    // "Såfremt overførslen ikke godkendes, beder udvalget om …" er et forbehold og ikke et udfald
    if (/^(?:såfremt|hvis)\b/i.test(l) && !HOVEDORD.test(l.replace(/^[^,]*,/, ""))) continue;
    if (aaben && emne.ordlyd && ORDLYD_ORGAN.test(l) && !HOVEDORD.test(l) && !/forslag/i.test(l)) { if (/\b(?:indstiller|anbefaler)\b/i.test(l)) emne.anbefal = true; continue; }
    // Forslagets ordlyd på egne linjer ("at de konkrete placeringer afvises, …") er det, der bliver stemt om, og ikke en afgørelse
    if (aaben && ORDLYD.test(l)) continue;
    foelger = /[:,]$/.test(l) && !navngivet.test(l) && ORGAN.test(l) ? (/\b(?:indstiller|indstillede|anbefaler|anbefalede|at indstille|at anbefale)\b/i.test(l) ? "anbefalet" : /\b(?:beslutt|vedt|tiltrådte|godkendte)/i.test(l) ? "ja" : "") : "";
    const st = stemmelinje(l);
    if (st) emne.ordlyd = false;
    if (st && (LISTE.test(l) || st.kan || !slags(l))) {
      // "For ændringsforslaget stemte: 5": listen siger selv, hvad der er stemt om
      if (/ændrings?forslag/i.test(l)) { if (!aaben) aabn(l); } else if (/\bindstilling/i.test(l)) aaben = bemaerkning = false;
      // En liste, der kun er afbrudt af en bemærkning ("Jeppe Ugilt stemte imod, da …"), hører til samme afstemning
      let k = spor.length - 1; while (k >= 0 && spor[k].t === "H" && spor.length - k <= 3 && !/afstemning|stemt om|forslag|indstilling/i.test(spor[k].om)) k--;
      const sidst = spor[k], emneNu = omHoved ? "sag" : aaben ? "side" : "";
      if (sidst?.t === "L" && !(st.side in sidst.v) && !!sidst.v.kan === !!st.kan) { sidst.v[st.side] = st; if (st.kan) sidst.v.kan = true; spor.length = k + 1; }
      else if (st.side !== "ialt") spor.push({ t: "L", v: { [st.side]: st, ...(st.kan ? { kan: true } : {}) }, slags: emneNu, om: l });
      continue;
    }
    spor.push({ t: "H", om: l });
    if (/^Ad indstillingen|^(?:Afstemning om )?(?:den |det |sagens )?(?:oprindelige |samlede )?(?:indstilling|beslutningsforslag|anbefaling)\p{L}*[^.]{0,40}:?$/iu.test(l) && !slags(l)) { aaben = bemaerkning = false; if (/oprindelige[^.]{0,40}:$/i.test(l)) overskrift = l; continue; }
    if (!slags(l) && /\b(?:afstemning|stemt om)\b/i.test(l) && (EMBEDE.test(l) || /sagsfremstilling|initiativretsforslag|medlemsforslag|budgetforslag|budgettet/i.test(l)) && !/ændrings?forslag/i.test(l)) { omHoved = true; aaben = bemaerkning = false; continue; }
    const hovedord = HOVEDORD.test(l), alene = ALENE.test(l);
    if (LISTE.test(l) && !hovedord) continue;
    if (BEMAERKNING.test(l) && !alene && !hovedord) { bemaerkning = true; continue; }
    // "godkendte indstillingen om at give afslag" er et afslag; ellers tæller hovedsætningen før forbeholdet først
    const afslagIndstilling = /\bindstilling(?:en)? om\b[^.]{0,90}(?:\bafslag\b|\bikke (?:at )?(?:\p{L}+ )?(?:imødekom|godkend|støtte|bevilg))/iu.test(l);
    const [del, ...resten] = l.split(FORBEHOLD), ledsaetning = OVERSENDT.test(del) ? "" : resten.map((x) => slags(x.trim())).find(Boolean) || "";
    // "Udvalget vedtog, at tage orienteringen til efterretning": det, der blev vedtaget, står i ledsætningen
    const s = afslagIndstilling ? "nej" : FLERTAL_FOR.test(l) ? "ja" : /\b(?:vedtog|vedtager|besluttede|beslutter)\s*$/i.test(del) ? ledsaetning || slags(del) : /\b(?:anbefaler|anbefalede|indstiller)\s*$/i.test(del) && ledsaetning === "nej" ? "nej" : slags(del) || ledsaetning;
    if (VIDERE.test(l) && s !== "nej" && !/\banbefal/i.test(l)) { r.videre = true; if (!r.saetninger.includes(l)) r.saetninger.push(l); aaben = false; continue; }
    if (/\bhvorvidt\b/i.test(l) && !alene) continue; // "… stemte om, hvorvidt ansøgningerne skulle behandles eller afvises"
    if (s !== "nej" ? GIVER.test(l) : /\b(?:der ydes|ydes der|tildeles|der bevilges|tilsagn)\b/i.test(l)) andet = true;
    if ((s === "ja" || s === "anbefalet") && /\bi stedet\b/i.test(del)) r.iStedet = true;
    if (s === "nej" && /\bindstilling(?:en)?\b[^.]{0,40}\b(?:og|men) (?:beslutter|besluttede|vedtager|vedtog)\b/i.test(l) && !navngivet.test(l.slice(0, 60))) { r.iStedet = true; andet = true; }
    if (!s && /\bikke (?:ydes|gives|tildeles) (?:\p{L}+ )?(?:\p{L}+ )?(?:tilskud|støtte|midler)\b/iu.test(l) && omSagen(l)) { r.ikkeTilskud ||= l; continue; }
    if (STOPPES.test(l) && !navngivet.test(l.slice(0, 60))) r.stoppet = true;
    if (PUNKT.test(l) && /\b(?:beslutt\w+|udpeg\w*|valgte?|fastholder?)\b/i.test(del) && s !== "nej") andet = true;
    // "Da samtlige ændringsforslag blev forkastet, blev budgetforslaget sat til afstemning i sin oprindelige form og vedtaget"
    const hoved = l.match(/,? blev (?:herefter )?(?:budget\p{L}*|indstillingen|sagen|hovedforslaget|den \p{L}+ indstilling|det oprindelige \p{L}+)\b(.*)$/iu);
    if (hoved && SIDE.test(l.slice(0, hoved.index)) && slags(hoved[1])) { saet(slags(hoved[1]), hoved[1]); continue; }
    // "Udvalget vedtog, at udsætte sagen", "Udvalget besluttede at sende sagen tilbage til forvaltningen"
    if (ORGAN.test(l) && /\b(?:vedt\p{L}+|beslutt\p{L}+|ønsker)\b/iu.test(l) && !STILLER.test(l)) {
      if (/\bat (?:udsætte|udskyde)\b/i.test(l) && s !== "ja" && s !== "anbefalet") { saet("udsat", l); continue; }
      if (RETUR.test(l)) { sendtTilbage = true; continue; }
    }
    if (!forslag && /^forslag (?:fra|af|om)\b[^.]{0,60}:$/i.test(l)) { aabn(l); r.kunForslag = true; continue; }
    // Et sideforslag: stillet nu, eller afgjort nu. "Indstilling anbefalet med ændringsforslag" er derimod sagen selv
    if (((SIDE.test(l) && !MED_AENDRING.test(l)) || (STILLER.test(l) && !FREMSAT.test(l) && /forslag|\bat\b/i.test(l) && !hovedord)) && !(/^(?:den |det )?(?:\p{L}+ )?indstilling/iu.test(l) && (s === "ja" || s === "anbefalet"))) {
      // "Der blev stillet forslag om, at der ikke bevilges støtte" stiller kun; "Venstres ændringsforslag blev forkastet" afgør
      if ((s === "nej" || s === "ja") && (!STILLER.test(l) || AFGJORT.test(l))) side(s, l); else if (!aaben || STILLER.test(l)) aabn(l);
      continue;
    }
    // "Forslaget blev forkastet", "Dermed faldt initiativretsforslaget"
    if ((/\b\p{L}*(?:forslag(?:et|ene)|initiativet)\b|^forslag(?:et)?\b/iu.test(l) || FREMSAT.test(l)) && (s === "nej" || s === "ja" || (s === "anbefalet" && aaben && /^forslaget\b[^.]{0,30}\banbefal(?:et|es)\b/i.test(l))) && !hovedord && !(s === "ja" && omSagen(l) && !/^(?:\p{L}+ )?\p{L}*forslag/iu.test(l))) {
      if (!omHoved && (aaben || !forslag)) side(s === "nej" ? "nej" : "ja", l); else saet(s, l);
      continue;
    }
    if (!s) continue;
    if (s === "nej" && (r.ja || r.anbefalet || r.side === "ja") && OPRINDELIG.test(l)) { r.oprindeligFaldt = true; continue; }
    if (alene && !hovedord && aaben && s !== "udsat") { side(s === "nej" ? "nej" : "ja", l); continue; }
    if (alene || /^(?:godkendte|tiltrådte|vedtog|anbefalede|afslag)\b/i.test(l)) { saet(s, l); continue; }
    if (bemaerkning && !hovedord) continue;
    if (PUNKT.test(l) && s !== "efterretning" && !navngivet.test(l.slice(0, 60))) { saet(s, l); continue; }
    if (s !== "efterretning" && erDroeftelse(l)) continue;
    if (s === "anbefalet" && r.foerst === "efterretning" && !/\b(?:godkend|vedtag|tiltr)|\bindstille[sr] til\b/i.test(l)) continue; // rådet tog sagen til efterretning og kom bagefter med sine egne ønsker
    if (s === "efterretning" && !navngivet.test(l.slice(0, 60))) { saet(s, l); continue; }
    if (omSagen(l)) saet(s, l);
  }
  // "Forslag fra A: … Faldet." er det eneste, der blev stemt om: så er det sagen, der faldt
  if (!r.klar && !r.videre && r.kunForslag && r.side === "nej" && sider.nej === 1 && !sider.ja) { r.nej = r.nejFoerste = r.klar = true; r.foerst = "nej"; r.saetninger.push(spor.findLast((x) => x.slags === "side")?.om || "Forslaget faldt."); r.side = ""; }
  if (!r.klar && !r.side && !r.videre && udsatLinje) { r.udsat = r.klar = true; r.foerst = "udsat"; r.saetninger.push(udsatLinje); r.udsatOrd = udsatLinje; }
  if (r.ikkeTilskud && !r.ja && !r.anbefalet) { r.nej = r.afslag = r.klar = true; r.nejFoerste = true; r.foerst ||= "nej"; r.saetninger.unshift(r.ikkeTilskud); }
  // Ændringsforslagene blev stemt ned ét ad gangen ("Ad 1) … Ikke godkendt."), og så blev indstillingen godkendt
  const hele = r.saetninger.find((x) => HELE.test(x) && !NEJ.test(x));
  if (r.nej && (r.ja || r.anbefalet) && ((hele && nejer.every((n) => n.loes)) || (budget && nejer.every((n) => n.loes || /bortfald|^\P{L}*(?:forkastet|ikke (?:vedtaget|godkendt|anbefalet))/iu.test(n.l))))) {
    r.nej = r.afslag = r.nejAnbefalet = false; r.foerst = r.ja ? "ja" : "anbefalet"; r.saetninger = r.saetninger.filter((x) => !NEJ.test(x) && !(hele && /tillægsprotokol/i.test(x)));
  }
  if (r.nej && andet) r.ja = true;
  // Intet om sagen selv: det forslag, der sidst blev vedtaget, er så beslutningen
  if (r.klar || r.videre) r.retur = r.iUdvalg = r.sideUdsat = false;
  if (!r.klar && !r.videre && r.side === "ja" && !r.retur && !r.iUdvalg && !r.sideUdsat) { if (sider.afvis) r.nej = r.afslag = true; else if (sider.nej) r.nej = r.andet = true; else r.ja = true; r.klar = true; }
  if (!r.klar && sendtTilbage) r.retur = true;
  if (!r.klar && !r.retur && !r.side && t.split("\n").some((x) => /^(?:sagen|forslaget|medlemsforslaget|punktet|initiativet)\b/i.test(x.trim()) && I_UDVALG.test(x))) { r.iUdvalg = true; r.iUdvalgOrd = led(t).find((x) => /^(?:sagen|forslaget|medlemsforslaget|punktet|initiativet)\b/i.test(x) && I_UDVALG.test(x)) || ""; }
  if (!r.klar && !r.side && /^(?:sagen|punktet)\b[^.]{0,40}\b(?:sendes|sendt|returner\p{L}*|tilbagesend\p{L}*|hjemvis\p{L}*)\b[^.]{0,40}\b(?:tilbage|retur|forvaltningen|administrationen)\b|^tilbagesendes(?:\.|[ \t]*$| til\b| [\p{L}, -]*udvalget)/imu.test(t)) r.retur = true;
  // Byrådet stemte om to indstillinger ("Administrationens indstilling …: forkastet. Økonomiudvalgets indstilling …: godkendt"): den sidste gælder
  if (r.nej && (r.ja || r.anbefalet) && !r.afslag && !andet) {
    const hel = /^(?:den |det )?(?:\p{L}+(?:s|ens|ets) )?(?:\p{L}* )?\p{L}*indstilling(?:en)?(?: fra [\p{L}, -]+)? (?:blev|er|bliver)\b(?![^.]*\d)/iu, i = r.saetninger.findLastIndex((x) => !NEJ.test(x));
    if (r.saetninger.length > 1 && i === r.saetninger.length - 1 && r.saetninger.every((x) => hel.test(x))) { r.nej = false; r.saetninger = r.saetninger.filter((x) => !NEJ.test(x)); }
  }
  r.andetForslag = r.nej && !r.ja && !r.anbefalet && sider.ja > 0 && !sider.afvis; // indstillingen faldt, og et andet forslag blev vedtaget
  r.stemmer = afstemningerAf(spor);
  for (const v of r.stemmer) if (v.udenOrd && /:$/.test(v.om)) v.ordlyd = ordlydEfter(t, v.om); // "Formanden satte følgende til afstemning: ”Sagen henlægges …”"
  return r;
}

// Hvilken afgørelse hører en stemmeliste til? Den står lige før eller lige efter; står der en på begge sider, afgør rækkefølgen i resten
// af beslutningen det. Uden en afgørelse er det flertallet, der gælder. → [{ om, slags: "sag"|"side", vandt, for, imod, undlod, tal }]
function afstemningerAf(alle) {
  // H'er lige før en afgørelse er selve sætningen; kun dem, der står alene, skiller
  const spor = alle.filter((x, i) => !(x.t === "H" && (alle[i + 1]?.t === "O" && alle[i + 1].om === x.om || x.om === "")));
  const ud = [], brugt = new Set();
  const efterForst = spor.findIndex((x) => x.t === "O") >= 0 && spor.findIndex((x) => x.t === "O") < spor.findIndex((x) => x.t === "L");
  spor.forEach((x, i) => {
    if (x.t === "O") {
      const tal = indlejret(x.om, x.vandt);
      if (tal) { x.v = tal; ud.push({ ...x, i }); brugt.add(x); }
      return;
    }
    if (x.t !== "L") return;
    const foer = spor[i - 1]?.t === "O" ? spor[i - 1] : null, efter = spor[i + 1]?.t === "O" ? spor[i + 1] : null;
    const o = foer?.v && !brugtListe(ud, foer) ? foer : foer && efter ? (efterForst && !brugt.has(foer) ? foer : efter) : efter || (foer && !brugt.has(foer) ? foer : null);
    if (o && o.v) { for (const k of ["for", "imod", "undlod"]) if (x.v[k]?.hvem.length && !o.v[k]?.hvem.length) o.v[k] = { ...x.v[k], antal: o.v[k]?.antal ?? x.v[k].antal }; else if (x.v[k] && !o.v[k]) o.v[k] = x.v[k]; o.liste = true; return; } // tallene står i afgørelsen, navnene i listen
    // Siger listen det modsatte af afgørelsen, hører de ikke sammen: ændringsforslaget fik 1 mod 7, og "Herefter godkendte udvalget indstillingen"
    const t = stemmetalAf(x.v), modsat = o && t && t.for !== t.imod && (o.vandt === "for") !== (t.for > t.imod);
    if (o && !modsat) { brugt.add(o); ud.push({ ...x, slags: o.slags, vandt: o.vandt, om: o.om, i }); return; }
    if (modsat && !spor.slice(0, i).some((y) => /forslag|foresl/i.test(y.om))) return; // en fejl i referatet ("For: … Imod: 17 … Tiltrådt"); så hellere ingen tal
    const overskrift = [...spor.slice(0, i)].reverse().find((y) => y.t === "H")?.om || "";
    ud.push({ ...x, i, om: overskrift || x.om, vandt: t && t.for !== t.imod ? (t.for > t.imod ? "for" : "imod") : null, slags: modsat ? "side" : x.slags || (/ændrings?forslag|procedureforslag|\bforslag (?:fra|om)\b/i.test(overskrift) ? "side" : "sag"), udenOrd: true });
  });
  return ud.map((x) => ({ om: x.om, slags: x.slags, vandt: x.vandt, for: x.v.for || null, imod: x.v.imod || null, undlod: x.v.undlod || null, tal: stemmetalAf(x.v), udenOrd: !!x.udenOrd }));
}
const brugtListe = (ud, o) => !!o.liste;

// Sagen er selv et forslag fra politikere eller borgere, så "Forslaget blev forkastet" handler om den
export const ER_FORSLAG = /medlemsforslag|medlemsinitiativ|initiativret|initiativsag|borgerforslag|beslutningsforslag|budgetforslag fra|\bforslag (?:fra|af|om|stillet af)\b|(?:punkt|anmodning)[^.]{0,30}\bfra (?:SF|[A-ZÆØÅ][a-zæøå]+)/i;

// Kommunens eller regionens øverste råd ("Aarhus Byråd", "Byrådet - konstituerende møde", "Forberedende regionsråd Østdanmark 2026")
export const erByraad = (udvalg = "") => /^(?:Borgerrepræsentationen|Kommunalbestyrelsen|Byrådet|Regionsrådet)(?!\p{L})|(?:Byråd|kommunalbestyrelse)$|^forberedende regionsråd/iu.test(udvalg);
// Byrådet skal vedtage budgettet ved 2. behandling (senest 15. oktober), så de punkter, der falder undervejs, er ændringsforslag
const BUDGET2 = /(?:\b2\.|\banden)\s*-?\s*behandling\p{L}*[^.]*(?<!\p{L})(?:års)?budget|(?<!\p{L})(?:års)?budget[^.]*(?:\b2\.|\banden)\s*-?\s*behandling/iu;
// Økonomiudvalgets behandling af budgettet, lige før byrådet vedtager det
export const erBudget2 = (titel, udvalg = "") => BUDGET2.test(titel) && /økonomi|magistrat|forretningsudvalg/i.test(udvalg) && !erByraad(udvalg);
export const erBudget = (titel, byraad, dato) => byraad && !/stedfortræder|høringssvar|orientering/i.test(titel) && (BUDGET2.test(titel) || (/^(?:(?:kommunens|endeligt?|godkendelse af|vedtagelse af) )*(?:års)?budget(?:forslag(?:et)?|tet)?\b/i.test(titel) && /-10-(?:0\d|1[0-5])$/.test(dato)));

// Råd og lokaludvalg svarer på en høring: "Rådet kan ikke støtte forslaget" er deres mening og ikke et afslag eller et ja til sagen
const RAAD = /råd(?:et)?$|lokaludvalg$|^kulturelt forum$/i;
const HOERING = /^\P{L}*(?:\p{L}+ )?(?:høring|partshøring|naboorientering|naboorienteringer|nabohøring)(?!\p{L}|er\p{L})|høringssvar/iu;
export const erHoering = (udvalg = "", titel = "") => RAAD.test(udvalg) && !erByraad(udvalg) && HOERING.test(titel);
// Punkter uden en sag: her er "afvist" og "udsat" noget, der blev nævnt undervejs
const UDEN_SAG = /^(?:\p{L}{1,4} ?[-–:] |\(\p{L}\) ?)?(?:dagsorden \p{L}|meddelelser|orientering fra (?:formand|medlemmer|udvalg)|nyt fra|gensidig orientering|spørgetid|eventuelt|opfølgning siden|punkter til (?:næste|kommende)|dagsorden for|referat af|sager på vej|kommende møder|bemærkninger til dagsordenen)/iu;

// Afstemningen om selve sagen: { tal, for, imod, undlod, vandt … } eller null, når der ikke er én, eller når der er stemt om flere
// punkter med forskellige tal
export function hovedafstemning(u, { titel = "", byraad = false, dato = "" } = {}) {
  const ens = (l) => l.length && l.every((v) => v.tal && v.tal.for === l[0].tal?.for && v.tal.imod === l[0].tal?.imod);
  const sag = u.stemmer.filter((v) => v.slags === "sag"), side = u.stemmer.filter((v) => v.slags === "side" && v.vandt === "for").at(-1) || null;
  if (u.andetForslag || u.retur || u.iUdvalg || u.sideUdsat) return side; // det er forslaget om at sende sagen videre, der blev stemt om
  if (sag.length === 1) return sag[0];
  if (sag.length > 1) return ens(sag) ? sag.at(-1) : null;
  return u.side === "ja" && (!u.foerst || erBudget(titel, byraad, dato)) ? side : null; // det vedtagne forslag blev til beslutningen
}

// Etiketten. laest er laesUdfald(), hoved er hovedafstemning() (uden for København), tekst er statusteksten på siden (AI-resuméets
// status, udfaldet eller den forkortede beslutning); den bruges kun til at skelne mellem de positive udfald. titel er kommunens egen.
// udvalg bruges kun til at kende råd og lokaludvalg, der svarer på en høring.
export function udfaldEtiket({ beslutning, tekst = "", titel = "", udvalg = "", byraad = false, dato = "", laest = null, hoved = null }) {
  const ord = etiketFor({ beslutning, tekst, titel, udvalg, byraad, dato, laest, hoved });
  if (erHoering(udvalg, titel) && /^(?:Udvalget sagde|Afslag|Afvist|Ikke godkendt|Flertal)/.test(ord)) return /høringssvar\p{L}*[^.]{0,60}(?:godkendt|vedtaget|tiltrådt)(?!\p{L})/iu.test(beslutning) ? "Vedtaget" : "Besluttet";
  if (UDEN_SAG.test(titel) && laest?.efterretning && !laest.nej) return "Taget til efterretning";
  return UDEN_SAG.test(titel) && !/^(?:Taget til efterretning|Vedtaget)$/.test(ord) && !(ord === "Udsat" && String(beslutning).length < 200) ? "Besluttet" : ord;
}
function etiketFor({ beslutning, tekst, titel, udvalg, byraad, dato, laest, hoved }) {
  const forslag = ER_FORSLAG.test(titel), budget2 = erBudget2(titel, udvalg), u = laest || laesUdfald(beslutning, { forslag, dato, budget: budget2 }), t = String(tekst).toLowerCase();
  // En anmodning om at lukke et punkt kan falde, men dagsordenen blev godkendt
  if (/^\P{L}*(?:godkendelse af )?dagsorden(?:en)?\P{L}*$/iu.test(titel) && (u.ja || /\bdagsorden(?:en)?\b(?![^.\n]{0,40}\bikke\b)[^.\n]{0,60}\bgodkendt\b/i.test(beslutning))) return "Vedtaget";
  if (budget2 && (u.ja || u.anbefalet) && !u.udsat && !u.retur) return "Udvalget sagde ja";
  if (erBudget(titel, byraad, dato) && !u.udsat && !u.retur && !u.iUdvalg && !u.sideUdsat && !(u.efterretning && !u.ja && !u.nej)) return "Vedtaget";
  if (u.stoppet && !u.udsat && !(u.nej && !u.ja)) return "Besluttet";
  if (u.nej) {
    // "Indstillingen blev hermed ikke godkendt. Ansøgningen imødekommes dermed."
    if (/ansøg/i.test(titel) && /\bansøgning\p{L}*\b(?![^.\n]{0,60}\bikke\b)[^.\n]{0,90}\bimødekommes\b(?! ikke)/iu.test(beslutning) && u.saetninger.filter((x) => NEJ.test(x)).every((x) => /indstilling|anbefaling/i.test(x))) return "Vedtaget";
    // Indstillingen var et afslag, og udvalget sagde ja til ansøgningen i stedet
    if (u.ja && /ansøg/i.test(titel) && /\b(?:imødekom|bevilg)/i.test(beslutning) && !u.afslag && !u.saetninger.some((x) => PUNKT.test(x)) && /indstilling(?:en)?\b[^.]{0,30}\bikke\b|\bikke\b[^.]{0,30}\bindstilling/i.test(u.saetninger[0] || "")) return "Vedtaget";
    if (u.iStedet && u.foerst === "nej" && !forslag && !u.saetninger.some((x) => PUNKT.test(x))) return byraad || u.ja ? "Andet forslag vedtaget" : "Udvalget sagde delvist ja";
    const kunAfslag = u.afslag && !/\bikke (?:godkend|tiltr|vedtag)/i.test(beslutning); // "3 fik tilskud, 2 fik afslag" er ikke et delvist ja til en sag
    if (kunAfslag && u.foerst === "ja" && /^(?:indstillingen|godkendt)\b/i.test(u.saetninger[0] || "")) return "Vedtaget"; // godkendt, og én af ansøgningerne fik afslag
    if (u.ja || u.anbefalet) return kunAfslag ? "Besluttet" : u.anbefalet && !byraad ? "Udvalget sagde delvist ja" : "Delvist vedtaget";
    if (u.efterretning || u.udsat) return "Besluttet";
    if (u.nejAnbefalet && !byraad) return "Udvalget sagde nej";
    if (u.afslag) return "Afslag";
    // Er sagen selv et forslag ("forbud mod …"), er det overskriften, der blev stemt ned, også når noget andet blev vedtaget i stedet
    if (u.andetForslag && !forslag) return "Andet forslag vedtaget";
    if (u.andetForslag && !u.nejFoerste) return "Delvist vedtaget";
    if (/\bafvis(?:t|te|es|er)\b/i.test(beslutning) && !/forkast|ikke (?:godkend|tiltr|vedtag)/i.test(beslutning)) return "Afvist";
    return /\bstem(?:te|mer|mes|t)\b|afstemning|forkast|^\s*(?:for|imod)\s*:/im.test(beslutning) ? "Stemt ned" : "Ikke godkendt";
  }
  // Uden et nej om sagen selv: samme rækkefølge som før
  if (u.klar) {
    if (u.udsat && (u.foerst === "udsat" || !(u.ja || u.anbefalet || u.efterretning))) return "Udsat";
    if (u.anbefalet && !byraad) return "Udvalget sagde ja";
    if ((/anbefal(?!ing)/.test(t) || (u.sideAnbefalet && !u.foerst)) && !byraad && u.ja) return "Udvalget sagde ja";
    if (u.ja && u.ikkeTilskud && /tilskud|støtte|ansøg|pulje/i.test(titel)) return "Besluttet";
    if (u.ja) return "Vedtaget"; // "1. at-punkt blev godkendt, 2. at-punkt blev taget til efterretning": der blev besluttet noget
    if (u.efterretning) return "Taget til efterretning";
  }
  if (u.sideUdsat) return "Udsat";
  if (u.retur) return "Sendt tilbage";
  if (u.videre && !byraad) return "Sendt videre";
  if (u.iUdvalg) return byraad ? "Sendt i udvalg" : "Sendt videre"; // fra et udvalg til økonomiudvalget og byrådet er det videre og ikke tilbage
  // Referatet siger kun, hvordan der blev stemt. I byrådet er flertallet beslutningen; et udvalg kan nøjes med at anbefale
  if (hoved?.tal && hoved.vandt && hoved.slags === "sag") return byraad ? (hoved.vandt === "for" ? "Vedtaget" : "Stemt ned") : hoved.vandt === "for" ? "Flertal for" : "Flertal imod";
  // Ingen klar sætning om sagen: et nej i teksten kan være et sideforslag eller et mindretal, så siden siger bare "Besluttet"
  if (NEJ.test(t) || NEJ.test(beslutning)) return "Besluttet";
  if (/anbefal(?!ing)/.test(t) && !byraad) return "Udvalget sagde ja";
  // "udsatte børnefamilier" er ikke en udsat sag, "til godkendelse i rådet" er ikke godkendt, og "besluttede at drøfte det senere" er ikke et ja
  if (UDSAT.test(t)) return "Udsat";
  // "Udvalget blev orienteret om …" og "Orientering om status": ingen har besluttet noget
  if (EFTERRETNING.test(t) || /^.{0,90}\borienter(?:ing|et|ede)/.test(t) || (/^(?:\p{L}{1,4} ?[-–:] ?|\d+\. )?(?:orientering|status|information|meddelelser|nyt fra|gensidig orientering)/iu.test(titel) && /orienter/.test(t))) return "Taget til efterretning";
  if (/\bsagde ja\b|\bbesluttede,? at (?:støtte|bevilge|yde|give (?:\p{L}+ )?(?:tilskud|tilsagn|støtte|underskudsgaranti)|tildele|afsætte|imødekomme|godkende|vedtage)\b/u.test(t) || (JA.test(t) && !FREMTID.test(t))) return "Vedtaget";
  return "Besluttet";
}

// Er sætningen om et ændringsforslag, en udvalgshenvisning eller lignende og ikke om sagen selv?
export const erSideforslag = (t = "") => SIDE.test(t) && !MED_AENDRING.test(t);
// Beslutningen om selve sagen i dens egne ord, når der også er stemt om andet: "Indstillingen blev herefter godkendt med 51 stemmer
// mod 2." og ikke det første ændringsforslag, der faldt. Tom, når referatet ikke siger det.
export function udfaldssaetning(u, hoved = null) {
  // Citatet efter et kolon er skåret fra, så "… at regel nr. 4 formuleres:" slutter ved ordet
  const slut = (t) => t.replace(/\s+/g, " ").trim().replace(/,?\s*(?:at|om)?\s*:$|,$/, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()).replace(/([^.!?…:”"])$/, "$1.");
  const sag = u.saetninger.map(slut), nogne = u.stemmer.filter((v) => v.slags === "sag");
  // "Ikke tiltrådt. Tiltrådt." siger ikke noget uden at nævne, at der blev stemt to gange
  if (sag.length > 1 && nogne.length === sag.length && sag.every((x) => /^(?:Ikke )?\p{L}+\.$/u.test(x)) && sag.some((x) => NEJ.test(x)) && !sag.every((x) => NEJ.test(x)))
    return nogne.slice(0, 4).map((v, i) => `${["Første", "Anden", "Tredje", "Fjerde"][i]} afstemning: ${v.om.replace(/\.$/, "").toLowerCase()}${v.tal ? ` med ${v.tal.for} for og ${v.tal.imod} imod` : ""}.`).join(" ");
  // "Forslaget blev godkendt." siger ikke noget alene, når forslaget var at sende sagen tilbage
  const ord = u.sideOrd ? slut(u.sideOrd) : "", ellers = (re, x) => (re.test(ord) ? ord : x); // forslagets egne ord siger, hvor sagen blev sendt hen
  let t = u.sideUdsat ? ellers(UDSAETTER, "Sagen blev udsat.") : u.retur ? ellers(RETUR, "Sagen blev sendt tilbage.") : u.iUdvalg && !I_UDVALG.test(u.sideJa) ? (u.iUdvalgOrd ? slut(u.iUdvalgOrd) : ellers(I_UDVALG, "Sagen blev sendt i udvalg.")) : "";
  if ((u.retur || u.iUdvalg || u.sideUdsat) && u.sideJa.length > 45) t += `${t ? " " : ""}${slut(u.sideJa)}`;
  // Faldt indstillingen, og blev et andet forslag vedtaget, står begge dele
  for (const x of u.andetForslag ? [...sag.filter((x) => !u.sideOrd.includes(x.slice(0, -1))), u.sideJa.length >= 45 ? slut(u.sideJa) : u.sideOrd ? `Et andet forslag blev vedtaget: ${slut(u.sideOrd)}` : "Et andet forslag blev vedtaget."] : sag) { if (t && t.length + x.length > 300) break; t += `${t ? " " : ""}${x}`; }
  if (!t && !sag.length && u.ja && u.side === "ja") t = u.sideJa.length >= 45 ? slut(u.sideJa) : u.sideOrd ? slut(u.sideOrd) : "";
  if (!t && hoved?.ordlyd) t = slut(hoved.ordlyd);
  if (!t && hoved?.udenOrd) t = /[.!?]$/.test(hoved.om) && !/afstemning|stemt/i.test(hoved.om) ? "" : slut(hoved.om.replace(/:\s*$/, ""));
  return t;
}

// Må tallene stå ved siden af etiketten? "Vedtaget" med flest imod (eller omvendt) er tallene fra en anden afstemning
export const passerTal = (etiket, tal) => !!tal && (/^(?:Vedtaget|Udvalget sagde ja|Andet forslag vedtaget|Sendt .+|Flertal for|Taget til efterretning)$/.test(etiket) ? tal.for >= tal.imod
  : /^(?:Stemt ned|Ikke godkendt|Udvalget sagde nej|Flertal imod|Afslag)$/.test(etiket) ? tal.imod >= tal.for : !/delvist/i.test(etiket) && etiket !== "Afvist");
