// Avisens udgaver: fire om dagen, tre på stille dage (Asger 31/12-2026: "Jeg vil gerne skifte nyhederne 3-4 gange dagligt").
// Robotten starter ofte flere timer for sent og kan ikke ramme et klokkeslæt. Den lægger derfor udgaverne tre dage frem i assets/udgaver.json,
// og siden og appen vælger selv efter klokken (udgaveNu i assets/avisen.js). Udgaver, der er begyndt, ligger fast; resten lægges om, hver gang
// robotten kører, så en stor ny beslutning tager den næste udgave. En sag er kun ny én gang. Beslutningens rigtige dato står altid på sagen.
//   fra: dansk tid, "2027-01-01T08:00" · top: ny tophistorie med eget billede · ny: en ny mindre sag · tredje: noget med en frist eller dato,
//   ellers den forrige mindre sag · forrige: den tophistorie, der rykker ned
// Asger bytter under Forsiden i Redaktionen (min/admin.html). Byttene ligger på serveren, og robotten henter dem til avis/byttet.json
// (avis/hent-byttet.mjs): { "2027-01-01T08:00": { "top": "<sagens id>", "ny": "<sagens id>" } }. De samme felter kan stå i avis/redaktion.json under "udgaver"
import { point } from "./aktualitet.mjs";
import { dageFra, medByt, plus, stilleDag, TIDER } from "../assets/avisen.js";

export const FREM = 3;
/** Sager, der hører til på siden, men ikke er en nyhed for læseren: penge, der flyttes mellem konti, hvem der skriver under, og en sag, der kun er sendt videre */
const TYND = /\b(?:fly(?:t|tning|tninger)\w*|ændring\w*|fordeling\w*)\b[^.]*\b(?:penge|budget\w*|byggepenge|pengefordelingen)|\b(?:penge|budget\w*)\b[^.]*\bflyt|anlægsoversigt|budget(?:tet)? for 20|lånedokument|skrive under|lejerrepræsentant|huslejenævn|^udvalget drøftede|høringssvar|^\p{L}+udvalget sender sag|opfølgning på penge|penge for 20\d\d|udvalget godkendte flere/iu;
/** Rigtige nyheder, men tunge: de må vente, til der er plads */
const TUNG = /\b(?:IT-system|opkvalificere|låner|lån på|garanterer|redegørelse\w*|status (?:for|på)|opgørelse|anbefal\w+|sendes videre|Ankestyrelsen|taget til efterretning|aftale om natdækning)\b/iu;
/** En overskrift, der begynder med, hvem der besluttede, siger senere, hvad der sker */
const HVEM = /^(?:Borgerrepræsentationen|Københavns byråd (?!sagde)|Københavns Kommune |Kommunen |Udvalget |\p{L}+udvalget |\p{L}+-, .*udvalget )/u;
const ORD = /[^\p{L}\p{N}]+/u, SMAA = new Set("kommune kommunen kommunens københavn københavns borgerrepræsentationen udvalget byråd penge sendes godkendte forslag nye nyt skal under efter eller deres flere videre høring".split(" "));
const stammer = (t) => new Set(String(t).toLowerCase().split(ORD).filter((o) => o.length > 4 && !SMAA.has(o)).map((o) => o.slice(0, 7)));
/** Samme historie to gange, fx Boligpatruljen i to udvalg */
export function ligner(a, b) { const x = stammer(a), y = stammer(b), n = [...x].filter((o) => y.has(o)).length; return n >= 2 && n / Math.min(x.size, y.size) >= 0.5; }

/** Så meget er sagen værd på forsiden på dagen */
export function vaerdi(s, dag) {
  return point({ v: s.v, dato: s.d, e: s.E, st: s.s, tal: s.h && { imod: s.h[1] }, t: s.t }, dag) + ((s.T || []).length ? 0.5 : 0) - (TUNG.test(s.t) ? 1.5 : 0) - (HVEM.test(s.t) ? 0.25 : 0);
}
export const kanBruges = (s, dag) => { const n = dageFra(dag, s.d); return s.s !== "kommer" && n >= 0 && n <= 28 && (s.v || 0) >= 2 && !TYND.test(s.t); };
const navn = (t) => (t < 10 ? "Morgen" : t < 15 ? "Middags" : t < 18 ? "Eftermiddags" : "Aften");
export const tider = (dag, faa = false) => (faa || stilleDag(dag) ? TIDER.stille : TIDER.alle).map((t) => ({ fra: `${dag}T${String(t).padStart(2, "0")}:00`, navn: `${navn(t)}udgaven` }));

/** sager: som i assets/avis.json. hoeringer: assets/naerhed.json. nu: dansk tid. foer: de udgaver, der ligger. Giver udgaverne, ældste først.
    kendte: sager, der allerede har stået øverst, første gang udgaverne lægges */
export function laegUdgaver({ sager, hoeringer = [], nu, foer = [], rettet = {}, frem = FREM, kendte = [] }) {
  const idag = nu.slice(0, 10), paa = new Map(sager.map((s) => [s.i, s])), ud = medByt(foer.filter((u) => u.fra <= nu && dageFra(idag, u.fra.slice(0, 10)) <= 28).sort((a, b) => (a.fra < b.fra ? -1 : 1)), rettet, (i) => paa.has(i)); // et bytte er lavet, før udgaven begyndte, og gælder også bagefter
  const brugt = new Map(); for (const u of ud) for (const i of [u.top, u.ny]) if (i) brugt.set(i, paa.get(i)?.t || "");
  for (const i of ud.length ? [] : kendte) brugt.set(i, paa.get(i)?.t || "");
  const reserveret = new Set(Object.entries(rettet).filter(([fra]) => fra > nu).flatMap(([, r]) => [r.top, r.ny]).filter(Boolean));
  // Den samme sag i flere udvalg har samme n: kun den nyeste behandling
  const nyeste = new Map(); for (const s of sager) { const g = nyeste.get(s.n); if (s.s !== "kommer" && (!g || s.d > g.d)) nyeste.set(s.n, s); }
  const mulige = [...nyeste.values()];
  const efter = (dag, f) => mulige.filter((s) => !brugt.has(s.i) && !reserveret.has(s.i) && kanBruges(s, dag) && f(s) && ![...brugt.values()].some((t) => ligner(t, s.t)))
    .map((s) => [s, vaerdi(s, dag)]).sort((a, b) => b[1] - a[1] || (a[0].d !== b[0].d ? (a[0].d > b[0].d ? -1 : 1) : a[0].i < b[0].i ? -1 : 1)).map(([s]) => s), bedste = (dag, f) => efter(dag, f)[0];
  const tag = (s) => { if (s) brugt.set(s.i, s.t); return s; }, emne = (s) => (s?.T || [])[0] || (s?.E || [])[0] || "";
  // Den udgave, der er begyndt, men ikke lagt endnu, kommer med: ellers står siden uden, til den næste begynder
  const dage = Array.from({ length: frem + 2 }, (_, i) => plus(idag, i - 1)), sidst = ud.at(-1)?.fra || "";
  // Er der under en uges sager tilbage, er der tre skift om dagen
  const lager = () => mulige.filter((s) => !brugt.has(s.i) && kanBruges(s, idag)).length;
  const faa = lager() < 7 * 2 * TIDER.alle.length, alle = dage.flatMap((d) => tider(d, faa)), gaeldende = alle.filter((t) => t.fra <= nu).at(-1);
  for (const { fra, navn } of alle.filter((t) => t.fra > sidst && (t.fra > nu || t === gaeldende))) {
    const dag = fra.slice(0, 10), for1 = ud.at(-1), r = rettet[fra] || {}, to = ud.slice(-2).map((u) => emne(paa.get(u.top)));
    const valgt = (id) => (id && paa.has(id) ? tag(paa.get(id)) : null);
    const nyt = bedste(dag, (s) => s.b && !to.includes(emne(s))), stoerst = bedste(dag, (s) => s.b);
    // Et andet emne end de to før, medmindre der er kommet noget klart større
    const top = valgt(r.top) || tag(nyt && vaerdi(stoerst, dag) - vaerdi(nyt, dag) < 1.5 ? nyt : stoerst);
    if (!top) break; // ingen ny sag med billede: den sidste udgave bliver stående
    // De 12 bedste med eget billede gemmes til toppen
    const andet = (s) => emne(s) !== emne(top), gemt = new Set(efter(dag, (s) => s.b).slice(0, 12)), ny = valgt(r.ny) || tag(bedste(dag, (s) => andet(s) && !gemt.has(s)) || bedste(dag, andet));
    ud.push({ fra, navn, top: top.i, ...(ny ? { ny: ny.i } : {}), ...tredje({ sager, hoeringer, fra, ud, for1 }), ...(for1 ? { forrige: for1.top } : {}) });
  }
  return ud;
}
/** Sagerne, der kan byttes ind, de bedste først (Forsiden i Redaktionen) */
export const kandidater = (sager, idag) => sager.filter((s) => kanBruges(s, idag)).map((s) => [s.i, vaerdi(s, idag)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([i]) => i);
/** Noget med en dato: en høring, der slutter i dag eller i morgen, eller en sag, der afgøres i dag (om aftenen: i morgen). Højst én gang hver dag */
function tredje({ sager, hoeringer, fra, ud, for1 }) {
  const dag = fra.slice(0, 10), vist = new Set(ud.filter((u) => u.fra.slice(0, 10) === dag).map((u) => u.tredje || u.hoering));
  const h = hoeringer.filter((h) => h.start <= dag && h.frist && dageFra(h.frist, dag) >= 0 && dageFra(h.frist, dag) <= 1 && !vist.has(h.url)).sort((a, b) => (a.frist < b.frist ? -1 : 1))[0];
  if (h) return { hoering: h.url };
  const naar = +fra.slice(11, 13) >= 18 ? plus(dag, 1) : dag;
  const s = sager.filter((s) => s.s === "kommer" && s.d === naar && (s.E || []).length && (s.v || 0) >= 2 && !TYND.test(s.t) && !vist.has(s.i)).sort((a, b) => vaerdi(b, dag) - vaerdi(a, dag) || (a.i < b.i ? -1 : 1))[0];
  if (s) return { tredje: s.i };
  return for1?.ny ? { tredje: for1.ny } : {};
}
