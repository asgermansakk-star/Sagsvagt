// En side for hver af Danmarks 98 kommuner (kommune/<navn>.html) og en oversigt (kommune/index.html).
// København er åben med rigtige sager; de andre kommuner er "på vej" og samler tilmeldinger, så vi kan se,
// hvor Sagsvagt skal åbne næste gang. Listen over kommuner (navn, region, kommunekode og hjemmeside) ligger i
// avis/kommuner.json og er hentet fra Wikidata. byg.mjs kalder bygKommuner().
import { sidstHentet } from "./friskhed.mjs";
import { writeFile, mkdir, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { bygUdgave } from "./udgave.mjs";
import { nyForside } from "./nyforside.mjs";
import { LIVE } from "./samlet-valg.mjs";
import { erAaben, alleAabne } from "./aabning.mjs";

const REGIONER = ["Hovedstaden", "Sjælland", "Syddanmark", "Midtjylland", "Nordjylland"];

// sager: Københavns sager. andre: sager fra de andre kommuner, vi henter (data/<kommune>.json). En kommune er
// "åben", når vi har sager fra den, og avis/aabning.json siger det; så viser dens side sagerne. Er den lukket for en tid, er dens
// side en undskyldning, men undersiderne bygges stadig, så de ikke slettes på serveren (.htaccess sender dem til undskyldningen).
export async function bygKommuner({ sager, andre = [], alle = [], soegValg = [], KSTED = new Map(), TOPRAAD = new Map() }, h) {
  const { ROD, esc, side, kortDato, erLokaludvalg, bydel } = h;
  const kommuner = JSON.parse(await readFile(join(import.meta.dirname, "kommuner.json"), "utf8"));
  const prKommune = {}; for (const s of andre) (prKommune[s.kommune] ||= []).push(s);
  const AABNE = new Set(["koebenhavn", ...kommuner.filter((k) => prKommune[k.navn]?.length && erAaben(k.slug)).map((k) => k.slug)]);
  const pause = !alleAabne(); // avisen er lukket for en tid i alle andre kommuner end dem i avis/aabning.json
  await rm(join(ROD, "kommune"), { recursive: true, force: true });
  await mkdir(join(ROD, "kommune"), { recursive: true });
  // Min avis lader brugeren vælge mellem de åbne kommuner (København først, resten alfabetisk)
  await writeFile(join(ROD, "kommune", "aabne.json"), JSON.stringify(kommuner.filter((k) => AABNE.has(k.slug))
    .sort((a, b) => (a.slug === "koebenhavn" ? -1 : b.slug === "koebenhavn" ? 1 : a.navn.localeCompare(b.navn, "da"))).map(({ navn, slug }) => {
      const hentet = sidstHentet(h.opdateret?.[slug], h.IDAG); // kun når det er længe siden (avis/friskhed.mjs)
      return { navn, slug, ...(hentet ? { hentet } : {}) };
    })));

  // De kommuner, avisen er lukket i for en tid, så appen kan sige undskyld i stedet for, at kommunen ikke findes
  await writeFile(join(ROD, "kommune", "lukkede.json"), JSON.stringify(pause ? kommuner.filter((k) => !AABNE.has(k.slug)).sort((a, b) => a.navn.localeCompare(b.navn, "da")).map(({ navn, slug }) => ({ navn, slug })) : []));

  const domaene = (web) => web.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const tilmeld = (k) => `../vagt.html?kommune=${encodeURIComponent(k.navn)}&amp;fra=kommune-${k.slug}#tilmeld`;
  // København går direkte til avisens forside, ligesom de andre åbne kommuner går direkte til deres egen avis. Er det nye design
  // live, har København sin egen side som de andre (forsiden viser den kommune, læseren sidst valgte)
  const kHref = (k) => (k.slug === "koebenhavn" && !LIVE ? "../index.html" : `${k.slug}.html`);
  // Næsten alle kommuner er åbne, så kun de få, der ikke er, får et mærke ("på vej"); et "åben" ved hver kommune var støj
  const chips = (liste) => `<ul class="chips">${liste.map((k) => `<li><a href="${kHref(k)}">${esc(k.navn)}${pause || AABNE.has(k.slug) ? "" : ' <span class="paa-vej">på vej</span>'}</a></li>`).join("")}</ul>`;
  // De nyeste vigtige sager fra København som eksempel på, hvad man får
  const eksempler = sager.filter((s) => s.status !== "kommer" && s.vaegt >= 2 && !s.rutine).slice(0, 4);
  const eksempel = `<ul class="notitser">${eksempler.map((s) => `<li><span class="nh-hvor">${esc(erLokaludvalg(s.udvalg) ? bydel(s.udvalg) : s.udvalg)} <span class="nh-dato">${kortDato(s.dato)}</span></span> <a href="../${s.url}">${esc(s.titel)}</a></li>`).join("")}</ul>`;
  const stil = `<style>
  .kommune-side .kicker a { color: inherit; }
  .kommune-tilmeld { background: var(--nat); color: var(--kalk); border-radius: 12px; padding: 24px 26px; margin: 26px 0 34px; display: flex; flex-wrap: wrap; gap: 14px 24px; align-items: center; justify-content: space-between; }
  .kommune-tilmeld p { margin: 0; max-width: 34em; }
  .kommune-tilmeld b { display: block; font-size: 1.125rem; margin-bottom: 4px; }
  .kommune-tilmeld .btn { white-space: nowrap; }
  .kommune-side h2 { font-size: 1.25rem; margin: 34px 0 10px; }
  .kommune-side .punkter { margin: 0; padding-left: 20px; display: grid; gap: 6px; max-width: 46em; }
  .chips .paa-vej { font: 600 .72rem/1.2 var(--rund, inherit); color: var(--muted); background: color-mix(in srgb, var(--nat) 7%, transparent); border-radius: 999px; padding: 3px 8px; margin-left: 6px; }
  .region-h { font-size: 1.125rem; margin: 30px 0 10px; }
  .kommune-side .knapper { display: flex; flex-wrap: wrap; gap: 12px; margin: 26px 0 0; }
  .kommune-side .btn.sek { background: none; color: var(--nat); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--nat) 28%, transparent); }
  .kommune-side .egne { margin: 40px 0 72px; font-size: var(--sekundaer); color: var(--muted); max-width: 40em; }
</style>`;

  // Avis for en åben kommune med egne sager, bygget som Københavns forside: tophistorie, tre historier, Kort nyt
  // og en højrespalte med tilmelding, udvalgene og kalenderen. Hvert udvalg får sin egen side under kommune/<navn>/.
  const { kicker, saetninger, ugedag, datoTekst, stor, slug, vagtBoks, notits, topHistorie, sagGitter, billedeSti } = h;
  const kommuneSider = [];
  const spred = (liste, n, max) => { const talt = {}; const ud = []; for (const s of liste) { if (ud.length >= n) break; if ((talt[s.udvalg] = (talt[s.udvalg] || 0) + 1) <= max) ud.push(s); } return ud; };
  const egenSide = async (k, egne) => {
    const afholdt = egne.filter((s) => s.status !== "kommer");
    // Samme sag behandles ofte først i et udvalg og så i byrådet; på forsiden står den kun én gang (den vigtigste)
    const set = new Set(), unik = (l) => l.filter((s) => { const t = s.titel.toLowerCase(); if (set.has(t)) return false; set.add(t); return true; });
    const nyheder = unik(afholdt.filter((s) => s.vaegt > 0 && !s.rutine).sort((a, b) => b.score - a.score));
    const top = nyheder[0] || afholdt[0] || egne[0];
    const prUdvalg = {}; for (const s of egne) (prUdvalg[s.udvalg] ||= []).push(s);
    const udvalg = Object.keys(prUdvalg).sort((a, b) => Math.max(...prUdvalg[b].map((s) => s.vaegt)) - Math.max(...prUdvalg[a].map((s) => s.vaegt)) || a.localeCompare(b, "da"));
    const R = "../";

    // Udvalgssider: kommune/<kommune>/<udvalg>.html, som Københavns udvalgssider
    await mkdir(join(ROD, "kommune", k.slug), { recursive: true });
    for (const u of udvalg) {
      const sti = `kommune/${k.slug}/${slug(u)}.html`;
      if (AABNE.has(k.slug)) kommuneSider.push(sti);
      await writeFile(join(ROD, sti), side({
        titel: `${u}, ${k.kommune} – Sagsvagt`, beskrivelse: `Sager og beslutninger fra ${u} i ${k.kommune}, hentet fra kommunens dagsordener og referater.`,
        sti, rod: "../../", aktiv: "k-udvalg", kommune: k,
        indhold: `<div class="wrap"><div class="listing"><p class="kicker"><a href="../${k.slug}.html">${esc(k.navn)}</a></p><h1>${esc(u)}</h1>${h.flereListe(prUdvalg[u].sort((a, b) => b.dato.localeCompare(a.dato) || a.nr - b.nr).map((s) => `<article>${kicker(s, "../../", false)}<h2 class="hl"><a href="../../${s.url}">${esc(s.titel)}</a></h2></article>`))}</div></div>`,
      }));
    }

    // Den gamle forside i én spalte (kun med NYFORSIDE=0): tophistorien, gitteret med "Vis flere" og tilmeldingen
    const gammel = `<div class="wrap forside">
  ${topHistorie(top, R, billedeSti)}
  ${sagGitter(nyheder.filter((s) => s !== top).sort((a, b) => b.dato.localeCompare(a.dato) || b.score - a.score).slice(0, 72), R, billedeSti)}
  ${vagtBoks(R, `kommune-${k.slug}`, k.navn)}
  <p class="kilde-note">Sagsvagt læser dagsordener og referater fra byrådet og udvalgene i ${esc(k.kommune)}. ${esc(k.navn)} er ny på Sagsvagt, så vi viser de møder, kommunen har udgivet de seneste to måneder. Hver sag linker til kommunens eget dokument. <a href="./">Andre kommuner</a></p>
</div>
<style>.kilde-note { margin: 40px 0 56px; padding-top: 16px; border-top: 1px solid var(--rule); font-size: var(--sekundaer); color: var(--muted); max-width: 52em; }</style>`;
    return { gammel, top, nyheder };
  };
  // Kommunens forside som Københavns "I dag" (avis/nyforside.mjs, Asger 6/12-2026: alt i samme stilrene design): kommunens natkort
  // øverst, Dagens sag, Besluttet, Emner, De næste dage og Kort nyt. Hovedet (titel, deling, login-laget) kommer fra side(), som i byg.mjs.
  const nyKommuneForside = async (k, egne, { top, nyheder }, sideArg) => {
    const tom = side({ ...sideArg, indhold: "" });
    const hoved = tom.slice(tom.indexOf("<head>") + 6, tom.indexOf("</head>")).replace(/<link rel="(preload|stylesheet)"[^>]*>\n?/g, "").trim();
    const krop = tom.slice(tom.indexOf(">", tom.indexOf("<body")) + 2, tom.indexOf('<a class="spring"'));
    return nyForside({
      sager: egne, nyheder, top, idag: h.IDAG, plankort: h.plankort, H: h, hoved, krop, k, rod: "../",
      efter: '<script src="../assets/konto.js" defer></script>',
      note: `${k.navn} er ny på Sagsvagt, så vi viser de møder, kommunen har udgivet de seneste to måneder. Hver sag linker til kommunens eget dokument.`,
    });
  };

  for (const k of kommuner) {
    const aaben = AABNE.has(k.slug), egne = prKommune[k.navn] || [];
    const naboer = kommuner.filter((x) => x.region === k.region && x !== k).sort((a, b) => a.navn.localeCompare(b.navn, "da"));
    // Emner, Udvalg, Møder og Søg som i København (avis/udgave.mjs)
    const udgaveSider = !egne.length ? [] : (await bygUdgave(k, egne, alle.filter((s) => s.kommune === k.navn), soegValg, h, KSTED.get(k.navn) || { prSted: new Map(), prBy: new Map() }, TOPRAAD.get(k.navn)));
    if (aaben) kommuneSider.push(...udgaveSider); // en lukket kommunes sider skal ikke i sitemap
    // kommune/koebenhavn.html er kun en henvisning til avisens forside (for gamle links)
    if (k.slug === "koebenhavn") {
      await writeFile(join(ROD, "kommune", "koebenhavn.html"), `<!doctype html><html lang="da"><head><meta charset="utf-8"><title>Sagsvagt i København</title><link rel="canonical" href="${h.SITE_URL}index.html"><meta http-equiv="refresh" content="0; url=../index.html"><meta name="robots" content="noindex"></head><body><p><a href="../index.html">Gå til Sagsvagt i København</a></p></body></html>`);
      continue;
    }
    const egen = egne.length ? await egenSide(k, egne) : null;
    const lukket = pause && !aaben;
    const indhold = lukket ? `<div class="wrap"><div class="listing kommune-side lukket">
  <h1>Sagsvagt er lukket i ${esc(k.navn)} for en tid</h1>
  <p class="intro">Undskyld. Vi gør avisen færdig i København først, og snart åbner den i de andre kommuner igen.</p>
  <p class="knapper"><a class="btn" href="${tilmeld(k)}">Få besked, når ${esc(k.navn)} åbner</a> <a class="btn sek" href="../index.html">Læs avisen fra København</a></p>
  <p class="egne">Du kan imens læse dagsordenerne hos ${esc(k.kommune)}: <a href="${esc(k.web)}" rel="nofollow">${esc(domaene(k.web))}</a></p>
</div></div>${stil}` : egen ? egen.gammel
      : `<div class="wrap"><div class="listing kommune-side">
  <p class="kicker"><a href="./">Alle kommuner</a> · Region ${esc(k.region)}</p>
  <h1>Sagsvagt i ${esc(k.navn)}</h1>
  <div class="kommune-tilmeld"><p><b>Skriv dig op til ${esc(k.navn)}</b>Det er gratis. Du får besked, når Sagsvagt åbner i ${esc(k.kommune)}, og hver tilmelding rykker ${esc(k.navn)} op i køen.</p><a class="btn" href="${tilmeld(k)}">Skriv mig op</a></div>
  <h2>Det får du, når ${esc(k.navn)} åbner</h2>
  <ul class="punkter">
    <li>Én mail hver mandag med de sager fra byrådet og udvalgene i ${esc(k.navn)}, der handler om dine emner, fx skoler, trafik, lokalplaner eller budget.</li>
    <li>Et kort resumé af hver sag: hvad der skal besluttes, hvornår og hvad politikerne besluttede.</li>
    <li>Et link til kommunens eget dokument, så du altid kan læse hele sagen.</li>
  </ul>
  <h2>Se, hvordan det ser ud i København</h2>
  <p>Sagsvagt kører allerede i København. Her er nogle af de seneste beslutninger:</p>
  ${eksempel}
  <p><a href="../index.html">Se Sagsvagt i København</a></p>
  <h2>Indtil da</h2>
  <p>${esc(k.kommune)} lægger selv dagsordener og referater ud på <a href="${esc(k.web)}" rel="nofollow">${esc(domaene(k.web))}</a>.</p>
  <h2>Andre kommuner i Region ${esc(k.region)}</h2>
  ${chips(naboer)}
</div></div>${stil}`;
    const sideArg = {
      titel: lukket ? `Sagsvagt er lukket i ${k.navn} for en tid – Sagsvagt` : aaben ? `Sagsvagt i ${k.navn}: nyt fra byråd og udvalg – Sagsvagt` : `Følg byrådet i ${k.navn} – Sagsvagt`,
      beskrivelse: aaben
        ? `Det, politikerne i ${k.kommune} har besluttet og skal tage stilling til, fra byråd, udvalg og lokaludvalg.`
        : lukket ? `Vi gør avisen færdig i København først. Snart åbner Sagsvagt i ${k.navn} igen.` : `Få besked, når byrådet og udvalgene i ${k.kommune} tager dit emne op. Skriv dig op, så åbner Sagsvagt i ${k.navn}.`,
      sti: `kommune/${k.slug}.html`, rod: "../", aktiv: !lukket && egne.length ? "k-forside" : "kommune", indhold, kommune: !lukket && egne.length ? k : null,
      login: !lukket && egne.length > 0, // avisens forside i kommunen kræver login (Asger 2/12-2026); sagerne er åbne
    };
    await writeFile(join(ROD, "kommune", `${k.slug}.html`), egen && !lukket && process.env.NYFORSIDE !== "0" ? await nyKommuneForside(k, egne, egen, sideArg) : side(sideArg));
  }

  // De åbne kommuner: København først, så de andre alfabetisk
  const aabneNavne = ["København", ...kommuner.filter((k) => AABNE.has(k.slug) && k.slug !== "koebenhavn").map((k) => k.navn).sort((a, b) => a.localeCompare(b, "da"))];
  await writeFile(join(ROD, "kommune", "index.html"), side({
    titel: pause ? "Kun København er åben lige nu – Sagsvagt" : "Sagsvagt i alle kommuner – Sagsvagt",
    beskrivelse: pause ? `Lige nu er Sagsvagt kun åben i ${aabneNavne.join(", ").replace(/, ([^,]*)$/, " og $1")}. De andre kommuner åbner igen senere.` : `Find din kommune, og se, hvad byrådet og udvalgene har besluttet. Sagsvagt har dagsordener og referater fra ${aabneNavne.length} af landets ${kommuner.length} kommuner.`,
    sti: "kommune/", rod: "../", aktiv: "kommune",
    indhold: `<div class="wrap"><div class="listing kommune-side">
  <h1>${pause ? "Kun København er åben lige nu" : "Sagsvagt i din kommune"}</h1>
  ${pause ? `<p class="intro">Undskyld. Vi gør avisen færdig i København først, og snart åbner den i de andre kommuner igen.</p>
  <p class="knapper"><a class="btn" href="../index.html">Læs avisen fra København</a></p>` : ""}
  <section class="dine-k" id="dine-k" hidden><h2 class="region-h">Dine kommuner</h2><ul class="chips"></ul><p><a href="../min/#kommuner">Følg flere kommuner i Min avis</a></p></section>
  <label class="k-soeg"><span>Find din kommune</span><input type="search" id="k-soeg" placeholder="Skriv fx Aarhus eller Køge" autocomplete="off"></label>
  <p class="k-ingen" id="k-ingen" hidden>Ingen kommuner passer. Tjek stavemåden.</p>
  ${REGIONER.map((r) => `<section class="region"><h2 class="region-h">Region ${r}</h2>${chips(kommuner.filter((k) => k.region === r).sort((a, b) => a.navn.localeCompare(b.navn, "da")))}</section>`).join("\n  ")}
</div></div>${stil}
<style>
  .k-soeg { display: block; max-width: 420px; margin: 22px 0 8px; }
  .k-soeg span { display: block; font-size: .8125rem; font-weight: 700; margin-bottom: 6px; }
  .k-soeg input { width: 100%; font: inherit; font-size: 1.0625rem; }
  .k-ingen { color: var(--muted); }
  .dine-k { margin-top: 22px; }
  .dine-k[hidden] { display: none; }
  .dine-k p { margin: 10px 0 0; font-size: .9375rem; }
  .region[hidden], .region li[hidden], .k-ingen[hidden] { display: none; }
</style>
<script>
  // Logget ind: de kommuner, man følger (gemt af Min avis i sv-mine-k), står øverst, så man hurtigt kan skifte mellem dem
  (function () {
    try {
      var mine = localStorage.getItem("sv-inde") && JSON.parse(localStorage.getItem("sv-mine-k") || "null");
      if (!Array.isArray(mine) || !mine.length) return;
      var boks = document.getElementById("dine-k"), ul = boks.querySelector("ul");
      mine.forEach(function (k) {
        if (!k || !/^[a-z0-9-]+$/.test(k.s)) return;
        var li = document.createElement("li"), a = document.createElement("a");
        a.href = ${LIVE ? 'k.s + ".html"' : 'k.s === "koebenhavn" ? "../index.html" : k.s + ".html"'}; a.textContent = k.n || k.s;
        li.appendChild(a); ul.appendChild(li);
      });
      boks.hidden = !ul.children.length;
    } catch (e) {}
  })();
  // Filtrér kommunerne, mens man skriver; Enter går til den første, der passer
  (function () {
    var felt = document.getElementById("k-soeg"), links = [].slice.call(document.querySelectorAll(".region .chips a"));
    var norm = function (s) { return s.toLowerCase().replace(/aa/g, "å").replace(/\\s+kommune$/, "").trim(); };
    function filtrer() {
      var v = norm(felt.value), nogen = false;
      links.forEach(function (a) { var ok = !v || norm(a.firstChild.textContent).indexOf(v) === 0 || norm(a.firstChild.textContent).indexOf("-" + v) > -1; a.parentNode.hidden = !ok; nogen = nogen || ok; });
      [].forEach.call(document.querySelectorAll(".region"), function (r) { r.hidden = !r.querySelector("li:not([hidden])"); });
      document.getElementById("k-ingen").hidden = nogen;
    }
    felt.addEventListener("input", filtrer);
    felt.addEventListener("keydown", function (e) { if (e.key === "Enter") { var f = links.find(function (a) { return !a.parentNode.hidden; }); if (f) location.href = f.href; } });
  })();
</script>`,
  }));
  return { kommuner, kommuneSider };
}
