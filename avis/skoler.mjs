// Siden til skoler (Asger 25/12-2026: "Byg nu skole siden"). Den er selv et byrådsmøde: en rigtig sag, argumenterne fra begge sider, klassens
// afstemning på tavlen, og til sidst hvad København gjorde. Under det Lindeby 2040 og forløbene (priserne er forloeb.html's på
// saetdagsordenen.dk, besluttet 16/12-2026). Intet gemmes og intet sendes. Rød og blå bruges aldrig om for og imod: fyldt er for, åben er imod.
// Sagerne er valgt i hånden, for spørgsmålet skal kunne besvares med ja og nej, og forsamlingen stemmer om en indstilling, som kan være det
// modsatte. Scriptet stopper, hvis tallene ikke længere står i sagen (assets/skole/koebenhavn.json). Argumenterne er kortet ned fra sagens
// egne "For og imod" (AI, avis/perspektiv.json), to til hver side.
// Skriver skoler.html (noindex, til Asger siger til). Kør: node avis/skoler.mjs
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, esc, hoved, kortDato, raekker } from "./appdele.mjs";

const ROD = join(import.meta.dirname, "..");
const SAGER = [
  { id: "kk-2026-12-17-borgerrepræsentationen-25", emne: "Parkering", q: "Skal det være gratis at parkere om søndagen?", ja: 11, nej: 43, bevis: "43 for og 11 imod", svar: "København sagde nej", om: "Ældrerådet havde bedt om det. Betalingen om søndagen bliver.",
    for: [["Det bliver lettere at besøge de ældre om søndagen.", "Ældrerådet"], ["Betalingen er en ekstra udgift, når man besøger familie og venner.", "Det Konservative Folkeparti"]],
    imod: [["Flere tager bilen til byen, og så bliver der mere trængsel.", "Forvaltningen"], ["Det koster kommunen ca. 78,6 mio. kr. om året.", "Kommunens beregning"]] },
  { id: "kk-2026-12-17-borgerrepræsentationen-22", emne: "En ny bydel", q: "Skal der bygges en ny bydel på Levantkaj?", ja: 50, nej: 3, bevis: "50 stemmer mod 3", svar: "København sagde ja", om: "Planen er sendt i høring i otte uger, så alle kan sige deres mening, før den bliver endelig.",
    for: [["Der bliver plads til en skole, en svømmehal, et plejecenter og tre daginstitutioner.", "Forvaltningen"], ["Uden planen bliver metroen til Ydre Nordhavn formentlig forsinket.", "Forvaltningen"]],
    imod: [["57 bevaringsværdige træer ved Skudehavnen skal fældes.", "Forvaltningen"], ["Husene bliver for høje. De bør højst være 16–24 meter, bortset fra tre højhuse.", "Enhedslisten"]] },
  { id: "kk-2026-12-17-borgerrepræsentationen-28", emne: "Gamle huse", q: "Skal kommunen betale, når private huse bliver sat i stand?", ja: 39, nej: 15, bevis: "39 stemmer mod 15", svar: "København sagde ja", om: "24 ejendomme med 725 boliger får 75,6 mio. kr. Ejerne betaler selv 250 mio. kr.",
    for: [["12 ejendomme får bad, og 11 bliver mere sikre mod brand.", "Forvaltningen"], ["Støtten skal betales tilbage, hvis huset sælges med fortjeneste inden for 20 år.", "Forvaltningen"]],
    imod: [["Det er ejernes egen opgave at holde deres hus i stand.", "Det Konservative Folkeparti"], ["Husene bliver mere værd, og så kan boligpriserne stige.", "Liberal Alliance"]] },
];
const FORLOEB = [
  ["Oplæg", "0 kr.", "45 til 90 minutter", "Vi finder en rigtig sag fra jeres kommune, og eleverne lærer at skrive et høringssvar.", "Op til 30 elever, hos jer eller online"],
  ["Byrådsworkshop", "3.000 kr.", "Ca. 3 timer", "Holdet er byråd: først Lindeby 2040, så rollespil med sager fra elevernes egne kommuner.", "Op til 30 elever, fyldt 16"],
  ["Byråd for en dag", "4.000–6.000 kr.", "09.30 til 15.45", "Hele dagen, og et panel med to politikere fra hver sit parti.", "Fra 10 til over 50 elever, fyldt 16"],
];
const SD = "https://saetdagsordenen.dk/", prikker = (n, k = "") => `<i${k}></i>`.repeat(n);

export async function bygSkoler() {
  const { sager = [] } = await readFile(join(ROD, "assets/skole/koebenhavn.json"), "utf8").then(JSON.parse).then((x) => (Array.isArray(x) ? { sager: x } : x));
  const S = SAGER.map((s) => { const k = sager.find((x) => x.id === s.id); if (!k?.sikker || !k.besluttet.includes(s.bevis)) throw new Error(`Sagen passer ikke længere: ${s.id}`); return { ...s, url: k.url, dato: k.dato }; });
  const hel = (t) => t.replace(/ (?=mio|kr\.)/g, "\u00a0"), arg = (l) => l.map(([t, h]) => `<li><p>${hel(esc(t))}</p><small>${esc(h)}</small></li>`).join("");
  const side = `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Hold byrådsmøde i klassen – Sagsvagt</title><meta name="description" content="Tag en rigtig sag op på tavlen, lad klassen stemme, og se, hvad København gjorde.">
<meta name="theme-color" content="#F4F0E9" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#0E0F14" media="(prefers-color-scheme:dark)">
<link rel="icon" href="assets/landing/maerke.svg"><link rel="stylesheet" href="assets/app.css"><link rel="stylesheet" href="assets/lancering.css"><link rel="stylesheet" href="assets/skoler.css">
<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
</head><body class="a-side"><a class="a-spring" href="#indhold">Spring til indholdet</a>
${hoved("", "./", [["Lindeby 2040", "#lindeby"], ["Forløb", "#forloeb"], ["Til timen", "#timen"], ["Book et besøg", "#forloeb"]])}
<main id="indhold">
<section class="a-w top"><h1 id="rubrik">Hold byrådsmøde <br>i klassen</h1><script>(function(){var h=document.getElementById("rubrik"),f=function(){if(innerWidth<760){h.style.fontSize="";return}h.style.fontSize="100px";h.style.fontSize=Math.floor(10000*h.parentNode.firstElementChild.clientWidth/h.scrollWidth*.985)/100+"px";var w=h.getBoundingClientRect().width,r=document.createRange();r.selectNodeContents(h);h.style.fontSize=Math.floor(100*parseFloat(h.style.fontSize)*w/r.getBoundingClientRect().width)/100+"px"};f();addEventListener("resize",f)})()</script></section>

<section class="a-w moede" id="moede" aria-label="Byrådsmødet"><div class="tavle" id="tavle" data-trin="1">
<div class="bar"><div class="valg" role="group" aria-label="Vælg en sag">${S.map((s, i) => `<button type="button" class="a-pille" data-s="${i}" aria-pressed="${!i}">${s.emne}</button>`).join("")}</div><button type="button" class="fuld" id="fuld" hidden>Vis på tavlen</button></div>
${S.map((s, i) => `<article class="sag" data-s="${i}"${i ? " hidden" : ""}>
<h2 tabindex="-1">${esc(s.q)}</h2>
<div class="argumenter"><section><h3><i class="ja"></i>For</h3><ul>${arg(s.for)}</ul></section><section><h3><i class="nej"></i>Imod</h3><ul>${arg(s.imod)}</ul></section></div>
<div class="facit" data-ja="${s.ja}" data-nej="${s.nej}"><p class="dom">${s.svar}</p><div class="raad"><div><b>${s.ja}<small>ja</small></b><span class="p">${prikker(s.ja, ' class="ja"')}</span></div><div><b>${s.nej}<small>nej</small></b><span class="p">${prikker(s.nej, ' class="nej"')}</span></div></div><p class="om">${hel(esc(s.om))} <a href="${s.url}">Læs sagen fra ${kortDato(s.dato)}</a></p></div>
</article>`).join("\n")}
<div class="afstemning" id="afstemning" hidden><div class="side ja"><button type="button" class="plus" data-v="ja"><b id="n-ja">0</b><span>stemmer ja</span></button><span class="p" id="p-ja" aria-hidden="true"></span><button type="button" class="minus" data-m="ja" aria-label="Træk en ja-stemme fra">−</button></div><div class="side nej"><button type="button" class="plus" data-v="nej"><b id="n-nej">0</b><span>stemmer nej</span></button><span class="p" id="p-nej" aria-hidden="true"></span><button type="button" class="minus" data-m="nej" aria-label="Træk en nej-stemme fra">−</button></div></div>
<p class="klassen" id="klassen" hidden></p>
<div class="videre" id="videre" hidden><button type="button" class="a-knap stille" id="tilbage">Tilbage</button><ol class="spor" aria-hidden="true"><li></li><li></li><li></li></ol><button type="button" class="a-knap" id="naeste">Lad klassen stemme</button></div>
<p class="a-skjult" role="status" id="status"></p>
</div></section>

<section class="a-w del" id="lindeby"><div class="by"><div><h2 class="a-titel">Styr en by frem til 2040</h2><p>Eleverne er byråd i Lindeby. Alle har en hemmelig rolle, og grupperne kæmper om den bedste by.</p><a class="a-knap" href="${SD}byspil/">Spil Lindeby 2040</a></div><img src="assets/landing/lindeby.svg" width="624" height="372" loading="lazy" alt="Byen Lindeby på et spillebræt"></div></section>

<section class="a-w del" id="forloeb"><h2 class="a-titel">Skal vi komme ud til jer?</h2><div class="forloeb">${FORLOEB.map(([n, pris, tid, hvad, hvem]) => `<article><h3>${n}</h3><p class="pris">${pris}</p><p class="tid">${tid}</p><p>${esc(hvad)}</p><p class="hvem">${hvem}</p></article>`).join("")}</div>
<div class="book"><a class="a-knap" href="${SD}forloeb.html#foresporg">Book et besøg</a><p>Priserne er ekskl. moms. Vi svarer inden for to hverdage.</p></div></section>

<section class="a-w del" id="timen"><h2 class="a-titel">Klar til timen</h2>${raekker([["Sådan styres din kommune, 1–2 lektioner fra 8. klasse", SD + "skoler.html"], ["Elevsiden", SD + "elev.html"], ["Skriv et høringssvar", SD + "hoeringssvar.html"], ["Skriv til en politiker", SD + "skriv-til-politiker.html"], ["Søg aktindsigt", SD + "aktindsigt.html"]])}
<div class="regler"><div><b>Ingen partier</b>Vi støtter ingen partier, kandidater eller holdninger.</div><div><b>Ens for alle gæster</b>To partier, samme spørgsmål og samme taletid.</div><div><b>Intet gemmes</b>Klassens stemmer bliver på tavlen og er væk, når siden lukkes.</div></div></section></main>
<footer class="a-w a-fod"><img class="maerke" src="assets/landing/maerke.svg" width="36" height="44" alt=""><p>Forløb og spil hører til Sæt Dagsordenen, Sagsvagts projekt til skoler. Sagerne er fra Københavns Kommunes egne referater, og argumenterne er kortet ned med hjælp fra AI. <a href="privatliv.html">Privatliv</a><br>CVR 46841514. <a href="mailto:kontakt@saetdagsordenen.dk">kontakt@saetdagsordenen.dk</a></p></footer>
<script src="assets/skoler.js" defer></script></body></html>
`;
  await writeFile(join(ROD, "skoler.html"), side); return side.length;
}
if (process.argv[1] === import.meta.filename) console.log("skoler.html", await bygSkoler());
