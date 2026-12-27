// Ekstra sider og funktioner til avisen: sagens vej, partiernes stemmer, høringer, kalendere og RSS.
// byg.mjs kalder funktionerne her og giver sine egne hjælpere med i `h` (esc, side, kicker, emneLinks …).
import { writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { EMNER, PARTIER, stemmetal } from "./beriget.mjs";
import { erByraad } from "./udfald.mjs";

const OEVERST = /^(Økonomiudvalget|Borgerrepræsentationen)$/;

// ---------- Sagens vej ----------
// Samme sag på flere møder: et fagudvalg → Økonomiudvalget → Borgerrepræsentationen. Vi kobler sager med samme overskrift,
// når de følger den vej (eller er samme udvalg på en senere dato) inden for 150 dage. Rutinesager med ens overskrifter
// i mange udvalg (fx "Tredje sag om bevillingsmæssige ændringer") er forskellige sager og kobles ikke.
// De andre kommuner og regionerne fik det samme 23/12-2026 (se vejeUde): på 7.800 udvalgssager stod der "Udvalget sagde ja", men
// ikke, at byrådet siden havde besluttet sagen, selv om beslutningen lå på Sagsvagt.
const dage = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const erOekonomi = (u = "") => /^(?:\d{4}\s*-\s*\d{4}:\s*)?(?:Udvalget for\s+)?Økonomi|^Magistraten|^Forretningsudvalget/i.test(u);
export const erOeverst = (u) => erByraad(u) || erOekonomi(u);
// "Byrådet 2026" og "Magistraten 2026-29" er Byrådet og Magistraten
export const forum = (u = "") => u.replace(/^\d{4}\s*-\s*\d{4}:\s*/, "").replace(/\s+20\d\d(?:\s*[-–]\s*\d{2,4})?$/, "");
export const NYLIG = 60; // dage: så længe "venter" en sag på det næste møde. Er den ældre, ved vi ikke, hvad der blev af den
export function sagensVej(sager, { udfaldOrd = () => "" } = {}) {
  const norm = (t) => t.toLowerCase().replace(/[^a-zæøå0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const grupper = new Map();
  for (const s of sager) {
    if (s.rutine) continue;
    const kbh = !s.kommune || s.kommune === "København", t = norm(s.kommunensTitel || s.titel);
    if (!kbh && (t.length < 20 || FAELLES.test(t))) continue;
    const k = `${kbh ? "" : s.kommune}|${t}`; if (!grupper.has(k)) grupper.set(k, []); grupper.get(k).push(s);
  }
  const vej = new Map();
  for (const [k, l] of grupper) {
    if (l.length < 2) continue;
    l.sort((a, b) => a.dato.localeCompare(b.dato));
    if (!k.startsWith("|")) { vejeUde(l, vej, udfaldOrd); continue; }
    const fag = new Set(l.filter((s) => !OEVERST.test(s.udvalg)).map((s) => s.udvalg));
    if (fag.size > 1) continue;
    const dage = (new Date(l.at(-1).dato) - new Date(l[0].dato)) / 864e5;
    if (dage > 150 || new Set(l.map((s) => `${s.dato}|${s.udvalg}`)).size < 2) continue;
    for (const s of l) vej.set(s.id, l);
  }
  return vej;
}
// Uden for København: samme titel i samme kommune (kommunen giver sagen den samme titel i udvalget, økonomiudvalget og byrådet).
// Når byrådet har afgjort sagen, slutter vejen, og den samme titel igen er en ny sag ("Tillægsbevillinger" hver måned). Et punkt, som
// alle udvalg har hver for sig (mødeplaner), er ikke én sag; det er det kun, når byrådet samler dem op.
const FAELLES = /mødeplan|mødekalender|møderække|forretningsorden|årshjul|delegation|kompetence(?:fordeling|plan)/i;
function vejeUde(l, vej, udfaldOrd) {
  const rang = (s) => (erByraad(s.udvalg) ? 2 : erOekonomi(s.udvalg) ? 1 : 0), noegle = (s) => `${s.dato}|${s.udvalg}`;
  l.sort((a, b) => a.dato.localeCompare(b.dato) || rang(a) - rang(b));
  let tur = [];
  const luk = () => {
    const t = tur; tur = [];
    const fag = new Set(t.filter((x) => !erOeverst(x.udvalg)).map((x) => x.udvalg));
    if (!t.some((x) => erOeverst(x.udvalg)) || (fag.size > 3 && !t.some((x) => erByraad(x.udvalg)))) return;
    for (const s of t) {
      const set = new Set([noegle(s)]), trin = t.filter((x) => {
        if (x === s) return true;
        if (set.has(noegle(x)) || !(erOeverst(x.udvalg) || x.udvalg === s.udvalg || fag.size <= 3)) return false;
        set.add(noegle(x)); return true;
      });
      if (trin.length > 1) vej.set(s.id, trin);
    }
  };
  for (const s of l) {
    if (tur.length && dage(tur[0].dato, s.dato) > 150) luk();
    tur.push(s);
    if (erByraad(s.udvalg) && s.status === "besluttet" && !/^(?:Udsat|Sendt)/.test(udfaldOrd(s))) luk();
  }
  luk();
}

export function vejBoks(s, vej, h) {
  const l = vej.get(s.id), rod = h.rod || "../";
  const samme = (a, b) => forum(a) === forum(b) || (erByraad(a) && erByraad(b)) || (erOekonomi(a) && erOekonomi(b));
  const mangler = s.videre && dage(s.dato, h.IDAG) <= NYLIG ? s.videre.split(/\s+og\s+|,\s*/).map((x) => x.trim()).filter((u) => erOeverst(u) && !(l || [s]).some((x) => samme(x.udvalg, u))) : [];
  if (!l && !mangler.length) return "";
  const trin = (l || [s]).map((x) => {
    // Samme ord som i status på sagens egen side (udfaldOrd i avis/sagsside.mjs). Før var det det første udsagnsord i referatet, også når det var om et ændringsforslag
    const st = x.status === "besluttet" ? h.udfaldOrd(x) : x.status === "kommer" ? "På dagsordenen" : "Behandlet";
    return `<li class="vej-trin${x === s ? " her" : ""}${x.status === "kommer" ? " kommer" : ""}"><span class="vej-dato">${h.kortDato(x.dato)}</span>`
      + `<span class="vej-hvor">${x === s ? `<b>${h.esc(forum(h.hvorNavn(x.udvalg)))}</b>` : `<a href="${rod}${x.url}">${h.esc(forum(h.hvorNavn(x.udvalg)))}</a>`}</span><span class="vej-st">${h.esc(st)}</span></li>`;
  });
  for (const u of mangler) trin.push(`<li class="vej-trin senere"><span class="vej-dato">Senere</span><span class="vej-hvor">${h.esc(u)}</span><span class="vej-st">Afventer</span></li>`);
  return `<section class="vej" aria-labelledby="vej-h"><h2 id="vej-h">Sagens vej</h2><ol>${trin.join("")}</ol></section>`;
}

// ---------- Partiernes stemmer ----------
// Tæller hver afstemning i referaterne, også om ændringsforslag. Et parti tæller med, når det står på listen over for, imod
// eller undlod. Lokaludvalg stemmer som personer og er ikke med.
export function opgoer(afst) {
  const partier = {}, par = {};
  for (const a of afst) {
    // Et parti, hvis medlemmer stemte forskelligt, har ikke stemt samlet og tæller ikke med i den afstemning
    const side = {}, delt = new Set();
    for (const k of ["for", "imod", "undlod"]) for (const d of a[k]) if (d.b) { if (side[d.b] && side[d.b] !== k) delt.add(d.b); side[d.b] = k; }
    for (const b of delt) delete side[b];
    for (const [b, k] of Object.entries(side)) {
      const p = (partier[b] ||= { n: 0, for: 0, imod: 0, undlod: 0, flertal: 0, kendt: 0 });
      p.n++; p[k]++;
      // "Med flertallet" tæller kun afstemninger, hvor referatet siger, hvad der blev vedtaget
      if (a.vandt) { p.kendt++; if (k === a.vandt) p.flertal++; }
    }
    const bs = Object.keys(side);
    for (const x of bs) for (const y of bs) { if (x === y) continue; const q = (par[`${x}|${y}`] ||= { n: 0, enige: 0 }); q.n++; if (side[x] === side[y]) q.enige++; }
  }
  return { partier, par };
}
/** Afstemningerne, partierne deltog i. Pressesiden (avis/presse.mjs) tæller på de samme, så tallene er ens */
export const partiafstemninger = (sager, erLokaludvalg) => sager.filter((s) => !erLokaludvalg(s.udvalg)).flatMap((s) => s.afstemninger.map((a) => ({ ...a, sag: s })))
  .filter((a) => [...a.for, ...a.imod, ...a.undlod].some((d) => d.b));
// o: til en anden kommune (fx { sti: "kommune/viborg/partier.html", rod: "../../", kommune, hvor: "Viborg Kommune", top: "Byrådet" })
export async function bygPartier(sager, h, o = {}) {
  const { sti = "partier.html", rod = "", kommune = null, hvor = "Københavns", top = "Borgerrepræsentationen", aktiv = "partier" } = o;
  const alle = partiafstemninger(sager, h.erLokaludvalg);
  if (!alle.length) return false;
  const omfang = [
    ["alle", "Alle", alle],
    ["br", top, alle.filter((a) => a.sag.udvalg === top)],
    ["udvalg", "Udvalgene", alle.filter((a) => a.sag.udvalg !== top)],
  ];
  const fra = alle.map((a) => a.sag.dato).sort()[0];
  // Bogstaverne for lokale lister er ikke de samme i alle kommuner: Q er Frie Grønne i København og noget andet i Randers
  const navnFor = (b) => (kommune && !"ABCFIMOVÆØÅ".includes(b) ? `Liste ${b}` : PARTIER[b] || b);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const visning = ([id, navn, afst], i) => {
    const { partier, par } = opgoer(afst);
    const bogst = Object.keys(partier).filter((b) => partier[b].n >= 5).sort((a, b) => a.localeCompare(b, "da"));
    // Tre kolonner, så hele tabellen kan være på en telefon: partiet, stemmerne som én bjælke og andelen med flertallet
    const stemmer = (p) => `<span class="pt-b" role="img" aria-label="${p.for} for, ${p.imod} imod, ${p.undlod} undlod">${[["for", p.for], ["imod", p.imod], ["undl", p.undlod]].filter(([, n]) => n).map(([k, n]) => `<i class="${k}" style="flex-grow:${n}"></i>`).join("")}</span><span class="pt-n" aria-hidden="true"><span class="for">${p.for}<em> for</em></span><span class="imod">${p.imod}<em> imod</em></span><span class="undl">${p.undlod}<em> undlod</em></span></span>`;
    const tabel = `<table class="parti-tabel pt3"><thead><tr><th scope="col">Parti</th><th scope="col">For, imod, undlod</th><th scope="col">Med flertallet</th></tr></thead><tbody>`
      + bogst.map((b) => { const p = partier[b]; return `<tr><th scope="row"><span class="parti"><b>${b}</b> ${h.esc(navnFor(b))}</span></th><td>${stemmer(p)}</td><td>${pct(p.flertal, p.kendt)} %</td></tr>`; }).join("")
      + `</tbody></table>`;
    const matrix = `<div class="matrix-wrap" role="region" tabindex="0" aria-label="Hvem stemmer ens"><table class="matrix"><caption>Hvor ofte to partier stemmer ens, i procent af de afstemninger, begge var med i.</caption><thead><tr><td></td>${bogst.map((b) => `<th scope="col" title="${h.esc(navnFor(b))}">${b}</th>`).join("")}</tr></thead><tbody>`
      + bogst.map((x) => `<tr><th scope="row" title="${h.esc(navnFor(x))}">${x}</th>${bogst.map((y) => {
        if (x === y) return `<td class="selv"></td>`;
        const q = par[`${x}|${y}`]; if (!q || q.n < 3) return `<td class="faa">–</td>`;
        const v = pct(q.enige, q.n);
        return `<td style="--v:${v / 100}" title="${h.esc(navnFor(x))} og ${h.esc(navnFor(y))}: enige i ${q.enige} af ${q.n}">${v}</td>`;
      }).join("")}</tr>`).join("") + `</tbody></table></div>`;
    return `<section class="omfang" id="omfang-${id}"${i ? " hidden" : ""} aria-label="${h.esc(navn)}">
  ${tabel}
  <h2 class="sec-h" style="margin-top:36px">Hvem stemmer ens?</h2>
  ${matrix}
</section>`;
  };
  // De seneste afstemninger, hvor partierne var delt
  const delte = alle.filter((a) => a.for.some((d) => d.b) && a.imod.some((d) => d.b)).sort((a, b) => b.sag.dato.localeCompare(a.sag.dato)).slice(0, 12);
  // Samlet pr. sag (Asger 6/12-2026: "Samme her", mere overskueligt): én celle pr. sag, og hver afstemning som én række med
  // partierne som små brikker for og imod og stemmetallet til sidst. Sætningen om stemmetallet er klippet af, når tallet står i rækken.
  const brik = (d, kl) => (d.b ? `<abbr class="pb ${kl}" title="${h.esc(d.navn)}">${d.b}</abbr>` : `<span class="pb ${kl} pb-navn">${h.esc(d.navn)}</span>`);
  const gruppe = (navn, l, kl) => (l.length ? `<span class="dv-g"><span class="dv-l">${navn}</span>${l.map((d) => brik(d, kl)).join("")}</span>` : "");
  const prSag = new Map();
  for (const a of delte) (prSag.get(a.sag.url) || prSag.set(a.sag.url, []).get(a.sag.url)).push(a);
  const delteHtml = `<div class="celler delte">${[...prSag.values()].map((l) => `<article class="delt">${h.kicker(l[0].sag, rod)}<h3 class="hl"><a href="${rod}${l[0].sag.url}">${h.esc(l[0].sag.titel)}</a></h3>
  ${l.map((a) => {
    const t = stemmetal(a.om);
    const om = (a.om || "Afstemning").replace(/\s*Ingen undlod at stemme\.?/i, "").replace(t ? /\s+med \d+ stemmer? mod \d+/i : /$^/, "").trim();
    return `<div class="dv"><p class="dv-om">${h.esc(om)}</p><p class="dv-st">${gruppe("For", a.for, "for")}${gruppe("Imod", a.imod, "imod")}${gruppe("Undlod", a.undlod, "undl")}${t ? `<span class="dv-tal num">${t.for}–${t.imod}</span>` : ""}</p></div>`;
  }).join("")}</article>`).join("")}</div>`;

  await writeFile(join(h.ROD, sti), h.side({
    titel: kommune ? `Sådan stemmer partierne, ${kommune.navn} – Sagsvagt` : "Sådan stemmer partierne – Sagsvagt",
    beskrivelse: `Hvor ofte partierne i ${kommune ? `${top} og udvalgene i ${hvor}` : "Københavns Borgerrepræsentation og udvalg"} stemmer for og imod, og hvilke partier der oftest stemmer ens. Opgjort ud fra kommunens egne referater.`,
    sti, rod, aktiv, kommune,
    indhold: `<div class="wrap"><div class="listing partier-side">
  <h1>Sådan stemmer partierne</h1>
  <p class="intro">Opgjort ud fra alle afstemninger i referaterne fra ${h.esc(top)} og udvalgene${kommune ? ` i ${h.esc(hvor)}` : ""} siden ${h.datoTekst(fra)}, også afstemninger om ændringsforslag. Et parti tæller med, når det står på listen over for, imod eller undlod. "Med flertallet" er, hvor ofte partiet stemte som det, der blev vedtaget. I udvalgene stemmer partiets medlemmer af udvalget.</p>
  <div class="faner" role="tablist" aria-label="Vis afstemninger fra">${omfang.map(([id, navn], i) => `<button type="button" role="tab" class="fane" data-omfang="${id}" aria-selected="${!i}">${h.esc(navn)}</button>`).join("")}</div>
  ${omfang.map(visning).join("")}
  <h2 class="sec-h celle-h" style="margin-top:40px">Seneste afstemninger, hvor partierne var uenige</h2>
  ${delteHtml}
  <p class="intro" style="margin-top:28px">Alle partier vises ens og i alfabetisk rækkefølge. Sagsvagt er partineutral, og tallene siger intet om, hvorfor et parti stemte, som det gjorde. Læs partiernes protokolbemærkninger i de enkelte sager.</p>
</div></div>
<script>
document.querySelector(".faner").addEventListener("click", function (e) {
  var b = e.target.closest("[data-omfang]"); if (!b) return;
  document.querySelectorAll("[data-omfang]").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
  document.querySelectorAll(".omfang").forEach(function (s) { s.hidden = s.id !== "omfang-" + b.getAttribute("data-omfang"); });
});
</script>`,
  }));
}

// ---------- Høringer ----------
// Fristen er det, læseren skal bruge, så hver række begynder med en datobrik, og "Svar" fører til kommunens egen høring
// (22/12-2026). Københavns åbne høringer kommer fra Bliv Hørt (assets/naerhed.json, avis/naerhed.mjs), så listen er hel. De af vores
// sager, der handler om samme høring (samme frist og fælles ord), står under den: "Behandlet i Vesterbro Lokaludvalg".
// Tomme afsnit vises ikke. o: til en anden kommune, som bygPartier; o.hoeringer: kommunens egne høringer, hvis vi har dem.
const HOERING_STOP = new Set("forslag tillæg lokalplan lokalplanen høring høringssvar kommune kommunes københavns københavn udvalget lokaludvalg svar strategi godkendte drøfter sender behandler".split(" "));
const hoeringOrd = (t) => new Set((String(t || "").toLowerCase().match(/[a-zæøåéü0-9]{4,}/g) || []).filter((o) => !HOERING_STOP.has(o) && !/^20\d\d$/.test(o)));
// Sagerne til hver høring: samme frist, og flest fælles ord, når flere høringer har fristen
export function hoeringMedSager(hoeringer, sager) {
  const ud = hoeringer.map((x) => ({ ...x, sager: [] })), rest = [];
  for (const s of sager) {
    const o = hoeringOrd(`${s.titel} ${s.kommunensTitel || ""}`);
    const faelles = (x) => [...hoeringOrd(`${x.titel} ${x.resume || ""}`)].filter((w) => o.has(w) || [...o].some((v) => v.startsWith(w) || w.startsWith(v))).length;
    const bedst = ud.filter((x) => x.frist === s.frist).map((x) => [x, faelles(x)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0];
    if (bedst) bedst[0].sager.push(s); else rest.push(s);
  }
  return { hoeringer: ud, rest };
}
export async function bygHoeringer(sager, h, o = {}) {
  const { sti = "hoeringer.html", rod = "", kommune = null, hvor = "Københavns Kommune", aktiv = "hoeringer", web = "https://blivhoert.kk.dk", hoeringer = [], hentet = "" } = o;
  // Samme sag kan være behandlet i flere udvalg; den står kun én gang (den nyeste behandling)
  const unik = (l) => { const set = new Set(), v = new Set([...l].sort((a, b) => b.dato.localeCompare(a.dato)).filter((s) => !set.has(s.titel.toLowerCase()) && set.add(s.titel.toLowerCase()))); return l.filter((s) => v.has(s)); };
  const aabne = unik(sager.filter((s) => s.frist && s.frist >= h.IDAG).sort((a, b) => a.frist.localeCompare(b.frist)));
  const sendes = unik(sager.filter((s) => !s.frist && s.hoering && s.status !== "kommer" && (new Date(h.IDAG) - new Date(s.dato)) / 864e5 <= 60).sort((a, b) => b.dato.localeCompare(a.dato)));
  const kommer = unik(sager.filter((s) => s.hoering && s.status === "kommer").sort((a, b) => a.dato.localeCompare(b.dato)));
  const lukket = unik(sager.filter((s) => s.frist && s.frist < h.IDAG && (new Date(h.IDAG) - new Date(s.frist)) / 864e5 <= 120).sort((a, b) => b.frist.localeCompare(a.frist)));
  const dage = (iso) => Math.round((new Date(iso) - new Date(h.IDAG)) / 864e5);
  const om = (n) => (n === 0 ? "sidste dag" : n === 1 ? "1 dag tilbage" : `${n} dage tilbage`);
  const MD = ["jan.", "feb.", "mar.", "apr.", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
  const brik = (iso) => `<p class="hr-dato"><span class="skjult">Frist </span><b>${+iso.slice(8)}.</b> <span>${MD[+iso.slice(5, 7) - 1]}</span></p>`;
  const egne = hoeringMedSager(hoeringer.filter((x) => x.frist && x.frist >= h.IDAG).sort((a, b) => a.frist.localeCompare(b.frist)), aabne);
  const raekker = [
    ...egne.hoeringer.map((x) => ({ frist: x.frist, titel: x.titel, url: x.url, ude: true, meta: [x.type, x.bydel && !/^hele/i.test(x.bydel) ? x.bydel.replace(/\s+-\s+/g, "-") : ""], svar: x.url, sager: x.sager })),
    ...egne.rest.map((s) => ({ frist: s.frist, titel: s.titel, url: rod + s.url, meta: [h.hvorNavn ? h.hvorNavn(s.udvalg) : s.udvalg], svar: web, sager: [] })),
  ].sort((a, b) => a.frist.localeCompare(b.frist));
  const raekke = (r) => `<article class="hr">${brik(r.frist)}<div class="hr-t"><h2 class="hl"><a href="${h.esc(r.url)}"${r.ude ? ' rel="noopener"' : ""}>${h.esc(r.titel)}</a></h2><p class="hr-m"><b${dage(r.frist) <= 7 ? ' class="snart"' : ""}>${om(dage(r.frist))}</b>${r.meta.filter(Boolean).map((m) => ` · ${h.esc(m)}`).join("")}</p>${r.sager.length ? `<p class="hr-s">Behandlet i ${r.sager.slice(0, 4).map((s) => `<a href="${rod}${s.url}">${h.esc(h.hvorNavn ? h.hvorNavn(s.udvalg) : s.udvalg)}</a>`).join(", ")}</p>` : ""}</div><a class="hr-svar" href="${h.esc(r.svar)}" rel="noopener" aria-label="Svar på høringen: ${h.esc(r.titel)}">Svar</a></article>`;
  const udenFrist = (html) => html.replace(/<span class="frist-maerke[^>]*>[\s\S]*?<\/span>/g, ""); // fristen står i datobrikken eller er udløbet
  const kort = (s) => `<article>${udenFrist(h.kicker(s, rod))}<h2 class="hl"><a href="${rod}${s.url}">${h.esc(s.titel)}</a></h2>${h.emneLinks(s, rod)}</article>`;
  const sektion = (titel, l, tegn) => l.length ? `<h2 class="sec-h celle-h">${titel} <span class="celle-n num">${l.length}</span></h2><div class="celler">${l.map(tegn).join("\n")}</div>` : "";
  const alt = [sektion("Åbne høringer", raekker, raekke), sektion("Skal behandles", kommer, kort), sektion("Besluttet at sende i høring", sendes, kort), sektion("Afsluttede høringer", lukket, kort)].filter(Boolean);
  const webNavn = h.esc(web.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
  await writeFile(join(h.ROD, sti), h.side({
    titel: kommune ? `Høringer, ${kommune.navn} – Sagsvagt` : "Høringer – Sagsvagt", beskrivelse: `Forslag fra ${hvor}, som er sendt i høring, og hvornår fristen for at svare udløber.`,
    sti, rod, aktiv, kommune, noindex: !alt.length,
    indhold: `<div class="wrap"><div class="listing hoeringer">
  <h1>Høringer</h1>
  ${hentet}
  ${alt.length ? alt.join("\n  ") : `<p class="celle-tom">Ingen høringer i ${h.esc(kommune?.navn || "København")} lige nu.</p>`}
  <p class="kilde-osm">Høringerne ligger på <a href="${h.esc(web)}" rel="nofollow noopener">${webNavn}</a>.</p>
</div></div>`,
  }));
  return alt.length > 0; // en tom side skrives, så gamle links virker, men linkes ikke
}

// ---------- Kalendere ----------
// Én kalenderfil pr. udvalg og én med alle møder. Møderne er heldagsbegivenheder, fordi referaterne ikke har klokkeslæt.
const icsTekst = (t) => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (l) => { const b = Buffer.from(l, "utf8"); if (b.length <= 74) return l; const ud = []; let s = ""; for (const c of l) { if (Buffer.byteLength(s + c) > (ud.length ? 73 : 74)) { ud.push(s); s = ""; } s += c; } ud.push(s); return ud.join("\r\n "); };
export async function bygKalendere(moeder, h) {
  await rm(join(h.ROD, "kalender"), { recursive: true, force: true }); await mkdir(join(h.ROD, "kalender"), { recursive: true });
  const begivenhed = (m) => {
    const d = m.dato.replace(/-/g, ""); const naeste = new Date(Date.UTC(+m.dato.slice(0, 4), +m.dato.slice(5, 7) - 1, +m.dato.slice(8, 10) + 1)).toISOString().slice(0, 10).replace(/-/g, "");
    const punkter = m.sager.filter((s) => !s.rutine).map((s) => `• ${s.titel}`).join("\n");
    return ["BEGIN:VEVENT", `UID:${d}-${h.slug(m.udvalg)}@sagsvagt.dk`, `DTSTAMP:${d}T000000Z`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${naeste}`,
      `SUMMARY:${icsTekst(`Møde: ${h.hvorNavn(m.udvalg)}`)}`, `DESCRIPTION:${icsTekst(`${m.antal} ${m.antal === 1 ? "punkt" : "punkter"} på dagsordenen.\n${punkter}\n\nDagsordenen: ${m.url}`)}`, `URL:${m.url}`, "TRANSP:TRANSPARENT", "END:VEVENT"].map(fold).join("\r\n");
  };
  const kalender = (navn, l) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sagsvagt//Møder//DA", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    fold(`X-WR-CALNAME:${icsTekst(navn)}`), "X-WR-TIMEZONE:Europe/Copenhagen", "REFRESH-INTERVAL;VALUE=DURATION:PT12H", ...l.map(begivenhed), "END:VCALENDAR"].join("\r\n") + "\r\n";
  const relevante = moeder.filter((m) => (new Date(h.IDAG) - new Date(m.dato)) / 864e5 <= 90);
  await writeFile(join(h.ROD, "kalender", "alle.ics"), kalender("Sagsvagt: Alle møder i København", relevante));
  // Alle udvalg får en kalender (også uden møder de sidste 90 dage), fordi udvalgets side altid linker til den
  const pr = new Map(); for (const m of moeder) if (!pr.has(m.udvalg)) pr.set(m.udvalg, []);
  for (const m of relevante) pr.get(m.udvalg).push(m);
  for (const [u, l] of pr) await writeFile(join(h.ROD, "kalender", `${h.slug(h.erLokaludvalg(u) ? h.bydel(u) : u)}.ics`), kalender(`Sagsvagt: ${h.hvorNavn(u)}`, l));
}
export const kalenderLink = (u, rod, h) => `${rod}kalender/${h.slug(h.erLokaludvalg(u) ? h.bydel(u) : u)}.ics`;

// ---------- RSS ----------
const rfc822 = (iso) => new Date(iso + "T06:00:00Z").toUTCString();
export async function bygFeeds(sager, h) {
  await rm(join(h.ROD, "feed"), { recursive: true, force: true }); await mkdir(join(h.ROD, "feed"), { recursive: true });
  const feed = async (fil, titel, beskrivelse, l) => {
    const items = l.filter((s) => !s.rutine).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 40).map((s) => `<item><title>${h.esc(s.titel)}</title><link>${h.SITE_URL}${s.url}</link><guid isPermaLink="true">${h.SITE_URL}${s.url}</guid><pubDate>${rfc822(s.dato)}</pubDate><category>${h.esc(h.hvorNavn(s.udvalg))}</category><description>${h.esc(s.status === "besluttet" && s.udfald ? `${s.udfald} ${s.dek}` : s.dek)}</description></item>`).join("\n");
    await writeFile(join(h.ROD, "feed", fil), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${h.esc(titel)}</title><link>${h.SITE_URL}</link><atom:link href="${h.SITE_URL}feed/${fil}" rel="self" type="application/rss+xml"/><description>${h.esc(beskrivelse)}</description><language>da</language>\n${items}\n</channel></rss>\n`);
  };
  await feed("alle.xml", "Sagsvagt: København", "Nye sager fra Borgerrepræsentationen, udvalgene og lokaludvalgene i København.", sager);
  for (const [id, e] of Object.entries(EMNER)) await feed(`emne-${id}.xml`, `Sagsvagt: ${e.navn}`, `Nye sager om ${e.navn.toLowerCase()} i København.`, sager.filter((s) => s.emner.includes(id)));
  const pr = new Map(); for (const s of sager) { if (!pr.has(s.udvalg)) pr.set(s.udvalg, []); pr.get(s.udvalg).push(s); }
  for (const [u, l] of pr) await feed(`${h.slug(h.erLokaludvalg(u) ? h.bydel(u) : u)}.xml`, `Sagsvagt: ${h.hvorNavn(u)}`, `Nye sager fra ${h.hvorNavn(u)}.`, l);
}
export const feedLink = (u, rod, h) => `${rod}feed/${h.slug(h.erLokaludvalg(u) ? h.bydel(u) : u)}.xml`;
