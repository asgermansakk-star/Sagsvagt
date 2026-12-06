// Emneoversigten som kort (Asger 6/12-2026: "Skal være mere overskuelig at se på").
// Før stod hvert emne med fire sager i fed skrift og udvalget på egen linje, så siden blev en tæt mur af tekst.
// Nu er hvert emne ét kort med de tre nyeste sager: overskriften først, og hvor og hvornår på én dæmpet linje under.
// Bruges af Københavns emneside (avis/byg.mjs) og de andre kommuners (avis/udgave.mjs).

const PIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const VIS = 3;

/**
 * @param {object} o
 * @param {object} o.emner   EMNER fra avis/beriget.mjs
 * @param {object} o.prEmne  emne-id → sager (nyeste først)
 * @param {Function} o.unik  fjerner sager med samme titel
 * @param {string} o.rod     sti til roden fra emne/
 * @param {Function} o.esc
 * @param {Function} o.hvor  sag → udvalg eller bydel som tekst
 * @param {Function} o.dato  ISO-dato → "10. december"
 */
export function emneGitter({ emner, prEmne, unik, rod, esc, hvor, dato }) {
  return `<div class="ek-gitter">${Object.entries(emner).map(([id, e]) => {
    const alle = prEmne[id] || [], vis = unik(alle).slice(0, VIS);
    return `<section class="ek" aria-labelledby="em-${id}">
  <h2 id="em-${id}" class="ek-h"><a href="${id}.html">${esc(e.navn)}${PIL}</a></h2>
  ${vis.length ? `<ul class="ek-l">${vis.map((s) => `<li><a href="${rod}${s.url}"><b>${esc(s.titel)}</b><small>${esc(hvor(s))} · ${dato(s.dato)}</small></a></li>`).join("")}</ul>`
    : `<p class="ek-tom">Ingen sager om ${esc(e.navn.toLowerCase())} endnu.</p>`}
  ${alle.length > vis.length ? `<a class="ek-alle" href="${id}.html">Alle ${alle.length.toLocaleString("da-DK")} sager</a>` : ""}
</section>`;
  }).join("\n")}</div>`;
}
