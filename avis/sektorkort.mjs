// Sektorkortene på forsiden og i sektor/ (Asger 22/12-2026: "Kombiner A3 og C3"). Kortet har sektorens farve, og det grå
// foto er ganget ind i farven, så hvert kort kun har én farve. Kortet løber altid ned i sort, ens i lys og mørk tilstand
// (Asger 22/12-2026: "sektorerne altid løber ned i sort istedet for at nattilstand er sort og lys er hvid"). sektorens snit
// står i en ring, der er fyldt så langt som tallet ud af 100. Farverne står i avis/sektor-farver.json.
//
// Det store tal er sektorens udvikling over den seneste måned i procent, når avis/sektor-maaned.json findes. Den fil laves
// ikke endnu: der er ingen kurskilde, vi må bruge (Bjarviks kurser kommer fra stockanalysis, og der er ingen licens til
// kurser, 21/12). Uden filen viser kortet sektorens snit af vores point som før. Filens form:
//   { "kilde": "…", "kilde_url": "https://…", "fra": "2026-11-21", "til": "2026-12-21", "sektorer": { "<slug>": 0.042 } }
// Retningen står som + eller − og en pil, aldrig kun som farve. Ingen investeringsråd: kun tallet og perioden.

const MD = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
const dato = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd}. ${MD[m - 1]}`; };
export const periode = (m) => `${dato(m.fra)}–${dato(m.til)}`;

// 0.042 → "+4,2 %", -0.013 → "−1,3 %", 0 → "0,0 %"
export function procent(x) {
  const n = Math.round(x * 1000) / 10;
  const t = Math.abs(n).toFixed(1).replace(".", ",");
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${t} %`;
}
const retning = (x) => { const n = Math.round(x * 1000); return n > 0 ? "op" : n < 0 ? "ned" : ""; };
const PIL = {
  op: '<svg class="ak-pil" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5 4 17h16z"/></svg>',
  ned: '<svg class="ak-pil" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19 4 7h16z"/></svg>',
};

// Kortets farver som CSS-variabler: fladen (sektorens farve), ringen om tallet (farven blandet med hvid) og scenen
// (fladen bag kortene på forsiden, næsten sort med en smule af farven). snit: tallet i ringen, når kortet viser snittet.
const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
const bland = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t));
export function kortFarver(c, farver) {
  const f = c?.forloeb?.maettet;
  if (!f || !farver.forloeb_bund || !farver.scene_bund) throw new Error("sektor-farver.json mangler forloeb");
  return { flade: f, ring: hex(bland([255, 255, 255], rgb(f), farver.ring_hvid)), scene: hex(bland(rgb(f), rgb(farver.scene_bund), farver.scene_andel)) };
}
export function kortStil(c, farver, snit) {
  const k = kortFarver(c, farver);
  return `--ak-f:${k.flade};--ak-ring:${k.ring};--ak-scene:${k.scene}` + (Number.isFinite(snit) ? `;--v:${snit}` : "");
}

// Det store tal med etiket og skjult tekst til skærmlæsere
export function tal(x, maaned) {
  const p = maaned?.sektorer?.[x.slug];
  if (typeof p === "number" && Number.isFinite(p)) {
    const r = retning(p), ord = r === "op" ? "steg" : r === "ned" ? "faldt" : "stod stille";
    return `<small class="ak-maerke">${periode(maaned)}</small>
    <span class="ak-tal maaned"${r ? ` data-retning="${r}"` : ""}><b aria-hidden="true">${r ? PIL[r] : ""}${procent(p)}</b><span class="skjult">Sektoren ${ord} ${procent(Math.abs(p)).replace(/^\+/, "")} fra ${dato(maaned.fra)} til ${dato(maaned.til)}</span></span>`;
  }
  return `<small class="ak-maerke">Bjarviks snit · ${x.antal} aktier</small>
    <span class="ak-tal snit"><b>${x.snit}</b></span>`;
}

// Med TradingView slået til (Asger 22/12-2026: "Gratis fra trading view for nu") viser kortet indeksets graf over en måned.
// Widgetten skriver selv dagens ændring i procent over grafen. Det tal er ikke månedens, så der står "I dag" over tallet og
// "En måned" under grafen, og månedens procent står ikke som tal nogen steder.
// Hele kortet. sti: link til sektorsiden; rod: sti til assets; tv: { slug: [symbol, navn] } til TradingView-grafen.
export function sektorKort({ x, farver, maaned, tv, sti, rod, esc }) {
  const t = tv?.[x.slug], maanedstal = Number.isFinite(maaned?.sektorer?.[x.slug]);
  return `<li class="ak" style="${kortStil(farver.sektorer[x.slug], farver, maanedstal ? null : x.snit)}">
  <a href="${sti}${x.slug}.html">
    <span class="ak-top"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/></svg>Sektor</span>
    <img class="ak-foto" src="${rod}assets/sektorer/${x.slug}-480.webp" srcset="${rod}assets/sektorer/${x.slug}-480.webp 480w, ${rod}assets/sektorer/${x.slug}-960.webp 960w" sizes="300px" width="480" height="320" alt="" loading="lazy" decoding="async">
    ${tal(x, maaned)}
    <b class="ak-titel">${esc(x.navn)}</b>
    ${t ? `<small class="ak-dag">I dag</small><span class="ak-tv" data-sym="${esc(t[0])}" data-tema="dark" data-h="144" aria-hidden="true"></span><small class="ak-idx"><b>En måned</b> · ${esc(t[1])}</small>` : ""}
    <span class="ak-knap">Se aktierne</span>
  </a></li>`;
}

// Noten under kortene: kun kilden til tallet (Asger 22/12-2026: ingen forklarende tekst)
export function note(maaned, esc) {
  if (!maaned) return "";
  return `Kilde: ${maaned.kilde_url ? `<a href="${esc(maaned.kilde_url)}" rel="noopener nofollow" target="_blank">${esc(maaned.kilde)}</a>` : esc(maaned.kilde)}. `;
}
