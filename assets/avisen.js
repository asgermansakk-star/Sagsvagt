// Avisen på hjemmesiden, som den er i appen (Asger 27/12-2026: "Avisen skal lige ændres til avisen som i appen").
// Det samme regnestykke og den samme rækkefølge som appens Redaktion.swift og AvisSkaerm.swift: topsagen, tre til, Sig din mening, Bjarvik,
// På vej, Her var de uenige og Besluttet. Filen bruges begge steder: avis/avisen.mjs skriver siden med den, så den kan læses uden
// JavaScript, og i browseren tegner den siden om, når man vælger et emne, eller når man er logget ind og har egne emner.
// Sagerne (assets/avis.json) har kun det, forsiden skal bruge: i id, w adresse, t overskrift, u udvalg, d dato, s tegn, o ord, E emner,
// T emner i overskriften, v vægt, b eget billede, B topbillede, h [for, imod, ord], n samme sag, x tekst til egne ord.

const MD = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const UGE = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const NB = "\u00a0";
const tid = (iso) => Date.parse(`${iso}T12:00:00Z`);
export const dageFra = (iso, fra) => Math.round((tid(iso) - tid(fra)) / 864e5);
export const plus = (iso, n) => new Date(tid(iso) + n * 864e5).toISOString().slice(0, 10);
export const esc = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const maaned = (iso) => MD[+iso.slice(5, 7) - 1], aar = (iso, idag) => (iso.slice(0, 4) === idag.slice(0, 4) || Math.abs(dageFra(iso, idag)) < 180 ? "" : ` ${iso.slice(0, 4)}`);
export const kortDag = (iso, idag) => `${+iso.slice(8)}.${NB}${maaned(iso).length <= 4 ? maaned(iso) : `${maaned(iso).slice(0, 3)}.`}${aar(iso, idag)}`;
export const helDag = (iso, idag) => `${+iso.slice(8)}.${NB}${maaned(iso)}${aar(iso, idag)}`;
export const langDag = (iso, idag) => { const t = `${UGE[new Date(tid(iso)).getUTCDay()]} ${helDag(iso, idag)}`; return t[0].toUpperCase() + t.slice(1); };
/** Fristen på en høring, som appen siger den */
export function fristTekst(frist, idag) {
  if (!frist) return "Åben nu";
  const n = dageFra(frist, idag);
  return n <= 0 ? "Svar senest i dag" : n === 1 ? "Svar senest i morgen" : `Svar senest ${helDag(frist, idag)}`;
}
// ---------- Udgaverne (avis/udgaver.mjs) ----------
export const TIDER = { alle: [6, 11, 16, 20], stille: [8, 13, 19] };
const PAASKE = {};
/** Påskedag (Gauss' regel i Butchers form) */
function paaske(aar) {
  if (PAASKE[aar]) return PAASKE[aar];
  const a = aar % 19, b = Math.floor(aar / 100), c = aar % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return (PAASKE[aar] = `${aar}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`);
}
/** Weekend, helligdage og dagene fra juleaften til nytår: tre udgaver i stedet for fire */
export function stilleDag(dag) {
  const u = new Date(tid(dag)).getUTCDay(), md = dag.slice(5); if (u === 0 || u === 6 || md >= "12-24" || md === "01-01" || md === "06-05") return true;
  return [-3, -2, 1, 39, 50].includes(dageFra(dag, paaske(+dag.slice(0, 4))));
}
/** Klokken i Danmark, "2027-01-01T08:00" */
export const danskTid = (d = new Date()) => d.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }).replace(" ", "T").slice(0, 16);
export const udgaveNu = (udgaver, nu) => (udgaver || []).filter((u) => u.fra <= nu).at(-1) || null;
/** Udgaverne med Asgers bytte fra Redaktionen (api/byttet.php): { "2027-01-01T08:00": { top, ny } }. Den næste udgave viser de historier, der rykker ned,
    så de følger med. findes: er sagen her stadig? Et bytte til en sag, der er væk, gælder ikke */
export function medByt(udgaver, byt, findes = () => true) {
  let foer = null;
  return (udgaver || []).map((u) => {
    const r = byt?.[u.fra] || {}, ny = { ...u }; for (const f of ["top", "ny"]) if (r[f] && findes(r[f])) ny[f] = r[f];
    if (foer) { if (u.forrige) ny.forrige = foer.ny.top; if (u.tredje && u.tredje === foer.u.ny) ny.tredje = foer.ny.ny; }
    foer = { u, ny }; return ny;
  });
}
/** Hvor mange skift, der har været siden dagen efter det nyeste møde. "Til dig" går videre i sine egne sager med det */
export function skiftSiden(dag, nu) {
  let n = 0; for (let d = plus(dag, 1), i = 0; d <= nu.slice(0, 10) && i < 60; d = plus(d, 1), i++) n += (stilleDag(d) ? TIDER.stille : TIDER.alle).filter((t) => `${d}T${String(t).padStart(2, "0")}:00` <= nu).length;
  return Math.max(0, n - 1);
}

/** Tal og enhed holder sammen, og et kort ord står ikke alene på sidste linje (Typografi.swift) */
export function sat(tekst) {
  let t = String(tekst || "").replace(/ - /g, " – ")
    .replace(/(\d) (?=(?:m²|m2|km|m|ha|kr|mio|mia|pct|procent|ton|år|uger?|dage?|måneder|timer|meter|boliger?|stemmer)(?![\p{L}\d]))/gu, `$1${NB}`)
    .replace(/(mi[oa]\.) (?=kr)/g, `$1${NB}`).replace(/(\d{1,2}\.) (?=(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec))/g, `$1${NB}`).replace(/(§|nr\.|ca\.|kl\.) (?=\d)/g, `$1${NB}`);
  const i = t.lastIndexOf(" "); if (t.length <= 26 || i < 0) return t;
  const ord = t.length - i - 1, foer = t.slice(0, i).split(" ").pop().length;
  return ord <= 6 && foer + ord <= 14 ? t.slice(0, i) + NB + t.slice(i + 1) : t;
}

// ---------- Hvad står hvor (Redaktion.swift) ----------
const nyest = (a, b) => (a.d !== b.d ? (a.d > b.d ? -1 : 1) : (b.v || 0) - (a.v || 0) || (a.i < b.i ? -1 : 1));
const afgjort = (s) => s.s === "besluttet";
const klar = (t) => ` ${String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Ordet står som et ord eller som begyndelsen på et ("parkering" findes i "parkeringspladser") */
const harOrd = (tekst, ord) => tekst.includes(` ${klar(ord).trim()}`);
export const tomt = (v) => !v || !(v.emner?.length || v.ord?.length || v.udvalg?.length);
/** valg: { emner, ord, udvalg }. Uden valg er det hele kommunen, og så bestemmer udgaven toppen. skift: "Til dig" går to sager frem ved hvert skift.
    hoeringer: de høringer, en udgave kan pege på */
export function forside(sager, moeder, valg, idag, { udgave = null, skift = 0, hoeringer = [] } = {}) {
  const alt = tomt(valg), emner = new Set(valg?.emner || []), ord = valg?.ord || [], udvalg = new Set(valg?.udvalg || []), traef = new Map();
  const mine = sager.filter((s) => {
    if (alt) return true;
    const t = ord.length ? klar(`${s.t} ${s.x || ""}`) : "", n = (s.E || []).filter((e) => emner.has(e)).length + 2 * ord.filter((o) => harOrd(t, o)).length + (udvalg.has(s.u) ? 2 : 0);
    traef.set(s.i, n); return n > 0;
  });
  const vaegt = (s) => {
    const iTitel = (s.T || []).filter((e) => !emner.size || emner.has(e)).length + (ord.length ? ord.filter((o) => harOrd(klar(s.t), o)).length : 0);
    return (s.v || 0) * 6 + Math.min(traef.get(s.i) || 0, 3) * 4 + Math.min(iTitel, 2) * 8 - Math.max(0, dageFra(idag, s.d)) * 0.35 + (s.b ? 3 : 0);
  };
  // Den samme sag behandles i flere udvalg. Kun den nyeste behandling står på forsiden
  const ens = new Map(); for (const s of mine) { const g = ens.get(s.n); if (!g || nyest(s, g) < 0) ens.set(s.n, s); }
  const alle = [...ens.values()].sort(nyest), holdt = alle.filter((s) => s.s !== "kommer"), nyeste = holdt[0]?.d || idag, graense = plus(nyeste < idag ? nyeste : idag, -28);
  const aktuelle = holdt.filter((s) => s.d >= graense), efter = aktuelle.map((s) => [s, vaegt(s)]).sort((a, b) => b[1] - a[1] || nyest(a[0], b[0])).map(([s]) => s);
  if (skift && !alt) { const l = efter.splice(0, 16), n = (2 * skift) % Math.max(1, l.length); efter.unshift(...l.slice(n), ...l.slice(0, n)); }
  const lagt = alt && udgave && sager.find((s) => s.i === udgave.top);
  const top = lagt || efter[0], resten = efter.filter((s) => s !== top), andre = resten.filter((s) => s.u !== top?.u).slice(0, 2), valgte = [...andre, ...resten.filter((s) => !andre.includes(s))].slice(0, 3);
  const hoering = lagt && udgave.hoering && hoeringer.find((h) => h.url === udgave.hoering);
  const naeste = lagt ? [udgave.ny, udgave.tredje, udgave.hoering, udgave.forrige].map((i) => i && (hoering && i === udgave.hoering ? { i, w: i, t: hoering.titel, frist: hoering.frist, E: [] } : sager.find((s) => s.i === i))).filter((s, i, l) => s && s !== lagt && l.indexOf(s) === i) : [];
  for (const s of valgte) if (naeste.length < 3 && !naeste.includes(s)) naeste.push(s);
  const brugt = new Set([top, ...naeste].filter(Boolean).map((s) => s.i));
  const uenige = aktuelle.filter((s) => !brugt.has(s.i) && s.h && Math.min(s.h[0], s.h[1]) * 10 >= s.h[0] + s.h[1]).slice(0, 3); for (const s of uenige) brugt.add(s.i);
  const flere = aktuelle.filter((s) => !brugt.has(s.i) && afgjort(s)), besluttet = flere.slice(0, 6), grupper = new Map();
  for (const s of mine) if (s.s === "kommer" && s.d >= idag) { const n = `${s.d}|${s.u}`; grupper.set(n, [...(grupper.get(n) || []), s]); }
  const paaVej = [...grupper.values()].map((l) => ({ d: l[0].d, u: l[0].u, sager: l.sort((a, b) => vaegt(b) - vaegt(a) || nyest(a, b)), url: moeder.find((m) => m.dato === l[0].d && m.u === l[0].u)?.side || "" })).sort((a, b) => (a.d !== b.d ? (a.d < b.d ? -1 : 1) : a.u.localeCompare(b.u, "da")));
  return { top, naeste, paaVej, uenige, besluttet, reserve: flere.slice(6, 10), alle, erTom: !top && !paaVej.length };
}
/** Det senere trin af en sag, man har gemt (fx i Borgerrepræsentationen) */
export const nytISag = (gemt, sager) => sager.filter((s) => s.d > gemt.d && s.n === gemt.n).sort((a, b) => (a.d < b.d ? 1 : -1))[0];

// ---------- Udseendet (AvisSkaerm.swift og Dele.swift) ----------
// D: { idag, emner: { id: navn }, videre: ikonets sti }
const tegn = (s) => `<i class="a-tegn ${s.s === "besluttet" ? "besluttet" : s.s === "behandlet" ? "behandlet" : ""}" aria-hidden="true"></i>`;
const linje = (s, dele) => `<span class="a-meta">${tegn(s)}<span class="a-dele">${dele.filter(Boolean).map((x) => `<span${x === "Ny" ? ' class="ny"' : ""}>${esc(x)}</span>`).join("")}</span></span>`;
const emnet = (s, D) => { const n = D.emner[(s.T || [])[0] || (s.E || [])[0]]; return n ? `<span class="a-emne">${esc(n)}</span>` : ""; };
const pil = (D) => `<svg class="a-ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="${D.videre}"/></svg>`;
export const overskrift = (t, href, D, id = "") => `<h2 class="a-afsnit"${id ? ` id="${id}"` : ""}>${href ? `<a href="${href}">${esc(t)}${pil(D)}</a>` : esc(t)}</h2>`;
/** "Vedtaget 17. dec.", og om en sag, der ikke er afgjort endnu, "Afgøres i dag" eller "Afgøres i morgen" */
const datoen = (s, D) => { const n = s.s === "kommer" ? dageFra(s.d, D.idag) : 9; return n === 0 ? "Afgøres i dag" : n === 1 ? "Afgøres i morgen" : `${s.o} ${kortDag(s.d, D.idag)}`; };
const ny = (s, nye) => (nye?.has(s.i) ? "Ny" : "");
/** Avisens egne tegninger findes også i 1920, så de er skarpe på skærme med dobbelt opløsning (avis/tegninger.mjs) */
const stor = (b) => (/\/tegninger\/.*-960\.jpg$/.test(b) ? ` srcset="${esc(b)} 960w, ${esc(b.replace("-960.", "-1920."))} 1920w" sizes="(max-width:899px) calc(100vw - 40px), 612px"` : "");
const raekke = (s, D, { nye, status = false, skjult = false } = {}) => s.frist ? `<li><a class="a-sag" href="${esc(s.w)}" rel="noopener"><span><span class="a-emne">Høring</span><span class="a-raekke">${esc(sat(s.t))}</span><span class="a-meta"><span class="a-dele"><span>${fristTekst(s.frist, D.idag)}</span></span></span></span></a></li>` : `<li${skjult ? " hidden" : ""}><a class="a-sag" href="${esc(s.w)}"><span>${emnet(s, D)}<span class="a-raekke">${esc(sat(s.t))}</span>${linje(s, [ny(s, nye), status || (s.o !== "Besluttet" && s.o !== "På vej") ? datoen(s, D) : kortDag(s.d, D.idag), s.u])}</span>${s.b ? `<img src="${esc(s.b)}" width="76" height="76" loading="lazy" alt="">` : ""}</a></li>`;
const liste = (l, D, v) => `<ul class="a-sager">${l.map((s) => raekke(s, D, v)).join("")}</ul>`;
const prikker = (n, k) => `<i class="${k}" style="--r:${Math.ceil(n / 10)}">${"<b></b>".repeat(n)}</i>`;
const stemmer = ([ja, nej, ordet]) => `<span class="av-stemmer" role="img" aria-label="${ja} ${ordet === "for" ? "stemte for" : ordet}. ${nej} stemte imod."><span><span><b>${ja}</b> ${ordet}</span>${prikker(ja, "ja")}</span><span><span><b>${nej}</b> imod</span>${prikker(nej, "nej")}</span></span>`;

/** Topsagen og de tre næste */
export function toppen(f, D, nye) {
  if (!f.top) return f.erTom ? `<div class="av-tom"><p class="a-afsnit">Ingen sager her lige nu</p><p>Vælg Alt for at se alle sager i kommunen.</p></div>` : "";
  const s = f.top;
  return `<div class="av-top"><a class="a-top-sag" href="${esc(s.w)}">${s.B ? `<img src="${esc(s.B)}"${stor(s.B)} width="1200" height="675" alt="" fetchpriority="high">` : ""}<span>${emnet(s, D)}<span class="a-forside">${esc(sat(s.t))}</span>${linje(s, [ny(s, nye), `${s.o} ${kortDag(s.d, D.idag)}`, s.u])}</span></a>${f.naeste.length ? liste(f.naeste, D, { nye, status: true }) : ""}</div>`;
}
/** Alt efter høringerne og Bjarvik */
export function resten(f, D, nye) {
  const dele = [];
  if (f.paaVej.length) dele.push(`<section class="av-vej">${overskrift("På vej", "moeder.html#kommende", D)}<ul class="av-moeder">${f.paaVej.slice(0, 4).map((m) => `<li><a href="${esc(m.sager.length === 1 ? m.sager[0].w : m.url || m.sager[0].w)}"><span class="av-dag"><b>${+m.d.slice(8)}</b>${maaned(m.d).slice(0, 3)}</span><span><span class="a-raekke">${esc(sat(m.sager[0].t))}</span><span class="a-meta"><span class="a-dele"><span>${esc(m.u)}</span>${m.sager.length > 1 ? `<span>${m.sager.length} sager</span>` : ""}</span></span></span></a></li>`).join("")}</ul></section>`);
  if (f.uenige.length) dele.push(`<section class="av-nej">${overskrift("Her var de uenige", "partier.html", D)}<ul class="av-uenige" data-n="3">${f.uenige.map((s) => `<li><a href="${esc(s.w)}"><span class="a-raekke">${esc(sat(s.t))}</span>${linje(s, [`${s.o} ${kortDag(s.d, D.idag)}`, s.u])}${stemmer(s.h)}</a></li>`).join("")}</ul></section>`);
  if (f.besluttet.length) dele.push(`<section>${overskrift("Besluttet", "moeder.html#seneste", D)}<ul class="a-sager" data-n="6">${f.besluttet.map((s) => raekke(s, D, { nye })).join("")}${(f.reserve || []).map((s) => raekke(s, D, { nye, skjult: true })).join("")}</ul></section>`);
  return dele.join("\n") + (f.erTom ? "" : `<p class="av-slut"><img src="assets/landing/maerke.svg" width="36" height="44" alt="">Det var avisen.</p>`);
}
export const nytIDine = (l, D) => (l.length ? `<section class="av-dine">${overskrift("Nyt i dine sager", "min/#sager", D)}${liste(l.slice(0, 3), D, { status: true })}</section>` : "");
export const hilsen = (time) => (time >= 5 && time < 10 ? "Godmorgen" : time >= 10 && time < 18 ? "Goddag" : time >= 18 ? "Godaften" : "Godnat");

// ---------- I browseren ----------
export async function start() {
  const $ = (s) => document.querySelector(s), nu = window.svNu || danskTid, piller = $("#av-emner"), H = document.documentElement; let data, profil = null, valg = null, nye = new Set(), filter = "alt";
  const hent = async () => (data ||= await fetch("assets/avis.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  // Asgers bytte gælder med det samme; robotten bygger dem først ind i siden, næste gang den kører
  const skabeloner = () => [...document.querySelectorAll("template[data-u]")].map((t) => JSON.parse(t.dataset.u));
  const hentByt = () => (skabeloner().length ? fetch("api/byttet.php").then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : Promise.resolve({}));
  let byt = hentByt(); const byttet = async () => { const l = skabeloner(), t = nu(); return JSON.stringify(udgaveNu(medByt(l, await byt), t)) !== JSON.stringify(udgaveNu(l, t)); };
  const mit = () => ({ emner: profil?.emner || [], ord: profil?.ord || [], udvalg: profil?.foelger || [] });
  const tegnOm = async () => {
    const [d, b] = await Promise.all([hent(), byt]), paa = new Set(d.sager.map((s) => s.i)), D = { idag: d.idag, emner: d.emner, videre: d.videre }, t = nu(), u = filter === "alt" ? udgaveNu(medByt(d.udgaver, b, (i) => paa.has(i)), t) : null, f = forside(d.sager, d.moeder, valg, d.idag, { udgave: u, hoeringer: d.hoeringer, skift: filter === "mit" ? skiftSiden(d.nyest, t) : 0 });
    $("#av-top").innerHTML = toppen(f, { ...D, idag: t.slice(0, 10) }, nye); $("#av-rest").innerHTML = resten(f, D, nye); $("#av-fast").hidden = filter !== "alt" && filter !== "mit";
    return f;
  };
  const vaelg = async (id) => {
    filter = id; valg = id === "alt" ? null : id === "mit" ? mit() : { emner: [id] };
    for (const p of piller.querySelectorAll("a")) { if (p.dataset.e === id) p.setAttribute("aria-current", "true"); else p.removeAttribute("aria-current"); }
    try { await tegnOm(); } catch { if (id !== "alt" && id !== "mit") location.href = `emne/${id}.html`; }
  };
  piller.addEventListener("click", (e) => { const a = e.target.closest("a[data-e]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); vaelg(a.dataset.e); a.scrollIntoView({ inline: "center", block: "nearest" }); });
  // Siden er bygget af robotten; dagen er læserens
  const linjen = () => { const her = nu().slice(0, 10), n = window.svUdg?.(); $("#av-linje").textContent = langDag(her, her) + (n && n.fra.slice(0, 10) === her ? ` · ${n.navn}` : ""); }; linjen();
  // Står siden åben, når en ny udgave begynder, skifter den, næste gang man ser på den
  let set = window.svUdg?.()?.fra;
  document.addEventListener("visibilitychange", () => { if (document.hidden || (filter !== "alt" && filter !== "mit")) return; window.svUdgave?.(); const n = window.svUdg?.()?.fra; if (n === set) return; set = n; if (!H.classList.contains("inde")) linjen(); byt = hentByt(); (data ? Promise.resolve(true) : byttet()).then((ja) => ja && tegnOm()).catch(() => {}); });
  byttet().then((ja) => ja && tegnOm()).catch(() => { /* så bliver robottens valg stående */ });
  let inde = false; try { inde = !!localStorage.getItem("sv-inde"); } catch { /* uden lager: logget ud */ }
  if (!inde || window.name === "sv-proeve") return; // Redaktionens "Se forsiden" viser den, som alle ser den
  const svar = await fetch("api/mig.php", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!svar) return;
  H.classList.add("inde"); profil = svar.profil || {};
  const navn = String(profil.navn || "").trim().split(/\s+/)[0]; $("#av-h1").textContent = hilsen(new Date().getHours()) + (navn ? `, ${navn}` : "");
  let sidst = ""; try { sidst = localStorage.getItem("sv-sidst") || ""; } catch { /* samme nøgle som før */ }
  try {
    const d = await hent(); if (sidst) nye = new Set(d.sager.filter((s) => s.d > sidst && s.s !== "kommer").map((s) => s.i));
    if (!tomt(mit())) {
      // Egne emner først, så resten
      const egne = new Set(profil.emner || []), l = [...piller.querySelectorAll("a[data-e]")].slice(1); for (const a of [...l.filter((a) => egne.has(a.dataset.e)), ...l.filter((a) => !egne.has(a.dataset.e))]) piller.append(a);
      piller.insertAdjacentHTML("afterbegin", '<a class="a-pille" href="min/" data-e="mit">Til dig</a>'); await vaelg("mit");
    } else await vaelg("alt");
    const f = forside(d.sager, d.moeder, valg, d.idag), n = f.alle.filter((s) => nye.has(s.i)).length;
    $("#av-linje").textContent = `København${n ? ` · ${n === 1 ? "én ny sag" : `${n} nye sager`} siden sidst` : ""}`;
    const gemte = profil.gemte || [];
    if (gemte.length) {
      const alle = await fetch("assets/avis-sager.json").then((r) => r.json()), paa = new Map(alle.map((s) => [s.i, s])), set = new Set();
      const nyt = gemte.map((id) => paa.get(id)).filter(Boolean).map((g) => nytISag(g, alle)).filter((s) => s && !set.has(s.i) && set.add(s.i)).map((s) => d.sager.find((x) => x.i === s.i)).filter(Boolean);
      $("#av-dine").innerHTML = nytIDine(nyt, { idag: d.idag, emner: d.emner, videre: d.videre });
    }
  } catch { /* uden data bliver serverens side stående */ }
  addEventListener("pagehide", () => { try { localStorage.setItem("sv-sidst", data?.idag || new Date().toISOString().slice(0, 10)); } catch { /* intet lager */ } });
}
if (typeof document !== "undefined" && document.getElementById("av-emner")) start();
