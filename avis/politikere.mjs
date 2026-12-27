// Politikere, man kan følge (Asger 13/12-2026): en side pr. folketingsmedlem, pr. medlem af Københavns Borgerrepræsentation
// og pr. medlem af de fire regionsråd, en oversigt pr. forsamling og assets/politikere.json til Min avis.
//
// Data: data/politikere/ft.json og kbh.json (avis/hent-politikere.mjs) og regioner.json (avis/hent-politikere-regioner.mjs).
// Indtil politikerne har sendt et portræt, står partiet som mærke: listebogstavet i partiets farve.
// "Det seneste": Folketingets egne oplysninger om medlemmets forslag og spørgsmål. I København og regionerne de sager,
// hvor politikeren er nævnt i dagsordenen eller referatet, uden deltagerlisterne ("I mødet deltog: …"). Er der ingen,
// vises udvalgenes seneste sager, så siden aldrig står tom.
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REGIONER } from "./niveauer.mjs";
import { laesUdtalelser, lavKobler } from "./udtalelser.mjs";
import { partiUdtalelser } from "./partiudtalelser.mjs";
import { deltagere, PARTIER as PARTINAVNE } from "./beriget.mjs";
// Ritzau-pressemeddelelserne vises ikke, før Asger har afklaret Ritzaus vilkår (Sagsvagt 15/12-2026). Sæt til true, når de er.
const RITZAU = false;

// Partiets listebogstav og farve (partiernes kendte farver). Genkendes på navnet, som hver kilde staver forskelligt.
export const PARTIER = [
  [/socialdemokrat/i, "A", "#A82721"], [/radikale/i, "B", "#733280"], [/konservative/i, "C", "#00583C"], [/socialistisk folkeparti|^sf\b/i, "F", "#C6447A"],
  [/borgernes parti/i, "H", "#2B3A67"], [/liberal alliance/i, "I", "#1F8A99"], [/moderaterne/i, "M", "#6B2C8A"], [/dansk folkeparti/i, "O", "#B8860B"],
  [/^venstre/i, "V", "#254264"], [/enhedslisten/i, "Ø", "#C8102E"], [/danmarksdemokrat/i, "Æ", "#4F6FB0"], [/alternativet/i, "Å", "#2B8738"],
  [/frie grønne/i, "Q", "#3D7A3A"], [/kristendemokrat/i, "K", "#5C6B7A"],
];
export const parti = (navn = "") => { const p = PARTIER.find(([re]) => re.test(navn.trim())); return { bogstav: p?.[1] || "", farve: p?.[2] || "#56535A" }; };
const initial = (navn) => navn.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
export const navnSlug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ð/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const stort = (s) => s ? s[0].toUpperCase() + s.slice(1) : "";
// Partiets navn i den korte form, kilderne bruger forskellige ("SF - Socialistisk Folkeparti", "Enhedslisten - De Rød-Grønne")
const kortNavn = (p) => p.replace(/, Danmarks Liberale Parti$/, "").replace(/^(SF|Enhedslisten) - .*$/, "$1").replace(/^Socialistisk Folkeparti$/, "SF");

// Navnet nævnt i sagens tekst, uden deltager- og afbudslister ("Karina Vestergård Madsen (Ø), Charlotte Lund (Ø), …")
const LISTE = /(?:[A-ZÆØÅ][\p{L}.\-]+(?: [A-ZÆØÅ][\p{L}.\-]+){1,4} \([A-ZÆØÅ]{1,3}\)[,;]?\s*(?:og\s+)?){2,}/gu;
// En linje med kun et navn og et parti, evt. med titel foran ("Overborgmester Sisse Marie Welling (F)"): en deltagerliste
const LINJE = /^[ \t]*(?:[\p{L},\- ]+? )?[A-ZÆØÅ][\p{L}.\-]+(?: [A-ZÆØÅ][\p{L}.\-]+){1,4} \((?:[A-ZÆØÅ]{1,3}|[A-ZÆØÅ][\p{Ll} ]+)\)[ \t]*$/gmu;
const DELTOG = /(I mødet deltog|Deltagere|Fraværende|Afbud|Til stede)[^\n]*\n?/gi;
export const naevnt = (navn, s) => {
  const tekst = `${s.titel}\n${(s.afsnit || []).map((a) => a.tekst).join("\n")}`.replace(LINJE, " ").replace(LISTE, " ").replace(DELTOG, " ");
  return tekst.includes(navn);
};

const ikon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  klokke: ikon('<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>'),
  ring: ikon('<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M22 8c0-2.3-.8-4.3-2-6"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/><path d="M4 2C2.8 3.7 2 5.7 2 8"/>'),
  plus: ikon('<path d="M5 12h14"/><path d="M12 5v14"/>'), check: ikon('<path d="M20 6 9 17l-5-5"/>'),
  spm: ikon('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'),
  fil: ikon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>'),
  udt: ikon('<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>'),
  ud: ikon('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  sag: ikon('<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/><path d="m15 9 6-6"/>'),
};

// Partimærket: listebogstavet i partiets farve (eller initialerne, når partiet ikke har et bogstav)
export const maerke = (p, navn, kl = "pl-parti") => { const { bogstav, farve } = parti(p); return `<span class="${kl}${bogstav ? "" : " ingen"}" style="--p:${farve}" role="img" aria-label="${p ? `${p}${bogstav ? `, liste ${bogstav}` : ""}` : "Uden for partierne"}"><span>${bogstav || initial(navn)}</span></span>`; };

// Politikerens foto med kreditlinje (Asger 16/12-2026): kun fra institutioner, der har sagt ja; hentes af
// avis/hent-politikerfotos.mjs til assets/politikere/. Uden foto står partimærket som før.
const FOTOS_FIL = join(import.meta.dirname, "..", "assets", "politikere", "fotos.json");
export const FOTOS = existsSync(FOTOS_FIL) ? JSON.parse(readFileSync(FOTOS_FIL, "utf8")) : {};
// Ingen portrætter på sitet, før Sagsvagt er anmeldt til Pressenævnet (Asger 22/12-2026). Fotos og kreditter ligger klar i
// assets/politikere/, og .htaccess svarer 410 på fotomappen. Sæt VIS_FOTOS til true og fjern linjen i .htaccess, når det er sket.
export const VIS_FOTOS = false;
export const foto = (m, rod, H, vis = VIS_FOTOS) => {
  const f = vis && FOTOS[m.id];
  if (!f) return { billede: maerke(m.parti, m.navn), kredit: "" };
  return {
    billede: `<span class="pl-foto"><img src="${rod}assets/politikere/foto/${H.esc(f.fil)}" alt="${H.esc(m.navn)}" width="112" height="112" decoding="async">${maerke(m.parti, m.navn, "pl-parti pl-parti-lille")}</span>`,
    kredit: `<p class="pl-kredit">${H.esc(f.kredit)}</p>`,
  };
};

// Listerne (oversigterne og partiets medlemmer): fotoet i en ring i partiets farve i stedet for partimærket, når der er et
// (Asger 19/12-2026). Kreditten samles under listen, så hvert foto stadig står med fotografen.
export const mini = (m, rod, H, vis = VIS_FOTOS) => {
  const f = vis && FOTOS[m.id];
  if (!f) return maerke(m.parti, m.navn, "pl-mini");
  return `<span class="pl-mini pl-mini-foto" style="--p:${parti(m.parti).farve}"><img src="${rod}assets/politikere/foto/${H.esc(f.fil)}" alt="" width="44" height="44" loading="lazy" decoding="async"></span>`;
};
export const listeKredit = (medlemmer, H, vis = VIS_FOTOS) => {
  const k = new Map();
  for (const m of medlemmer) { const f = vis && FOTOS[m.id]; if (!f) continue; const x = f.kredit.replace(/^Foto:\s*/, ""); if (!k.has(x)) k.set(x, []); k.get(x).push(m.navn); }
  if (!k.size) return "";
  const t = k.size === 1 ? `${[...k.values()][0].length > 1 ? "Fotos" : "Foto"}: ${[...k.keys()][0]}` : [...k].map(([x, n]) => `Foto${n.length > 1 ? "s" : ""} af ${n.join(", ")}: ${x}`).join(". ");
  return `<p class="pl-kredit pl-kredit-liste">${H.esc(t)}</p>`;
};

// Folketingets forslag og spørgsmål: lov- og beslutningsforslag har deres egen side på Sagsvagt, spørgsmål linker til ft.dk
function ftRaekke(x, ftUrls, samling, rod, H) {
  const nr = x.nr.replace(/\s+/g, "").toLowerCase();
  const egen = ftUrls.has(nr) ? `${rod}${ftUrls.get(nr)}` : "";
  const url = egen || (x.type === "Spørgsmål" && samling ? `https://www.ft.dk/samling/${samling}/spoergsmaal/${nr}/index.htm` : "");
  const q = x.type === "Spørgsmål";
  return `<article class="pl-r"><span class="pl-ik ${q ? "q" : "f"}">${q ? I.spm : I.fil}</span><div><p class="kicker"><span class="status">${H.esc(x.type)} ${H.esc(x.nr)}</span> · ${H.kortDato(x.dato)}</p><h2 class="hl">${url ? `<a href="${url}">${H.esc(stort(x.titel.replace(/\.$/, "")))}</a>` : H.esc(stort(x.titel.replace(/\.$/, "")))}</h2></div></article>`;
}
const sagRaekke = (s, rod, H) => `<article class="pl-r"><span class="pl-ik s">${I.fil}</span><div><p class="kicker"><span class="status">${H.esc(s.udvalg)}</span> · ${H.kortDato(s.dato)}</p><h2 class="hl"><a href="${rod}${s.url}">${H.esc(s.titel)}</a></h2></div></article>`;

// Partiets egne pressemeddelelser (Ritzau), hvor politikeren er nævnt: kort indledning og sagen, de handler om, hvis Sagsvagt kan finde den
const kortTekst = (t, max = 340) => { if (t.length <= max) return t; let u = ""; for (const x of t.match(/[^.!?]+[.!?]+(\s|$)/g) || []) { if ((u + x).length > max) break; u += x; } return u.trim() || t.slice(0, max).replace(/\s+\S*$/, "") + " …"; };
const udtRaekke = (x, farve, rod, H) => `<article class="pl-r"><span class="pl-ik u" style="--p:${farve}">${I.udt}</span><div><p class="kicker"><span class="status">Pressemeddelelse</span> · ${H.kortDato(x.dato)}</p><h2 class="hl"><a href="${H.esc(x.link)}" rel="noopener">${H.esc(x.titel)}<span class="pl-ud">${I.ud}</span></a></h2>${x.indledning ? `<p class="pl-ind">${H.esc(kortTekst(x.indledning))}</p>` : ""}${x.sag ? `<p class="pl-om">Om sagen <a href="${rod}${x.sag.url}">${H.esc(x.sag.titel)}</a></p>` : ""}</div></article>`;

const PIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const CSS = (rod) => `<link rel="stylesheet" href="${rod}assets/politiker.css">`;
const FOELG_JS = (rod) => `<script src="${rod}assets/foelg.js" defer></script>`;

// En politikers side
function politikerSide(m, { niveau, forsamling, rod, sti, seneste, fraUdvalg, udtalt = [], H }) {
  const { bogstav } = parti(m.parti);
  const meta = [m.parti ? `<span>${H.esc(kortNavn(m.parti))}${bogstav ? `&nbsp;<b>(${bogstav})</b>` : ""}</span>` : "<span>Uden for partierne</span>", m.titel ? `<span>${H.esc(stort(m.titel))}</span>` : `<span>${H.esc(m.kreds || forsamling)}</span>`].join(" · ");
  const udvalg = (m.udvalg || []).map((u) => `<button type="button" class="pl-udv" data-foelg="udv:${niveau}:${H.esc(u)}" aria-pressed="false"><span class="pl-plus">${I.plus}</span><span class="pl-chk">${I.check}</span>${H.esc(u)}</button>`).join("");
  const sagt = udtalt.length ? `<section class="pl-sek" aria-labelledby="pl-sagt"><h2 class="rubrik" id="pl-sagt">Det har ${H.esc(m.navn.split(" ")[0])} sagt</h2><p class="pl-under">Partiets egne pressemeddelelser, hvor ${H.esc(m.navn.split(" ")[0])} er nævnt. Hentet fra Ritzau.</p><div class="celler">${udtalt.join("")}</div></section>` : "";
  const liste = seneste.length ? `<section class="pl-sek" aria-labelledby="pl-nyt"><h2 class="rubrik" id="pl-nyt">Det seneste</h2><div class="celler">${seneste.join("")}</div></section>` : "";
  const udv = fraUdvalg.length ? `<section class="pl-sek" aria-labelledby="pl-udv-h"><h2 class="rubrik" id="pl-udv-h">${seneste.length ? "Fra udvalgene" : "Det seneste fra udvalgene"}</h2><div class="celler">${fraUdvalg.join("")}</div></section>` : "";
  const fb = foto(m, rod, H);
  const tom = !sagt && !liste && !udv ? `<p class="pl-tom">Ingen sager endnu. Følger du, kommer de nye i Min avis.</p>` : "";
  return H.side({
    titel: `${m.navn} (${bogstav || kortNavn(m.parti) || "uden for partierne"}) – ${forsamling} – Sagsvagt`, beskrivelse: `Følg ${m.navn}${m.parti ? `, ${kortNavn(m.parti)}` : ""}, i ${forsamling}: forslag, spørgsmål og sager på Sagsvagt.`.slice(0, 300),
    sti, rod, aktiv: niveau === "ft" ? "folketinget" : niveau === "kbh" ? "" : "region",
    indhold: `${CSS(rod)}<div class="wrap"><div class="listing pl">
<section class="pl-hero"><div class="pl-top">${fb.billede}<div class="pl-navn"><p class="pl-meta">${meta}</p><h1>${H.esc(m.navn)}</h1></div>
<button type="button" class="pl-foelg" data-foelg="${H.esc(m.id)}" data-navn="${H.esc(m.navn)}" aria-pressed="false"><span class="bell">${I.klokke}</span><span class="ring">${I.ring}</span><span class="t">Følg</span></button></div>
${udvalg ? `<p class="pl-udvh">Udvalg</p><div class="pl-udvs">${udvalg}</div>` : ""}${fb.kredit}</section>
${sagt}${liste}${udv}${tom}
<p class="pl-tilbage"><a href="./">Alle i ${H.esc(forsamling)}</a></p>
</div></div>${FOELG_JS(rod)}`,
  });
}

// Partiets plads på oversigten, så et klik på partiet i en afstemning lander ved dets medlemmer (Asger 15/12-2026)
export const partiAnker = (b) => `parti-${navnSlug(b)}`;
// Link fra partiet i en afstemning til partiets side om sagen (medlemmerne og det, partiet har sagt om sagen):
// kun i København, hvor Sagsvagt har Borgerrepræsentationens medlemsliste, og kun for partier med medlemmer på listen.
// Andre kommuner har ingen liste endnu, så der står partiet uden link. Hvert link, der bruges, huskes i PARTI_SIDER,
// og bygPolitikere laver netop de sider bagefter.
export const PARTI_SIDER = new Map();
export const partiSagSti = (s, b) => `${s.url.replace(/\.html$/, "")}/parti-${navnSlug(b)}.html`;
export function kbhPartiLinks() {
  let kbh = null;
  try { kbh = JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "politikere", "kbh.json"), "utf8")); } catch {}
  const har = new Set((kbh?.medlemmer || []).map((m) => parti(m.parti).bogstav).filter(Boolean));
  return (s, b) => {
    if (!b || !har.has(b) || !s?.url) return "";
    PARTI_SIDER.set(`${s.id}|${b}`, { s, b });
    return `/${partiSagSti(s, b)}`;
  };
}

// Partiets side om én sag: hvordan partiet stemte, det partiet har sagt om sagen i kommunens referat, og medlemmerne
const CITAT = ikon('<path d="M14 14a2 2 0 0 0 2-2V8h-2"/><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/><path d="M8 14a2 2 0 0 0 2-2V8H8"/>');
const STEMTE = { for: "Stemte for", imod: "Stemte imod", undlod: "Undlod at stemme" };
// Referaterne knækker linjer midt i sætninger: et afsnit uden punktum til sidst hører sammen med det næste
const afsnitAf = (t) => t.split(/\n{2,}/).map((x) => x.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean)
  .reduce((l, x) => { if (l.length && !/[.!?:;”"]$/.test(l.at(-1)) && !/^•/.test(x)) l[l.length - 1] += ` ${x}`; else l.push(x); return l; }, []);
function partiSagSide({ s, b, medlemmer, udtalelser, andre, H }) {
  const rod = "../../", sti = partiSagSti(s, b), navn = PARTINAVNE[b] || b, { farve } = parti(medlemmer[0]?.parti || navn);
  const st = s.stemmer ? ["for", "imod", "undlod"].find((k) => deltagere(s.stemmer[k] || "").some((p) => p.b === b)) : "";
  const moede = (l) => l.filter((m) => m.forum).map((m) => `${H.esc(m.forum)}${m.dato ? ` ${H.kortDato(m.dato)}` : ""}`).join(" og ");
  const kort = udtalelser.map((u) => {
    const med = u.partier.filter((x) => x !== b);
    return `<article class="pl-r ps-u"><span class="pl-ik u" style="--p:${farve}">${CITAT}</span><div><p class="kicker"><span class="status">${H.esc(u.type)}${u.nr ? ` ${H.esc(u.nr)}` : ""}</span>${moede(u.moeder) ? ` · ${moede(u.moeder)}` : ""}</p>
<blockquote class="ps-citat">${afsnitAf(u.tekst).map((x) => `<p>${H.esc(x)}</p>`).join("")}</blockquote>
${med.length ? `<p class="ps-med">Sammen med ${med.map((x) => `<span class="parti"><b>${H.esc(x)}</b> ${H.esc(PARTINAVNE[x] || x)}</span>`).join(" ")}</p>` : ""}${u.udfald ? `<p class="ps-udfald">${H.esc(u.udfald)}</p>` : ""}</div></article>`;
  }).join("");
  const sagt = kort
    ? `<div class="celler">${kort}</div>${s.kilde ? `<p class="ps-kilde">Fra kommunens referat, ordret. <a href="${H.esc(s.kilde)}" rel="nofollow">Se sagen hos kommunen <span aria-hidden="true">↗</span></a></p>` : ""}`
    : `<p class="pl-tom">${H.esc(navn)} har ikke afgivet protokolbemærkninger eller ændringsforslag i sagen, så vidt kommunens referat viser.</p>`;
  const andreL = andre.length ? `<p class="ps-andre">Andre partier har sagt noget om sagen: ${andre.map((x) => `<a class="parti parti-link" href="/${partiSagSti(s, x)}"><b>${H.esc(x)}</b> ${H.esc(PARTINAVNE[x] || x)}</a>`).join(" ")}</p>` : "";
  const folk = medlemmer.map((m) => {
    const noter = [(m.udvalg || []).includes(s.udvalg) ? `Sidder i ${s.udvalg}` : "", naevnt(m.navn, s) ? "Nævnt i sagen" : ""].filter(Boolean);
    return `<li data-navn="${H.esc(m.navn.toLowerCase())}"><a href="${rod}kommune/koebenhavn/politikere/${m.slug}.html">${mini(m, rod, H)}<span class="pl-ln"><b>${H.esc(m.navn)}</b><small>${H.esc(noter.join(" · ") || stort(m.titel || (m.udvalg || [])[0] || "Borgerrepræsentationen"))}</small></span></a></li>`;
  }).join("");
  return H.side({
    titel: `${navn} om ${s.titel}`.slice(0, 120) + " – Sagsvagt", beskrivelse: `Sådan stemte ${navn}, og det har partiet sagt om sagen i kommunens referat.`, sti, rod, aktiv: "", noindex: true,
    indhold: `${CSS(rod)}<div class="wrap"><div class="listing pl ps">
<p class="ps-tilbage"><a href="${rod}${s.url}">${PIL}Tilbage til sagen</a></p>
<section class="pl-hero"><div class="pl-top">${maerke(medlemmer[0]?.parti || navn, navn)}<div class="pl-navn"><p class="pl-meta"><span>${H.esc(s.udvalg)} · ${H.kortDato(s.dato)}</span></p><h1${Math.max(...navn.split(" ").map((w) => w.length)) > 12 ? ' class="ps-lang"' : ""}>${H.esc(navn)}</h1></div></div>
${st ? `<p class="ps-stemte ps-${st}">${STEMTE[st]}</p>` : ""}<p class="ps-sag"><a href="${rod}${s.url}">${H.esc(s.titel)}</a></p></section>
<section class="pl-sek" aria-labelledby="ps-sagt"><h2 class="rubrik" id="ps-sagt">Det har partiet sagt om sagen</h2>${sagt}${andreL}</section>
<section class="pl-sek" aria-labelledby="ps-folk"><h2 class="rubrik" id="ps-folk">${medlemmer.length === 1 ? "Partiets medlem" : `Partiets ${medlemmer.length} medlemmer`} i Borgerrepræsentationen</h2><ul class="pl-liste">${folk}</ul>${listeKredit(medlemmer, H)}</section>
<p class="pl-tilbage"><a href="${rod}kommune/koebenhavn/politikere/#${partiAnker(b)}">Alle partier i Borgerrepræsentationen</a></p>
</div></div>`,
  });
}

// Oversigten: partierne efter størrelse, medlemmerne efter navn, og et søgefelt
function oversigt(medlemmer, { forsamling, titel, rod, sti, aktiv, H }) {
  const grupper = new Map();
  for (const m of medlemmer) { const k = m.parti || "Uden for partierne"; if (!grupper.has(k)) grupper.set(k, []); grupper.get(k).push(m); }
  const sekt = [...grupper].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "da")).map(([p, l]) => {
    const { bogstav } = parti(p);
    return `<section class="pl-gruppe"${bogstav ? ` id="${partiAnker(bogstav)}"` : ""}><h2 class="rubrik">${H.esc(kortNavn(p))}${bogstav ? ` (${bogstav})` : ""}<span>${l.length}</span></h2><ul class="pl-liste">${l.map((m) =>
      `<li data-navn="${H.esc(m.navn.toLowerCase())}"><a href="${m.slug}.html">${mini(m, rod, H)}<span class="pl-ln"><b>${H.esc(m.navn)}</b><small>${H.esc(stort(m.titel || m.kreds || (m.udvalg || [])[0] || forsamling))}</small></span></a></li>`).join("")}</ul></section>`;
  }).join("");
  return H.side({
    titel: `${titel} – Sagsvagt`, beskrivelse: `Følg politikerne i ${forsamling} på Sagsvagt: ${medlemmer.length} ${medlemmer.length === 1 ? "medlem" : "medlemmer"}.`, sti, rod, aktiv,
    indhold: `${CSS(rod)}<div class="wrap"><div class="listing pl pl-oversigt"><a class="pl-alle" href="${rod}politikere/">${PIL}Alle politikere</a><h1>${H.esc(titel)}</h1>
<label class="pl-soeg"><span class="sr">Find en politiker</span><input type="search" placeholder="Find en politiker" autocomplete="off" enterkeyhint="search"></label>
${sekt}<p class="pl-tom" hidden>Ingen med det navn.</p>${listeKredit(medlemmer, H)}</div></div>
<script>(function(){var i=document.querySelector(".pl-soeg input"),t=document.querySelector(".pl-oversigt .pl-tom");i.addEventListener("input",function(){var q=i.value.trim().toLowerCase(),n=0;document.querySelectorAll(".pl-liste li").forEach(function(l){var v=!q||l.dataset.navn.indexOf(q)>=0;l.hidden=!v;if(v)n++});document.querySelectorAll(".pl-gruppe").forEach(function(g){g.hidden=!g.querySelector("li:not([hidden])")});t.hidden=n>0})})();</script>`,
  });
}

// Samlesiden: Folketinget, kommunerne og regionerne, hver med antal medlemmer
function samleside(samlet, H) {
  const rod = "../", grupper = ["Folketinget", "Kommuner", "Regioner"].map((g) => [g, samlet.filter((x) => x.gruppe === g)]).filter(([, l]) => l.length);
  return H.side({
    titel: "Politikere – Sagsvagt", beskrivelse: "Følg politikerne i Folketinget, Københavns Borgerrepræsentation og regionsrådene på Sagsvagt.", sti: "politikere/", rod, aktiv: "politikere",
    indhold: `${CSS(rod)}<div class="wrap"><div class="listing pl pl-oversigt"><h1>Politikere</h1>
${grupper.map(([g, l]) => `<section class="pl-gruppe">${l.length > 1 || g !== l[0].navn ? `<h2 class="rubrik">${H.esc(g)}</h2>` : ""}<ul class="pl-liste">${l.map((x) =>
  `<li><a href="${rod}${x.sti}"><span class="pl-ln"><b>${H.esc(x.navn)}</b><small>${x.forsamling === "Borgerrepræsentationen" ? "Borgerrepræsentationen" /* listen har også stedfortrædere, så tallet passer ikke altid med de 55 pladser */ : `${x.forsamling ? `${H.esc(x.forsamling)} · ` : ""}${x.antal} ${x.antal === 1 ? "medlem" : "medlemmer"}`}</small></span></a></li>`).join("")}</ul></section>`).join("")}
</div></div>`,
  });
}

const laes = async (fil) => existsSync(fil) ? JSON.parse(await readFile(fil, "utf8")) : null;

export async function bygPolitikere({ ft, kkSager, regionSager }, H) {
  const { ROD } = H;
  const DATA = join(ROD, "data", "politikere");
  const urls = [], til = {}, samlet = []; // samlet: forsamlingerne til samlesiden politikere/ // til: assets/politikere.json (id → kort om politikeren og det seneste, til Min avis)
  // Forslagets nummer ("l55") → sidens adresse i samlingen (folketinget/20261/l55.html, avis/niveauer.mjs)
  const ftUrls = new Map(ft.sager.map((s) => [s.nummer.replace(/\s+/g, "").toLowerCase(), s.url]));
  const samling = (ft.samling || "").match(/(\d{4})-?\d{2}/) ? ft.samling.replace(/^(\d{4}).*?(\d)\.? ?samling.*$/i, "$1$2").replace(/\D/g, "") : "";
  const jsonKort = (m, side, seneste) => ({ n: m.navn, p: m.parti || "", b: parti(m.parti).bogstav, f: parti(m.parti).farve, url: side, s: seneste.slice(0, 3) });

  // Sager, der nævner politikeren (nyeste først), og udvalgenes seneste
  const iSager = (m, sager) => sager.filter((s) => naevnt(m.navn, s)).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 10);
  const fraUdv = (m, sager) => sager.filter((s) => (m.udvalg || []).includes(s.udvalg)).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 6);
  const udvTil = (niveau, sager, navne) => { for (const u of navne) { const l = sager.filter((s) => s.udvalg === u).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 3); til[`udv:${niveau}:${u}`] = { n: u, s: l.map((s) => ({ t: s.titel, url: s.url, d: s.dato })) }; } };

  // Folketinget
  const ftData = await laes(join(DATA, "ft.json"));
  if (ftData?.medlemmer?.length) {
    const dir = join(ROD, "folketinget", "politikere");
    await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
    for (const m of ftData.medlemmer) {
      const sti = `folketinget/politikere/${m.slug}.html`;
      const seneste = m.seneste.map((x) => ftRaekke(x, ftUrls, samling, "../../", H));
      await writeFile(join(ROD, sti), politikerSide(m, { niveau: "ft", forsamling: "Folketinget", rod: "../../", sti, seneste, fraUdvalg: [], H }));
      urls.push(sti);
      til[m.id] = jsonKort(m, sti, m.seneste.map((x) => ({ t: stort(x.titel.replace(/\.$/, "")), d: x.dato, k: `${x.type} ${x.nr}`, url: ftUrls.get(x.nr.replace(/\s+/g, "").toLowerCase()) || "" })));
    }
    for (const m of ftData.medlemmer) for (const u of m.udvalg) til[`udv:ft:${u}`] ||= { n: u, s: [] };
    await writeFile(join(dir, "index.html"), oversigt(ftData.medlemmer, { forsamling: "Folketinget", titel: "Folketingets medlemmer", rod: "../../", sti: "folketinget/politikere/", aktiv: "folketinget", H }));
    urls.push("folketinget/politikere/");
    samlet.push({ gruppe: "Folketinget", navn: "Folketinget", sti: "folketinget/politikere/", antal: ftData.medlemmer.length });
  }

  // København
  const kbh = await laes(join(DATA, "kbh.json"));
  if (kbh?.medlemmer?.length) {
    const dir = join(ROD, "kommune", "koebenhavn", "politikere");
    await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
    const rod = "../../../";
    // Kun de politiske udvalg: lokaludvalg, råd og kunstudvalg nævner ofte andre med samme navn
    const POL = new Set(["Borgerrepræsentationen", ...kbh.medlemmer.flatMap((m) => m.udvalg)]);
    const kkPol = kkSager.filter((s) => POL.has(s.udvalg));
    // Pressemeddelelserne: hver kobles til den sag, der passer bedst (samme ord og tid omkring mødet), hvis der er en
    const meddelelser = RITZAU ? (await laesUdtalelser()).meddelelser : [], kobl = lavKobler(kkSager, kbh.medlemmer.map((m) => m.navn)), fra = meddelelser.reduce((a, x) => (x.dato < a ? x.dato : a), "9999");
    const bedst = new Map();
    for (const s of kkSager) if (s.dato >= fra) for (const x of kobl(s, meddelelser)) if (!bedst.has(x.id) || bedst.get(x.id).point < x.point) bedst.set(x.id, { point: x.point, sag: s });
    for (const m of kbh.medlemmer) {
      const sti = `kommune/koebenhavn/politikere/${m.slug}.html`;
      const egne = iSager(m, kkPol), udv = egne.length >= 3 ? [] : fraUdv(m, kkSager).filter((s) => !egne.includes(s));
      // Kun partiets egne meddelelser: andre partiers kan nævne politikeren for at kritisere hende eller ham
      const udt = !RITZAU ? [] : meddelelser.filter((x) => x.navne.includes(m.id) && parti(x.parti).bogstav === parti(m.parti).bogstav).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 6);
      await writeFile(join(ROD, sti), politikerSide({ ...m, kreds: "Borgerrepræsentationen" }, { niveau: "kbh", forsamling: "Borgerrepræsentationen", rod, sti, seneste: egne.map((s) => sagRaekke(s, rod, H)), fraUdvalg: udv.map((s) => sagRaekke(s, rod, H)), udtalt: udt.map((x) => udtRaekke({ ...x, sag: bedst.get(x.id)?.sag }, parti(m.parti).farve, rod, H)), H }));
      urls.push(sti);
      til[m.id] = jsonKort(m, sti, egne.map((s) => ({ t: s.titel, d: s.dato, k: s.udvalg, url: s.url })));
    }
    udvTil("kbh", kkSager, [...new Set(kbh.medlemmer.flatMap((m) => m.udvalg))]);
    // Partiernes sider om de enkelte sager (et klik på partiet i afstemningen). Ikke i sitemap: de gentager sagens referat.
    const prSag = new Map();
    for (const { s, b } of PARTI_SIDER.values()) { if (!prSag.has(s.id)) prSag.set(s.id, { s, partier: [] }); prSag.get(s.id).partier.push(b); }
    let nSider = 0, nMedSagt = 0;
    for (const { s, partier } of prSag.values()) {
      const alle = partiUdtalelser(s);
      await mkdir(join(ROD, s.url.replace(/\.html$/, "")), { recursive: true });
      for (const b of partier) {
        const udtalelser = alle.filter((u) => u.partier.includes(b));
        const andre = partier.filter((x) => x !== b && alle.some((u) => u.partier.includes(x)));
        const medlemmer = kbh.medlemmer.filter((m) => !m.suppleant && parti(m.parti).bogstav === b).sort((x, y) => x.navn.localeCompare(y.navn, "da"));
        await writeFile(join(ROD, partiSagSti(s, b)), partiSagSide({ s, b, medlemmer, udtalelser, andre, H }));
        nSider++; if (udtalelser.length) nMedSagt++;
      }
    }
    console.log(`Partisider om sager: ${nSider} (${nMedSagt} med udtalelser fra referatet), ${prSag.size} sager`);
    await writeFile(join(dir, "index.html"), oversigt(kbh.medlemmer, { forsamling: "Borgerrepræsentationen", titel: "Borgerrepræsentationen", rod, sti: "kommune/koebenhavn/politikere/", aktiv: "", H }));
    urls.push("kommune/koebenhavn/politikere/");
    samlet.push({ gruppe: "Kommuner", navn: "København", forsamling: "Borgerrepræsentationen", sti: "kommune/koebenhavn/politikere/", antal: kbh.medlemmer.length });
  }

  // Regionsrådene
  const reg = await laes(join(DATA, "regioner.json"));
  for (const r of REGIONER) {
    const d = reg?.regioner?.[r.slug];
    if (!d?.medlemmer?.length) continue;
    const dir = join(ROD, "region", r.sti, "politikere");
    await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
    const rod = "../../../", sager = regionSager.filter((s) => s.region === r.slug);
    const brugt = new Set(), slugs = [];
    for (const m0 of d.medlemmer) {
      let slug = navnSlug(m0.navn);
      while (brugt.has(slug)) slug += "-2";
      brugt.add(slug); slugs.push(slug);
      const m = { ...m0, id: `${r.slug}-${slug}`, slug, titel: (m0.roller || []).find((x) => /formand|næstformand/i.test(x)) || "", udvalg: (m0.roller || []).map((x) => x.replace(/^(Medlem|Formand|Næstformand|Forperson|Næstforperson) (af|for) /i, "").trim()).filter((x) => x && !/regionsrådet$/i.test(x) && /udvalg|råd\b|sundhedsråd/i.test(x)), kreds: r.kommune };
      const sti = `region/${r.sti}/politikere/${slug}.html`;
      const egne = iSager(m, sager), udv = egne.length >= 3 ? [] : fraUdv(m, sager).filter((s) => !egne.includes(s));
      await writeFile(join(ROD, sti), politikerSide(m, { niveau: r.slug, forsamling: `Regionsrådet i ${r.kommune}`, rod, sti, seneste: egne.map((s) => sagRaekke(s, rod, H)), fraUdvalg: udv.map((s) => sagRaekke(s, rod, H)), H }));
      urls.push(sti);
      til[m.id] = jsonKort(m, sti, egne.map((s) => ({ t: s.titel, d: s.dato, k: s.udvalg, url: s.url })));
    }
    await writeFile(join(dir, "index.html"), oversigt(d.medlemmer.map((m0, i) => ({ ...m0, id: `${r.slug}-${slugs[i]}`, slug: slugs[i], titel: (m0.roller || [])[0] || "" })), { forsamling: `Regionsrådet i ${r.kommune}`, titel: `Regionsrådet i ${r.kommune}`, rod, sti: `region/${r.sti}/politikere/`, aktiv: "region", H }));
    urls.push(`region/${r.sti}/politikere/`);
    samlet.push({ gruppe: "Regioner", navn: r.kommune, forsamling: "Regionsrådet", sti: `region/${r.sti}/politikere/`, antal: d.medlemmer.length });
  }

  if (samlet.length) {
    await mkdir(join(ROD, "politikere"), { recursive: true });
    await writeFile(join(ROD, "politikere", "index.html"), samleside(samlet, H));
    urls.push("politikere/");
  }
  await writeFile(join(ROD, "assets", "politikere.json"), JSON.stringify(til));
  return urls;
}
