// Avisens forside i appens design og med appens indhold: index.html (Asger 27/12-2026: "Avisen skal lige ændres til avisen som i appen").
// Regnestykket og udseendet står i assets/avisen.js, som også kører i browseren. Her læses sagerne, og siden skrives færdig, så den kan læses
// uden JavaScript og af Google. Kører efter avis/samlet.mjs. Slås fra med "appavis": false i avis/samlet.json.
import { TEMA } from "./tema.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, egetBillede, udfaldKort } from "./appdele.mjs";
import { EMNER } from "./beriget.mjs";
import { IKONER } from "./ikoner.mjs";
import { minikasse, VIRKSOMHEDERNE } from "./kommunekassen.mjs";
import { glasMenu } from "./nyforside.mjs";
import { VIS_PRESSE } from "./samlet-valg.mjs";
import { hovedstemmer } from "./udfaldlaes.mjs";
import { hoeringstitel } from "./soegesider.mjs";
import { danskTid, esc, forside, fristTekst, langDag, overskrift, plus, resten, sat, toppen, udgaveNu } from "../assets/avisen.js";
import { kandidater, laegUdgaver } from "./udgaver.mjs";

const ROD = join(import.meta.dirname, ".."), json = async (f) => JSON.parse(await readFile(join(ROD, f), "utf8"));
/** Den samme sag i flere udvalg har samme titel hos kommunen. Korte titler ("Budget 2027") er ikke nødvendigvis den samme sag */
export const samme = (s) => { const t = (s.kt || s.t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""); return t.length < 20 ? s.id : t; };
const UAFGJORT = /^(?:Udsat|Trukket|Sendt )/;
/** En sag fra assets/sager.json, som forsiden skal bruge den */
export function lille(s) {
  const o = udfaldKort(s), h = hovedstemmer(s), b = egetBillede(s.b), B = s.b && !s.b.includes("/generel") ? s.b : "";
  return { i: s.id, w: s.url, t: s.t, u: s.u, d: s.dato, s: s.st === "besluttet" && UAFGJORT.test(o) ? "behandlet" : s.st, o, E: s.e || [], T: s.et || [], v: s.v || 0, ...(b ? { b } : {}), ...(B ? { B } : {}), ...(h ? { h } : {}), n: samme(s), x: (s.d || "").slice(0, 200) };
}
const STIL = `
.av-side{--a-flade:var(--flade);--nat:var(--blaek);--tekst:var(--blaek);--muted:var(--daempet);--graa:var(--daempet);--a-kant:var(--streg);--rund:var(--a-sans);--vin:var(--blaek)}
.av{padding-block:4px 0}.av-hoved{position:relative}.av-hoved h1{margin-left:-.03em}.av-nat{display:none;position:absolute;right:-8px;top:-4px;align-items:center;min-height:44px;padding:0 8px;border:0;background:none}.av-nat .doegn{width:84px;height:35px}@media(max-width:479px){.tm.ude~main .av-nat{display:flex}}.av-hoved p{margin-top:4px;font-size:15px;font-weight:500;color:var(--daempet)}
.av-emner{display:flex;gap:8px;margin:12px calc(var(--kant)*-1) 8px;padding:4px var(--kant);overflow-x:auto;scrollbar-width:none}.av-emner::-webkit-scrollbar{display:none}.a-side .av-emner .a-pille{flex:none;padding:0 16px}
.a-dele .ny{font-weight:700;color:var(--blaek)}.av-top .a-top-sag{border-bottom:1px solid var(--streg)}.av-tom{padding:24px 0}.av-tom p+p{color:var(--daempet)}
#av-dine:not(:empty){padding-bottom:20px}#av-fast,#av-rest{display:flex;flex-direction:column;gap:36px;padding-top:36px}#av-fast[hidden]{display:none}
.av-rul{display:flex;gap:12px;margin:0 calc(var(--kant)*-1)!important;padding:8px var(--kant) 4px!important;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:var(--kant);scrollbar-width:none}.av-rul::-webkit-scrollbar{display:none}
.av-rul>li{flex:none;scroll-snap-align:start}.av-rul a{display:flex;flex-direction:column;justify-content:space-between;gap:14px;width:236px;min-height:148px;height:100%;padding:16px;border-radius:22px 22px 22px 5px;background:var(--flade)}.av-rul small{font-size:13px;font-weight:500}
.av-bj a{width:250px;min-height:168px;padding:18px;justify-content:flex-start;gap:8px}.av-bj b{font:700 20px/1.2 var(--a-serif)}.av-bj p{font-size:15px;line-height:1.4;text-wrap:pretty}.av-bj li:first-child a{background:var(--glidende);color:#fff}
.av-kasse{display:flex;align-items:center;gap:18px;margin-top:12px;padding:18px;border-radius:22px 22px 22px 5px;background:var(--flade)}.av-kasse svg{flex:none;width:64px;height:auto}.av-kasse b{display:block;font:700 20px/1.2 var(--a-serif)}.av-kasse p{margin-top:4px;font-size:15px;line-height:1.4}
.av-moeder>li+li,.av-uenige>li+li{border-top:1px solid var(--streg)}.av-moeder a{display:grid;grid-template-columns:58px minmax(0,1fr);gap:14px;padding:14px 0}.av-moeder a>span:last-child{display:flex;flex-direction:column;gap:4px}.av-dag{font-size:13px;color:var(--daempet)}.av-dag b{display:block;font:600 28px/1.1 var(--a-serif);color:var(--blaek)}
.av-uenige a{display:flex;flex-direction:column;gap:6px;padding:16px 0}.av-stemmer{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:8px;font-size:15px}.av-stemmer b{font-size:17px;font-weight:600}
.av-stemmer i{display:grid;grid-template-columns:repeat(10,6px);gap:3px;margin-top:8px}.av-stemmer i b{width:6px;height:6px;border-radius:50%;background:var(--blaek)}.av-stemmer .nej b{background:none;box-shadow:inset 0 0 0 1.5px var(--blaek)}
.av-slut{display:flex;flex-direction:column;align-items:center;gap:12px;padding-top:20px;font:600 17px/1.3 var(--a-serif);color:var(--daempet)}.a-side .av-slut img{width:36px;height:44px}
@media(hover:hover){:is(.av-rul a,.av-kasse,.av-moeder a,.av-uenige a):hover :is(.a-raekke,b:first-child){text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em}.av-uenige a:hover .av-stemmer b,.av-moeder a:hover .av-dag b{text-decoration:none!important}}
@media(max-width:999px){.a-side .a-fod{padding-bottom:132px}}.a-side .gm-bund .gm-menu{font:600 12px/1.2 var(--a-sans);color:var(--daempet)}.a-side .gm-bund .gm-menu[aria-expanded=true]{color:var(--blaek)}
@media(min-width:900px){.av{padding-top:12px}.av-top{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:56px;align-items:start;padding-top:12px}.av-top .a-top-sag{border:0;padding:0}.av-top .a-forside{font-size:40px;line-height:1.1}.av-top .a-sager>li:first-child>.a-sag{padding-top:0}
#av-fast,#av-rest{gap:56px;padding-top:56px}#av-rest{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px 72px;align-items:start}#av-rest .av-nej{grid-column:2;grid-row:1/span 2}.av-slut{grid-column:1/-1}.av-rul a{width:264px}.av-bj a{width:300px}.av-kasse{max-width:460px}}
@media(prefers-reduced-motion:no-preference){.av-rul a,.av-kasse{transition:transform .16s cubic-bezier(.2,.8,.2,1)}:is(.av-rul a,.av-kasse):active{transform:scale(.98)}}`;
const BESKRIVELSE = "Avisen for København: hvad politikerne har besluttet, hvad der er på vej, og hvilke høringer du kan svare på nu.";

/** Udgaverne ligger færdige i siden som <template>, så den kan skifte efter klokken uden at hente noget. Scriptet kører, før toppen er malet.
    ?udgave=2027-01-01T08:00 viser en kommende udgave på prøveserveren og i Redaktionens "Se forsiden" (rammen hedder sv-proeve) */
const SKIFT = `<script>/* Den udgave, der gælder nu (avis/udgaver.mjs) */
(function(){var d=document,t=d.getElementById("av-top");window.svNu=function(){var q=/(^|\\.)sagsvagt\\.dk$/.test(location.hostname)&&self.name!=="sv-proeve"?null:location.search.match(/[?&]udgave=([\\dT:-]+)/);return q?q[1]:new Date().toLocaleString("sv-SE",{timeZone:"Europe/Copenhagen"}).replace(" ","T").slice(0,16)};
var find=function(){var n=svNu();return [].filter.call(d.querySelectorAll("template[data-fra]"),function(x){return x.dataset.fra<=n}).pop()};
window.svUdg=function(){var x=find();return x?{fra:x.dataset.fra,navn:x.dataset.navn}:null};
window.svRest=function(){var i=[].map.call(t.querySelectorAll("a"),function(a){return a.getAttribute("href")});d.querySelectorAll("#av-rest ul[data-n]").forEach(function(u){var n=+u.dataset.n;[].forEach.call(u.children,function(l){var s=n>0&&i.indexOf(l.firstElementChild.getAttribute("href"))<0;l.hidden=!s;if(s)n--});u.parentNode.hidden=n===+u.dataset.n})};
window.svUdgave=function(){var x=find();if(!x||x.dataset.fra===t.dataset.fra)return;t.dataset.fra=x.dataset.fra;t.innerHTML=x.innerHTML;svRest()};svUdgave()})()</script>`;

export async function bygAvisen(idag = process.env.IDAG || new Date().toISOString().slice(0, 10), { slug = (u) => u } = {}) {
  const [{ sager, moeder }, naer, { selskaber }] = [await json("assets/sager.json"), await json("assets/naerhed.json"), await json("assets/selskaber.json")];
  const med = sager.filter((s) => !s.r).map(lille), nyeste = med.reduce((m, s) => (s.s !== "kommer" && s.d > m ? s.d : m), ""), fra = plus(nyeste && nyeste < idag ? nyeste : idag, -28);
  // Et emne kan have sin nyeste sag længere tilbage, så de 40 nyeste i hvert emne er altid med
  const taeller = {}, lidt = [...med].sort((a, b) => (a.d < b.d ? 1 : -1)).filter((s) => s.d >= fra || s.E.some((e) => (taeller[e] = (taeller[e] || 0) + 1) <= 40));
  const m = moeder.map((x) => ({ dato: x.dato, u: x.u, side: `udvalg/${slug(x.u)}.html` })), emner = Object.fromEntries(Object.entries(EMNER).map(([id, e]) => [id, e.navn])), D = { idag, emner, videre: IKONER.videre };
  // Er dagen sat i et tjek (IDAG), er klokken 12
  const nu = process.env.IDAG ? `${idag}T12:00` : danskTid(), foer = await json("assets/udgaver.json").catch(() => ({ udgaver: [] })), rettet = { ...(await json("avis/redaktion.json")).udgaver, ...(await json("avis/byttet.json").catch(() => ({}))) };
  const hoeringer = naer.hoeringer.map((h) => ({ url: h.url, titel: hoeringstitel(h.titel), start: h.start, frist: h.frist })), udgaver = laegUdgaver({ sager: lidt, hoeringer, nu, foer: foer.udgaver, rettet, kendte: (({ top, naeste }) => [top, ...naeste].filter(Boolean).map((s) => s.i))(forside(lidt, m, null, idag)) }), udgave = udgaveNu(udgaver, nu);
  const f = forside(lidt, m, null, idag, { udgave, hoeringer }), kommende = udgaver.filter((u) => u.fra >= (udgave?.fra || nu));
  const skabeloner = kommende.map((u) => `<template data-fra="${u.fra}" data-navn="${u.navn}" data-u="${esc(JSON.stringify(u))}">${toppen(forside(lidt, m, null, idag, { udgave: u, hoeringer }), { ...D, idag: u.fra.slice(0, 10) })}</template>`).join("\n");
  const hoer = naer.hoeringer.filter((h) => h.start <= idag && (!h.frist || h.frist >= idag)).sort((a, b) => (a.frist || "9").localeCompare(b.frist || "9")).slice(0, 8);
  const fast = [hoer.length ? `<section>${overskrift("Sig din mening", "hoeringer.html", D)}<ul class="av-rul">${hoer.map((h) => `<li><a href="${esc(h.url)}" rel="noopener"><span class="a-raekke">${esc(sat(hoeringstitel(h.titel)))}</span><small>${fristTekst(h.frist, idag)}</small></a></li>`).join("")}</ul></section>` : "",
    selskaber.length ? `<section id="bjarvik">${overskrift("Bjarvik: pengene bag byen", "bjarvik.html", D)}<ul class="av-rul av-bj">${selskaber.slice(0, 5).map((x) => `<li><a href="${esc(x.url)}"><b>${esc(x.navn)}</b><p>${esc(sat(x.tekst))}</p></a></li>`).join("")}</ul><a class="av-kasse" href="kommunekassen.html">${minikasse()}<span><b>Kommunekassen</b><p>Virksomhederne lagde ${VIRKSOMHEDERNE.tal} i kassen i ${VIRKSOMHEDERNE.aar}.</p></span></a></section>`.replace("<span><b>Kommunekassen</b><p>", "<div><b>Kommunekassen</b><p>").replace("</p></span></a></section>", "</p></div></a></section>") : ""].filter(Boolean).join("\n");
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", url: "https://sagsvagt.dk/index.html", name: "Avisen for København", description: BESKRIVELSE, inLanguage: "da", dateModified: idag, publisher: { "@id": "https://sagsvagt.dk/#organisation" }, mainEntity: { "@type": "ItemList", itemListElement: [f.top, ...f.naeste, ...f.besluttet].filter(Boolean).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: `https://sagsvagt.dk/${s.w}`, name: s.t })) } };
  const besoeg = (await readFile(join(ROD, "start.html"), "utf8")).match(/<script>try\{if\(!\/\^\(localhost.*?<\/script>/s)?.[0].replace("try{if(", 'try{if(self.name!=="sv-proeve"&&') || ""; // et kig fra Redaktionen er ikke et besøg
  const side = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<script>(function t(e){if(location.hash==="#tilmeld")location.replace("/vagt.html"+location.search+location.hash);else if(!e)addEventListener("hashchange",t)})();</script>
<title>Avisen for København – Sagsvagt</title><meta name="description" content="${BESKRIVELSE}">
<link rel="canonical" href="https://sagsvagt.dk/index.html"><meta property="og:type" content="website"><meta property="og:title" content="Avisen for København – Sagsvagt"><meta property="og:description" content="${BESKRIVELSE}"><meta property="og:url" content="https://sagsvagt.dk/index.html"><meta property="og:image" content="https://sagsvagt.dk/assets/og-billede.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="da_DK"><meta name="twitter:card" content="summary_large_image">
${TEMA}
<link rel="icon" href="favicon.ico" sizes="48x48"><link rel="icon" href="favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="manifest" href="site.webmanifest"><link rel="alternate" type="application/rss+xml" title="Sagsvagt: København" href="https://sagsvagt.dk/feed/alle.xml">
<link rel="stylesheet" href="assets/app.css"><style>${STIL}
</style><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
<script src="assets/konto.js" defer></script><script src="assets/avisen.js" type="module"></script>${besoeg}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head><body class="a-side av-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${glasMenu({ rod: "", aktiv: "forside", esc })}
<main id="indhold" class="a-w av"><div class="av-hoved"><h1 class="a-titel" id="av-h1">København</h1><p id="av-linje">${langDag(idag, idag)}${udgave?.fra.startsWith(idag) ? ` · ${udgave.navn}` : ""}</p><button class="av-nat" type="button" data-nat aria-label="Nattilstand" aria-pressed="false"><span class="doegn"></span></button></div>
<nav class="av-emner" id="av-emner" aria-label="Vælg emne"><a class="a-pille" href="index.html" data-e="alt" aria-current="true">Alt</a>${Object.entries(emner).filter(([id]) => taeller[id]).map(([id, n]) => `<a class="a-pille" href="emne/${id}.html" data-e="${id}">${esc(n)}</a>`).join("")}</nav>
<div id="av-dine"></div><div id="av-top"${udgave ? ` data-fra="${udgave.fra}"` : ""}>${toppen(f, D)}</div>
${kommende.length ? skabeloner + SKIFT : ""}
<div id="av-fast">${fast}</div>
<div id="av-rest">${resten(f, D)}</div>${kommende.length ? "<script>svRest()</script>" : ""}</main>
<footer class="a-w a-fod"><nav aria-label="Om Sagsvagt"><a href="oversigt.html">Alle sider</a>${VIS_PRESSE ? `<a href="presse.html">Presse</a>` : ""}<a href="priser.html">Priser</a><a href="om.html">Om Sagsvagt</a><a href="kommune/">Kommuner</a><a href="privatliv.html">Privatliv</a></nav><p>Sagsvagt bygger på kommunens egne dagsordener og referater. Overskrifterne er skrevet med hjælp fra AI. Læs altid den originale sag.<br>Sagsvagt · CVR 46841514 · Ørestads Boulevard 59C, 2. 226, 2300 København S</p></footer></body></html>
`;
  await writeFile(join(ROD, "index.html"), side);
  await writeFile(join(ROD, "assets", "avis.json"), JSON.stringify({ idag, nyest: nyeste || idag, emner, videre: IKONER.videre, moeder: m, udgaver: kommende, hoeringer: hoeringer.filter((h) => kommende.some((u) => u.hoering === h.url)), sager: lidt }));
  await writeFile(join(ROD, "assets", "udgaver.json"), `{"lavet":"${nu}","udgaver":[\n${udgaver.map((u) => JSON.stringify(u)).join(",\n")}\n]}\n`);
  await writeFile(join(ROD, "api", "_udgavevalg.json"), JSON.stringify(kandidater(lidt, idag)));
  // Til "Nyt i dine sager": en gemt sag kan være ældre end avisen, så her er alle, men kun id, dato og hvilken sag det er
  await writeFile(join(ROD, "assets", "avis-sager.json"), JSON.stringify(med.map(({ i, d, n }) => ({ i, d, n }))));
  console.log(`Avisen som i appen: ${f.top?.t}. ${lidt.length} sager i assets/avis.json (${Math.round(JSON.stringify(lidt).length / 1024)} KB), ${f.uenige.length} uenige, ${f.besluttet.length} besluttede, ${f.paaVej.length} møder på vej`);
  return f;
}
if (process.argv[1] === import.meta.filename) await bygAvisen();
