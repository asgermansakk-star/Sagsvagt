// Appens dele som HTML (24/12-2026). Udseendet står i assets/app.css, ikonerne i avis/ikoner.mjs. Forbilledet er appens Dele.swift og AvisSkaerm.swift.
import { EMNER } from "./beriget.mjs";
import { IKONER } from "./ikoner.mjs";

const MD = ["jan.", "feb.", "marts", "april", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
export const esc = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const kortDato = (iso) => `${+iso.slice(8, 10)}.\u00a0${MD[+iso.slice(5, 7) - 1]}`;
export const appIkon = (n) => `<svg class="a-ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="${IKONER[n]}"/></svg>`;
export const emneNavn = (e) => EMNER[e]?.navn || "";

// Emnefotos går igen på hundredvis af sager. Kun kort og fotos af selve stedet kommer med
export const egetBillede = (b) => (b && !b.startsWith("assets/emner/") ? b : "");

// Udfaldet i ét ord, men kun når kommunens sætning utvetydigt handler om sagen selv. Ellers "Besluttet" (som Udfald.swift)
export function udfaldKort(s) {
  if (s.st === "kommer") return "På vej";
  if (s.st !== "besluttet") return "Behandlet";
  const m = String(s.ud || "").match(/^(Indstillingen|Sagen|Medlemsforslaget|Forslaget)(?: blev|s blev)?(?: herefter)? (godkendt|vedtaget|udsat|trukket|taget til efterretning|forkastet)\b/i);
  if (!m) return "Besluttet";
  const o = m[2].toLowerCase(), indstilling = m[1].toLowerCase() === "indstillingen";
  if (/godkendt|vedtaget/.test(o)) return /ikke|afslag|afvis/i.test(s.t) || /ikke|afslag/i.test(s.kt || "") || /^Medlemsforslag/i.test(s.kt || "") && indstilling ? "Besluttet" : "Vedtaget";
  if (o === "forkastet") return indstilling ? "Indstillingen stemt ned" : "Stemt ned";
  return o === "taget til efterretning" ? "Taget til efterretning" : o[0].toUpperCase() + o.slice(1);
}
export const tegn = (st) => `<i class="a-tegn ${st === "besluttet" ? "besluttet" : st === "behandlet" ? "behandlet" : ""}" aria-hidden="true"></i>`;
export const meta = (s, dele) => `<span class="a-meta">${tegn(s.st)}<span class="a-dele">${dele.filter(Boolean).map((d) => `<span>${esc(d)}</span>`).join("")}</span></span>`;
const sagsmeta = (s) => meta(s, [`${udfaldKort(s)} ${kortDato(s.dato)}`, s.u]);
const emne = (s) => emneNavn((s.et || [])[0] || (s.e || [])[0]);

export const sagsraekke = (s, rod = "") => `<li><a class="a-sag" href="${rod}${s.url}"><span>${emne(s) ? `<span class="a-emne">${emne(s)}</span>` : ""}<span class="a-raekke">${esc(s.t)}</span>${sagsmeta(s)}</span>${egetBillede(s.b) ? `<img src="${rod}${s.b}" width="76" height="76" loading="lazy" alt="">` : ""}</a></li>`;
export const sagsliste = (l, rod = "") => `<ul class="a-sager">${l.map((s) => sagsraekke(s, rod)).join("")}</ul>`;
export const topsag = (s, rod = "") => `<a class="a-top-sag" href="${rod}${s.url}">${egetBillede(s.b) ? `<img src="${rod}${s.b}" width="640" height="360" alt="">` : ""}<span>${emne(s) ? `<span class="a-emne">${emne(s)}</span>` : ""}<span class="a-forside">${esc(s.t)}</span>${sagsmeta(s)}</span></a>`;
export const overskrift = (t, href = "", n = 2) => `<h${n} class="a-afsnit">${href ? `<a href="${href}">${esc(t)}${appIkon("videre")}</a>` : esc(t)}</h${n}>`;
export const raekker = (l) => `<ul class="a-raekker">${l.map(([t, href]) => `<li><a href="${href}">${esc(t)}${appIkon("videre")}</a></li>`).join("")}</ul>`;

// Toppen af avisen: den vigtigste sag, og tre til, så toppen ikke er ét møde. Samme regnestykke som appens Redaktion.swift uden egne valg
// foto: topsagen skal have sit eget billede. blandet: et nyt emne på hver sag
export function avisTop(sager, idag, { foto = false, blandet = false } = {}) {
  const dag = (d) => Date.parse(d) / 864e5, holdt = sager.filter((s) => s.st !== "kommer" && !s.r);
  const nyeste = holdt.reduce((m, s) => (s.dato > m ? s.dato : m), ""), graense = Math.min(dag(idag), dag(nyeste)) - 28;
  const v = (s) => (s.v || 0) * 6 + Math.min((s.et || []).length, 2) * 8 - Math.max(0, dag(idag) - dag(s.dato)) * 0.35 + (egetBillede(s.b) ? 3 : 0);
  const l = holdt.filter((s) => dag(s.dato) >= graense).sort((a, b) => v(b) - v(a) || (a.dato < b.dato ? 1 : a.dato > b.dato ? -1 : a.id < b.id ? -1 : 1));
  const top = (foto && l.find((s) => egetBillede(s.b))) || l[0], e = (s) => (s.et || s.e || [])[0] || s.id, set = new Set([e(top)]);
  const resten = l.filter((s) => s !== top && (!blandet || (!set.has(e(s)) && set.add(e(s))))), andre = resten.filter((s) => s.u !== top?.u).slice(0, 2);
  return { top, naeste: [...andre, ...resten.filter((s) => !andre.includes(s))].slice(0, 3) };
}

export const ordmaerke = (rod, hjem) => `<a class="a-ord" href="${hjem}" aria-label="Sagsvagt"><img class="l" src="${rod}assets/sagsvagt-ord-lys.svg" width="116" height="30" alt=""><img class="m" src="${rod}assets/sagsvagt-ord-moerk.svg" width="116" height="30" alt=""></a>`;
export const hoved = (rod, hjem, links) => `<header class="a-w a-top">${ordmaerke(rod, hjem)}<nav aria-label="Hovedmenu">${links.map(([t, h]) => `<a href="${h}">${esc(t)}</a>`).join("")}</nav></header>`;
