// Møder som en rolig kalenderliste (Asger 6/12-2026: "Møder siden skal laves om").
// Møderne står uge for uge; hver dag er ét kort med datoen i samme brik som forsidens "De næste dage",
// og under hvert møde står de vigtigste punkter som en kort liste med små billeder i stedet for seks store tegninger.
// Bruges af Københavns side (avis/byg.mjs) og de andre kommuners (avis/udgave.mjs).

const DAGE = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const d = (iso) => new Date(iso + "T12:00:00Z");
const plus = (iso, n) => new Date(d(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const mandag = (iso) => plus(iso, -((d(iso).getUTCDay() + 6) % 7));
const ugeNr = (iso) => { const t = d(plus(iso, 3 - ((d(iso).getUTCDay() + 6) % 7))); const jan4 = d(`${t.getUTCFullYear()}-01-04`); return 1 + Math.round((t - jan4) / 864e5 / 7 - ((jan4.getUTCDay() + 6) % 7 - 3) / 7); };
const PUNKTER = 4;
// Seneste møder fyldte 20.000 px på telefonen (Asger 9/12-2026): de tre nyeste står åbne, de ældre er én linje med udvalget og
// antallet af punkter, som folder ud. Alt står stadig i HTML'en, så søgemaskiner og browsere uden JavaScript ser det hele.
const AABNE_SENESTE = 3;

/**
 * @param {object} o
 * @param {Array} o.kommende  møder fra i dag og frem, sorteret
 * @param {Array} o.seneste   møder de seneste tre uger, nyeste først
 * @param {string} o.idag     ISO-dato
 * @param {Function} o.esc
 * @param {Function} o.href   sag → link til sagen
 * @param {Function} o.billede sag → billedets sti
 * @param {Function} [o.billedeAttr] sag → src, srcset og sizes til billedet (små udgaver, avis/smaabilleder.mjs); ellers src fra billede
 * @param {Function} o.tag    sag → emnemærkets html eller ""
 * @param {Function} o.navn   møde → udvalgets navn som html (gerne et link)
 * @param {Function} o.mere   møde → "Se alle sager fra …"-link eller ""
 * @param {string} [o.kalender] link til kalenderfilen med alle møder
 * @param {string} [o.hentet] linjen om, hvornår der sidst er hentet (hentetLinje i avis/friskhed.mjs), når det er længe siden
 */
// veje: [[href, navn]] til resten af Møder-fanen (udvalg, politikerne, høringer), som piller øverst (Asger 7/12-2026, én menu)
export function moedeListe({ kommende, seneste, idag, esc, href, billede, billedeAttr, tag, navn, mere, kalender, veje = [], hentet = "" }) {
  const punkt = (s) => `<li><a class="mo-p${billede(s) ? "" : " uden"}" href="${href(s)}">${billede(s) ? `<img ${billedeAttr ? billedeAttr(s) : `src="${billede(s)}"`} alt="" loading="lazy" width="96" height="54">` : ""}<span class="mo-p-t">${tag(s)}<b>${esc(s.titel)}</b>${s.status === "besluttet" && s.udfald ? `<small>${esc(s.udfald)}</small>` : ""}</span></a></li>`;
  const moede = (m, h = 4, fold = "") => {
    const vis = m.sager.filter((s) => !s.rutine).slice(0, PUNKTER), rutine = m.sager.filter((s) => s.rutine).length, flere = m.sager.length - vis.length - rutine;
    const nBesl = m.sager.filter((s) => s.status === "besluttet").length;
    const meta = m.dato >= idag ? `${m.antal} ${m.antal === 1 ? "punkt" : "punkter"} på dagsordenen`
      : m.referat ? `Referat${nBesl ? ` · ${nBesl} ${nBesl === 1 ? "beslutning" : "beslutninger"}` : ""}` : "Vi har ikke fået referatet endnu";
    const rest = [flere && `${flere} ${flere === 1 ? "sag" : "sager"} mere`, rutine && `${rutine} ${rutine === 1 ? "rutinesag" : "rutinesager"}`].filter(Boolean).join(" og ");
    if (fold) return `<details class="mo-m mo-fold"${fold === "aaben" ? " open" : ""}>
      <summary><h${h}>${navn(m).replace(/<[^>]+>/g, "")}</h${h}><span class="mo-antal">${m.antal} ${m.antal === 1 ? "punkt" : "punkter"}</span></summary>
      <p class="mo-meta">${meta} · <a href="${esc(m.url)}" rel="nofollow">${m.referat ? "Referatet" : "Dagsordenen"} hos kommunen</a></p>
      ${vis.length ? `<ol class="mo-pl">${vis.map(punkt).join("")}</ol>` : ""}
      ${rest || mere(m) ? `<p class="mo-mere">${rest}${rest && mere(m) ? " · " : ""}${mere(m)}</p>` : ""}
    </details>`;
    return `<article class="mo-m">
      <h${h}>${navn(m)}</h${h}>
      <p class="mo-meta">${meta} · <a href="${esc(m.url)}" rel="nofollow">${m.referat ? "Referatet" : "Dagsordenen"} hos kommunen</a></p>
      ${vis.length ? `<ol class="mo-pl">${vis.map(punkt).join("")}</ol>` : ""}
      ${rest ? `<p class="mo-mere">${rest}${mere(m) ? ` · ${mere(m)}` : ""}</p>` : ""}
    </article>`;
  };
  const dage = (liste, h = 4, fold = false) => {
    const pr = new Map();
    let nr = 0; // fold: møderne tælles i rækkefølge, så de første AABNE_SENESTE står åbne
    for (const m of liste) (pr.get(m.dato) || pr.set(m.dato, []).get(m.dato)).push(m);
    return [...pr].map(([dato, ms]) => `<section class="mo-dag${dato === idag ? " i-dag" : ""}">
    <p class="mo-d"><span class="mo-d-tal num">${d(dato).getUTCDate()}</span><span class="mo-d-tekst"><b>${dato === idag ? "I dag" : dato === plus(idag, 1) ? "I morgen" : DAGE[d(dato).getUTCDay()][0].toUpperCase() + DAGE[d(dato).getUTCDay()].slice(1)}</b><span>${d(dato).getUTCDate()}. ${MDR[d(dato).getUTCMonth()]}</span></span></p>
    <div class="mo-dm">${ms.map((m) => moede(m, h, fold ? (nr++ < AABNE_SENESTE ? "aaben" : "lukket") : "")).join("")}</div>
  </section>`).join("\n");
  };
  // Kommende møder uge for uge: Denne uge, Næste uge, så ugenummeret
  const uger = new Map();
  for (const m of kommende) (uger.get(mandag(m.dato)) || uger.set(mandag(m.dato), []).get(mandag(m.dato))).push(m);
  const ugeNavn = (man) => man === mandag(idag) ? "Denne uge" : man === plus(mandag(idag), 7) ? "Næste uge"
    : `Uge ${ugeNr(man)}<span> · ${d(man).getUTCDate()}.${d(man).getUTCMonth() === d(plus(man, 4)).getUTCMonth() ? "" : ` ${MDR[d(man).getUTCMonth()].slice(0, 3)}.`}–${d(plus(man, 4)).getUTCDate()}. ${MDR[d(plus(man, 4)).getUTCMonth()].slice(0, 3)}.</span>`;
  const n = (x) => `<span class="mo-tal">${x}</span>`;
  return `<nav class="mo-vaelg" aria-label="Møder">
    <a href="#kommende">Kommende ${n(kommende.length)}</a><a href="#seneste">Seneste ${n(seneste.length)}</a>${veje.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join("")}
    ${kalender ? `<a class="mo-kal" href="${kalender}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>Føj alle møder til din kalender</a>` : ""}
  </nav>
  ${hentet}<h2 class="mo-gh" id="kommende">Kommende møder</h2>
  ${kommende.length ? [...uger].map(([man, ms]) => `<h3 class="mo-uge">${ugeNavn(man)}</h3>\n${dage(ms)}`).join("\n") : `<p class="intro">${hentet ? "Vi har ingen dagsordener til kommende møder." : "Der er ingen offentliggjorte dagsordener til kommende møder lige nu."}</p>`}
  <h2 class="mo-gh" id="seneste">Seneste møder</h2>
  ${seneste.length ? dage(seneste, 3, true) : `<p class="intro">Ingen møder de seneste tre uger.</p>`}`;
}
