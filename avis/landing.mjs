// Hjemmesiden som landingsside for appsene (Asger 24/12-2026: "Hjemmesiden skal mere være en landingpage til det som Sagsvagt også kan. Men
// Sagsvagt appen udelukkende er avisen", og 25/12: "hjemmesiden skal passe til disse apps"). Siderne fra appen er HTML med dagens rigtige sager
// og ikke skærmbilleder, så de altid er nye, skarpe og virker i lyst og mørkt. Ingen telefoner rundt om dem.
// Skriver start.html, som er sagsvagt.dk/ (DirectoryIndex i .htaccess), eller prøvesiden landing/index.html (noindex), når den er slået fra i
// avis/samlet.json. Kører til sidst i avis/byg.mjs, så sagerne er dagens. Erhverv og shoppen er kun med, når de er åbne.
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, avisTop, esc, hoved, kortDato, raekker, sagsliste, topsag, udfaldKort } from "./appdele.mjs";
import { plads, UDSNIT } from "./gadekort.mjs";
import { ERHVERV_AABEN } from "./erhverv-kontakt.mjs";
import { LANDING, VIS_SHOP } from "./samlet-valg.mjs";

const ROD = join(import.meta.dirname, "..");
const json = async (f) => JSON.parse(await readFile(join(ROD, f), "utf8"));
const langDato = (iso) => { const t = new Date(`${iso}T12:00:00Z`).toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1).replace(" den ", " "); };
const FANER = [["avis", "Avisen"], ["naer", "Nær dig"], ["foelger", "Følger"], ["profil", "Profil"], ["soeg", "Søg"]];
export const faner = (her, l = FANER) => `<div class="faner" aria-hidden="true">${l.map(([i, t]) => `<span${t === her ? ' class="her"' : ""}>${appIkon(i)}${t}</span>`).join("")}</div>`;
/** Knappen til App Store, eller at den kommer. app: "avis" eller "erhverv" */
export const hent = (apps, app, rod, navn) => `<div class="hent"><img src="${rod}assets/landing/ikon-${app}.png" width="56" height="56" alt=""><span><b>${navn}</b><span>${apps[app] ? "Gratis til iPhone" : "Snart i App Store"}</span></span></div>`;
const prikker = (n) => "<i></i>".repeat(n);
/** Et projekt, som det står i Erhverv-appen */
export const projekt = (p, rod, tag = "a") => `<${tag} class="projekt"${tag === "a" ? ` href="${rod}${p.url}"` : ""}><span class="a-emne">${esc(p.o || "Projekt")}</span><b>${esc(p.t)}</b>${p.b || p.kr || p.m ? `<p>${[p.b, p.kr || p.m].filter(Boolean).map(esc).join(" · ")}</p>` : ""}`
  + `${p.nr ? `<span class="spor">${[1, 2, 3, 4, 5, 6].map((n) => `<i${n <= p.nr ? ' class="ja"' : ""}></i>`).join("")}<span>${p.s}</span></span>` : ""}${p.se ? `<span class="se">${esc(p.se)}</span>` : ""}</${tag}>`;

function kassen(k, side = "ud") {
  const alt = k[side].reduce((a, r) => a + r.mio, 0);
  return `<div class="kasse" style="height:430px">${k.hylder[side].map((h) => { const r = h.map((id) => k[side].find((x) => x.id === id)), s = r.reduce((a, x) => a + x.mio, 0);
    return `<div style="flex:${(s / alt * 100).toFixed(2)} 1 0">${r.map((x) => `<span class="${x.mio / alt < 0.04 ? "lille" : ""}" style="flex:${(x.mio / s * 100).toFixed(2)} 1 0">${esc(x.mio / alt < 0.04 ? x.kort : x.navn)}<b>${(x.mio / 1000).toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mia.</b></span>`).join("")}</div>`; }).join("")}</div>`;
}

const BESKRIVELSE = "Se, hvad politikerne i København beslutter, mens du kan nå at sige noget. Sagsvagt er en gratis, partineutral avis om din by.";
// Logget ind er forsiden avisen, som før (Asger 6/12-2026). Links til tilmeldingen (sagsvagt.dk/?fra=…#tilmeld i mails og opslag) går til vagt.html
const LIVE_HOVED = `<script>(function t(e){if(location.hash==="#tilmeld")location.replace("/vagt.html"+location.search+location.hash);else if(!e)addEventListener("hashchange",t)})();try{if(localStorage.getItem("sv-inde")&&!location.search&&!location.hash)location.replace("/index.html")}catch(e){}</script>
<script>try{if(!/^(localhost|127[.])/.test(location.hostname)&&navigator.doNotTrack!=="1"){var f=new URLSearchParams(location.search).get("fra"),r=document.referrer&&new URL(document.referrer).hostname;fetch("/api/besoeg.php",{method:"POST",keepalive:true,headers:{"Content-Type":"text/plain"},body:JSON.stringify({s:location.pathname,k:(f||(r&&r!==location.hostname?r:"")).slice(0,60)})}).catch(function(){})}}catch(e){}</script><script src="assets/konto.js" defer></script>`;
const deling = `<link rel="canonical" href="https://sagsvagt.dk/"><meta property="og:type" content="website"><meta property="og:title" content="Sagsvagt – avisen om din by"><meta property="og:description" content="${BESKRIVELSE}"><meta property="og:url" content="https://sagsvagt.dk/"><meta property="og:image" content="https://sagsvagt.dk/assets/og-billede.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="da_DK"><meta name="twitter:card" content="summary_large_image">
<link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="manifest" href="site.webmanifest">`;

export async function bygLanding(idag = process.env.IDAG || new Date().toISOString().slice(0, 10)) {
  const [{ sager }, k, apps, { projekter }, kortsager] = await Promise.all(["assets/sager.json", "assets/kommunekassen.json", "avis/apps.json", "assets/erhverv/projekter.json", "assets/kort-sager.json"].map(json)), { byggesager } = await json("assets/naerhed.json");
  const { top, naeste } = avisTop(sager, idag, { foto: true, blandet: true });
  // Den nyeste sag om hverdagen i byen, de var uenige om. Ikke værdisager: forsiden skal ikke ligne et partis
  const uenig = sager.filter((s) => s.tal?.imod >= 8 && s.tal.for >= 8 && s.st === "besluttet" && /trafik|bolig|byggeri|klima|affald/.test((s.et || s.e || [])[0])).sort((a, b) => (b.dato > a.dato ? 1 : b.dato < a.dato ? -1 : (b.v || 0) - (a.v || 0) || b.tal.imod - a.tal.imod))[0];
  // Sagerne omkring Søerne: hver sag én gang, nyeste først
  const u = UDSNIT.naer, midte = [55.6885, 12.556], afstand = (s) => Math.hypot((s.lat - midte[0]) * 111.32, (s.lon - midte[1]) * 62.8), set = new Set();
  const naer = kortsager.filter((s) => /^kk-|sag\/kk-/.test(s.url)).map((s) => ({ ...s, p: plads(u, s.lat, s.lon), km: afstand(s) })).filter((s) => s.p.every((x) => x > 2 && x < 98));
  const prik = naer.filter((s) => { const n = s.p.join(); return !set.has(n) && set.add(n); }), steder = new Set(), byg = byggesager.filter((b) => b.praecis).map((b) => plads(u, b.lat, b.lon)).filter((q) => q.every((x) => x > 2 && x < 98)).slice(0, 60);
  const kort = naer.filter((s) => s.km < 1.6 && s.titel.length < 90).sort((a, b) => (b.dato > a.dato ? 1 : -1)).filter((s) => ![s.sted, s.hvor].some((x) => steder.has(x)) && steder.add(s.sted) && steder.add(s.hvor)).slice(0, 3);
  const cirkel = plads(u, ...midte), rx = 1 / u.km * 100;
  const naerbillede = `<picture><source srcset="../assets/landing/naer-moerk.webp" media="(prefers-color-scheme:dark)"><img src="../assets/landing/naer-lys.webp" width="${u.W}" height="${u.H}" alt=""></picture>`;
  const kortlag = `<div class="lag"><i class="ring" style="left:${cirkel[0]}%;top:${cirkel[1]}%;width:${(rx * 2).toFixed(1)}%"></i>${prik.map((s) => `<i class="p" style="left:${s.p[0]}%;top:${s.p[1]}%"></i>`).join("")}${byg.map((q) => `<i class="p b" style="left:${q[0]}%;top:${q[1]}%"></i>`).join("")}<span class="her" style="left:${cirkel[0]}%;top:${cirkel[1]}%">${appIkon("hjem")}</span></div>`;
  // Til debatten: emnesiderne med spørgsmål og svar (avis/soegesider.mjs)
  const debat = [["Parkering", "parkering"], ["Metro M4", "metro-m4"], ["Almene boliger", "almene-boliger"], ["Affaldssortering", "affaldssortering"], ["Budget 2027", "budget-2027"], ["Fælledby", "faelledby"]].filter(([, s]) => existsSync(join(ROD, "emne", `${s}.html`)));
  const erhverv = ["134 boliger på Østerbro", "Nye boliger og en skole på Levantkaj", "Langebro skal renoveres"].map((t) => projekter.find((p) => p.t.startsWith(t))).filter(Boolean);
  // Organisationen til Google og AI er den samme som på vagt.html, som avis/fakta.mjs holder rigtig
  const ld = LANDING ? (await readFile(join(ROD, "vagt.html"), "utf8")).match(/<script type="application\/ld\+json">.*?<\/script>/s)[0] : "";
  const side = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${LANDING ? LIVE_HOVED : '<meta name="robots" content="noindex">'}
<title>Sagsvagt – avisen om din by</title><meta name="description" content="${BESKRIVELSE}">${LANDING ? deling + ld : ""}
<meta name="theme-color" content="#F4F0E9" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#0E0F14" media="(prefers-color-scheme:dark)">
<link rel="icon" href="../assets/landing/maerke.svg"><link rel="stylesheet" href="../assets/app.css"><link rel="stylesheet" href="../assets/lancering.css"><link rel="stylesheet" href="../assets/gadesoeg.css"><script src="../assets/gadesoeg.js" defer></script>
<style>
.foerst{overflow:hidden}.foerst h1{font:700 clamp(40px,13.4vw,128px)/1 var(--a-serif);letter-spacing:-.026em;margin-left:-.02em;padding-top:26px}.foerst h1 span{display:block;white-space:nowrap}
.knapper{display:flex;gap:8px;margin:32px 0 28px}.trio{display:flex;gap:14px;margin-top:40px;padding:4px var(--kant) 60px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:var(--kant);scrollbar-width:none}.trio::-webkit-scrollbar{display:none}
.trio .skaerm{flex:none;width:min(350px,86vw);height:720px;scroll-snap-align:start}.trio .ind::after{content:"";position:absolute;inset:auto 0 0;height:120px;background:linear-gradient(transparent,var(--bund) 80%);z-index:1}.trio .penge .dato{margin-bottom:16px!important}.trio .penge .kasse{height:500px!important}
.kortlag,.kortlag picture img{position:absolute;inset:0}.kortlag picture img{width:auto;max-width:none!important;height:100%;translate:-32.5% 0}.kortlag .lag{position:absolute;top:0;left:0;height:100%;aspect-ratio:16/10;translate:-32.5% 0}
.popkort{position:absolute;inset:auto 16px 92px;z-index:2;display:flex;flex-direction:column;gap:5px;padding:16px 18px 18px;background:var(--bund);border-radius:22px 22px 22px 5px;box-shadow:0 14px 34px #0e0f1426}
.ring{position:absolute;aspect-ratio:1;translate:-50% -50%;border:1.5px solid var(--blaek);border-radius:50%;background:color-mix(in srgb,var(--blaek) 7%,transparent)}
.debat{width:100%;margin-top:-6px!important}.debat li+li{border-top:1px solid var(--streg)}.debat a{display:flex;align-items:baseline;justify-content:space-between;padding:13px 0;font:600 clamp(22px,2.2vw,27px)/1.25 var(--a-serif)}.debat .a-ikon{width:18px;height:18px;align-self:center;color:var(--daempet);stroke-width:2.4}@media(hover:hover){.debat a:hover{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em}}
@media (prefers-reduced-motion:no-preference){.trio .skaerm{animation:op .9s cubic-bezier(.2,.8,.2,1) both}.trio .penge{animation-delay:.09s}.trio .sted{animation-delay:.18s}@keyframes op{from{opacity:0;transform:translateY(70px)}}}
.del{padding-top:104px}.del>.a-titel{margin-bottom:32px}.a-side .a-titel{font-size:clamp(38px,5vw,60px);line-height:1.04;letter-spacing:-.022em}
.gadefelt{max-width:560px;margin-bottom:28px}.gadefelt>div{display:flex;gap:8px}.a-side .gs-liste{padding:8px}.gadefelt input{flex:1;min-width:0;min-height:56px;padding:0 24px;border:0;border-radius:99px;background:var(--flade);color:var(--blaek);font:400 18px/1.2 var(--a-sans)}.gadefelt input::placeholder{color:var(--daempet);opacity:1}.a-side .gadefelt .a-knap{min-height:56px}
.naerkort{position:relative;aspect-ratio:16/10;border-radius:34px 34px 34px 6px;overflow:hidden;background:var(--flade)}.naerkort>picture img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lag .her{position:absolute;translate:-50% -50%;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--bund);box-shadow:0 0 0 2px var(--blaek),0 6px 16px #0003}.lag .her svg{width:20px;height:20px}
.lag .p{position:absolute;translate:-50% -50%;width:13px;height:13px;border-radius:50%;background:var(--blaek);box-shadow:0 0 0 2.5px var(--bund)}
.naerkort .lag{position:absolute;inset:0}.lag .b{width:11px;height:11px;border-radius:2px;rotate:45deg;background:var(--daempet)}@media(max-width:759px){.naerkort{aspect-ratio:4/5}.naerkort .lag,.naerkort>picture img{inset:0 auto 0 50%;width:200%;translate:-41% 0;position:absolute;height:auto;aspect-ratio:16/10}.naerkort>picture img,.naerkort .lag{height:100%;width:auto;max-width:none!important}}.naerliste{display:grid;gap:10px;margin-top:10px!important}.naerliste a{display:flex;flex-direction:column;gap:6px;height:100%;padding:18px 20px 20px;background:var(--flade);border-radius:22px 22px 22px 5px}
.par{display:grid;gap:16px}.kort{display:flex;flex-direction:column;align-items:flex-start;padding:30px 24px 26px;background:var(--flade);border-radius:32px 32px 32px 6px;min-width:0}
.kort h2{font:700 clamp(32px,3.6vw,44px)/1.06 var(--a-serif);letter-spacing:-.02em;margin:0 0 26px}.kort .a-knap{margin-top:auto}.kort .bund{margin-top:auto;padding-top:28px}.kort .bund .a-raekke{display:block;font-size:20px;margin-bottom:5px}
.erhverv{margin-top:112px;overflow:hidden}.erhverv .a-w{display:grid;gap:44px;padding-block:72px}.erhverv .hent b{color:#F4F0E9}.erhverv .hent span span{color:#C9C3BA}.erhverv .gader img{left:50%;top:50%;translate:-50% -50%;min-width:100%;min-height:100%;width:auto;height:auto;object-fit:cover}
.erhverv .gader::after{content:"";position:absolute;inset:0;background:linear-gradient(#0B0C1299,#0B0C1233 50%,#0B0C1299)}.erhverv .lyskort{padding:8px 22px}
.valg{width:100%;margin:0 0 18px}.valg p:first-child{font:600 20px/1.3 var(--a-serif)}.valg div{display:flex;gap:8px;margin-top:14px}.a-side .valg .a-pille{flex:1;justify-content:center;min-height:52px;background:var(--bund);font-size:17px}.a-side .valg .a-pille[aria-pressed=true]{background:var(--blaek);color:var(--bund)}
.svar{min-height:3em;margin-top:12px!important;font-size:15px;color:var(--daempet)}
.plakat{width:min(230px,78%);height:auto;margin:4px auto 32px!important;box-shadow:0 14px 34px #0003}.sidst{padding-top:72px}
@media(max-width:479px){.knapper{flex-direction:column}.stemmer .for>i{width:154px}}
@media(min-width:760px){.foerst h1{white-space:nowrap;padding-top:8px;font-size:min(10.6vw,128px)}.linje{display:flex;align-items:center;justify-content:space-between}.linje .knapper{margin:30px 0 0}.linje .hent{margin-top:30px}
.naerliste{grid-template-columns:repeat(3,1fr)}.naerliste a{padding:22px 24px 24px}}
@media(min-width:900px){
.trio{justify-content:center;gap:20px;height:600px;margin-top:44px;padding-bottom:0;overflow:hidden;mask:linear-gradient(#000 86%,transparent)}.trio .skaerm{width:360px}.trio .penge{order:-1;margin-top:36px}.trio .sted{margin-top:36px}.trio .popkort{bottom:236px}.trio .kortlag{inset:-180px 0 auto;height:800px}.trio .penge .kasse{height:396px!important}
.del{padding-top:152px}.del>.a-titel{margin-bottom:44px}.par{grid-template-columns:1fr 1fr;gap:20px}.kort{padding:44px 40px 40px}.naerkort{aspect-ratio:1120/560}
.erhverv{margin-top:160px}.erhverv .a-w{grid-template-columns:1fr 440px;gap:80px;align-items:center;padding-block:120px}.erhverv .lyskort{padding:12px 28px}
#shop{display:grid;grid-template-columns:1fr 200px;grid-template-rows:auto 1fr auto;column-gap:24px;justify-items:start}#shop .plakat{grid-area:1/2/4/3;width:200px;margin:0!important;align-self:center}#shop .a-knap{align-self:end;grid-row:3}.sidst{padding-top:120px}}
</style><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
</head><body class="a-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${hoved("../", "./", [...(ERHVERV_AABEN ? [["Erhverv", "../erhverv.html"]] : []), ["Skoler", "../skoler.html"], ...(VIS_SHOP ? [["Shop", "#shop"]] : []), ["Log ind", "../min/"]])}
<main id="indhold">
<section class="foerst"><div class="a-w"><h1 id="rubrik">Hvad beslutter de <span>i København?</span></h1>
<script>(function(){var h=document.getElementById("rubrik"),f=function(){if(innerWidth<760){h.style.fontSize="";return}h.style.fontSize="100px";h.style.fontSize=Math.floor(10000*h.parentNode.firstElementChild.clientWidth/h.scrollWidth*.985)/100+"px";var w=h.getBoundingClientRect().width,r=document.createRange();r.selectNodeContents(h);h.style.fontSize=Math.floor(100*parseFloat(h.style.fontSize)*w/r.getBoundingClientRect().width)/100+"px"};f();addEventListener("resize",f)})()</script>
<div class="linje"><div class="knapper">${apps.avis ? `<a class="a-knap" href="${esc(apps.avis)}">Hent appen</a><a class="a-knap stille" href="../index.html">Læs på nettet</a>` : `<a class="a-knap" href="../index.html">Læs avisen</a><a class="a-knap stille" href="../vagt.html?fra=landing-mail#tilmeld">Få mandagsmailen</a>`}</div>${hent(apps, "avis", "../", "Sagsvagt")}</div></div>
<div class="trio" tabindex="0" role="group" aria-label="Tre sider fra appen"><div class="skaerm for-an"><div class="ind"><h2>København</h2><p class="dato">${langDato(idag)}</p><div class="piller" aria-hidden="true"><span class="a-pille" aria-current="true">Til dig</span><span class="a-pille">Alt</span><span class="a-pille">Trafik og cykler</span><span class="a-pille">Boliger</span></div>${topsag(top, "../")}${sagsliste(naeste, "../")}</div>${faner("Avisen")}</div>
<div class="skaerm moerk penge"><div class="ind"><h2>Kommunekassen</h2><p class="dato">${esc(k.tal)} kr. i ${k.aar}</p>${kassen(k)}</div>${faner("Avisen")}</div>
<div class="skaerm sted" aria-hidden="true"><div class="kortlag">${naerbillede}${kortlag}</div>${kort[0] ? `<div class="popkort"><span class="a-emne">${esc(kort[0].sted)}</span><span class="a-raekke">${esc(kort[0].titel)}</span><span class="a-meta">${kortDato(kort[0].dato)}</span></div>` : ""}${faner("Nær dig")}</div></div></section>

<section class="a-w del"><h2 class="a-titel">Se, hvad der sker<br>på din gade</h2>
<form class="gadefelt" data-gadesoeg data-rod="../" data-kbh="../index.html" role="search" novalidate><div><label class="a-skjult" for="gade-q">Din gade</label><input id="gade-q" type="text" placeholder="Skriv din gade" autocomplete="off" enterkeyhint="search" autocapitalize="words"><button class="a-knap" type="submit">Find</button></div></form>
<div class="naerkort ind-paa" aria-hidden="true">${naerbillede}${kortlag}</div>
<ul class="naerliste">${kort.map((s) => `<li><a href="../${esc(s.url)}"><span class="a-emne">${esc(s.sted)}</span><span class="a-raekke">${esc(s.titel)}</span><span class="a-meta">${kortDato(s.dato)}</span></a></li>`).join("")}</ul></section>

<section class="a-w del"><div class="par">
<article class="kort ind-paa"><h2>Hvem stemte for, og hvem stemte imod?</h2><div class="stemmer" role="img" aria-label="${uenig.tal.for} for, ${uenig.tal.imod} imod"><div class="for"><b>${uenig.tal.for}<small>for</small></b><i>${prikker(uenig.tal.for)}</i></div><div class="imod"><b>${uenig.tal.imod}<small>imod</small></b><i>${prikker(uenig.tal.imod)}</i></div></div>
<a class="bund" href="../${uenig.url}"><span class="a-raekke">${esc(uenig.t)}</span><span class="a-meta">${udfaldKort(uenig)} ${kortDato(uenig.dato)}</span></a></article>
<article class="kort ind-paa"><h2>Klar til debatten?</h2><ul class="debat">${debat.map(([navn, s]) => `<li><a href="../emne/${s}.html">${navn}${appIkon("videre")}</a></li>`).join("")}</ul></article></div></section>

${ERHVERV_AABEN ? `<section class="nat erhverv" id="erhverv"><div class="gader"><img src="../assets/erhverv/gader-nat.webp" width="${UDSNIT.erhverv.W}" height="${UDSNIT.erhverv.H}" loading="lazy" alt=""></div><div class="a-w"><div><h2 class="a-titel">Projekterne, før de kommer i udbud</h2><div class="knapper"><a class="a-knap" href="../erhverv.html">Til virksomheder</a></div>${hent(apps, "erhverv", "../", "Sagsvagt Erhverv")}</div>
<div class="lyskort ind-paa">${erhverv.map((p) => projekt(p, "../")).join("")}</div></div></section>` : ""}

<section class="a-w del"><div class="par">
<article class="kort" id="skole"><h2>Hold byrådsmøde i klassen</h2>
<div class="valg"><p id="sp">Skal metroen forlænges?</p><div role="group" aria-labelledby="sp"><button class="a-pille" type="button" aria-pressed="false" data-s="Godt. Find nu det bedste argument imod.">Ja</button><button class="a-pille" type="button" aria-pressed="false" data-s="Godt. Find nu det bedste argument for.">Nej</button></div><p class="svar" role="status"></p></div>
<a class="a-knap stille" href="../skoler.html">Til skoler</a></article>
${VIS_SHOP ? `<article class="kort" id="shop"><h2>Din by på væggen</h2><img class="plakat" src="../assets/shop/kommuneplakat-koebenhavn-lys.webp" width="800" height="1120" loading="lazy" alt="Plakat, hvor politikernes navne danner København"><a class="a-knap stille" href="../shop/">Se plakaten</a></article>` : ""}
</div></section>
<section class="a-w sidst">${raekker([["Kommunekassen", "../kommunekassen.html"], ["Bjarvik: pengene bag byen", "../bjarvik.html"], ["Sager på din egen hjemmeside", "../boks.html"], ["Priser", "../priser.html"], ["Om Sagsvagt", "../om.html"]])}</section></main>
<footer class="a-w a-fod"><img class="maerke" src="../assets/landing/maerke.svg" width="36" height="44" alt=""><p>Sagsvagt bygger på kommunens egne dagsordener og referater. Resuméer og overskrifter er skrevet med hjælp fra AI. <a href="../privatliv.html" style="text-decoration:underline">Privatliv</a><br>CVR 46841514. Kort © OpenStreetMap/ODbL</p></footer>
<script>(function(){var k=document.querySelectorAll(".valg button");k.forEach(function(x){x.addEventListener("click",function(){k.forEach(function(y){y.setAttribute("aria-pressed",y===x)});document.querySelector(".svar").textContent=x.dataset.s})})})()</script></body></html>
`;
  if (LANDING) { // i roden: samme side med stier uden ../
    await rm(join(ROD, "landing"), { recursive: true, force: true }); await writeFile(join(ROD, "start.html"), side.replaceAll('"../', '"').replaceAll(", ../", ", "));
  } else { await rm(join(ROD, "start.html"), { force: true }); await mkdir(join(ROD, "landing"), { recursive: true }); await writeFile(join(ROD, "landing/index.html"), side); }
  return side.length;
}
if (process.argv[1] === import.meta.filename) console.log("landing/index.html", await bygLanding());
