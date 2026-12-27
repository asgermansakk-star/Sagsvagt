// Folketinget og regionsrådene i avisen (PLAN-folketing-regioner.md). Et niveau er en kilde, ikke et nyt produkt:
// sagerne får sider og emner som kommunernes, men bygges her, så kommunernes sider (byg.mjs, kommuner.mjs) er uændrede.
//
// Folketinget: data/folketinget.json (avis/hent-ft.mjs) → folketinget/ (denne uge) og folketinget/<nr>.html pr. sag.
// Regionerne: data/regioner/<slug>.json (avis/hent-firstagenda.mjs --regioner) → region/, region/<slug>/ og en side pr. sag.
// Begge skriver deres sager til assets/niveauer.json, som Min avis og mandagsmailen kan læse.
//
// Partineutralitet (planens afsnit 5): Folketingets egne resuméer og afstemningstekster vises uændret, uden egne vinkler.
// Beslutningsforslag står for sig under lovforslagene og aldrig øverst, så partier med mange forslag ikke fylder mest.
import { sidstHentet, hentetLinje } from "./friskhed.mjs";
import { sagensVej, vejBoks } from "./ekstra.mjs";
import { listeDek } from "./tekst.mjs";
import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMNER, emnerFor, forklar } from "./beriget.mjs";
import { FLYTTET, flyttetSide } from "./adresser.mjs";
import { aktualitet } from "./aktualitet.mjs";

const RAAD_MAX = 30, SENESTE_MAX = 80;
// Er der sider for forsamlingens politikere (avis/politikere.mjs)? Så linker oversigten til dem
const harPolitikere = (hvem) => { try { const f = join(import.meta.dirname, "..", "data", "politikere", hvem === "ft" ? "ft.json" : "regioner.json"); const d = JSON.parse(readFileSync(f, "utf8")); return hvem === "ft" ? !!d.medlemmer?.length : !!d.regioner?.[hvem]?.medlemmer?.length; } catch { return false; } };
export const REGIONER = JSON.parse(await readFile(join(import.meta.dirname, "regioner.json"), "utf8"));
// Kommunens region (kommuner.json: "Hovedstaden", "Sjælland" …) → regionsrådet fra 2027 (Østdanmark for begge)
export const regionFor = (kommuneRegion) => REGIONER.find((r) => r.kommuneRegioner.includes(kommuneRegion)) || null;
// Alle kommuner (avis/kommuner.json) som { slug: regionens slug }, til assets/niveauer.json
export const kommuneRegioner = (kommuner) => Object.fromEntries(kommuner.map((k) => [k.slug, regionFor(k.region)?.slug]).filter(([, r]) => r));

const HAENDELSE = /^(Fremsættelse|1\. behandling|2\. behandling|3\. behandling|Afstemning)/;
// Folketingets korte titler slutter med punktum. Det fjernes, men ikke fra en forkortelse som "m.v." eller "osv."
export const udenPunktum = (t) => (t = t.trim(), /(\p{L}\.\p{L}+\.|\b(?:mv|osv|etc|jf|ca|nr)\.)$/iu.test(t) ? t : t.replace(/\.$/, ""));
const nr = (s) => s.nummer.replace(/\s+/g, "").toLowerCase();
// Samlingen står i adressen (folketinget/20261/l55.html), så L 1 i næste samling ikke overskriver L 1 i denne (skoleplanen,
// trin 3, 15/12-2026). Samlingens kode står i sagens id ("ft-20261-L55", avis/hent-ft.mjs).
export const samlingKode = (s) => s.id.split("-")[1];
// Før 15/12-2026 hed adresserne folketinget/l55.html uden samling. De peger for altid på samlingen 2026-27.
export const FOER_SAMLING = "20261";

// Folketingets sag i samme form som kommunernes, så lister, Min avis og mailen kan vise den
export function ftSag(s, idag) {
  const udfald = /vedtaget/i.test(s.afstemning) ? "vedtaget" : /forkastet/i.test(s.afstemning) ? "forkastet" : /bortfald/i.test(s.afstemning) ? "bortfaldet" : "";
  const trin = (s.trin || []).filter((t) => HAENDELSE.test(t.titel));
  const sket = trin.filter((t) => t.dato <= idag), kommer = trin.filter((t) => t.dato > idag);
  const seneste = sket.at(-1) || null, naeste = kommer[0] || null;
  // Datoen er den seneste hændelse, når sagen er afgjort eller intet kommer; ellers den næste, så "På dagsordenen" står
  // med den dato, sagen kommer på (før stod en kommende sag med datoen for sidste behandling, 12/12-2026)
  const dato = udfald && seneste ? seneste.dato : naeste ? naeste.dato : seneste?.dato || s.dato;
  return {
    ...s, niveau: "ft", udvalg: "Folketinget", kommune: "Folketinget", udfald, seneste, naeste, dato,
    status: udfald ? "besluttet" : naeste && naeste.dato >= idag ? "kommer" : "behandlet",
    titel: udenPunktum(s.titel.replace(/^./, (c) => c.toUpperCase())),
    emner: s.emner?.length ? s.emner : emnerFor(`${s.titel} ${s.fuld_titel || ""} ${s.resume || ""}`),
    url: `folketinget/${samlingKode(s)}/${nr(s)}.html`,
    dek: (s.resume || "").split(/\n\s*\n/)[0].slice(0, 300),
  };
}

export async function laesFolketinget(rod, idag) {
  const d = await readFile(join(rod, "data", "folketinget.json"), "utf8").then(JSON.parse).catch(() => null);
  if (!d?.sager) return { samling: "", sager: [] };
  return { samling: d.samling, sager: Object.values(d.sager).map((s) => ftSag(s, idag)).sort((a, b) => b.dato.localeCompare(a.dato) || a.nummer.localeCompare(b.nummer, "da", { numeric: true })) };
}

const REGION_HENTET = {}; // hvornår robotten sidst hentede fra regionen (avis/friskhed.mjs)
export async function laesRegioner(rod) {
  const ud = [];
  for (const r of REGIONER) {
    const d = await readFile(join(rod, "data", "regioner", `${r.slug}.json`), "utf8").then(JSON.parse).catch(() => null);
    REGION_HENTET[r.slug] = d?.opdateret || "";
    if (d?.sager) ud.push(...Object.values(d.sager).map((s) => ({ ...s, kommune: r.kommune })));
  }
  return ud;
}

// Regionens sag efter berig() (byg.mjs): adresserne ligger under region/<sti>/ (slug "region-midtjylland" er datafilen og sagernes id)
export const regionAdresser = (s) => {
  const r = REGIONER.find((x) => x.kommune === s.kommune);
  return { ...s, niveau: "region", region: r.slug, url: `region/${r.sti}/${s.url.replace(/^sag\//, "")}`, udvalgUrl: `region/${r.sti}/` };
};

export async function bygNiveauer({ ft, regionSager, kommuner }, H) {
  const { ROD, IDAG, SITE_URL, esc, side, datoTekst, kortDato, ugedag, stor, flereListe, afsnitTilHtml, fejlLink, DEL_SCRIPT, delRad } = H;
  // Tidligere samlingers sider (folketinget/<kode>/) og de gamle adresser uden samling bliver stående; resten bygges igen
  const nu = new Set(ft.sager.map(samlingKode));
  await mkdir(join(ROD, "folketinget"), { recursive: true });
  for (const f of await readdir(join(ROD, "folketinget"))) {
    if (/^\d{5}$/.test(f) && !nu.has(f)) continue;
    if (f.endsWith(".html") && (await readFile(join(ROD, "folketinget", f), "utf8")).includes(FLYTTET)) continue;
    await rm(join(ROD, "folketinget", f), { recursive: true, force: true });
  }
  await rm(join(ROD, "region"), { recursive: true, force: true }); await mkdir(join(ROD, "region"), { recursive: true });
  const tags = (s) => s.emner.length ? `<p class="emner">${s.emner.map((id) => `<span class="emne-tag ${EMNER[id].f}">${esc(EMNER[id].navn)}</span>`).join("")}</p>` : "";
  const urls = [];

  // ---------- Folketinget ----------
  const ftStatus = (s) => s.udfald ? `<span class="status besluttet">${stor(s.udfald)} ${kortDato(s.seneste?.dato || s.dato)}</span>`
    : s.naeste ? `<span class="status kommer">${esc(s.naeste.titel)} ${kortDato(s.naeste.dato)}</span>`
    : s.seneste ? `<span class="status">${esc(s.seneste.titel)} ${kortDato(s.seneste.dato)}</span>` : "";
  const ftKicker = (s, rod) => `<p class="kicker">${ftStatus(s)}, <a href="${rod}folketinget/">${esc(s.type)} ${esc(s.nummer)}</a></p>`;
  const ftListe = (s, rod) => `<article>${ftKicker(s, rod)}<h2 class="hl"><a href="${rod}${s.url}">${esc(s.titel)}</a></h2></article>`;
  const afstemningHtml = (t) => t ? `<section class="ft-afst" aria-labelledby="afst-h"><h2 id="afst-h">Afstemningen</h2>${t.trim().split(/\n+/).map((l) => `<p>${esc(l.trim())}</p>`).join("")}<p class="lille">Folketingets egen tekst. Partierne står i den rækkefølge, Folketinget skriver dem.</p></section>` : "";
  const tidslinje = (s) => s.trin?.length ? `<section aria-labelledby="trin-h"><h2 id="trin-h">Behandlingen i Folketinget</h2><ul class="ft-trin">${s.trin.filter((t) => HAENDELSE.test(t.titel) || /Betænkning/.test(t.titel)).map((t) => `<li${t.dato > IDAG ? ' class="kommer"' : ""}><b>${esc(t.titel)}</b> <span>${stor(ugedag(t.dato))} ${datoTekst(t.dato)}</span></li>`).join("")}</ul></section>` : "";
  for (const s of ft.sager) {
    await mkdir(join(ROD, "folketinget", samlingKode(s)), { recursive: true });
    // Den gamle adresse uden samling sender videre (kun samlingen 2026-27, se FOER_SAMLING)
    if (samlingKode(s) === FOER_SAMLING) await writeFile(join(ROD, "folketinget", `${nr(s)}.html`), flyttetSide({ titel: `${s.nummer}: ${s.titel}`, til: s.url }));
    const artikel = `<article>
      <header>
        ${ftKicker(s, "../../")}
        <h1 class="hl">${esc(s.titel)}</h1>
        ${tags(s)}
      </header>
      <div class="body">
        ${s.resume ? `<section class="kf" aria-labelledby="kf-h"><h2 id="kf-h">Folketingets resumé</h2>${forklar(afsnitTilHtml(s.resume.trim()), esc, 3)}</section>` : `<p class="intro">Folketinget har endnu ikke skrevet et resumé af forslaget. Læs forslaget hos Folketinget.</p>`}
        ${afstemningHtml(s.afstemning)}
        ${tidslinje(s)}
        ${fejlLink(s)}
        <p class="source">Kilde: Folketinget (Folketingets Åbne Data), ${esc(s.type.toLowerCase())} ${esc(s.nummer)}, samling ${esc(ft.samling)}: ${esc(s.fuld_titel)}. <a href="${esc(s.kilde)}" rel="nofollow">Læs forslaget hos Folketinget</a>.</p>
        <!--del-->
      </div>
    </article>`;
    await writeFile(join(ROD, s.url), side({
      titel: `${s.nummer}: ${s.titel} – Folketinget – Sagsvagt`.slice(0, 160), beskrivelse: (s.dek || s.fuld_titel).slice(0, 300),
      sti: s.url, rod: "../../", ogType: "article", aktiv: "folketinget",
      indhold: `<div class="wrap"><div class="article">${artikel.replace("<!--del-->", delRad(SITE_URL + s.url, s.titel))}<aside class="side"><h2 class="rubrik">Folketinget</h2><p><a href="../../folketinget/">Det sker i Folketinget</a></p></aside></div></div>${DEL_SCRIPT}`,
    }));
    urls.push(s.url);
  }
  // Forsiden for Folketinget: det, der sker de næste 14 dage, det, der er stemt om de sidste 14 dage, og alle forslag i samlingen
  const om14 = new Date(Date.parse(IDAG) + 14 * 864e5).toISOString().slice(0, 10), for14 = new Date(Date.parse(IDAG) - 14 * 864e5).toISOString().slice(0, 10);
  const L = ft.sager.filter((s) => s.type === "Lovforslag"), B = ft.sager.filter((s) => s.type === "Beslutningsforslag");
  const kommer = L.filter((s) => s.naeste && s.naeste.dato <= om14).sort((a, b) => a.naeste.dato.localeCompare(b.naeste.dato));
  const stemt = L.filter((s) => s.udfald && s.dato >= for14);
  const sek = (h, id, liste, tom) => `<section aria-labelledby="${id}"><h2 class="rubrik" id="${id}">${h}</h2>${liste.length ? flereListe(liste.map((s) => ftListe(s, "../"))) : `<p>${tom}</p>`}</section>`;
  await writeFile(join(ROD, "folketinget", "index.html"), side({
    titel: "Folketinget – Sagsvagt", beskrivelse: "Lovforslag og beslutningsforslag i Folketinget: det, der skal behandles, og det, der er stemt om. Med Folketingets egne resuméer.",
    sti: "folketinget/", rod: "../", aktiv: "folketinget",
    indhold: `<div class="wrap"><div class="listing"><h1>Folketinget</h1>${harPolitikere("ft") ? `<ul class="chips pl-link"><li><a href="politikere/">Følg et folketingsmedlem</a></li></ul>` : ""}
${sek("De næste 14 dage", "ft-kommer", kommer, "Der står ingen lovforslag på dagsordenen de næste 14 dage.")}
${sek("Stemt om de sidste 14 dage", "ft-stemt", stemt, "Folketinget har ikke stemt om lovforslag de sidste 14 dage.")}
${sek(`Alle lovforslag i samlingen ${esc(ft.samling)}`, "ft-l", L, "Ingen lovforslag endnu.")}
${sek("Beslutningsforslag", "ft-b", B, "Ingen beslutningsforslag endnu.")}
<p class="source">Kilde: Folketingets Åbne Data (oda.ft.dk). Resuméer og afstemninger er Folketingets egen tekst.</p></div></div>`,
  }));
  urls.push("folketinget/");

  // ---------- Regionerne ----------
  const prRegion = new Map(REGIONER.map((r) => [r.slug, []]));
  for (const s of regionSager) prRegion.get(s.region)?.push(s);
  const rKicker = (s, rod) => {
    const st = s.status === "besluttet" ? `<span class="status besluttet">Besluttet ${kortDato(s.dato)}</span>` : s.status === "kommer" ? `<span class="status kommer">På dagsordenen ${kortDato(s.dato)}</span>` : `<span class="status">Behandlet ${kortDato(s.dato)}</span>`;
    return `<p class="kicker">${st}, <a href="${rod}${s.udvalgUrl}">${esc(s.udvalg)}, ${esc(s.kommune)}</a></p>`;
  };
  const vej = sagensVej(regionSager, H), vejH = { ...H, rod: "../../" }; // forretningsudvalget og siden regionsrådet
  for (const s of regionSager) {
    const krop = s.afsnit.filter((a) => a.titel !== "Resumé" && !/beslutning/i.test(a.titel));
    // Samme opstilling som kommunernes sager (avis/sagsside.mjs): faner, referatet, status, nøgletal, partierne og hele sagen
    const ss = H.sagsside(s, {
      esc, idag: IDAG, vej: vej.get(s.id), udfaldOrd: H.udfaldOrd, rod: "../../", status: H.statusDel(s), hvor: s.udvalg, sted: s.kommune, kildeNavn: "regionens", helKilde: "Regionens egen tekst", ugedag, datoTekst,
      overblik: vejBoks(s, vej, vejH) + fejlLink(s),
      hel: forklar(krop.map((a) => `<h2>${esc(a.titel)}</h2>\n${afsnitTilHtml(a.tekst)}`).join("\n") + (s.status === "besluttet" ? `<h2 id="beslutning">Beslutning</h2>\n${afsnitTilHtml(s.beslutning)}` : ""), esc),
    });
    const artikel = `<article>
      <header>
        ${rKicker(s, "../../")}
        <h1 class="hl">${esc(s.titel)}</h1>
        ${tags(s)}
      </header>
      <div class="body">
        ${ss.krop}
        <p class="source">Kilde: ${esc(s.kommune)}, ${esc(s.udvalg)}, ${s.type === "referat" ? "referat" : "dagsorden"} fra mødet ${ugedag(s.dato)} ${datoTekst(s.dato)}, punkt ${s.nr}. <a href="${esc(s.kilde)}" rel="nofollow">Læs den originale sag hos regionen</a>.</p>
        <!--del-->
      </div>
    </article>`;
    await mkdir(join(ROD, s.url, ".."), { recursive: true });
    await writeFile(join(ROD, s.url), side({
      titel: `${s.titel} – ${s.kommune} – Sagsvagt`.slice(0, 160), beskrivelse: (s.dek || s.titel).slice(0, 300),
      sti: s.url, rod: "../../", ogType: "article", aktiv: "region", noindex: s.rutine,
      indhold: `<div class="wrap"><div class="article">${artikel.replace("<!--del-->", delRad(SITE_URL + s.url, s.titel))}<aside class="side"><h2 class="rubrik">${esc(s.kommune)}</h2><p><a href="./">Flere sager fra regionsrådet</a></p></aside></div></div>${DEL_SCRIPT}<script src="../../assets/sagsside.js" defer></script>`,
    }));
    if (!s.rutine) urls.push(s.url);
  }
  const kommunerI = (r) => kommuner.filter((k) => r.kommuneRegioner.includes(k.region)).map((k) => k.navn).sort((a, b) => a.localeCompare(b, "da"));
  for (const r of REGIONER) {
    const liste = prRegion.get(r.slug).filter((s) => !s.rutine);
    const raad = liste.filter((s) => /regionsråd/i.test(s.udvalg)).slice(0, RAAD_MAX);
    const linje = (s) => `<article>${rKicker(s, "../../")}<h2 class="hl"><a href="../../${s.url}">${esc(s.titel)}</a></h2></article>`;
    // Regionssiden viser de seneste sager; resten ligger i arkiv.html, så siden ikke bliver tung på telefonen (Midtjylland: 728 sager, 355 KB)
    const arkiv = liste.length > SENESTE_MAX;
    await mkdir(join(ROD, "region", r.sti), { recursive: true });
    if (arkiv) {
      await writeFile(join(ROD, "region", r.sti, "arkiv.html"), side({
        titel: `Alle sager fra ${r.kommune} – Sagsvagt`, beskrivelse: `Alle sager fra regionsrådet og udvalgene i ${r.kommune} de seneste måneder.`,
        sti: `region/${r.sti}/arkiv.html`, rod: "../../", aktiv: "region",
        indhold: `<div class="wrap"><div class="listing"><p class="kicker"><a href="./">${esc(r.kommune)}</a></p><h1>Alle sager</h1>${flereListe(liste.map(linje))}</div></div>`,
      }));
      urls.push(`region/${r.sti}/arkiv.html`);
    }
    await writeFile(join(ROD, "region", r.sti, "index.html"), side({
      titel: `${r.kommune} – Sagsvagt`, beskrivelse: `Sager og beslutninger fra regionsrådet og udvalgene i ${r.kommune}, hentet fra regionens dagsordener og referater.`,
      sti: `region/${r.sti}/`, rod: "../../", aktiv: "region",
      indhold: `<div class="wrap"><div class="listing"><p class="kicker"><a href="../">Alle regioner</a></p><h1>${esc(r.kommune)}</h1>${harPolitikere(r.slug) ? `<ul class="chips pl-link"><li><a href="politikere/">Følg en politiker i regionsrådet</a></li></ul>` : ""}
<p class="lille region-kommuner">Kommuner: ${esc(kommunerI(r).join(", "))}</p>
${hentetLinje({ hentet: sidstHentet(REGION_HENTET[r.slug], IDAG), hvem: r.kommune, web: "", esc })}
${raad.length ? `<h2 class="rubrik">Regionsrådet</h2>${flereListe(raad.map(linje))}` : ""}
<h2 class="rubrik">${arkiv ? "Seneste sager" : "Alle sager"}</h2>${liste.length ? flereListe(liste.slice(0, SENESTE_MAX).map(linje)) : "<p>Ingen sager endnu.</p>"}
${arkiv ? `<p class="region-arkiv"><a href="arkiv.html">${liste.length > 2 ? `Se alle ${liste.length} sager` : "Se alle sager"}</a></p>` : ""}</div></div>`,
    }));
    urls.push(`region/${r.sti}/`);
  }
  await writeFile(join(ROD, "region", "index.html"), side({
    titel: "Regionerne – Sagsvagt", beskrivelse: "Nyt fra regionsrådene i Nordjylland, Midtjylland, Syddanmark og Østdanmark.", sti: "region/", rod: "../", aktiv: "region",
    indhold: `<div class="wrap"><div class="listing"><h1>Regionerne</h1><ul class="chips">${REGIONER.map((r) => `<li><a href="${r.sti}/">${esc(r.kommune)} <span style="opacity:.6">(${prRegion.get(r.slug).filter((s) => !s.rutine).length})</span></a></li>`).join("")}</ul>
${REGIONER.map((r) => `<h2 class="rubrik"><a href="${r.sti}/">${esc(r.kommune)}</a></h2><p class="lille region-kommuner">${esc(kommunerI(r).join(", "))}</p>`).join("\n")}</div></div>`,
  }));
  urls.push("region/");

  // Til Min avis og mandagsmailen: samme korte form som assets/sager.json, med niveau (n) og region (rg)
  // a: aktualiteten 1–5 (avis/aktualitet.mjs), som forsiden rangerer efter
  const kort = (s) => { const k = ({ id: s.id, t: s.titel, d: listeDek(s.dek), u: s.udvalg, dato: s.dato, st: s.status, ud: s.udfald || undefined, e: s.emner, url: s.url, k: s.kilde, n: s.niveau, rg: s.region, nr: s.nummer, ty: s.type, r: s.rutine ? 1 : 0 }); k.a = aktualitet(k, IDAG); return k; };
  await writeFile(join(ROD, "assets", "niveauer.json"), JSON.stringify({
    opdateret: IDAG, samling: ft.samling,
    regioner: REGIONER.map((r) => ({ slug: r.slug, navn: r.kommune, url: `region/${r.sti}/`, kommuneRegioner: r.kommuneRegioner })),
    // Kommunens slug → regionens slug (som regionFor), så Min avis og mandagsmailen (også PHP-udgaven) kan finde læserens region
    kommuner: kommuneRegioner(kommuner),
    sager: [...ft.sager.map(kort), ...regionSager.filter((s) => !s.rutine).map(kort)],
  }));
  return urls;
}
