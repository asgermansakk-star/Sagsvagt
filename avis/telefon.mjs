// Telefonen og computeren på landingssiden, tegnet som i App Store-billederne (Asger 27/12-2026). Udseendet står i assets/telefon.css.
// Siderne i dem er HTML med dagens rigtige sager, ikke skærmbilleder. De er billeder af appen og ikke til at trykke på: alt inde i dem er
// gemt for skærmlæsere og tastatur, og de rigtige links står ved siden af.
import { appIkon, esc } from "./appdele.mjs";

const FANER = [["avis", "Avisen"], ["naer", "Nær dig"], ["foelger", "Følger"], ["profil", "Profil"], ["soeg", "Søg"]];
export const faner = (her, l = FANER) => `<div class="faner" aria-hidden="true">${l.map(([i, t]) => `<span${t === her ? ' class="her"' : ""}>${appIkon(i)}${t}</span>`).join("")}</div>`;
const LAG = '<i class="lag3"></i>'.repeat(7);
const STATUS = '<div class="stat"><span>09.41</span><svg viewBox="0 0 72 20"><rect y="11" width="3.4" height="5" rx="1"/><rect x="5" y="8.500" width="3.400" height="7.500" rx="1"/><rect x="10" y="6" width="3.400" height="10" rx="1"/><rect x="15" y="3.500" width="3.400" height="12.500" rx="1"/><path d="M32 6.200c2.300 0 4.400.9 6 2.400l1.200-1.300A10.500 10.500 0 0 0 32 4.400c-2.800 0-5.300 1.100-7.200 2.900L26 8.600a8.700 8.700 0 0 1 6-2.400Zm0 3.700c1.300 0 2.500.5 3.400 1.400l1.300-1.300A6.800 6.800 0 0 0 32 8.100c-1.800 0-3.500.7-4.700 1.900l1.300 1.300c.9-.9 2.100-1.400 3.400-1.400Zm0 3.500-2 2 2 2 2-2-2-2Z"/><rect x="45" y="3.500" width="24" height="12.500" rx="4"/><rect x="70" y="7.500" width="1.800" height="4.500" rx=".9"/></svg></div>';
/** Links og dovne billeder giver ingen mening inde i et billede af appen */
const dod = (h) => h.replace(/<a (class="[^"]*" )?href="[^"]*"/g, (m, k) => `<span ${k || ""}`.trimEnd()).replace(/<\/a>/g, "</span>").replace(/ fetchpriority="high"/g, "");
/** ind: skærmens HTML. loeft: { h, k, stil }. fane: hvor i appen man er. drej: [x, y, z] i grader */
export function telefon({ ind, fane = "Avisen", loeft = null, drej = [0, 0, 0], k = "" }) {
  return `<div class="tel ${k}" style="--rx:${drej[0]}deg;--ry:${drej[1]}deg;--rz:${drej[2]}deg" aria-hidden="true" inert><div class="z"><div class="k">${LAG}<div class="sk">${STATUS}<b class="oe"></b>${dod(ind)}${faner(fane)}</div>${loeft ? `<div class="loeft ${loeft.k || ""}" style="${loeft.stil}">${dod(loeft.h)}</div>` : ""}</div></div></div>`;
}
export function computer({ ind, adresse, drej = [0, 0, 0], k = "" }) {
  return `<div class="pc ${k}" style="--rx:${drej[0]}deg;--ry:${drej[1]}deg;--rz:${drej[2]}deg" aria-hidden="true" inert><div class="z"><div class="k">${LAG}<div class="sk"><div class="bar"><i></i><i></i><i></i><span>${esc(adresse)}</span></div><div class="in">${dod(ind)}</div></div></div></div></div>`;
}
export const TILBAGE = `<span class="tilbage">${appIkon("videre")}</span>`;
export const AI = `<small>${appIkon("ai")}AI</small>`;
const prik = (n) => "<i></i>".repeat(n);
/** En sag, de var uenige om. s er en sag, som avisen bruger den (lille() i avis/avisen.mjs) */
export const uenighed = (s, dato) => { const [ja, nej, ordet] = s.h; return `<div class="uenig"><span class="a-raekke">${esc(s.t)}</span><span class="a-meta"><i class="a-tegn besluttet"></i><span class="a-dele"><span>${esc(s.o)} ${dato}</span><span>${esc(s.u)}</span></span></span><div class="st"><div><b>${ja}</b> ${ordet}<i>${prik(ja)}</i></div><div class="nej"><b>${nej}</b> imod<i>${prik(nej)}</i></div></div></div>`; };
