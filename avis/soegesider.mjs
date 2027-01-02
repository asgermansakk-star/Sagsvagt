// Emnesiderne i appens design (Asger 26/12-2026: "Fra nu af skal alt laves efter app designet"). Forbilledet er appens EmnesideSkaerm.swift:
// det farvede kort øverst, svarene, "Det kan du nå" og "Det er sket". To slags:
// 1. Sider til det, folk søger på (soegesider.json): én side til hver søgning, med svar skrevet i hånden ud fra sagerne. Hvert svar har sin
//    kilde. Et svar med "til" forsvinder efter den dag, og et svar uden sin sag kommer ikke med. Listen over sager opdaterer sig selv.
// 2. De tolv faste emner (EMNER) og oversigten emne/index.html, på samme måde, men kun med sagerne.
import { TEMA } from "./tema.mjs";
import { VIS_PRESSE } from "./samlet-valg.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, esc, overskrift, raekker, sagsliste } from "./appdele.mjs";
import { EMNER } from "./beriget.mjs";
import { glasMenu } from "./nyforside.mjs";

const ROD = join(import.meta.dirname, ".."), SITE = "https://sagsvagt.dk/", VIST = 8;
const MD = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
export const langDag = (iso) => `${+iso.slice(8)}. ${MD[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const noegle = (s) => s.url.split("/").pop().replace(/\.html$/, "");
// Nyeste møde først, og inden for samme dag den vigtigste sag
const nyeste = (a, b) => b.dato.localeCompare(a.dato) || (b.v || 0) - (a.v || 0);

/** "17. december" og "8,5 mio. kr." må ikke deles over to linjer (som Typografi.swift i appen) */
export const holdt = (t) => t.replace(/(?<=\d\.) (?=(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec))|(?<=\d) (?=(?:mio|mia|kr|m²|procent))|(?<=mi[oa]\.) (?=kr)|(?<=(?:kl|ca)\.) (?=\d)/g, "\u00a0");
/** Svarene, der gælder i dag og har deres kilde: en sag hos os eller en offentlig side */
export function gyldige(svar, sager, idag) {
  const paa = new Map(sager.map((s) => [noegle(s), s]));
  return svar.filter((x) => !x.til || x.til >= idag).map((x) => ({ ...x, sag: x.sag ? paa.get(x.sag) || null : null })).filter((x) => x.sag || x.link);
}
/** Sagerne om emnet: ordet står i overskriften eller i kommunens egen titel. Aldrig rutinesager */
export function sagerOm(e, sager) {
  const med = new RegExp(e.find, "i"), ikke = e.ikke ? new RegExp(e.ikke, "i") : null;
  return sager.filter((s) => { const t = `${s.t} ${s.kt || ""}`; return !s.r && (!e.udvalg || s.u === e.udvalg) && med.test(t) && !ikke?.test(t); }).sort(nyeste);
}
/** Koden, som søgemaskiner og AI læser: siden, vejen dertil, spørgsmålene med svar og de nyeste sager. Den siger det samme som siden selv */
export function maskinlaest(e, svar, l, opdateret) {
  const url = `${SITE}emne/${e.slug}.html`, punkter = (x) => x.map((p, i) => ({ "@type": "ListItem", position: i + 1, ...p }));
  return { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": url, url, name: e.titel, description: e.beskrivelse, inLanguage: "da", dateModified: opdateret, spatialCoverage: { "@type": "City", name: "København" }, publisher: { "@type": "Organization", name: "Sagsvagt", url: SITE } },
    { "@type": "BreadcrumbList", itemListElement: punkter([["Sagsvagt", SITE], ["Emner", `${SITE}emne/`], [e.h1, url]].map(([name, item]) => ({ name, item }))) },
    ...(svar.length ? [{ "@type": "FAQPage", mainEntity: svar.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) }] : []),
    { "@type": "ItemList", itemListElement: punkter(l.slice(0, 10).map((s) => ({ url: SITE + s.url, name: s.t }))) },
  ] };
}

const STIL = `
.em{padding-block:12px 0}.em-kort{display:flex;flex-direction:column;align-items:flex-start;padding:22px;border-radius:26px 26px 26px 5px;background:var(--glidende);color:#fff}
.em-kort .em-mail{display:inline-flex;align-items:center;min-height:44px;margin-top:16px;padding:0 18px;border-radius:99px;background:#F4EFE8;color:#0E0F14;font-size:15px;font-weight:600}.em-kort .em-op{display:inline-flex;align-items:center;gap:4px;min-height:44px;margin:-10px 0 6px -4px;font-size:15px;font-weight:600}.em-kort .em-op .a-ikon{width:16px;height:16px;stroke-width:2.4;transform:scaleX(-1)}
.em-kort h1{margin-left:-.03em}.em-kort h1.langt{font-size:clamp(20px,6.6vw,48px)}.em-kort p{margin-top:12px;font-size:15px;font-weight:600}.em-kort :focus-visible{outline-color:#fff}
.em-to{display:grid;grid-template-columns:minmax(0,1fr);gap:34px;padding-top:34px}.em-to section+section{margin-top:34px}
.em-svar section+section{margin-top:30px}.em-svar h2{font:600 22px/1.25 var(--a-serif);letter-spacing:-.005em;margin-bottom:8px}.em-svar p{max-width:60ch;text-wrap:pretty}
.em-kilde{font-size:13px;color:var(--daempet)}.em-kilde a{display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-decoration-color:var(--streg);text-underline-offset:.25em}
.em-hoer>li{border-top:1px solid var(--streg)}.em-hoer a{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0}.em-hoer a>span{display:flex;flex-direction:column;gap:5px}.em-hoer .a-ikon{width:18px;height:18px;color:var(--daempet)}
.a-sager+.em-hoer{margin-top:0}.em-flere summary{list-style:none;margin-top:10px}.em-flere summary::-webkit-details-marker{display:none}.em-flere[open] summary{display:none}.em-flere[open] .a-sager{border-top:1px solid var(--streg)}
/* På emnets egen side siger emnet over hver sag ikke noget nyt */
.em-ens .a-sag .a-emne{display:none}.em-andre{padding-top:56px}.em-piller{display:flex;flex-wrap:wrap;gap:8px;padding-top:8px}.em-raekker{padding-top:20px}.em-gruppe{padding-top:34px}.em-gruppe .em-flere .em-piller{padding-top:8px}
/* før siden tegnes, så den ikke hopper, når knappen tages væk (inde herunder) */.inde .em-mail{display:none!important}
@media(hover:hover){.em-hoer a:hover .a-raekke,.em-kort .em-op:hover{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em}}
@media(min-width:900px){.em{padding-top:20px}.em-kort{padding:32px 36px 36px}.em-to.to{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:72px;padding-top:48px}.em-to.to>div+div{margin-top:-8px}.em-to:not(.to){max-width:720px}.em-raekker .a-raekker{columns:2;column-gap:72px}.em-raekker .a-raekker>li{break-inside:avoid;border-top:1px solid var(--streg)}}`;

/** Hovedet og bunden bruges også af oversigt.html og presse.html, der ligger i roden (rod: "") */
export const hovedet = ({ titel, beskrivelse, sti, jsonld, rod = "../", stil = "" }) => `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titel)}</title><meta name="description" content="${esc(beskrivelse)}">
<link rel="canonical" href="${SITE}${sti}"><meta property="og:type" content="website"><meta property="og:title" content="${esc(titel)}"><meta property="og:description" content="${esc(beskrivelse)}"><meta property="og:url" content="${SITE}${sti}"><meta property="og:image" content="${SITE}assets/og-billede.jpg"><meta property="og:locale" content="da_DK">
${TEMA}<script>try{localStorage.getItem("sv-inde")&&document.documentElement.classList.add("inde")}catch(e){}</script>
<link rel="icon" href="${rod}favicon.ico" sizes="48x48"><link rel="icon" href="${rod}favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${rod}assets/app.css"><style>${STIL}${stil}
</style><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>
</head><body class="a-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${glasMenu({ rod, aktiv: /^emne\//.test(sti) ? "emne" : "", esc })}
<main id="indhold">`;
// Er man logget ind, fører hovedet til Min avis, og knappen til tilmeldingen er væk. assets/konto.js sender ?fra= videre til tilmeldingen
const inde = (rod) => `<script>try{if(localStorage.getItem("sv-inde")){var k=document.querySelector(".em-mail");if(k)k.remove()}}catch(e){}</script><script src="${rod}assets/konto.js" defer></script>`;
export const bund = (mere = "", rod = "../") => `</main>
<footer class="a-w a-fod"><img class="maerke" src="${rod}assets/landing/ikon.svg" width="40" height="40" alt="">${mere}<nav aria-label="Om Sagsvagt"><a href="${rod}oversigt.html">Alle sider</a>${VIS_PRESSE ? `<a href="${rod}presse.html">Presse</a>` : ""}<a href="${rod}om.html">Om Sagsvagt</a></nav><p>Sagsvagt bygger på kommunens egne dagsordener og referater. Overskrifterne er skrevet med hjælp fra AI. <a href="${rod}privatliv.html" style="text-decoration:underline">Privatliv</a></p></footer>${inde(rod)}</body></html>
`;
const kilde = (x) => `<p class="em-kilde">${x.sag ? `<a href="../${esc(x.sag.url)}">Sagen fra ${langDag(x.sag.dato)}</a>` : `<a href="${esc(x.link)}" rel="noopener">${esc(x.linknavn)}</a>`}</p>`;
const liste = (l) => sagsliste(l.slice(0, VIST), "../") + (l.length > VIST ? `<details class="em-flere"><summary class="a-knap stille">Vis alle ${l.length}</summary>${sagsliste(l.slice(VIST), "../")}</details>` : "");
const antal = (n, h1) => `${n} ${n === 1 ? "sag" : "sager"}${/København/.test(h1) ? "" : " i København"}`;
/** Kommunens forkortelser i høringernes titler skrives ud */
export const hoeringstitel = (t) => t.replace(/^MKV for (.)/, (m, b) => `Miljøvurdering af ${b}`).replace(/\bkp-tillæg\b/gi, "kommuneplantillæg").replace(/ - /g, " – ");

/** Én emneside. alle: de andre sider, der kan søges efter */
export function emneside(e, { svar = [], sager, hoeringer = [], alle = [], opdateret, fod = "" }) {
  const naa = sager.filter((s) => s.st === "kommer").reverse(), sket = sager.filter((s) => s.st !== "kommer");
  const h = hoeringer.length ? `<ul class="em-hoer">${hoeringer.map((x) => `<li><a href="${esc(x.url)}" rel="noopener"><span><span class="a-raekke">${esc(hoeringstitel(x.titel))}</span><span class="a-meta">Svar senest ${langDag(x.frist)}</span></span>${appIkon("videre")}</a></li>`).join("")}</ul>` : "";
  const listerne = `<div>${naa.length || h ? `<section>${overskrift("Det kan du nå")}${naa.length ? liste(naa) : ""}${h}</section>` : ""}${sket.length ? `<section>${overskrift("Det er sket")}${liste(sket)}</section>` : ""}</div>`;
  const andre = alle.filter((a) => a.slug !== e.slug);
  return `${hovedet({ titel: e.titel, beskrivelse: e.beskrivelse, sti: `emne/${e.slug}.html`, jsonld: maskinlaest(e, svar, sager, opdateret) })}<div class="a-w em"><div class="em-kort"><h1 class="a-titel${/\S{19}/.test(e.h1) ? " langt" : ""}">${esc(e.h1)}</h1><p>${antal(sager.length, e.h1)}</p><a class="em-mail" href="../vagt.html?fra=emne-${e.slug}#tilmeld">Få nye sager på mail</a></div>
<div class="em-to${svar.length ? " to" : ""}${e.udvalg ? "" : " em-ens"}">${svar.length ? `<div class="em-svar">${svar.map((x) => `<section><h2>${esc(x.q)}</h2><p>${esc(holdt(x.a))}</p>${kilde(x)}</section>`).join("\n")}</div>` : ""}
${listerne}</div></div>
${andre.length ? `<nav class="a-w em-andre" aria-label="Andre emner">${overskrift("Andre emner")}<div class="em-piller">${andre.map((a) => `<a class="a-pille" href="${a.slug}.html">${esc(a.kort)}</a>`).join("")}</div></nav>` : ""}${bund(fod)}`;
}
/** Oversigten: det, der bliver søgt mest på, som piller, og de faste emner som rækker */
export function emneoversigt(alle, antalPr) {
  const e = { slug: "index", h1: "Emner", titel: "Emner i København: find sager og beslutninger – Sagsvagt", beskrivelse: "Find det, politikerne i København har besluttet og skal tage stilling til, efter emne: affald, parkering, metro, boliger, skoler og budget." };
  const jsonld = { "@context": "https://schema.org", "@type": "CollectionPage", url: `${SITE}emne/`, name: e.titel, description: e.beskrivelse, inLanguage: "da", hasPart: [...alle.map((a) => [a.slug, a.h1]), ...Object.entries(EMNER).map(([id, x]) => [id, x.navn])].map(([s, name]) => ({ "@type": "CollectionPage", url: `${SITE}emne/${s}.html`, name })) };
  return `${hovedet({ ...e, sti: "emne/", jsonld })}<div class="a-w em"><h1 class="a-titel">Emner</h1>
<nav class="em-piller" aria-label="Søges meget" style="padding-top:20px">${alle.map((a) => `<a class="a-pille" href="${a.slug}.html">${esc(a.kort)}</a>`).join("")}</nav>
<nav class="em-raekker" aria-label="Alle emner">${raekker(Object.entries(EMNER).filter(([id]) => antalPr[id]).map(([id, x]) => [x.navn, `${id}.html`]))}</nav></div>${bund()}`;
}

/** En side skal have mindst to gyldige svar og mindst én sag */
const med = (sider, sager, idag) => sider.map((e) => ({ e, svar: gyldige(e.svar, sager, idag), l: sagerOm(e, sager) })).filter((x) => x.svar.length > 1 && x.l.length);
/** Bygger siderne og giver navn og adresse på søgesiderne til sitemappet og oversigt.html */
export async function bygEmnesider(idag = process.env.IDAG || new Date().toISOString().slice(0, 10)) {
  const laes = async (f, ellers) => readFile(join(ROD, f), "utf8").then(JSON.parse).catch((e) => { if (ellers === undefined) throw e; return ellers; });
  const { sager } = await laes("assets/sager.json"), sider = (await laes("avis/soegesider.json")).sider, { hoeringer = [] } = await laes("assets/naerhed.json", {});
  const valgte = med(sider, sager, idag), alle = valgte.map((x) => x.e), skriv = (slug, html) => writeFile(join(ROD, "emne", `${slug}.html`), html);
  const aabne = hoeringer.filter((h) => h.start <= idag && h.frist >= idag).sort((a, b) => a.frist.localeCompare(b.frist));
  const sidst = (l, foerst = "") => [foerst, l.find((s) => s.dato <= idag)?.dato || ""].sort().at(-1) || idag;
  for (const { e, svar, l } of valgte) await skriv(e.slug, emneside(e, { svar, sager: l, alle, opdateret: sidst(l, e.skrevet), hoeringer: e.hoering ? aabne.filter((h) => new RegExp(e.hoering, "i").test(`${h.type} ${h.titel}`)) : [] }));
  const antalPr = {};
  for (const [id, x] of Object.entries(EMNER)) {
    const l = sager.filter((s) => !s.r && (s.e || []).includes(id)).sort(nyeste), n = x.navn.toLowerCase(); antalPr[id] = l.length;
    const lang = `${x.navn} i København: sager og beslutninger – Sagsvagt`;
    await skriv(id, emneside({ slug: id, h1: x.navn, titel: lang.length <= 65 ? lang : `${x.navn} i København – Sagsvagt`, beskrivelse: `Det, politikerne i København har besluttet og skal tage stilling til om ${n}. Hver sag med udfald, stemmer og kommunens egen tekst.` },
      { sager: l, alle, opdateret: sidst(l), fod: `<nav aria-label="Mere om emnet"><a href="../feed/emne-${id}.xml">RSS</a><a href="../boks.html?vis=boks/emne/${id}.html">Sæt på din hjemmeside</a></nav>` }));
  }
  await skriv("index", emneoversigt(alle, antalPr));
  const udeladt = sider.filter((e) => !alle.includes(e)); if (udeladt.length) console.log(`Emnesider uden nok svar eller sager: ${udeladt.map((e) => e.slug).join(", ")}`);
  return alle.map((e) => [e.h1, `emne/${e.slug}.html`]);
}
if (process.argv[1] === import.meta.filename) console.log((await bygEmnesider()).join("\n"));
