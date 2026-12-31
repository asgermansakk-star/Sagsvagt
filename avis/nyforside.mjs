// Avisforsiden (index.html) i Apple-stil, fra Designerens udkast 6/12-2026: glaspanel til venstre på computeren,
// en svævende glasbjælke nederst på telefonen, Berlingskes serif og sektioner med sort streg, BT's korte råb over rubrikken
// og mandagsmailens natkort øverst og under Dagens sag (med lokalplanens rigtige omrids fra Plandata.dk, avis/plankort.mjs).
// Vin = på dagsordenen, Indigo = besluttet. Udseendet står i assets/avisforside.css, emne-ikonerne i assets/emne-ikoner.svg (Lucide).
// Alt på siden kommer fra sagerne; råbet over rubrikken kan redaktionen sætte i avis/redaktion.json (sager.<id>.raab),
// ellers er det udfaldet ("Godkendt") eller emnet.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { TEMA, TEMA_KNAP } from "./tema.mjs";
import { IKONER } from "./ikoner.mjs";
import { naarAaben } from "./erhverv-kontakt.mjs";
import { AABNING } from "./aabning.mjs";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { EMNER } from "./beriget.mjs";
import { emneId } from "./emnebilleder.mjs";
import { dagensSag, hverDag, statusOrd } from "./forside.mjs";
import { minikasse, VIRKSOMHEDERNE } from "./kommunekassen.mjs";
import { natPlankort } from "./plankort.mjs";

const ORDEN = ["trafik", "klima", "bolig", "byggeri", "skole", "unge", "aeldre", "social", "budget", "kultur", "erhverv", "affald"];
const KORTNAVN = { trafik: "Trafik", klima: "Klima", affald: "Affald", bolig: "Boliger", byggeri: "Byggeri", skole: "Skoler", unge: "Unge", aeldre: "Ældre", social: "Socialt", budget: "Budget", kultur: "Kultur", erhverv: "Erhverv" };
const MD = ["jan.", "feb.", "mar.", "apr.", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const DAGE = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const d = (iso) => new Date(`${iso}T12:00:00Z`);
const stort = (t) => t.replace(/^./, (c) => c.toUpperCase());
const kort = (iso) => `${d(iso).getUTCDate()}.\u00a0${MD[d(iso).getUTCMonth()]}`; // hårdt mellemrum, så "17." og "dec." ikke deles
const lang = (iso) => `${d(iso).getUTCDate()}. ${MDR[d(iso).getUTCMonth()]}`;
const ugedag = (iso) => DAGE[d(iso).getUTCDay()];
const plus = (iso, n) => new Date(d(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const dageTil = (fra, til) => Math.round((d(til) - d(fra)) / 864e5);

// Ikonerne i panelet og fanebjælken (Lucide, ISC-licens)
export const IKON = {
  avis: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6Z"/>',
  emner: '<rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/>',
  moeder: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  partier: '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  soeg: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  sted: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  konto: '<path d="M18 20a6 6 0 0 0-12 0"/><circle cx="12" cy="10" r="4"/><circle cx="12" cy="12" r="10"/>',
  maane: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  pil: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  erhverv: '<path d="M12 12h.01"/><path d="M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><path d="M22 13a18.15 18.15 0 0 1-20 0"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  // Min avis' egne punkter i panelet (Lucide)
  liste: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  stjerne: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  debat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  // Resten af avisen under "Mere" i panelet og telefonens Menu (Lucide)
  hoeringer: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  kort: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  bydel: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  steder: '<path d="M12 13v8"/><path d="M12 3v3"/><path d="M18 6a2 2 0 0 1 1.387.56l2.307 2.22a1 1 0 0 1 0 1.44l-2.307 2.22A2 2 0 0 1 18 13H6a2 2 0 0 1-1.387-.56l-2.306-2.22a1 1 0 0 1 0-1.44l2.306-2.22A2 2 0 0 1 6 6z"/>',
  udvalg: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  mere: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  ned: '<path d="m6 9 6 6 6-6"/>',
  juster: '<path d="M4 8h9M18 8h2M4 16h2M11 16h9"/><circle cx="15.5" cy="8" r="2.5"/><circle cx="8.5" cy="16" r="2.5"/>',
  logud: '<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
};
// Appens egne ikoner til fanerne (avis/ikoner.mjs): a-avis, a-naer, a-foelger, a-profil og a-soeg
for (const n of ["avis", "naer", "foelger", "profil", "soeg", "kalender", "tale"]) IKON[`a-${n}`] = `<path d="${IKONER[n]}"/>`;
export const ikon = (n) => `<svg class="ikon" viewBox="0 0 24 24" aria-hidden="true">${IKON[n]}</svg>`;
// Browseren gemmer stilarket i en time (.htaccess). Mærket er filens indhold, så en ny menu aldrig vises med det gamle stilark
const maerke = (f) => createHash("sha256").update(readFileSync(new URL(`../assets/${f}`, import.meta.url))).digest("hex").slice(0, 8);
const GLASBUND_V = maerke("glasbund.css"), DOEGN_V = maerke("doegn.js");
// Én menu på hele avisen (Asger 27/12-2026: "Det skal være en rød tråd imellem hele avisen, så man altid kan komme frem og tilbage. Trykker
// man på sagsvagt logoet, skal man helt tilbage på landingpage"). Før havde forsiden sin menu øverst, sagerne et panel i siden og Min avis
// sin egen. Nu står den samme bjælke øverst alle steder og bliver stående, når man ruller. På telefonen står fanerne i glasbjælken nederst med
// appens navne og ikoner (avis/ikoner.mjs). Profil åbner arket med det, der er ens eget. Undersiderne tænder den fane, de hører til (ids
// nedenfor), og har "Tilbage" under bjælken. rod: sti til roden. aktiv: sidens id. k: kommunen (null = København). did(ids) giver data-id i
// de fælles filer, hvor siden selv tænder sin fane (se side() i avis/byg.mjs). top: false på vagt.html, som har sit eget hoved.
// Asger 29/12-2026: "for lang når man er logget ind. Det er for svært at se forskel på om man er logget ind eller ej." Derfor:
//   logget ud: ingen Profil og intet ark. Bjælken har Nattilstand, Log ind og Skriv dig op, og Følger er væk (Møder på telefonen)
//   logget ind: Følger og en rund knap med ens eget forbogstav. Arket er det samme på alle sider: en selv, Indstillinger, Nattilstand og Log ud
// Mine sager, Gemte og Debat er faner under Følger. Høringer, udvalg og politikere er piller på Møder. Resten bor på Indstillinger (min/).
// mere: ekstra punkter i arket.
export function glasMenu({ rod = "", aktiv = "", k = null, did = () => "", esc = (x) => x, nat = true, top = true, mere = "" }) {
  const r = k ? `${rod}kommune/${k.slug}` : "";
  const faner = [[k ? `${r}.html` : `${rod}index.html`, "Avisen", "a-avis", k ? "k-forside k-moeder k-udvalg k-top k-partier k-hoeringer" : "forside avis ugen moeder udvalg br partier hoeringer"],
    [`${rod}gade.html`, "Nær dig", "a-naer", "gade kort sted bydel k-sted k-bydel"], [`${rod}min/#sager`, "Følger", "a-foelger", "foelger"],
    [k ? `${r}/soeg.html` : `${rod}soeg.html`, "Søg", "a-soeg", k ? "k-soeg k-emne" : "soeg emne"]];
  const tændt = (ids) => ids.split(" ").includes(aktiv) ? ' aria-current="page"' : "";
  const fane = ([href, navn, ik, ids]) => `<a href="${href}"${did(ids)}${tændt(ids)}>${ikon(ik)}<span>${navn}</span></a>`;
  // Forbogstavet og navnet sættes af scriptet under bjælken, før siden tegnes
  const AV = '<span class="mig-av" data-hvem-av aria-hidden="true"></span>';
  const migKnap = (klasse, indre) => `<button class="${klasse}" type="button" data-mig aria-controls="mig" aria-expanded="false"${aktiv === "min" ? ' aria-current="page"' : ""}>${indre}</button>`;
  const m = (href, navn, ik, ekstra = "", klasse = "") => `<a class="gm-p${klasse}" href="${rod}${href}">${ikon(ik)}${navn}${ekstra ? `<small>${ekstra}</small>` : ""}</a>`;
  // Bjælken: Møder har sin egen plads her, så den fane lyser for møder, høringer, udvalg og politikere
  const moeder = [k ? `${r}/moeder.html` : `${rod}moeder.html`, "Møder", "moeder", k ? "k-moeder k-udvalg k-top k-partier k-hoeringer" : "moeder udvalg br partier hoeringer"];
  const oeverst = [[faner[0][0], "Avisen", k ? "k-forside" : "forside avis ugen"], [faner[1][0], "Nær dig", faner[1][3]], [moeder[0], "Møder", moeder[3]], [faner[3][0], "Søg", faner[3][3]], [faner[2][0], "Følger", faner[2][3], "kun-ind"]];
  const bjaelke = `<header class="tm" id="tm"><div class="tm-ind">
  <a class="tm-logo" href="${rod || "./"}" aria-label="Sagsvagt, forsiden"><img class="tm-l" src="${rod}assets/sagsvagt-ord-lys.svg" width="116" height="30" alt=""><img class="tm-m" src="${rod}assets/sagsvagt-ord-moerk.svg" width="116" height="30" alt=""></a>
  <nav aria-label="Hovedmenu">${oeverst.map(([href, navn, ids, kl]) => `<a${kl ? ` class="${kl}"` : ""} href="${href}"${did(ids)}${tændt(ids)}>${navn}</a>`).join("")}</nav>
  ${nat ? `<button class="tm-nat" type="button" data-nat aria-label="Nattilstand" aria-pressed="false"><span class="doegn"></span></button>` : ""}<a class="tm-log" href="${rod}min/">Log ind</a><a class="tm-op" href="${rod}vagt.html?fra=forside#tilmeld">Skriv dig op</a>
  ${migKnap("tm-profil", `${AV}<span data-hvem-navn>Profil</span>`)}
</div></header>
<a class="tm-tilbage" id="tm-tilbage" href="${rod}index.html" hidden><svg class="ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>Tilbage</a>
<script>/* Tilbage: findes på alle undersider. Kom man fra en side på Sagsvagt, går den dertil, hvor man slap; ellers til listen, siden hører til.
   Faner inde på siden (#partier) lægger trin i historikken; de tælles med i history.state, så ét tryk er nok. */
(function(){try{document.getElementById("tm").classList.toggle("ude",!localStorage.getItem("sv-inde"))}catch(e){document.getElementById("tm").classList.add("ude")}
/* Hvem er logget ind: navn og e-mail står i browseren (sv-hvem fra min/ og assets/konto.js; før 29/12-2026 kun i profilens kopi) */
window.svHvem=function(){try{var h=JSON.parse(localStorage.getItem("sv-hvem")||"null");if(!h)for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf("sv-profil:")===0)h={m:k.slice(10),n:(JSON.parse(localStorage.getItem(k))||{}).navn||""}}
h=h||{};var n=String(h.n||"").trim().split(" ")[0],b=(n||h.m||"").charAt(0).toUpperCase(),s=function(q,t){document.querySelectorAll(q).forEach(function(e){e.textContent=t})};
document.querySelectorAll("[data-hvem-av]").forEach(function(e){if(b)e.textContent=b;e.classList.toggle("tom",!b)});s("[data-hvem-navn]",n||"Profil");s("[data-hvem-mail]",h.m||"")}catch(e){}};svHvem();
var t=document.getElementById("tm-tilbage"),p=location.pathname.replace(/\\.html$/,"").replace(/\\/index$/,"/"),rod=${JSON.stringify(rod || "./")};
if(/^\\/(gade|soeg|moeder|min\\/)?$/.test(p))return; /* fanerne selv */
var m=p.match(/^\\/(emne|sted|bydel|udvalg|politikere|folketinget|region)\\/./);t.href=rod+(m?m[1]+"/":/^\\/(hoeringer|partier|udvalg\\/)$/.test(p)?"moeder.html":/^\\/(emne|sted|bydel)\\/$|^\\/kort$/.test(p)?"soeg.html":"index.html");t.hidden=false;
var n=function(){var s=history.state||{};return s.tm|0},saet=function(i){try{history.replaceState(Object.assign({},history.state,{tm:i}),"")}catch(e){}},sidst=n();
if(!history.state||history.state.tm==null)saet(0);
addEventListener("hashchange",function(){if(!history.state||history.state.tm==null)saet(sidst+1);sidst=n()});
var hjemme=false;try{hjemme=!!document.referrer&&new URL(document.referrer).origin===location.origin&&document.referrer.split("#")[0]!==location.href.split("#")[0]}catch(e){}
t.addEventListener("click",function(e){if(hjemme&&history.length>1+n()&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();history.go(-1-n())}})})();</script>
`;
  return `<link rel="stylesheet" href="${rod}assets/glasbund.css?v=${GLASBUND_V}">${nat ? `<script src="${rod}assets/doegn.js?v=${DOEGN_V}" defer></script>` : ""}
${top ? bjaelke : ""}<div class="gm-bund">
  <nav class="gm-faner" aria-label="Faner">
    ${faner.slice(0, 2).map(fane).join("\n    ")}
    ${fane(faner[2]).replace("<a ", '<a class="kun-ind" ')}
    ${fane(moeder).replace("<a ", '<a class="kun-ud" ')}
    ${migKnap("gm-menu kun-ind", `${AV}<span>Profil</span>`)}
    ${fane(faner[3])}
  </nav>
</div>
<script>/* Logget ud er der fire faner: Møder i stedet for Følger og Profil. Møder lyser så selv, og ikke også Avisen */
(function(){var g=document.querySelector(".gm-faner"),u=!0;try{u=!localStorage.getItem("sv-inde")}catch(e){}g.classList.toggle("ude",u);
if(u)document.addEventListener("DOMContentLoaded",function(){var m=g.querySelector(".kun-ud[aria-current]");if(m)g.firstElementChild.removeAttribute("aria-current")});if(window.svHvem)svHvem()})();</script>
<aside class="gm-mig" id="mig" aria-label="Profil" hidden>
  <a class="mig-hvem" href="${rod}min/#forside">${AV}<span><b data-hvem-navn>Min avis</b><small data-hvem-mail></small></span></a>
  <div class="gm-streg"></div>
  ${m(k ? `kommune/${k.slug}/moeder.html` : "moeder.html", "Møder", "moeder", "", " mig-mob")}
  ${m("min/#indstillinger", "Indstillinger", "juster")}${AABNING.aabne === "alle" || AABNING.aabne.length > 1 ? `
  ${m("kommune/", "Kommune", "sted", `${esc(k?.navn || "København")} · Skift`)}` : ""}${nat ? `
  <button class="gm-p" id="nat" type="button" data-nat aria-pressed="false">${ikon("maane")}Nattilstand<span class="doegn"></span></button>` : ""}
  ${mere}<button class="gm-p" id="logud" type="button">${ikon("logud")}Log ud</button>
  <div class="gm-streg"></div>
  <p class="mig-fod"><a href="${rod}om.html">Om Sagsvagt</a><a href="${rod}priser.html">Priser</a>${naarAaben(`<a href="${rod}erhverv.html">Erhverv</a>`)}<a href="${rod}privatliv.html">Privatliv</a></p>
</aside>
<div class="gm-slor" aria-hidden="true"></div>
<script>/* Profil: arket åbner fra fanen (telefon) eller panelet (computer) og lukker ved klik udenfor, på et link eller med Escape.
   Siden er lys, indtil man selv vælger Nattilstand; valget huskes i sv-tema (avis/tema.mjs). */
(function(){var r=document.documentElement,a=document.getElementById("mig"),k=document.querySelectorAll("[data-mig]"),sid=null;if(!a)return;
if(window.svHvem)svHvem();
function s(o,f){a.hidden=!o;r.classList.toggle("gm-ark",o);k.forEach(function(b){b.setAttribute("aria-expanded",o)});if(o){sid=f;var l=[].find.call(a.querySelectorAll("a,button"),function(x){return x.getClientRects().length});l&&l.focus({preventScroll:true})}else if(sid){sid.focus({preventScroll:true});sid=null}}
k.forEach(function(b){b.onclick=function(e){e.stopPropagation();s(a.hidden,b)}});a.luk=function(){sid=null;s(false)};
document.addEventListener("click",function(e){if(!a.hidden&&(!a.contains(e.target)||e.target.closest("a")))s(false)});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!a.hidden)s(false)});
function nk(){document.querySelectorAll("[data-nat]").forEach(function(n){${TEMA_KNAP}})}nk();document.addEventListener("DOMContentLoaded",nk);
/* Log ud: browseren glemmer det med det samme, så menuen skifter, også hvis nettet er væk */
var ud=document.getElementById("logud");if(ud)ud.onclick=function(){try{localStorage.removeItem("sv-inde");localStorage.removeItem("sv-hvem");sessionStorage.removeItem("sv-konto")}catch(e){}
fetch(${JSON.stringify(rod || "./")}+"api/logud.php",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-Sagsvagt":"api"},body:"{}"}).catch(function(){}).then(function(){location.href=${JSON.stringify(rod || "./")}+"index.html"})};
/* Min avis er både Følger (#sager og #gemte) og Profil (resten): tænd den, der passer */
if(/^\\/min\\/(index(\\.html)?)?$/.test(location.pathname)){var f=function(){var x=/^#(sager|gemte)/.test(location.hash);document.querySelectorAll('.tm nav a[href*="#sager"],.gm-faner a[href*="#sager"]').forEach(function(e){x?e.setAttribute("aria-current","page"):e.removeAttribute("aria-current")});k.forEach(function(e){x?e.removeAttribute("aria-current"):e.setAttribute("aria-current","page")})};f();addEventListener("hashchange",f)}})();</script>
`;
}
// k: kommunen ({ slug, navn }) for de andre kommuners forside (kommune/<slug>.html, avis/kommuner.mjs); null = København (index.html).
// rod: vejen fra siden til roden ("../" fra kommune/). Kommunens egne sektioner ligger i kommune/<slug>/.
export async function nyForside({ sager, nyheder, top, idag, valg = {}, plankort = new Map(), raab = () => "", H, hoved, krop, efter, k = null, rod = "", note = "", selskaber = [] }) {
  const { esc, hvorNavn, ROD } = H;
  const sek = k ? `${k.slug}/` : "";
  const url = (s) => `${rod}${s.url}`, billedeSti = (s) => `${rod}${H.billedeSti(s)}`;
  const sprite = (await readFile(join(ROD, "assets", "emne-ikoner.svg"), "utf8")).replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  const emne = (s) => { const id = (s.emner || []).find((e) => EMNER[e]) || (EMNER[emneId(s)] ? emneId(s) : null); return id ? { id, ...EMNER[id] } : null; };
  const farve = (e) => (e?.f === "r" ? "r" : "b");
  const mini = (e) => (e ? `<span class="mi ${farve(e)}" aria-hidden="true"><svg class="i"><use href="#e-${e.id}"/></svg></span>` : "");
  const tt = (s) => s.titel.toLowerCase();
  // Råbet over rubrikken: redaktionens, ellers et kort udfald ("Godkendt"), ellers emnet
  const raabFor = (s) => {
    const r = (raab(s) || "").trim();
    if (r) return r;
    const u = (s.udfald || "").replace(/\.$/, "").trim();
    if (s.status !== "kommer" && /^(godkendt|vedtaget|afvist|anbefalet|udsat|forkastet|tiltrådt)$/i.test(u)) return u;
    return emne(s)?.navn || statusOrd(s);
  };
  // Berlingskes kolon-rubrik: anden halvdel i farve
  const rubrik = (t) => { const i = t.indexOf(": "); return i > 8 && i < t.length - 8 ? `${esc(t.slice(0, i + 1))} <em>${esc(t.slice(i + 2))}</em>` : esc(t); };

  // ---------- Udvalget af sager ----------
  const kommer = sager.filter((s) => s.status === "kommer" && s.dato >= idag && !s.rutine);
  const dagens = dagensSag({ sager, top, idag, valg });
  const brugt = new Set(dagens ? [dagens.id] : []), brugteTitler = new Set(dagens ? [tt(dagens)] : []);
  const tag = (liste, n) => {
    const ud = [];
    for (const s of liste) {
      if (ud.length >= n) break;
      if (brugt.has(s.id) || brugteTitler.has(tt(s))) continue;
      brugt.add(s.id); brugteTitler.add(tt(s)); ud.push(s);
    }
    return ud;
  };
  // Besluttet: de vigtigste fra de sidste tre uger, derefter ældre. Den store nyhed skiftes hver dag mellem de tre
  // vigtigste (Asger 9/12-2026: noget nyt hver dag), og den nyeste besluttede sag kommer altid med på listen.
  const graense = plus(idag, -21);
  const besluttetOrden = [...nyheder].sort((a, b) => (b.dato >= graense) - (a.dato >= graense) || (b.score || 0) - (a.score || 0));
  const ledige = besluttetOrden.filter((s) => !brugt.has(s.id) && !brugteTitler.has(tt(s)));
  const forrest = [...new Map(ledige.map((s) => [tt(s), s])).values()].slice(0, 3);
  const nyest = [...ledige].sort((a, b) => b.dato.localeCompare(a.dato) || (b.score || 0) - (a.score || 0))[0];
  const [stor, ...liste] = tag([hverDag(forrest, idag), nyest, ...besluttetOrden].filter(Boolean), 4);
  const [tekstNyhed] = tag(besluttetOrden, 1);
  // De næste dage på dagsordenen: op til fire mødedage, tre sager hver
  const slut = plus(idag, 8);
  const mødedage = [...new Set(kommer.filter((s) => s.dato < slut).map((s) => s.dato))].sort().slice(0, 4);
  const dage = mødedage.map((dato) => {
    const paa = kommer.filter((s) => s.dato === dato).sort((a, b) => (b.vaegt || 0) - (a.vaegt || 0) || (b.score || 0) - (a.score || 0));
    const udvalg = [...new Set(paa.map((s) => hvorNavn(s.udvalg)))];
    return { dato, udvalg, sager: tag(paa, 3) };
  }).filter((x) => x.sager.length);
  // Kort nyt: resten af de besluttede, nyeste først; seks vises, resten bag "Vis flere"
  const kortNyt = tag([...nyheder].sort((a, b) => b.dato.localeCompare(a.dato) || (b.score || 0) - (a.score || 0)), 42);

  // Næste møde: Dagens sags møde, hvis den er på vej, ellers det første møde med sager
  const naeste = dagens?.status === "kommer" && dagens.dato >= idag ? dagens
    : [...kommer].sort((a, b) => a.dato.localeCompare(b.dato) || (b.vaegt || 0) - (a.vaegt || 0))[0];

  // Emner: sager på dagsordenen de næste syv dage
  const tal = Object.fromEntries(ORDEN.map((id) => [id, kommer.filter((s) => s.dato < slut && (s.emner || []).includes(id)).length]));
  // I ferier og stille uger er der næsten intet på dagsordenen. Så står der, hvor mange sager emnet har haft den sidste måned, i
  // stedet for tolv gange "Ingen lige nu" (22/12-2026)
  const stille = ORDEN.filter((id) => tal[id]).length < 4, maaned = plus(idag, -30);
  const tal30 = Object.fromEntries(ORDEN.map((id) => [id, sager.filter((s) => s.dato >= maaned && s.dato <= idag && !s.rutine && (s.emner || []).includes(id)).length]));

  // ---------- Dele ----------
  const dato = `${stort(ugedag(idag))} ${lang(idag)}`;
  const oe = naeste ? `<header class="top"><a class="oe" href="${esc(url(naeste))}"><i aria-hidden="true"></i>${esc(naeste.dato === idag ? "I dag" : dageTil(idag, naeste.dato) < 7 ? stort(ugedag(naeste.dato)) : kort(naeste.dato))} <span>${esc(hvorNavn(naeste.udvalg))}</span></a></header>` : "";

  let dagensBillede = "";
  if (dagens) {
    const nat = await natPlankort(dagens, plankort, H), k = plankort.get(dagens.id);
    dagensBillede = nat
      ? `<div class="billede kortbillede"><img src="${rod}${nat}" width="1600" height="900" alt="Natkort over ${esc(k.plannavn)} med ${k.status === "F" ? "lokalplanforslagets" : "lokalplanens"} grænse tegnet op" fetchpriority="high"><p class="plan-maerke"><small>${k.status === "F" ? "Lokalplanforslag" : "Lokalplan"}</small><b>${esc(k.plannavn)}</b></p><p class="kilde-kort">Kort: © OpenStreetMap · Grænse: Plandata.dk</p></div>`
      : `<div class="foto"><img src="${esc(billedeSti(dagens))}" width="1200" height="674" alt="" fetchpriority="high"></div>`;
  }
  const naar = (s) => (s.status === "kommer" ? `${ugedag(s.dato)} ${kort(s.dato)}` : kort(s.dato));
  const dagensHtml = dagens ? `<a class="kort dagens avis" href="${esc(url(dagens))}">
        ${dagensBillede}
        <div class="pad">
          <p class="kick ${dagens.status === "kommer" ? "vin" : "indigo"}">${esc(raabFor(dagens))}</p>
          <h3>${rubrik(dagens.titel)}</h3>
          <p class="meta">${statusOrd(dagens)} ${esc(naar(dagens))} · ${esc(hvorNavn(dagens.udvalg))}</p>
        </div>
      </a>` : "";
  const ring = (n) => { const o = (226.2 * Math.min(n, 7) / 7).toFixed(1); return `<div class="ring" aria-label="${n === 0 ? "Mødet er i dag" : `${n} ${n === 1 ? "dag" : "dage"} til mødet`}">
            <svg viewBox="0 0 84 84" aria-hidden="true"><circle class="spor" cx="42" cy="42" r="36"/><circle class="fyld" cx="42" cy="42" r="36" stroke-dasharray="226.2" stroke-dashoffset="${o}"/></svg>
            <b aria-hidden="true">${n === 0 ? "I dag" : `${n}<small>${n === 1 ? "dag" : "dage"}</small>`}</b>
          </div>`; };
  const naesteHtml = naeste ? `<a class="kort pad" href="${esc(url(naeste))}">
        <p class="mrk vin"><i></i>Næste møde</p>
        <div class="nedtael">
          ${ring(dageTil(idag, naeste.dato))}
          <div><p class="titel">${esc(hvorNavn(naeste.udvalg))}</p><p class="meta">${esc(stort(ugedag(naeste.dato)))} ${esc(lang(naeste.dato))}</p></div>
        </div>
      </a>` : "";

  const storHtml = stor ? `<a class="kort avis" href="${esc(url(stor))}">
        <div class="foto"><img src="${esc(billedeSti(stor))}" width="1200" height="674" alt="" loading="lazy"></div>
        <div class="pad">
          <p class="kick indigo">${esc(raabFor(stor))}</p>
          <h3>${rubrik(stor.titel)}</h3>
          <p class="meta">${esc(hvorNavn(stor.udvalg))} · ${esc(kort(stor.dato))}</p>
        </div>
      </a>` : "";
  const listeHtml = liste.length ? `<div class="kort avis">
        <ul class="liste">
          ${liste.map((s) => `<li><a href="${esc(url(s))}"><div><p class="kick indigo">${esc(raabFor(s))}</p><b>${esc(s.titel)}</b><p class="meta">${esc(hvorNavn(s.udvalg))} · ${esc(kort(s.dato))}</p></div><div class="tb"><img src="${esc(billedeSti(s))}" alt="" loading="lazy"></div></a></li>`).join("\n          ")}
        </ul>
        <a class="alle" href="#kortnyt">Flere sager</a>
      </div>` : "";

  const ikoner = `<div class="ikoner">${ORDEN.map((id) => { const e = EMNER[id], n = stille ? tal30[id] : tal[id], t = `${n} ${n === 1 ? "sag" : "sager"}`;
    return `<a class="app ${farve(e)}" href="${sek}emne/${id}.html" aria-label="${esc(KORTNAVN[id])}, ${n ? t : "ingen lige nu"}${KORTNAVN[id] === e.navn ? "" : ` (${esc(e.navn)})`}${stille ? ", den sidste måned" : " på dagsordenen"}"><span class="ik" aria-hidden="true"><svg class="i"><use href="#e-${id}"/></svg></span><b aria-hidden="true">${KORTNAVN[id]}</b><small aria-hidden="true">${n ? t : "Ingen lige nu"}</small></a>`; }).join("")}</div>`;
  const tekstHtml = tekstNyhed ? `<a class="kort avis" href="${esc(url(tekstNyhed))}">
        <div class="pad">
          <p class="kick indigo">${esc(raabFor(tekstNyhed))}</p>
          <h3>${rubrik(tekstNyhed.titel)}</h3>
          <p class="meta">${esc(hvorNavn(tekstNyhed.udvalg))} · ${esc(kort(tekstNyhed.dato))}</p>
        </div>
      </a>` : "";

  const nyt = (s, f, meta = emne(s)?.navn) => `<a class="nyt" href="${esc(url(s))}"><p class="kick ${f}">${esc(raabFor(s))}</p><b>${esc(s.titel)}</b>${meta ? `<p class="meta">${mini(emne(s))}${esc(meta)}</p>` : ""}</a>`;
  const ugeHtml = dage.length ? `<section class="ny-sek" id="ugen" aria-labelledby="ugen-h"><div class="sek-h"><h2 id="ugen-h">De næste dage på dagsordenen</h2><a href="${sek}moeder.html">Alle møder</a></div><div class="dage">${dage.map((x) => `<div class="dag"><p class="dag-h"><span class="dag-tal num" aria-hidden="true">${d(x.dato).getUTCDate()}</span><span class="dag-tekst"><b>${esc(stort(ugedag(x.dato)))} ${esc(kort(x.dato))}</b><span>${esc(x.udvalg[0])}${x.udvalg.length > 1 ? ` og ${x.udvalg.length - 1} udvalg til` : ""}</span></span></p>${x.sager.map((s) => nyt(s, "vin")).join("")}</div>`).join("")}</div></section>` : "";
  const kortNytHtml = kortNyt.length ? `<section class="ny-sek" id="kortnyt" aria-labelledby="kortnyt-h"><div class="sek-h"><h2 id="kortnyt-h">Kort nyt</h2><a href="${sek}soeg.html">Søg i alle sager</a></div><div class="kortnyt">${kortNyt.map((s, i) => nyt(s, "indigo", `${hvorNavn(s.udvalg)} · ${kort(s.dato)}`).replace('<a class="nyt"', `<a class="nyt"${i >= 6 ? " hidden" : ""}`)).join("")}</div>${kortNyt.length > 6 ? '<button class="vis-flere" type="button" data-vis="9">Vis flere</button>' : ""}</section>` : "";

  // Bjarvik: selskaberne i kommunens egne sager (avis/selskaber.mjs). Kun København. De tre nyeste; resten på bjarvik.html.
  // Under dem kommunekassen med virksomhedernes del (avis/kommunekassen.mjs)
  const bjarvikHtml = selskaber.length ? `<section class="ny-sek" id="bjarvik" aria-labelledby="bjarvik-h"><div class="sek-h"><h2 id="bjarvik-h">Bjarvik: pengene bag byen</h2><a href="${rod}bjarvik.html">Se alle</a></div><div class="kortnyt">${selskaber.slice(0, 3).map((x) => `<a class="selskab" href="${esc(rod + x.url)}"><b>${esc(x.navn)}</b><p>${esc(x.tekst)}</p></a>`).join("")}</div><a class="kassen" href="${rod}kommunekassen.html">${minikasse()}<div><b>Kommunekassen</b><p>Virksomhederne lagde ${VIRKSOMHEDERNE.tal} i kassen i ${VIRKSOMHEDERNE.aar}.</p></div></a></section>` : "";

  const logoer = (cls) => `<a class="${cls}" href="${rod || "./"}" aria-label="Sagsvagt, forsiden"><img class="logo-nat" src="${rod}assets/sagsvagt-vandret-nat.svg" width="300" height="80" alt="Sagsvagt"><img class="logo-kalk" src="${rod}assets/sagsvagt-vandret-kalk.svg" width="300" height="80" alt="Sagsvagt"></a>`;
  // Kommunens eget natkort øverst (assets/natkort/<slug>.jpg, mobil: assets/mail/natkort/); mangler det, står toppen mørk uden billede
  const nk = (mappe) => existsSync(join(ROD, "assets", mappe, `${k.slug}.jpg`)) ? `url(${rod}assets/${mappe}/${k.slug}.jpg)` : "none";
  const natkortStil = k ? `<style>.nat-top{background-image:${nk("mail/natkort")}}@media (min-width:1000px){.nat-top{background-image:${nk("natkort")}}}</style>` : "";

  return `<!doctype html>
<html lang="da">
<head>
${hoved}
${TEMA}
<link rel="stylesheet" href="${rod}assets/avisforside.css">${natkortStil ? `\n${natkortStil}` : ""}
</head>
<body>
${krop}<a class="spring" href="#indhold">Spring til indholdet</a>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">${sprite}</svg>

${glasMenu({ rod, aktiv: k ? "k-forside" : "forside", k, esc, nat: true })}

${oe}

<main id="indhold">
  <div class="hoved-side">
    ${logoer("m-logo")}
    <div class="nat-top">
      <p class="dato">${esc(dato)}</p>
      <h1>I dag i ${esc(k?.navn || "København")}</h1>
    </div>
  </div>

  <div class="kolonner">
    <section class="kol" id="i-dag" aria-labelledby="i-dag-h">
      <h2 id="i-dag-h">Dagens sag</h2>
      ${dagensHtml}
      ${naesteHtml}
    </section>

    <section class="kol" id="besluttet" aria-labelledby="besluttet-h">
      <h2 id="besluttet-h">Besluttet</h2>
      ${storHtml || '<p class="kol-tom">Ingen nye beslutninger lige nu.</p>'}
      ${listeHtml}
    </section>

    <section class="kol" id="emner" aria-labelledby="emner-h">
      <h2 id="emner-h">Emner</h2>
      ${ikoner}
      ${tekstHtml}
      <div class="kort moedet">
        <p class="mrk"><i></i>Tilvalg</p>
        <h3 class="titel">Få også ugens sager på mail om mandagen</h3>
        <a class="knap" href="${rod}min/#mandagsmail">Slå mandagsmailen til${ikon("pil")}</a>
      </div>
    </section>
  </div>
  ${ugeHtml}
  ${bjarvikHtml}
  ${kortNytHtml}
</main>

<footer><span>${note ? `${esc(note)} ` : ""}Skrevet i almindeligt sprog af Sagsvagt ud fra kommunens egen tekst. <a href="${rod}om.html">Om Sagsvagt</a> · ${naarAaben(`<a href="${rod}erhverv.html">Erhverv</a> · `)}<a href="${rod}kommune/">Alle kommuner</a> · <a href="${rod}privatliv.html">Privatliv</a></span><span>Kort: © OpenStreetMap-bidragydere</span></footer>

<script>
/* Nattilstanden styres af glaspanelet (glasMenu) */
/* "Vis flere" under Kort nyt */
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".vis-flere");if(!b)return;var l=b.previousElementSibling.querySelectorAll(".nyt[hidden]");for(var i=0;i<l.length&&i<+b.dataset.vis;i++)l[i].hidden=false;if(l.length<=+b.dataset.vis)b.remove()});
/* Husk kommunen: har man valgt en anden kommune, står vejen dertil øverst */
try{var K="svKommune";document.addEventListener("click",function(e){var a=e.target.closest("a[data-kommune]");if(a)localStorage.setItem(K,JSON.stringify({s:a.dataset.kommune,n:a.textContent}))});var v=JSON.parse(localStorage.getItem(K)||"null");if(v&&/^[a-z-]+$/.test(v.s)&&v.s!==${JSON.stringify(k?.slug || "koebenhavn")}){var p=document.createElement("p"),l=document.createElement("a");p.className="din-kommune";l.href=${rod ? `${JSON.stringify(rod)}+` : ""}(v.s==="koebenhavn"?"index.html":"kommune/"+v.s+".html");l.textContent="Gå til din kommune: "+v.n;p.appendChild(l);document.querySelector(".hoved-side").prepend(p)}}catch(e){}
</script>
${efter}
</body>
</html>
`;
}
