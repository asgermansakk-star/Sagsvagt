// Hjemmesiden som landingsside for appsene (Asger 24/12-2026: "Hjemmesiden skal mere være en landingpage til det som Sagsvagt også kan. Men
// Sagsvagt appen udelukkende er avisen"). Fra 27/12 er den sat op som App Store-billederne ("Gerne på samme måde som appen vises i app store"):
// ét sammenhængende billede, hvor metrolinjen løber gennem hele siden, avisen står på en computer og appen på skrå telefoner (avis/telefon.mjs).
// Skriver start.html, som er sagsvagt.dk/ (DirectoryIndex i .htaccess), eller prøvesiden landing/index.html (noindex), når den er slået fra i
// avis/samlet.json. Kører til sidst i avis/byg.mjs, så sagerne er dagens. Erhverv og shoppen er kun med, når de er åbne.
import { TEMA } from "./tema.mjs";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, avisTop, esc, hoved, kortDato, meta, raekker, sagsliste, topsag, udfaldKort } from "./appdele.mjs";
import { plads, UDSNIT } from "./gadekort.mjs";
import { lille } from "./avisen.mjs";
import { gyldige } from "./soegesider.mjs";
import { AI, computer, faner, telefon, TILBAGE, uenighed } from "./telefon.mjs";
import { forside, langDag, toppen } from "../assets/avisen.js";
import { ERHVERV_AABEN } from "./erhverv-kontakt.mjs";
import { LANDING, VIS_SHOP } from "./samlet-valg.mjs";

const ROD = join(import.meta.dirname, "..");
const json = async (f) => JSON.parse(await readFile(join(ROD, f), "utf8"));
const langDato = (iso) => { const t = new Date(`${iso}T12:00:00Z`).toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1).replace(" den ", " "); };
export { faner };
/** Knappen til App Store, eller at den kommer. app: "avis" eller "erhverv" */
export const hent = (apps, app, rod, navn) => `<div class="hent"><img src="${rod}assets/landing/ikon-${app}.png" width="56" height="56" alt=""><span><b>${navn}</b><span>${apps[app] ? "Gratis til iPhone" : "Snart i App Store"}</span></span></div>`;
/** Et projekt, som det står i Erhverv-appen */
export const projekt = (p, rod, tag = "a") => `<${tag} class="projekt"${tag === "a" ? ` href="${rod}${p.url}"` : ""}><span class="a-emne">${esc(p.o || "Projekt")}</span><b>${esc(p.t)}</b>${p.b || p.kr || p.m ? `<p>${[p.b, p.kr || p.m].filter(Boolean).map(esc).join(" · ")}</p>` : ""}`
  + `${p.nr ? `<span class="spor">${[1, 2, 3, 4, 5, 6].map((n) => `<i${n <= p.nr ? ' class="ja"' : ""}></i>`).join("")}<span>${p.s}</span></span>` : ""}${p.se ? `<span class="se">${esc(p.se)}</span>` : ""}</${tag}>`;

function kassen(k, side = "ud", kunFoerste = false) {
  const alt = k[side].reduce((a, r) => a + r.mio, 0);
  return `<div class="kasse">${k.hylder[side].slice(0, kunFoerste ? 1 : 9).map((h) => { const r = h.map((id) => k[side].find((x) => x.id === id)), s = r.reduce((a, x) => a + x.mio, 0);
    return `<div style="flex:${(s / alt * 100).toFixed(2)} 1 0">${r.map((x) => `<span class="${x.mio / alt < 0.04 ? "lille" : ""}" style="flex:${(x.mio / s * 100).toFixed(2)} 1 0">${esc(x.mio / alt < 0.04 ? x.kort : x.navn)}<b>${(x.mio / 1000).toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mia.</b></span>`).join("")}</div>`; }).join("")}</div>`;
}

// Metrolinjen gennem siden i mærkets farver, fra rød øverst til blå nederst. n er afsnittet, d er vejen i procent af afsnittet
const FARVER = ["#C93A3F", "#B23A5C", "#94407F", "#7A449C", "#5F48AE", "#464BB8", "#344FC0", "#344FC0"];
// Stregen er en maske oven på farverne: Safari regner ellers farveforløbet forkert, når stregen har fast bredde
// På telefonen står teksten til venstre, så dér følger linjen højre kant forbi teksten og går bag om telefonen
const SMAL = ["M100 47 C92 54 40 62 60 78 S93 88 93 100", ...Array(4).fill("M93 0 C93 12 97 22 88 31 S4 46 4 64 S93 86 93 100"), "M93 0 C93 12 97 22 88 31 S4 46 4 66 S50 86 50 100", "M50 0 V100"];
const linje = (n, d) => `<svg class="lj" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="lj${n}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100"><stop stop-color="${FARVER[n]}"/><stop offset="1" stop-color="${FARVER[n + 1]}"/></linearGradient><mask id="lm${n}" maskUnits="userSpaceOnUse" x="0" y="-2" width="100" height="104"><path class="bred" d="${d}"/><path class="smal" d="${SMAL[n]}"/></mask></defs><rect y="-.6" width="100" height="101.2" fill="url(#lj${n})" mask="url(#lm${n})"/></svg>`;

const BESKRIVELSE = "Se, hvad politikerne i København beslutter, mens du kan nå at sige noget. Sagsvagt er en gratis, partineutral avis om din by.";
// Logget ind er forsiden avisen, når man skriver adressen (Asger 6/12-2026). Kommer man fra en side på Sagsvagt, fx ved et tryk på logoet, bliver
// man på landingssiden (27/12-2026). Links til tilmeldingen (sagsvagt.dk/?fra=…#tilmeld i mails og opslag) går til vagt.html
const LIVE_HOVED = `<script>(function t(e){if(location.hash==="#tilmeld")location.replace("/vagt.html"+location.search+location.hash);else if(!e)addEventListener("hashchange",t)})();try{if(localStorage.getItem("sv-inde")&&!location.search&&!location.hash&&!(document.referrer&&new URL(document.referrer).origin===location.origin))location.replace("/index.html")}catch(e){}</script>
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
  const kortlag = `<div class="lag"><i class="ring" style="left:${cirkel[0]}%;top:${cirkel[1]}%;width:${(rx * 2).toFixed(1)}%"></i>${prik.map((s) => `<i class="p" style="left:${s.p[0]}%;top:${s.p[1]}%"></i>`).join("")}${byg.map((q) => `<i class="p b" style="left:${q[0]}%;top:${q[1]}%"></i>`).join("")}<span class="her" style="left:${cirkel[0]}%;top:${cirkel[1]}%">${appIkon("hjem")}</span></div>`;
  // Avisen på computeren er toppen af index.html, som avis/avisen.mjs lige har skrevet. Telefonen ved siden af er læserens egen: "Til dig"
  const A = await json("assets/avis.json"), avisen = toppen(forside(A.sager, A.moeder, null, A.idag, { udgave: A.udgaver?.[0], hoeringer: A.hoeringer }), A).replace(/ srcset="[^"]*" sizes="[^"]*"/g, "").replaceAll('src="', 'src="../'); // småt her, så 960 er nok
  const uenige = [uenig, ...sager.filter((s) => s !== uenig && s.st === "besluttet" && s.tal?.imod >= 8 && s.tal.for >= 8 && /trafik|bolig|byggeri|klima|affald/.test((s.et || s.e || [])[0])).sort((a, b) => (b.dato > a.dato ? 1 : b.dato < a.dato ? -1 : b.tal.imod - a.tal.imod))].map(lille).filter((s) => s.h).slice(0, 5);
  // Sagen, der er kort fortalt: den øverste med eget billede og et resumé. Uden resumé vises kommunens egen første linje
  const resume = (await json("avis/resume.json")).sager || {}, kortfortalt = [top, ...sager].find((s) => s.b && resume[s.id]?.resume?.length) || top, fortalt = resume[kortfortalt.id]?.resume || [kortfortalt.d];
  const emnesider = (await json("avis/soegesider.json")).sider, emne = emnesider.map((e) => ({ ...e, svar: gyldige(e.svar || [], sager, idag) })).find((e) => e.slug === "metro-m4" && e.svar.length > 2) || emnesider.map((e) => ({ ...e, svar: gyldige(e.svar || [], sager, idag) })).find((e) => e.svar.length > 2);
  // Til debatten: emnesiderne med spørgsmål og svar (avis/soegesider.mjs)
  const debat = [["Parkering", "parkering"], ["Metro M4", "metro-m4"], ["Almene boliger", "almene-boliger"], ["Affaldssortering", "affaldssortering"], ["Budget 2027", "budget-2027"], ["Fælledby", "faelledby"]].filter(([, s]) => existsSync(join(ROD, "emne", `${s}.html`)));
  const erhverv = ["134 boliger på Østerbro", "Nye boliger og en skole på Levantkaj", "Langebro skal renoveres"].map((t) => projekter.find((p) => p.t.startsWith(t))).filter(Boolean);
  // Organisationen til Google og AI er den samme som på vagt.html, som avis/fakta.mjs holder rigtig
  const ld = LANDING ? (await readFile(join(ROD, "vagt.html"), "utf8")).match(/<script type="application\/ld\+json">.*?<\/script>/s)[0] : "";
  const side = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${LANDING ? LIVE_HOVED : '<meta name="robots" content="noindex">'}
<title>Sagsvagt – avisen om din by</title><meta name="description" content="${BESKRIVELSE}">${LANDING ? deling + ld : ""}
${TEMA}
<link rel="icon" href="../favicon.ico" sizes="48x48"><link rel="icon" href="../favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="../assets/app.css"><link rel="stylesheet" href="../assets/lancering.css"><link rel="stylesheet" href="../assets/telefon.css"><link rel="stylesheet" href="../assets/gadesoeg.css"><script src="../assets/gadesoeg.js" defer></script>
<style>
/* Ét sammenhængende billede: metrolinjen går ned gennem alle afsnit. Hvert afsnit har sit eget stykke, og stykkerne mødes i samme punkt */
main{overflow-x:clip}.stop{position:relative}.lj{position:absolute;z-index:0;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}.lj path{fill:none;stroke:#fff;stroke-width:7px;stroke-linecap:round;vector-effect:non-scaling-stroke}.lj .bred{display:none}
[data-tema="nat"] .lj{filter:drop-shadow(0 0 18px #a45bc8aa)}
.stop>.a-w{position:relative;z-index:3;pointer-events:none}.stop>.a-w :is(a,button,input,form){pointer-events:auto}.stop .scene{position:relative;z-index:2}
.a-side .stop h2{font:700 clamp(42px,5.4vw,76px)/1.02 var(--a-serif);letter-spacing:-.024em;margin-left:-.02em}.stop .a-knap{margin-top:26px}
.foerst h1{font:700 clamp(50px,14.6vw,64px)/1 var(--a-serif);letter-spacing:-.028em;margin-left:-.02em;padding-top:18px}.foerst h1 span{display:block;white-space:nowrap}
.a-side .foerst .a-knap{margin:0}.knapper{display:flex;flex-wrap:wrap;gap:8px;margin:28px 0 24px}
/* Telefon */
.foerst .scene{height:748px;margin-top:20px;padding:0}.foerst .pc{--s:.5;position:absolute;left:max(24px,calc(50% - 180px));top:0}.foerst .tel{--s:.64;position:absolute;left:min(calc(100% - 286px),calc(50% - 60px));top:150px}
.stop:not(.foerst){padding-top:72px}.stop:not(.foerst) .scene{display:flex;justify-content:center;padding-top:36px}.stop .tel{--s:.74}
.naer .scene{height:720px}.naer .tel{position:absolute;top:52px}.naer .tel.moerk{left:calc(50% - 230px);--s:.68}.naer .tel.lys{left:calc(50% - 72px);top:120px;--s:.72}
.gadefelt{max-width:520px;margin-top:26px}.gadefelt>div{display:flex;gap:8px}.a-side .gs-liste{padding:8px}.gadefelt input{flex:1;min-width:0;min-height:56px;padding:0 24px;border:0;border-radius:99px;background:var(--flade);color:var(--blaek);font:400 18px/1.2 var(--a-sans)}.gadefelt input::placeholder{color:var(--daempet);opacity:1}.a-side .gadefelt .a-knap{min-height:56px;margin:0}
.ring{position:absolute;aspect-ratio:1;translate:-50% -50%;border:1.5px solid var(--blaek);border-radius:50%;background:color-mix(in srgb,var(--blaek) 7%,transparent)}
.lag .her{position:absolute;translate:-50% -50%;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--bund);box-shadow:0 0 0 2px var(--blaek),0 6px 16px #0003}.lag .her svg{width:20px;height:20px}
.lag .p{position:absolute;translate:-50% -50%;width:13px;height:13px;border-radius:50%;background:var(--blaek);box-shadow:0 0 0 2.5px var(--bund)}.lag .b{width:11px;height:11px;border-radius:2px;rotate:45deg;background:var(--daempet)}
.emnevalg{display:flex;flex-wrap:wrap;gap:8px;margin-top:26px!important}.a-side .emnevalg .a-pille{box-shadow:0 0 0 5px var(--bund)}
.erhverv{margin-top:112px;overflow:hidden}.erhverv .a-w{display:grid;gap:44px;padding-block:72px}.erhverv .hent b{color:#F4F0E9}.erhverv .hent span span{color:#C9C3BA}.erhverv .gader img{left:50%;top:50%;translate:-50% -50%;min-width:100%;min-height:100%;width:auto;height:auto;object-fit:cover}
.erhverv .gader::after{content:"";position:absolute;inset:0;background:linear-gradient(#0B0C1299,#0B0C1233 50%,#0B0C1299)}.erhverv .lyskort{padding:8px 22px}
.ende{text-align:center}.ende .lj{height:230px}.ende>.a-w{padding-top:150px}.ende .ikonet{width:120px;height:120px;margin:0 auto 26px!important;border-radius:28px;box-shadow:0 24px 50px -14px #0e0f1466}.a-side .ende+.a-w{padding-top:96px}
/* Computer: teksten på den ene side, telefonen på den anden, og hver telefon rækker ned over det næste afsnit */
@media(min-width:900px){.lj .bred{display:inline}.lj .smal{display:none}
.foerst{display:flow-root;min-height:clamp(700px,calc(100vh - 72px),860px)}.foerst h1{font-size:clamp(60px,5.9vw,92px);padding-top:clamp(24px,8vh,84px)}.knapper{margin:38px 0 34px}
.foerst .scene{position:absolute;inset:0;height:auto;margin:0;padding:0}.foerst .pc{--s:.82;left:calc(50% - 26px);top:26px}.foerst .tel{--s:.76;left:min(calc(100% - 350px),calc(50% + 370px));top:150px}
.stop:not(.foerst){padding:0;height:700px}.stop:not(.foerst)>.a-w{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;height:100%}
.stop:not(.foerst) .scene{position:absolute;inset:0;margin:0;padding:0;display:block;height:auto}.stop .scene .tel{--s:.84;position:absolute;top:-10px}
.a-side .hoejre>.a-w>*{margin-left:max(50%,calc(100% - 540px))}.hoejre .scene .tel{left:calc(50% - 500px)}.venstre>.a-w>*{width:min(50%,560px)}.venstre .scene .tel{left:calc(50% + 120px)}
.stop.naer{height:780px}.naer .scene .tel.moerk{--s:.76;left:calc(50% - 20px);top:-20px}.naer .scene .tel.lys{--s:.84;left:calc(50% + 208px);top:44px}
.stop.ende{height:auto;padding:0}.stop.ende>.a-w{display:block;padding-top:210px}.ende .lj{height:300px}.ende .ikonet{width:148px;height:148px;border-radius:34px}
.erhverv{margin-top:160px}.erhverv .a-w{grid-template-columns:1fr 440px;gap:80px;align-items:center;padding-block:120px}.erhverv .lyskort{padding:12px 28px}}
@media(min-width:900px) and (max-width:1160px){.foerst .pc{--s:.66}.foerst .tel{--s:.62;left:calc(100% - 290px)}.stop .scene .tel{--s:.74}.hoejre .scene .tel{left:24px}.naer .scene .tel.moerk{--s:.64;left:46%}.naer .scene .tel.lys{--s:.7;left:66%}}
</style><style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
</head><body class="a-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${hoved("../", "./", [...(ERHVERV_AABEN ? [["Erhverv", "../erhverv.html"]] : []), ["Skoler", "../skoler.html"], ...(VIS_SHOP ? [["Shop", "#shop"]] : []), ["Log ind", "../min/"]])}
<script>try{if(localStorage.getItem("sv-inde"))document.querySelector(".a-top nav a:last-child").textContent="Min avis"}catch(e){}</script>
<main id="indhold">
<section class="stop foerst">${linje(0, "M50 100 C50 78 104 74 96 48 S62 20 100 6")}<div class="a-w"><h1 id="rubrik"><span>Hvad </span><span>beslutter de </span><span>i København?</span></h1>
<div class="knapper">${apps.avis ? `<a class="a-knap" href="${esc(apps.avis)}">Hent appen</a><a class="a-knap stille" href="../index.html">Læs på nettet</a>` : `<a class="a-knap" href="../index.html">Læs avisen</a><a class="a-knap stille" href="../vagt.html?fra=landing-mail#tilmeld">Få mandagsmailen</a>`}</div>${hent(apps, "avis", "../", "Sagsvagt")}</div>
<div class="scene">${computer({ adresse: "sagsvagt.dk", drej: [7, -17, 3], ind: `<div class="nav"><img src="../assets/sagsvagt-ord-lys.svg" width="104" height="27" alt=""><span>Avisen</span><span>Nær dig</span><span>Følger</span><span>Søg</span><span>Møder</span></div><div class="t1">København</div><p class="dato">${langDag(A.idag, A.idag)}</p><div class="piller"><span class="a-pille" aria-current="true">Alt</span>${Object.values(A.emner).slice(0, 9).map((n) => `<span class="a-pille">${esc(n)}</span>`).join("")}</div>${avisen}` })}
${telefon({ k: "for-an lys", drej: [8, 17, -7], ind: `<div class="ind"><div class="t1">København</div><p class="dato">${langDato(idag)}</p><div class="piller"><span class="a-pille" aria-current="true">Til dig</span><span class="a-pille">Alt</span><span class="a-pille">Trafik og cykler</span><span class="a-pille">Boliger</span></div>${topsag(top, "../")}${sagsliste(naeste, "../")}</div>`, loeft: { stil: "top:192px;padding:20px;--ls:1.04", h: topsag(top, "../") } })}</div></section>

<section class="stop hoejre">${linje(1, "M50 0 C50 20 14 16 12 46 S70 70 74 100")}<div class="a-w"><h2>Hvem stemte<br>for og imod?</h2><a class="a-knap stille" href="../${uenig.url}">Se, hvem der stemte hvad</a></div>
<div class="scene">${telefon({ k: "moerk", drej: [9, 20, 8], ind: `<div class="ind uenige">${TILBAGE}<div class="t1">Her var de uenige</div>${uenige.map((s) => uenighed(s, kortDato(s.d))).join("")}</div>`, loeft: { k: "lyst", stil: "top:184px;padding:2px 0 6px;--ls:1.07", h: uenighed(uenige[0], kortDato(uenige[0].d)) } })}</div></section>

<section class="stop venstre naer">${linje(2, "M74 0 C78 24 96 30 88 54 S30 74 26 100")}<div class="a-w"><h2>Se, hvad der<br>sker nær dig</h2>
<form class="gadefelt" data-gadesoeg data-rod="../" data-kbh="../index.html" role="search" novalidate><div><label class="a-skjult" for="gade-q">Din gade</label><input id="gade-q" type="text" placeholder="Skriv din gade" autocomplete="off" enterkeyhint="search" autocapitalize="words"><button class="a-knap" type="submit">Find</button></div></form></div>
<div class="scene">${["moerk", "lys"].map((n, i) => telefon({ k: `nd ${n}`, fane: "Nær dig", drej: i ? [7, -20, 5] : [7, 18, -5], ind: `<div class="kortlag"><img src="../assets/landing/naer-${n}.webp" width="${u.W}" height="${u.H}" loading="lazy" alt="">${kortlag}</div><span class="adr">${appIkon("sted")}Nørrebrogade</span>${kort[i] ? `<div class="pop"><span class="a-emne">${esc(kort[i].sted)}</span><span class="a-raekke">${esc(kort[i].titel)}</span><span class="a-meta">${kortDato(kort[i].dato)}</span></div>` : ""}` })).join("")}</div></section>

<section class="stop hoejre">${linje(3, "M26 0 C22 26 8 30 14 56 S66 74 70 100")}<div class="a-w"><h2>Hele sagen,<br>kort fortalt</h2><a class="a-knap stille" href="../${kortfortalt.url}">Læs sagen</a></div>
<div class="scene">${telefon({ k: "lys sagen", drej: [7, 14, -4], ind: `<div class="ind"><img class="foto" src="../${kortfortalt.b}" width="640" height="360" loading="lazy" alt="">${/^assets\/fotos\//.test(kortfortalt.b) ? `<span class="a-emne">Foto: Sagsvagt</span>` : ""}${meta(kortfortalt, [`${udfaldKort(kortfortalt)} ${kortDato(kortfortalt.dato)}`])}<span class="a-forside">${esc(kortfortalt.t)}</span></div>`, loeft: { k: "lyst kf3", stil: "bottom:92px;--ls:1.08", h: `<h3>Kort fortalt${AI}</h3>${fortalt.slice(0, 2).map((p) => `<p>${esc(p)}</p>`).join("")}` } })}</div></section>

<section class="stop venstre">${linje(4, "M70 0 C74 24 96 26 90 52 S32 72 28 100")}<div class="a-w"><h2>Alt om ét emne<br>på én side</h2><div class="emnevalg">${debat.map(([navn, s]) => `<a class="a-pille" href="../emne/${s}.html">${navn}</a>`).join("")}</div></div>
<div class="scene">${telefon({ k: "moerk emnet", fane: "Søg", drej: [9, -19, 8], ind: `<div class="ind">${TILBAGE}<div style="height:216px"></div>${emne.svar.map((x) => `<div class="sv"><b>${esc(x.q)}</b><p>${esc(x.a)}</p></div>`).join("")}</div>`, loeft: { k: "farvet", stil: "top:124px;--ls:1.12", h: `<div class="t1">${esc(emne.h1)}</div><span class="flg">Følg emnet</span>` } })}</div></section>

<section class="stop hoejre">${linje(5, "M28 0 C24 26 8 28 12 54 S50 74 50 100")}<div class="a-w"><h2>Her går byens<br>penge hen</h2><a class="a-knap stille" href="../kommunekassen.html">Åbn kommunekassen</a></div>
<div class="scene">${telefon({ k: "lys", drej: [9, 19, -8], ind: `<div class="ind">${TILBAGE}<div class="t1">Kommunekassen</div><p class="dato">${esc(k.tal)} kr. i ${k.aar}</p><div class="piller"><span class="a-pille" aria-current="true">Går til</span><span class="a-pille">Kommer fra</span></div>${kassen(k)}</div>`, loeft: { stil: "top:256px;left:32px;right:32px;height:250px;--ls:1.06;display:grid", h: kassen(k, "ud", true) } })}</div></section>

${ERHVERV_AABEN ? `<section class="nat erhverv" id="erhverv"><div class="gader"><img src="../assets/erhverv/gader-nat.webp" width="${UDSNIT.erhverv.W}" height="${UDSNIT.erhverv.H}" loading="lazy" alt=""></div><div class="a-w"><div><h2 class="a-titel">Projekterne, før de kommer i udbud</h2><div class="knapper"><a class="a-knap" href="../erhverv.html">Til virksomheder</a></div>${hent(apps, "erhverv", "../", "Sagsvagt Erhverv")}</div>
<div class="lyskort ind-paa">${erhverv.map((p) => projekt(p, "../")).join("")}</div></div></section>` : ""}

<section class="stop ende">${linje(6, "M50 0 V100")}<div class="a-w"><img class="ikonet" src="../assets/landing/ikon-avis.png" width="148" height="148" loading="lazy" alt=""><h2>${apps.avis ? "Få avisen<br>på din iPhone" : "Snart på<br>din iPhone"}</h2><a class="a-knap" href="${apps.avis ? esc(apps.avis) : "../index.html"}">${apps.avis ? "Hent appen" : "Læs dagens avis"}</a></div></section>
<section class="a-w">${raekker([["Til skoler: Hold byrådsmøde i klassen", "../skoler.html"], ["Bjarvik: pengene bag byen", "../bjarvik.html"], ["Sager på din egen hjemmeside", "../boks.html"], ...(VIS_SHOP ? [["Din by på væggen", "../shop/"]] : []), ["Priser", "../priser.html"], ["Om Sagsvagt", "../om.html"]])}</section></main>
<footer class="a-w a-fod"><img class="maerke" src="../assets/landing/ikon.svg" width="40" height="40" alt=""><p>Sagsvagt bygger på kommunens egne dagsordener og referater. Resuméer og overskrifter er skrevet med hjælp fra AI. <a href="../privatliv.html" style="text-decoration:underline">Privatliv</a><br>CVR 46841514. Kort © OpenStreetMap/ODbL</p></footer>
</body></html>
`;
  if (LANDING) { // i roden: samme side med stier uden ../
    await rm(join(ROD, "landing"), { recursive: true, force: true }); await writeFile(join(ROD, "start.html"), side.replaceAll('"../', '"').replaceAll(", ../", ", "));
  } else { await rm(join(ROD, "start.html"), { force: true }); await mkdir(join(ROD, "landing"), { recursive: true }); await writeFile(join(ROD, "landing/index.html"), side); }
  return side.length;
}
if (process.argv[1] === import.meta.filename) console.log("landing/index.html", await bygLanding());
