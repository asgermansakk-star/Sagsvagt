// Kommunekassen (Asger 25/12-2026: "Eventuelt lave en side med den kommunale kommunekasse, hvor pengene bliver distribueret hen, og hvad pengene
// bruges på, hvis nu der er større indkøb. Det kunne man f.eks. se ved kulturindkøb"). Kassen er delt i rum efter, hvor mange penge der går til
// hvert område, og et rum kan åbnes: hvad pengene går til, de store køb og de nyeste sager. Samme tal på hjemmesiden og i appen.
//
// Skriver assets/kommunekassen.json (som appen læser) og kommunekassen.html. Kører til sidst i avis/byg.mjs, og kan køres alene:
// node avis/kommunekassen.mjs. Ingen AI, og intet hentes: regnskabet står i avis/regnskab.json (avis/hent-regnskab.mjs, én gang om året),
// de store køb i avis/kommunekassen.json (læst i hånden), selskabernes skat i avis/skat.json og resten i kommunens egne sager.
import { VIS_SKAT, venter } from "./samlet-valg.mjs";
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, esc, hoved, sagsliste } from "./appdele.mjs";

const ROD = join(import.meta.dirname, ".."), laesNu = (f) => JSON.parse(readFileSync(join(ROD, f), "utf8"));
const REGNSKAB = laesNu("avis/regnskab.json"), SKATTELISTE = laesNu(venter("skat.json", VIS_SKAT));
const nf = (n, d = 0) => n.toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d });
const sum = (l) => l.reduce((a, b) => a + b, 0);
const faldende = (l) => [...l].sort((a, b) => b.mio - a.mio || a.titel.localeCompare(b.titel, "da"));

/** 12285.5 → "12,3 mia.", 61.5 → "61,5 mio.", -602.3 → "−602 mio." */
export function tal(mio) {
  const a = Math.abs(mio), m = mio < 0 ? "−" : "";
  if (Math.round(a) >= 1000) return `${m}${nf(a / 1000, 1)} mia.`;
  const r = a < 100 ? Math.round(a * 10) / 10 : Math.round(a);
  return `${m}${nf(r, r % 1 ? 1 : 0)} mio.`;
}
/** Beløbet, som det står i kassen: alle rum i samme enhed, så de kan sammenlignes. Inde i rummet står det nøjagtige */
const iKassen = (mio) => `${nf(mio / 1000, 1)} mia.`;
/** 300000 → "300.000 kr.", 1500000 → "1,5 mio. kr." */
export const kr = (n) => (n >= 1e6 ? `${tal(n / 1e6)} kr.` : `${nf(n)} kr.`);
const samlet = (t) => t.replace(/ (?=mio|mia|kr)/g, "\u00a0"); // hårdt mellemrum, så "543" og "mio. kr." ikke deles
const FORAN = { pris: "", skoen: "ca. ", loft: "op til " };
export const beloeb = (x) => `${FORAN[x.art || "pris"]}${tal(x.mio)}`;
const firmaer = (l) => (l.length > 3 ? `${l.slice(0, 2).join(", ")} og ${l.length - 2} andre` : l.length > 1 ? `${l.slice(0, -1).join(", ")} og ${l.at(-1)}` : l[0]);
const periode = (x) => (!x.til ? `Fra ${x.fra}` : x.til === x.fra ? `${x.fra}` : `${x.fra}–${x.til}`);

// ---------- Kommunens egne beslutninger ----------
const afsnit = (s, navn) => (s?.afsnit || []).find((a) => a.titel.startsWith(navn))?.tekst || "";
const heltal = (t) => Number(t.replace(/\./g, ""));

/** Linjerne "• Fluid Festival med 300.000 kr. i 2027" i en beslutning: [{ titel, kr, fra, til }]. Kun dem, der blev ja til (efter "imødekommes"/"bevilliget") */
export function bevillinger(sag, navne = {}) {
  const t = afsnit(sag, "Beslut"), start = t.search(/følgende (?:ansøgninger imødekommes|ansøgere fik bevilliget)/i);
  if (start < 0) return [];
  return t.slice(start).split("\n").flatMap((l) => {
    const m = l.match(/^\s*•?\s*(.+?) med ([\d.]+ kr\..*)$/); if (!m) return [];
    const dele = [...m[2].matchAll(/([\d.]+) kr\.?(?:\s*i)?\s*(20\d\d)/gi)].map((x) => [heltal(x[1]), Number(x[2])]);
    if (!dele.length) return [];
    const aar = dele.map((x) => x[1]), titel = m[1].trim().replace(/\s+/g, " ");
    return [{ titel: navne[titel] || titel, kr: sum(dele.map((x) => x[0])), fra: Math.min(...aar), til: Math.max(...aar) }];
  });
}

// En ansøgning hedder "F12 - Navn", "BU2. Navn" eller "Ansøgning fra …". Resten er dagsorden, regler, høringer og sager, der tages op igen
const ANSOEGNING = /^(?:.*referat \d{4}-\d\d-\d\d )?(?:[A-ZÆØÅ]{1,2}\d{1,2}\b|Ansøgning (?!om\b))/;
/** Hvad et kunstudvalg gav til én ansøgning: kroner, 0 ved afslag, null når sagen ikke er en ansøgning, er udsat eller ikke kan læses.
 *  Beslutningen vinder over indstillingen, og "i alt" vinder over prisen pr. forestilling */
export function stoette(sag) {
  if (!ANSOEGNING.test(sag.titel)) return null;
  const penge = (t) => { const m = t.match(/i alt\s+([\d.]{4,})\s*kr/i) || t.match(/([\d.]{4,})\s*kr/i); return m ? heltal(m[1]) : null; };
  const nej = (t) => /\bafslag\b|\bafslår\b|ikke (?:kan )?imødekomme/i.test(t);
  const b = afsnit(sag, "Beslut"), i = afsnit(sag, "Indstil");
  const laes = (t) => (/^\s*afslag\b/i.test(t) ? 0 : penge(t) ?? (nej(t) ? 0 : null));
  return laes(b) ?? (/indstilling/i.test(b) && /fulgte|godkend|tiltråd|følger/i.test(b) ? laes(i) : null);
}
const MD = ["jan.", "feb.", "marts", "april", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
const garanti = (s) => /underskudsgaranti/i.test(afsnit(s, "Beslut")) || (/fulgte/i.test(afsnit(s, "Beslut")) && /underskudsgaranti/i.test(afsnit(s, "Indstil")));
/** Et kunstudvalg i alt: { mio, fik, soegte, tid: "Juni–nov. 2026", garanti }. garanti: pengene er næsten altid en garanti, der kun udbetales ved underskud */
export function udvalgIAlt(kk, udvalg) {
  const l = kk.filter((s) => s.udvalg === udvalg).map((s) => ({ dato: s.dato, kr: stoette(s), g: garanti(s) })).filter((x) => x.kr !== null).sort((a, b) => a.dato.localeCompare(b.dato));
  if (!l.length) return null;
  const m = (d) => MD[+d.slice(5, 7) - 1], fra = l[0].dato, til = l.at(-1).dato, ens = fra.slice(0, 4) === til.slice(0, 4);
  const tid = fra.slice(0, 7) === til.slice(0, 7) ? `${m(fra)} ${fra.slice(0, 4)}` : `${m(fra)}${ens ? "" : ` ${fra.slice(0, 4)}`}–${m(til)} ${til.slice(0, 4)}`;
  return { mio: sum(l.map((x) => x.kr)) / 1e6, fik: l.filter((x) => x.kr > 0).length, soegte: l.length, tid: tid[0].toUpperCase() + tid.slice(1), garanti: l.filter((x) => x.kr > 0 && x.g).length > 0.9 * l.filter((x) => x.kr > 0).length };
}

// ---------- Kassen ----------
// Korte navne til de små rum, til filteret og til de rum på telefonen, hvor det lange navn ikke kan være
const KORT = { boern: "Børn", job: "Job", social: "Socialt", adm: "Administration", kultur: "Kultur", gader: "Veje", gaeld: "Afdrag", by: "Boliger", renter: "Renter", virksomheder: "Virksomheder", staten: "Stat og kommuner" };
// De nyeste sager i et rum: udvalget, der har pengene, og kun sager, der nævner et beløb
const SAGER = {
  boern: [/^Børne- og Ung/], job: [/^Beskæftigelses-/], social: [/^Socialudv/], adm: [/^Økonomiudv/, null, /rådhus|it-|ansatte|personale|digital|erhverv|turis/i], kultur: [/^Kultur-, Fritids/], gader: [/^Klima-, Miljø/],
  aeldre: [/^Sundheds- og Oms/, null, /ældre|pleje|senior|demens|hjemme/i], sundhed: [/^Sundheds- og Oms/, /ældre|pleje|senior|demens|hjemme/i], by: [/^(?:Økonomiudv|Borgerrep|Klima-, Miljø)/, null, /bolig|almene|byfornyelse|grund\b|lokalplan/i],
};
/** Rummene på hylder, så arealet er pengene: to og to, et rum på over halvdelen for sig selv, og de små samlet nederst */
export function hylder(l, ialt) {
  const store = l.filter((c) => c.mio / ialt >= 0.04), smaa = l.filter((c) => c.mio / ialt < 0.04), ud = [];
  if (store[0]?.mio / ialt > 0.5) ud.push([store.shift()]);
  for (let i = 0; i < store.length; i += 2) ud.push(store.slice(i, i + 2));
  if (smaa.length > 1) ud.push(smaa); else if (smaa.length) ud.at(-1).push(smaa[0]);
  return ud.map((h) => h.map((c) => c.id));
}

/** Alt, siden og appen viser. R: regnskab.json, K: avis/kommunekassen.json, SKAT: skat.json, kk: kommunens sager, sager: assets/sager.json */
export function saml({ R, K, SKAT, kk, sager, selskaber = [], idag }) {
  const paaSiden = new Map(sager.map((s) => [s.id, s.url])), raa = new Map(kk.map((s) => [s.id, s]));
  const side = (u) => u.split("/").pop().replace(/\.html$/, "");
  const adresse = (id) => { const u = paaSiden.get(id); return u ? { url: u, sag: side(u) } : { url: raa.get(id)?.kilde }; };
  const af100 = (mio) => `${Math.round((mio / R.ialt) * 100)} kr. af hver 100 kr.`;
  const dele = (l) => l.map((d) => ({ navn: d.navn, mio: d.mio, tal: tal(d.mio) }));

  const koeb = faldende(K.koeb.map((x) => ({ id: x.id, rum: x.rum, titel: x.titel, tal: beloeb(x), mio: x.mio, linje: [firmaer(x.hvem), periode(x), x.med && `Med ${x.med}`].filter(Boolean), url: `https://ted.europa.eu/da/notice/-/detail/${x.id}` })));
  const fraRum = (id) => koeb.filter((x) => x.rum === id).map(({ rum, id: nr, ...x }) => x);
  const egen = (x) => ({ titel: x.titel, tal: beloeb(x), mio: x.mio, linje: x.linje, ...adresse(x.sag) });

  // Kultur er gjort helt færdig: kommunens egne beslutninger ved siden af de store køb
  const kult = K.kultur, festivaler = bevillinger(raa.get(kult.festivaler.sag), kult.navne), projekter = bevillinger(raa.get(kult.projekter.sag), kult.navne);
  const bevilling = (l, sag, aar) => [...l].sort((a, b) => b.kr - a.kr || a.titel.localeCompare(b.titel, "da")).map((x) => ({ titel: x.titel, tal: kr(x.kr), mio: x.kr / 1e6, linje: x.fra === x.til ? (String(x.fra) === aar ? [] : [`${x.fra}`]) : [`${x.fra}–${x.til}`], ...adresse(sag) }));
  const pulje = (x) => {
    const auto = { festivaler: [festivaler, kult.festivaler], projekter: [projekter, kult.projekter] }[x.auto];
    if (auto) return auto[0].length ? { titel: x.titel, mio: sum(auto[0].map((y) => y.kr)) / 1e6, fik: auto[0].length, soegte: auto[1].soegte, tid: auto[1].aar, ...adresse(auto[1].sag) } : null;
    if (!x.auto) return { ...x, tid: raa.get(x.sag)?.dato.slice(0, 4), ...adresse(x.sag) };
    const t = udvalgIAlt(kk, x.auto); return t && { titel: x.titel, ...t, udvalg: x.auto, url: `udvalg/${x.auto.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/ /g, "-")}.html` };
  };
  const puljer = faldende(kult.puljer.map(pulje).filter(Boolean)).map((x) => ({ titel: x.titel, tal: tal(x.mio), mio: x.mio, linje: [`${x.fik} af ${x.soegte} fik ja`, x.tid, x.garanti && "Garanti mod underskud"].filter(Boolean), url: x.url, ...(x.sag && { sag: side(x.url) }), ...(x.udvalg && { udvalg: x.udvalg }) }));
  const kultur = [
    { id: "koeb", navn: "Store køb og byggeri", aaben: true, raekker: faldende([...fraRum("kultur"), ...kult.byggeri.map(egen)]) },
    { id: "begivenheder", navn: "Begivenheder", raekker: kult.begivenheder.map(egen) },
    { id: "huse", navn: "Huse og scener, om året", raekker: kult.huse.map(egen) },
    { id: "puljer", navn: "Puljer, man kan søge", raekker: puljer },
    { id: "festivaler", navn: `Festivaler i ${kult.festivaler.aar}`, raekker: bevilling(festivaler, kult.festivaler.sag, kult.festivaler.aar) },
    { id: "projekter", navn: "Projekter, der fik penge", raekker: bevilling(projekter, kult.projekter.sag, "") },
    { id: "budget", navn: "Nyt i budget 2027–2030", raekker: kult.budget.map((x) => ({ titel: x.titel, tal: tal(x.mio), mio: x.mio, linje: [], ...adresse(kult.budgetsag) })) },
  ].filter((l) => l.raekker.length);

  const nyeste = [...sager].filter((s) => !s.r).sort((a, b) => b.dato.localeCompare(a.dato) || (b.v || 0) - (a.v || 0));
  const naevnerPenge = (s) => /\b(?:mio|mia)\. kr|\d kr\./.test((raa.get(s.id)?.afsnit || []).map((a) => a.tekst).join("\n"));
  const nyeSager = (id) => { const [udvalg, ikke, kun] = SAGER[id] || []; const l = []; if (!udvalg) return l;
    for (const s of nyeste) { const t = `${s.t} ${s.kt || ""}`; if (l.length < 3 && udvalg.test(s.u) && !ikke?.test(t) && (!kun || kun.test(t)) && !l.some((y) => y.t === s.t) && naevnerPenge(s)) l.push(s); } return l.map((s) => side(s.url)); };

  const rum = (c, mere) => ({ id: c.id, navn: c.navn, kort: KORT[c.id] || c.navn, mio: c.mio, tal: tal(c.mio), af100: af100(c.mio), dele: dele(c.dele), ...mere });
  const ud = R.ud.map((c) => { const k = fraRum(c.id); return rum(c, { lister: c.id === "kultur" ? kultur : k.length ? [{ id: "koeb", navn: "Store køb", aaben: true, raekker: k }] : [], sager: nyeSager(c.id) }); });
  const NOTER = { grundskyld: "Betales af boligejere, boligforeninger og virksomheder. Regnskabet deler dem ikke op." };
  const ind = R.ind.map((c) => rum(c, NOTER[c.id] ? { note: NOTER[c.id] } : {}));
  const navn = Object.fromEntries([...ud.map((c) => [c.id, c.kort]), ["alle", "Hele kommunen"]]);
  const filter = [...ud.filter((c) => koeb.some((x) => x.rum === c.id)).map((c) => c.id), "alle"].sort((a, b) => (b === "kultur") - (a === "kultur")).map((id) => ({ id, navn: navn[id] }));
  // Udligningen af selskabsskat (konto 7.62.80, gruppering 010): den del, København skal give videre
  const videre = -(R.ind.find((c) => c.id === "staten")?.dele.find((d) => d.navn === "Andre kommuners del af selskabsskatten")?.mio || 0);
  const ejerne = Object.entries(SKAT.selskaber).filter(([, x]) => x.ejerne).map(([n]) => n);
  return {
    opdateret: idag, by: "København", aar: R.aar, ialt: R.ialt, tal: tal(R.ialt), ud, ind, hylder: { ud: hylder(R.ud, R.ialt), ind: hylder(R.ind, R.ialt) }, koeb, filter,
    virksomheder: { tal: tal(R.ind.find((c) => c.id === "virksomheder").mio), af100: af100(R.ind.find((c) => c.id === "virksomheder").mio), aar: R.virksomheder.map((x) => ({ aar: x.aar, mio: x.mio, tal: nf(x.mio / 1000, 1) })),
      skatteaar: SKAT.aar, selskaber: Object.entries(SKAT.selskaber).filter(([, x]) => x.mio).map(([n, x]) => ({ navn: n, hvem: x.hvem || "", mio: x.mio, tal: x.mio.map((v) => nf(v, v % 1 ? 1 : 0)), url: selskaber.find((s) => s.navn === n)?.url || "" })).sort((a, b) => b.mio.at(-1) - a.mio.at(-1) || sum(b.mio) - sum(a.mio) || a.navn.localeCompare(b.navn, "da")),
      note: [`Kommunerne får tilsammen ${nf(SKAT.andel, 2)} procent af et selskabs skat. Den deles efter, hvor de ansatte arbejder. Hvor meget der ender i København, er ikke offentligt.`, ...(videre > 0 ? [`I ${R.aar} gik ${tal(videre)} kr. af selskabsskatten videre til andre kommuner.`] : []), NUL, ...(ejerne.length ? [`${firmaer(ejerne)} er partnerselskaber. Der er det ejerne, der betaler skatten.`] : [])].map(samlet) },
    om: [`Kassen er kommunens regnskab for ${R.aar}. Det, borgerne selv betaler, og det, staten giver tilbage, er trukket fra dér, hvor pengene bruges.`,
      "Store køb er et udvalg af kommunens aftaler siden 2024. Beløbet er uden moms og for hele aftalen, også når den løber i flere år. ”Ca.” er kommunens eget skøn, og ”op til” er det højeste, aftalen må koste."],
    kilder: [...K.kilder, ...SKAT.kilder].map(([n, url]) => ({ navn: n, url })),
  };
}

/** Uden det enkelte selskabs skat, til en jurist har set på den (avis/samlet.json: selskabsskat) */
export const udenSkat = (k) => ({ ...k, virksomheder: { ...k.virksomheder, selskaber: [], note: [] }, kilder: k.kilder.filter((x) => !/skattelister/.test(x.url)) });
export const NUL = "0\u00a0kr. er lovligt og kan for eksempel skyldes underskud fra tidligere år.";
/** Selskabets skat som én linje: "Selskabsskat for 2024: 81,2 mio. kr. (hele koncernen)". Tom, når ingen har slået selskabet op i skat.json */
export function skattelinje(navn, SKAT = SKATTELISTE) {
  const x = SKAT.selskaber[navn]; if (!x) return "";
  if (x.ejerne) return "Partnerselskab: ejerne betaler skatten.";
  const n = x.mio.length - 1, foer = x.mio.findLastIndex((v, i) => i < n && v > 0), hvem = (x.hvem || "").replace(/^(Hele|Sammen)/, (o) => o.toLowerCase());
  if (x.mio[n]) return samlet(`Selskabsskat for ${SKAT.aar[n]}: ${tal(x.mio[n])} kr.${hvem ? ` (${hvem})` : ""}`);
  return samlet(`Selskabsskat for ${SKAT.aar[n]}: 0 kr.${foer < 0 ? "" : ` For\u00a0${SKAT.aar[foer]}: ${tal(x.mio[foer])} kr.`}`);
}
/** Selskaberne på forsiden, bjarvik.html og i appen (avis/selskaber.mjs) med deres skat */
export const medSkat = (l) => l.map((x) => ({ ...x, skat: skattelinje(x.navn) || undefined }));

const virk = REGNSKAB.ind.find((c) => c.id === "virksomheder");
/** Det, virksomhederne lægger i kassen: { tal: "3,7 mia. kr.", af100: "7 kr. af hver 100 kr.", aar: 2025 } */
export const VIRKSOMHEDERNE = { tal: samlet(`${tal(virk.mio)} kr.`), af100: samlet(`${Math.round((virk.mio / REGNSKAB.ialt) * 100)} kr. af hver 100 kr.`), aar: REGNSKAB.aar };
/** Kassen i lille størrelse med virksomhedernes del i mærkets farver. En SVG, så den kan stå på alle sidernes stilark */
export function minikasse(b = 84, h = 100) {
  const { ind, ialt } = REGNSKAB, rk = hylder(ind, ialt).map((r) => r.map((id) => ind.find((c) => c.id === id))), f = (n) => +n.toFixed(1); let y = 0, ud = "";
  for (const r of rk) {
    const n = sum(r.map((c) => c.mio)), hoej = (n / ialt) * (h - 2 * (rk.length - 1)); let x = 0;
    for (const c of r) { const bred = (c.mio / n) * (b - 2 * (r.length - 1)); ud += `<rect x="${f(x)}" y="${f(y)}" width="${f(bred)}" height="${f(hoej)}" ${c === virk ? 'fill="url(#kk-farver)"' : 'fill="currentColor" opacity=".16"'}/>`; x += bred + 2; }
    y += hoej + 2;
  }
  return `<svg class="minikasse" viewBox="0 0 ${b} ${h}" width="${b}" height="${h}" aria-hidden="true"><defs><linearGradient id="kk-farver" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#8F2733"/><stop offset=".52" stop-color="#4A2B5E"/><stop offset="1" stop-color="#25347A"/></linearGradient><clipPath id="kk-form"><path d="M20 0H${b - 20}a20 20 0 0 1 20 20V${h - 20}a20 20 0 0 1-20 20H4a4 4 0 0 1-4-4V20A20 20 0 0 1 20 0z"/></clipPath></defs><g clip-path="url(#kk-form)">${ud}</g></svg>`;
}

/** Nye store opslag, som ingen har læst endnu: de kommer ikke på siden, før de er skrevet ind i koeb eller udeladt */
export const nyeKoeb = (udbud, K) => udbud.filter((x) => x.art === "vundet" && x.vaerdi >= 10e6 && x.vinder?.length && x.ordregivere.some((o) => /Københavns Kommune/i.test(o)) && !/dynamisk/i.test(`${x.titel} ${x.d}`)
  && !K.udeladt[x.id] && !K.koeb.some((y) => y.id === x.id));

// ---------- Siden ----------
const SITE = "https://sagsvagt.dk/", BESKRIVELSE = "Hvor Københavns Kommunes penge kommer fra, hvad de går til, og hvad kommunen køber for dem.";
const STIL = `
.kk{display:grid;grid-template-columns:minmax(0,1fr);gap:40px;padding-block:20px 0}.kk h1{margin-left:-.03em}
.kk .kk-ialt{margin-top:10px;font:600 22px/1.25 var(--a-serif)}.kk-valg{display:flex;gap:8px;margin:20px 0 16px}
.kk-kasse{display:flex;flex-direction:column;gap:3px;height:560px;border-radius:26px 26px 26px 5px;overflow:hidden}.kk-kasse[hidden]{display:none}.kk-kasse+.kk-kasse{margin-top:24px}.kk-js .kk-kasse+.kk-kasse{margin-top:0}.kk-js .kk-kasse,.kk-js .kk-detalje{scroll-margin-top:200vh}
.kk-hylde{display:flex;gap:3px;flex:var(--n) 1 0;min-height:0}
.kk-rum{flex:var(--n) 1 0;min-width:0;display:flex;flex-direction:column;justify-content:space-between;padding:10px 14px;background:var(--flade);overflow:hidden}
.kk-rum b{font:600 15px/1.2 var(--a-sans);text-wrap:balance}.kk-rum b span{white-space:nowrap}.kk-rum .a-ikon{width:13px;height:13px;margin-left:3px;vertical-align:-1.5px;stroke-width:2.6;opacity:.55}.kk-rum>span{font:600 22px/1.1 var(--a-serif);font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}
.kk-rum.stor>span{font-size:clamp(24px,7.4vw,30px)}.kk-rum.lille{padding:8px;min-width:min-content}.kk-rum.lille b{font-size:13px}.kk-rum.lille>span{font-size:12px}.kk-rum.lav{flex-direction:row;align-items:center;gap:12px;padding-block:0}
.kk-rum[aria-current]{background:var(--glidende);color:#fff}
.kk-rum:focus-visible{outline-offset:-4px!important;border-radius:0!important}.kk-rum[aria-current]:focus-visible{outline-color:#fff}
@media(hover:hover){.kk-rum:not([aria-current]):hover{background:color-mix(in srgb,var(--flade) 88%,var(--blaek))}}
.kk-tilbage{display:none}
.kk-hoejre h2{font:700 34px/1.1 var(--a-serif);letter-spacing:-.015em;text-wrap:balance;margin-left:-.03em}
.kk-top p{display:flex;flex-wrap:wrap;gap:0 14px;align-items:baseline;margin-top:8px}.kk-top p b{font:600 22px/1.25 var(--a-serif)}
.kk .kk-del{padding-top:16px}
.kk-del li{display:grid;grid-template-columns:1fr auto;gap:7px 18px;align-items:baseline;padding:9px 0;outline:0}.kk-del li[hidden]{display:none}
.kk-del b{font:600 17px/1.3 var(--a-serif);font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}
.kk-del i{grid-column:1/-1;height:4px;width:calc(var(--b)*1%);min-width:4px;border-radius:9px;background:color-mix(in srgb,var(--flade) 80%,var(--blaek))}
.kk-hoejre .a-afsnit{margin-top:28px}.kk-raekker>li{border-top:1px solid var(--streg)}
.kk-post{display:grid;grid-template-columns:1fr auto;gap:5px 18px;align-items:baseline;padding:14px 0}
.kk-post b{font:600 17px/1.3 var(--a-serif);font-variant-numeric:lining-nums tabular-nums;white-space:nowrap;text-align:right}.kk-post .a-meta{grid-column:1/-1}
@media(hover:hover){.kk-post:hover .a-raekke{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em}}
.kk-liste{border-top:1px solid var(--streg)}.kk-liste:first-of-type{margin-top:18px}.kk-liste:last-of-type{border-bottom:1px solid var(--streg)}
.kk-liste summary{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:60px;font:600 22px/1.25 var(--a-serif);cursor:pointer;list-style:none}.kk-liste summary::-webkit-details-marker{display:none}
.kk-liste summary .a-ikon{width:20px;height:20px;color:var(--daempet)}.kk-liste[open] summary .a-ikon{transform:rotate(180deg)}.kk .kk-liste ul{padding-bottom:12px}
.kk-filter{display:flex;gap:8px;margin:14px calc(-1*var(--kant)) 16px;padding-inline:var(--kant);overflow-x:auto;scrollbar-width:none}.kk-filter::-webkit-scrollbar{display:none}
.kk-flere{margin-top:16px}
.kk-aar{display:flex;align-items:flex-end;gap:6px;height:190px;padding-top:8px}.kk-aar li{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;text-align:center;font-size:13px;line-height:1.3;font-variant-numeric:tabular-nums}
.kk-aar .lang{display:none}.kk-aar i{display:block;height:calc(var(--h)*1%);margin:4px 0 6px;border-radius:7px 7px 7px 2px;background:color-mix(in srgb,var(--flade) 80%,var(--blaek))}.kk-aar li:last-child i{background:var(--glidende)}.kk-aar b{font-weight:600}.kk-aar span{color:var(--daempet)}
.kk-tabel{width:100%;border-collapse:collapse;font-variant-numeric:lining-nums tabular-nums}.kk-tabel :is(th,td){padding:12px 0;border-top:1px solid var(--streg);text-align:right;vertical-align:baseline;font-weight:400}
.kk-tabel thead th{border:0;padding:4px 0 10px;font-size:13px;color:var(--daempet)}.kk-tabel thead th+th{width:56px}.kk-tabel :is(th,td)+:is(th,td){padding-left:14px}.kk-tabel tbody th{text-align:left;font:600 17px/1.3 var(--a-serif)}.kk-tabel small{display:block;margin-top:4px;font:400 13px/1.4 var(--a-sans);color:var(--daempet)}
.kk-tabel caption,.kk .kk-enhed{text-align:left;font-size:15px;color:var(--daempet)}
.kk-note{margin-top:18px!important;font-size:15px;line-height:1.5;color:var(--daempet);max-width:62ch}.kk-note+.kk-note{margin-top:8px!important}
.kk-om{padding-top:64px}.kk-om .kilder{display:flex;flex-wrap:wrap;gap:0 22px;margin-top:10px;font-size:15px}.kk-om .kilder a{display:flex;align-items:center;min-height:44px;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.2em}
@media(max-width:899px){
.kk-aaben .kk-venstre{display:none}
.kk-aaben .kk-tilbage{display:inline-flex;align-items:center;gap:4px;min-height:44px;margin:-8px 0 8px -6px;font-weight:600}.kk-tilbage .a-ikon{transform:scaleX(-1)}
.kk-aaben .kk-top{padding:22px 20px 24px;border-radius:26px 26px 26px 5px;background:var(--glidende);color:#fff;view-transition-name:kk-rum}.kk-top p{flex-direction:column;gap:2px}
}
@media(min-width:900px){
.kk{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:72px;align-items:start;padding-top:32px}.kk-venstre{position:sticky;top:24px}.kk-kasse{height:clamp(500px,calc(100vh - 292px),660px)}
.kk-hoejre h2{font-size:40px;margin-top:6px}.kk-rum{padding:16px 18px}.kk-rum.lille{padding:11px 14px}.kk-rum.lille :is(b,b~span){font-size:15px}.kk-rum.stor>span{font-size:30px}.kk-aar .lang{display:inline}.kk-aar .kort{display:none}.kk-filter{flex-wrap:wrap;margin-inline:0;padding:0;overflow:visible}
.kk-hoejre{view-transition-name:kk-hoejre}}
@media(prefers-reduced-motion:no-preference){.kk-rum{transition:background-color .2s}.kk-liste summary .a-ikon{transition:transform .2s}::view-transition-group(kk-rum){animation-duration:.34s;animation-timing-function:cubic-bezier(.2,.8,.2,1)}}`;

// Pilen siger, at rummet kan åbnes. Den hænger på det sidste ord, så den ikke står alene på en linje
const medPil = (t) => esc(t).replace(/\S+$/, (o) => `<span>${o}${appIkon("videre")}</span>`);
const linje = (l) => (l.length ? `<span class="a-meta"><span class="a-dele">${l.map((x) => `<span>${esc(x)}</span>`).join("")}</span></span>` : "");
const post = (x, mere = "") => `<li${mere}><a class="kk-post" href="${esc(x.url)}"><span class="a-raekke">${esc(x.titel)}</span><b>${esc(x.tal)}</b>${linje(x.linje)}</a></li>`;
const delliste = (l) => { const m = Math.max(...l.map((d) => d.mio)); return `<ul class="kk-del">${l.map((d) => `<li><span>${esc(d.navn)}</span><b>${esc(d.tal)}</b>${d.mio > 0 ? `<i style="--b:${((d.mio / m) * 100).toFixed(1)}"></i>` : ""}</li>`).join("")}</ul>`; };

export function kassesiden(k, sager) {
  const alle = [...k.ud, ...k.ind], find = (id) => alle.find((c) => c.id === id), sagen = new Map(sager.map((s) => [s.url.split("/").pop().replace(/\.html$/, ""), s]));
  const kasse = (side, navn) => `<div class="kk-kasse" data-side="${side}" id="${side === "ud" ? "gaar-til" : "kommer-fra"}" role="group" aria-label="${navn}">${k.hylder[side].map((h) => { const ialt = sum(h.map((id) => find(id).mio));
    return `<div class="kk-hylde" style="--n:${ialt.toFixed(1)}">${h.map((id) => { const c = find(id), del = c.mio / k.ialt, lille = del < 0.04, slags = lille ? " lille" : del > 0.12 ? " stor" : ialt / k.ialt < 0.12 && c.mio / ialt > 0.5 ? " lav" : "";
      return `<a class="kk-rum${slags}" href="#${id}" style="--n:${c.mio}" aria-label="${esc(c.navn)}, ${esc(c.tal)} kr."><b>${lille ? esc(c.kort) : medPil(c.navn)}</b><span>${iKassen(c.mio)}</span></a>`; }).join("")}</div>`; }).join("")}</div>`;
  const top = (c) => `<a class="kk-tilbage" href="#${k.ud.includes(c) ? "gaar-til" : "kommer-fra"}">${appIkon("videre")}Kommunekassen</a><div class="kk-top"><h2>${esc(c.navn)}</h2><p><b>${esc(c.tal)} kr.</b><span>${esc(c.af100)}</span></p></div>`;
  const liste = (l) => `<details class="kk-liste"${l.aaben ? " open" : ""}><summary>${esc(l.navn)}${appIkon("ned")}</summary><ul class="kk-raekker">${l.raekker.map((x) => post(x)).join("")}</ul></details>`;
  const detalje = (c, side, mere = "") => `<section class="kk-detalje" id="${c.id}" data-side="${side}" aria-label="${esc(c.navn)}">${top(c)}${delliste(c.dele)}${c.note ? `<p class="kk-note">${esc(c.note)}</p>` : ""}${mere}</section>`;
  const v = k.virksomheder, hoejst = Math.max(...v.aar.map((x) => x.mio));
  const virksomheder = `<h3 class="a-afsnit">Siden ${v.aar[0].aar}</h3><p class="kk-enhed">Mia. kr. i årets priser</p><ol class="kk-aar">${v.aar.map((x) => `<li><b>${x.tal}</b><i style="--h:${((x.mio / hoejst) * 72).toFixed(1)}"></i><span><span class="lang">${x.aar}</span><span class="kort" aria-label="${x.aar}">${String(x.aar).slice(2)}</span></span></li>`).join("")}</ol>
<h3 class="a-afsnit"><a href="bjarvik.html">Selskaber i byens sager${appIkon("videre")}</a></h3>${v.selskaber.length ? `<table class="kk-tabel"><caption>Selskabsskat til stat og kommuner, mio. kr.</caption><thead><tr><th scope="col"><span class="a-skjult">Selskab</span></th>${v.skatteaar.map((a) => `<th scope="col">${a}</th>`).join("")}</tr></thead>
<tbody>${v.selskaber.map((x) => `<tr><th scope="row">${esc(x.navn)}${x.hvem ? `<small>${esc(x.hvem)}</small>` : ""}</th>${x.tal.map((t) => `<td>${t}</td>`).join("")}</tr>`).join("")}</tbody></table>${v.note.map((t) => `<p class="kk-note">${esc(t)}</p>`).join("")}` : ""}`;
  const knap = (id, t) => `<button class="a-pille" type="button" data-rum="${id}" aria-pressed="${id ? "false" : "true"}">${esc(t)}</button>`;
  return `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kommunekassen – Sagsvagt</title><meta name="description" content="${esc(BESKRIVELSE)}">
<link rel="canonical" href="${SITE}kommunekassen.html"><meta property="og:type" content="website"><meta property="og:title" content="Kommunekassen – Sagsvagt"><meta property="og:description" content="${esc(BESKRIVELSE)}"><meta property="og:url" content="${SITE}kommunekassen.html"><meta property="og:image" content="${SITE}assets/og-billede.jpg"><meta property="og:locale" content="da_DK">
<meta name="theme-color" content="#F4F0E9" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#0E0F14" media="(prefers-color-scheme:dark)">
<link rel="icon" href="assets/landing/maerke.svg"><link rel="stylesheet" href="assets/app.css"><style>${STIL}
</style><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
</head><body class="a-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${hoved("", "./", [["Bjarvik", "bjarvik.html"], ["Log ind", "min/"]])}
<main id="indhold"><div class="a-w kk"><div class="kk-venstre"><h1 class="a-titel">Kommunekassen</h1><p class="kk-ialt">${esc(k.tal)} kr. i ${k.aar}</p>
<nav class="kk-valg" aria-label="Kassen"><a class="a-pille" href="#gaar-til">Går til</a><a class="a-pille" href="#kommer-fra">Kommer fra</a></nav>
${kasse("ud", "Det går pengene til")}
${kasse("ind", "Dér kommer pengene fra")}</div>
<div class="kk-hoejre"><section id="store-koeb" aria-label="Store køb"><h2>Store køb</h2>
<div class="kk-filter" role="group" aria-label="Vis køb til">${knap("", "Alle")}${k.filter.map((f) => knap(f.id, f.navn)).join("")}</div>
<ul class="kk-raekker kk-alle">${k.koeb.map((x) => post(x, ` data-rum="${x.rum}"`)).join("")}</ul></section>
${k.ud.map((c) => detalje(c, "ud", `${c.lister.map(liste).join("")}${c.sager.length ? `<h3 class="a-afsnit">Nye sager</h3>${sagsliste(c.sager.map((id) => sagen.get(id)).filter(Boolean))}` : ""}`)).join("\n")}
${k.ind.map((c) => detalje(c, "ind", c.id === "virksomheder" ? virksomheder : "")).join("\n")}</div></div>
<section class="a-w kk-om"><h2 class="a-afsnit">Om tallene</h2>${k.om.map((t) => `<p class="kk-note">${esc(t)}</p>`).join("")}<p class="kilder">${k.kilder.map((x) => `<a href="${esc(x.url)}">${esc(x.navn)}</a>`).join("")}</p></section></main>
<footer class="a-w a-fod"><img class="maerke" src="assets/landing/maerke.svg" width="36" height="44" alt=""><p>Sagsvagt bygger på kommunens egne tal, dagsordener og referater. <a href="privatliv.html" style="text-decoration:underline">Privatliv</a></p></footer>
<script>${KLIK}</script></body></html>
`;
}

// Uden JavaScript står alle rum under hinanden, og kassen er links ned til dem. Med JavaScript vises ét rum ad gangen: ved siden af kassen på en
// computer, og i stedet for kassen på en telefon. Adressen følger med (#kultur), så tilbage-knappen virker, og et rum kan deles.
const KLIK = `(function(){var d=document,b=d.body,H=9,A=[].slice,q=function(s){return A.call(d.querySelectorAll(s))},kasser=q(".kk-kasse"),rum=q(".kk-rum"),blokke=q(".kk-hoejre>section"),smal=matchMedia("(max-width:899px)"),ro=matchMedia("(prefers-reduced-motion:reduce)"),sted=0,titel=d.title;
function nu(){var s=d.getElementById(location.hash.slice(1));return s&&s.classList.contains("kk-detalje")?s:null}
b.classList.add("kk-js");
function vis(){var s=nu(),ind=s?s.dataset.side==="ind":location.hash==="#kommer-fra",side=ind?"ind":"ud",v=s||d.getElementById(ind?"virksomheder":"store-koeb");
b.classList.toggle("kk-aaben",!!s);kasser.forEach(function(k){k.hidden=k.dataset.side!==side});blokke.forEach(function(x){x.hidden=x!==v});
rum.forEach(function(r){if(r.hash==="#"+v.id)r.setAttribute("aria-current","true");else r.removeAttribute("aria-current")});
q(".kk-valg a").forEach(function(p){if((p.hash==="#kommer-fra")===ind)p.setAttribute("aria-current","true");else p.removeAttribute("aria-current")});
d.title=s?s.getAttribute("aria-label")+" i Kommunekassen – Sagsvagt":titel}
function skift(){var foer=nu.sidst,s=nu(),telefon=smal.matches,her=function(x){return x&&rum.filter(function(r){return r.hash==="#"+x.id})[0]};
if(telefon&&s&&!foer)sted=scrollY;
var goer=function(){vis();if(telefon&&!!s!==!!foer){scrollTo({top:s?0:sted,behavior:"instant"});var f=s?s.querySelector(".kk-tilbage"):her(foer);if(f)f.focus({preventScroll:true})}nu.sidst=s};
if(!d.startViewTransition||ro.matches)return goer();
var f=telefon&&!foer&&her(s),t=telefon&&!s&&her(foer);if(f)f.style.viewTransitionName="kk-rum";
var o=d.startViewTransition(function(){if(f)f.style.viewTransitionName="";goer();if(t)t.style.viewTransitionName="kk-rum"});o.finished.then(function(){if(t)t.style.viewTransitionName=""},function(){})}
d.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".kk-rum,.kk-valg a,.kk-tilbage");if(!a||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();if(a.classList.contains("kk-tilbage")&&nu.trin){nu.trin--;return history.back()}
var til=a.hash;if(til===location.hash){if(!a.classList.contains("kk-rum"))return;til=nu().dataset.side==="ind"?"#kommer-fra":"#gaar-til"}
if(a.classList.contains("kk-rum"))nu.trin=(nu.trin||0)+1;history.pushState(null,"",til==="#gaar-til"?location.pathname+location.search:til);skift()});
addEventListener("popstate",function(){skift()});
var alle=q(".kk-alle li"),knapper=q(".kk-filter button"),valgt="",aabne={},flere=d.createElement("button");flere.type="button";flere.className="a-knap stille kk-flere";d.querySelector(".kk-alle").after(flere);
q(".kk-del").forEach(function(u){var l=A.call(u.children),k=flere.cloneNode();if(l.length<8)return;l.slice(6).forEach(function(x){x.hidden=true});k.textContent="Vis alle "+l.length;k.addEventListener("click",function(){l.forEach(function(x){x.hidden=false});l[6].tabIndex=-1;l[6].focus({preventScroll:true});k.remove()});u.after(k)});
function filtrer(){var n=0,l=alle.filter(function(x){return!valgt||x.dataset.rum===valgt});alle.forEach(function(x){x.hidden=true});l.forEach(function(x){n++;x.hidden=!aabne[valgt]&&n>H});flere.hidden=!!aabne[valgt]||l.length<=H;flere.textContent="Vis alle "+l.length}
flere.addEventListener("click",function(){var foer=alle.filter(function(x){return!x.hidden}).length;aabne[valgt]=1;filtrer();var ny=alle.filter(function(x){return!x.hidden})[foer];if(ny)ny.firstChild.focus({preventScroll:true})});
knapper.forEach(function(k){k.addEventListener("click",function(){valgt=k.dataset.rum;knapper.forEach(function(x){x.setAttribute("aria-pressed",x===k)});filtrer()})});
filtrer();vis();nu.sidst=nu()})()`;

const json = async (f, ellers) => readFile(join(ROD, f), "utf8").then(JSON.parse).catch((e) => { if (ellers === undefined) throw e; return ellers; });
/** Læser filerne, skriver assets/kommunekassen.json og kommunekassen.html, og siger til i loggen, når der er nye store køb at læse */
export async function bygKommunekassen(idag = process.env.IDAG || new Date().toISOString().slice(0, 10)) {
  const [R, K, SKAT, kk, S, sel, udbud] = [await json("avis/regnskab.json"), await json("avis/kommunekassen.json"), await json(venter("skat.json", VIS_SKAT)), await json("data/kk.json"), await json("assets/sager.json"), await json("assets/selskaber.json", {}), await json("data/udbud.json", {})];
  const hele = saml({ R, K, SKAT, kk: Object.values(kk.sager), sager: S.sager, selskaber: sel.selskaber, idag }), k = VIS_SKAT ? hele : udenSkat(hele);
  await writeFile(join(ROD, "assets", "kommunekassen.json"), JSON.stringify(k));
  await writeFile(join(ROD, "kommunekassen.html"), kassesiden(k, S.sager));
  const nye = nyeKoeb(udbud.udbud || [], K);
  console.log(`Kommunekassen: ${k.tal} kr. i ${k.aar}, ${k.koeb.length} store køb${nye.length ? `. ${nye.length} nye store opslag er ikke læst: ${nye.map((x) => `${x.id} (${x.titel.slice(0, 50)})`).join(", ")}` : ""}`);
  return k;
}
if (process.argv[1] === import.meta.filename) await bygKommunekassen();
