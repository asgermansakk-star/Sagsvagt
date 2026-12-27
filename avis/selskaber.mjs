// Selskaberne bag byens sager ("Bjarvik: pengene bag byen", Asger 24/12-2026). Finder selv nye selskaber i sagernes tekst, hver
// gang siden bygges, og skriver assets/selskaber.json, som både hjemmesiden og appen læser. Ingen AI: teksten er kommunens egen
// sætning om selskabet, og kan der ikke findes en hel og læselig sætning, kommer selskabet ikke med. Ingen kurser eller vurderinger.
import { minikasse, NUL, VIRKSOMHEDERNE } from "./kommunekassen.mjs";

const BOGSTAV = "A-Za-zÆØÅæøåÉéÖöÄäÜü0-9";
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Hele ord. Et 's eller s efter navnet er stadig selskabet; en bindestreg ("Hafnia-hallen") er noget andet
const navnRe = (ord, ikke = []) => new RegExp(`(?<![${BOGSTAV}-])(?:${ord.map(esc).join("|")})(?:'?s)?(?![${BOGSTAV}-])(?!\\.[a-zæøå])${ikke.length ? `(?!\\s+(?:${ikke.map(esc).join("|")}))` : ""}`);
// "Fælledby P/S", "NG Nordic Denmark A/S": navnet er ordene med stort lige før. ApS er udeladt, for de hedder ofte det samme som ejeren
const AS_RE = new RegExp(`((?:[A-ZÆØÅ][${BOGSTAV}&.-]*\\s(?:&\\s|og\\s(?=[A-ZÆØÅ]))?){1,4})(?:A/S|P/S)(?![${BOGSTAV}])`, "g");
// Ord med stort, der står foran navnet uden at høre til det
const FORAN = /^(?:Bygherre|Bygherren|Grundejeren|Grundejer|Ejeren|Ejer|Udvikler|Entreprenøren|Selskabet|Firmaet|Virksomheden|Låntager|Långiver|Lejer|Udlejer|Fra|Til|Med|Hos|Af|At|Og|Det|Den|Når|Hvis|Både|Således|Derfor)\s+/;

// Referaterne kommer fra PDF: en linje, der er knækket midt i en sætning, samles igen. Korte linjer uden punktum er overskrifter og bliver stående
const samlet = (t) => { const ud = []; for (const l of String(t || "").split("\n").map((x) => x.trim())) { const f = ud.at(-1); if (f && l && !/[.!?:]$/.test(f) && !/^[•\-–]|^\d+\./.test(l) && (/^[a-zæøå(]/.test(l) || /(?:[,&(]|\b(?:og|eller|af|i|til|med|på|for|fra|ved|om|at|som|den|det|en|et))$/.test(f))) ud[ud.length - 1] = `${f} ${l}`; else ud.push(l); } return ud.join("\n"); };
export const saetningerI = (t) => samlet(t).split(/\n+/).flatMap((l) => l.trim().split(/(?<=[.!?])(?<!\b(?:ca|bl\.a|f\.eks|fx|inkl|ekskl|nr|kr|mio|mia|pct|jf|evt|mv|m\.v|m\.m|osv|dvs|hhv|pr|stk|F\.C|A\.P)\.)(?<!\b\d{1,2}\.)(?<!\b[A-ZÆØÅ]\.)\s+(?=[A-ZÆØÅ"»])/)).map((s) => s.replace(/\s+/g, " ").trim());
// En sætning, der kan stå alene: hel, ikke for lang, og ikke en liste, en tabel, en deltagerliste eller en henvisning
const UDSAGN = /(?<![A-Za-zÆØÅæøå])(?:er|har|vil|skal|kan|var|blev|bliver|ønsker|søger|ejer|bygger|opfører|udvikler|køber|sælger|får|giver|står|driver|foreslår|indgår|leverer|vandt|planlægger|udfører|betaler|lejer|forpligter|oplyser)(?![A-Za-zÆØÅæøå])/;
export const kanStaaAlene = (s) => s.length >= 45 && s.length <= 260 && /^[A-ZÆØÅ"»]/.test(s) && /[.!]$/.test(s) && !/[•|;:]|\bforperson\b|\bbilag\b|\bafbud\b|\bdeltog\b|\bstedfortræder|\bjf\.|https?:|\bkap\.|§/i.test(s)
  && UDSAGN.test(s) && !/^(?:Det|Den|Dette|Denne|Disse|De|Herudover|Desuden|Derudover|Derfor|Dermed|Dog|Han|Hun|Ligeledes|Heraf)\b/.test(s) && (s.match(/\d/g) || []).length <= 14;

// Sager, der ikke er kommunens egen beskrivelse: borgeres breve kan rumme påstande om et firma, og rejser, mad og legater er ikke byens sager
const UDEN = /henvendelse|meddelelse|høringssvar|studietur|studierejse|forplejning|opfostrings|legat|ansøgninger|borgernes spørgetid|spørgetid|orientering fra|kvartalsrapport til lokal/i;
/** Et tal og dets enhed ("62.500 m²", "3 mio. kr.") og A/S og P/S må ikke knække over to linjer, hverken her eller i appen. Bruges, når listen skrives */
export const hold = (t) => t.replace(/(?<=\d) (?=(?:m²|k?m|kr|mio|mia|pct|procent)(?![A-Za-zÆØÅæøå²]))|(?<=\bmi[oa]\.) (?=kr\b)/g, "\u00a0").replace(/(?<=\b[AP]\/)(?=S\b)/g, "\u2060");
// COMPASS GROUP DANMARK → Compass Group Danmark; korte navne (NCC, DSV) står, som de er
const paent = (n) => n.split(" ").map((o) => (/^[A-ZÆØÅ]{5,}$/.test(o) || (n === n.toUpperCase() && n.includes(" ") && o.length > 3) ? o[0] + o.slice(1).toLowerCase() : o)).join(" ");

/** Alle selskaber, der står i sagen: [{ navn, re }] */
const iSagen = (tekst, K, off) => {
  const ud = new Map();
  for (const k of K) if (k.re.test(tekst)) ud.set(k.navn, k.re);
  for (const m of tekst.matchAll(AS_RE)) {
    let n = m[1].trim(); while (FORAN.test(n)) n = n.replace(FORAN, "");
    if (n.length < 3 || off.test(n) || K.some((k) => k.re.test(`${n} A/S`) || k.re.test(`${n} P/S`)) || !/[a-zæøå]{2}|^[A-ZÆØÅ]{3,}/.test(n)) continue;
    ud.set(n, navnRe([n]));
  }
  return ud;
};

/** Selskaberne i sagerne, nyeste først: [{ navn, tekst, sag, dato, titel, url }]. Ét selskab står der én gang, med sin nyeste sag,
 *  og en sag giver ét selskab: det, sætningen handler om. Lokaludvalgenes sager bruges kun, når selskabet ikke er i andre. */
export function findSelskaber(sager, D, { siden = "", hoejst = 24 } = {}) {
  const K = D.kendte.map((k) => ({ navn: k.navn, re: navnRe(k.find || [k.navn], k.ikke) }));
  const off = new RegExp(`(?<![${BOGSTAV}])(?:${D.offentlige.map(esc).join("|")})(?![${BOGSTAV}])`, "i"), fund = [];
  for (const s of sager) {
    if (s.dato < siden || s.rutine || UDEN.test(`${s.titel} ${s.kommunensTitel || ""}`)) continue;
    const hele = (s.afsnit || []).map((a) => a.tekst).join("\n"), her = [];
    const noegle = s.url ? s.url.split("/").pop().replace(/\.html$/, "") : s.id; // sagens adresse; den bruger appen også
    for (const [navn, re] of iSagen(hele, K, off)) {
      const egen = D.tekster[`${navn}|${noegle}`];
      const tekst = egen || saetningerI(hele).filter((x) => re.test(x) && kanStaaAlene(x)).sort((a, b) => a.search(re) - b.search(re) || a.length - b.length)[0];
      if (tekst) her.push({ navn: paent(navn), tekst: tekst.replace(/(?<=\d )m2\b/g, "m²"), sag: noegle, dato: s.dato, titel: s.titel, url: s.url, plads: egen ? -1 : tekst.search(re), lokal: /lokaludvalg/i.test(s.udvalg || s.id) });
    }
    her.sort((a, b) => a.plads - b.plads);
    if (her.length) fund.push(her[0]);
  }
  fund.sort((a, b) => a.lokal - b.lokal || b.dato.localeCompare(a.dato) || a.sag.localeCompare(b.sag, "da", { numeric: true }));
  const set = new Map();
  for (const { plads, lokal, ...x } of fund) if (!set.has(x.navn)) set.set(x.navn, x);
  return [...set.values()].sort((a, b) => b.dato.localeCompare(a.dato) || a.navn.localeCompare(b.navn, "da")).slice(0, hoejst);
}

const MD = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
/** bjarvik.html: det, virksomhederne lægger i kommunekassen, og så alle selskaberne: hvad der står om dem, og hvad de betaler i skat */
export const selskabsside = (l, esc) => `<div class="wrap"><div class="bj"><h1>Bjarvik: pengene bag byen</h1>
<a class="bj-kasse" href="kommunekassen.html#virksomheder">${minikasse()}<div><b>${VIRKSOMHEDERNE.tal}</b><p>fra virksomhederne til kommunekassen i ${VIRKSOMHEDERNE.aar}</p></div></a>
<ul>${l.map((x) => `<li><a href="${esc(x.url)}"><h2>${esc(x.navn)}</h2><p>${esc(x.tekst)}</p>${x.skat ? `<p class="bj-skat">${esc(x.skat)}</p>` : ""}<small>Fra sagen ${+x.dato.slice(8)}. ${MD[+x.dato.slice(5, 7) - 1]}</small></a></li>`).join("")}</ul>
<p class="bj-note">${l.some((x) => x.skat) ? `Det her står i kommunens egne sager og i Skattestyrelsens åbne skattelister. Skatten går til staten og kommunerne. ${NUL}` : "Det her står i kommunens egne sager."} Det er ikke råd om at købe eller sælge aktier.</p></div></div>`;
