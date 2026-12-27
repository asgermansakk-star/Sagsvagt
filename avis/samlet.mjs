// Det samlede Sagsvagt (Asgers skitser 21/12-2026): prototype af en ny forside og en shop.
// Skriver forside-samlet.html, sektor/ og shop/index.html (begge noindex og ikke linket fra resten af sitet).
// Læser assets/sager.json (København), assets/niveauer.json (Folketinget og regionerne), avis/kommuner.json
// og avis/bjarvik-udvalg.json (et øjebliksbillede af Bjarviks seneste analyser, se kilde i filen).
// Kør: node avis/samlet.mjs   (efter avis/byg.mjs, så sager.json og niveauer.json er nye)
//
// Skitserne: logo i midten med profil og ≡ til højre, fanerne Kommunal/Regional/Stat, et aktiebånd, der kører af sig
// selv (blåt = animation), et felt til kommunen, den store nyhed og derunder 2 + 3 kort med emne. Til sidst en karrusel
// med aktieanalyser i stil med JP's "Seneste podcasts" og "Vis flere" (gult = handling).
// Logget ud viser forsiden vejene til Sæt Dagsordenen, Erhverv og shoppen. Logget ind kun dem, kontoen har valgt
// (profil.dele fra api/mig.php, se api/_dele.php).
import { readFile, writeFile, mkdir, access, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { aktualitet, point, ranger, medNaerhed, slaaSammen } from "./aktualitet.mjs";
import { sektorKort as etKort, note as sektorNote, kortFarver } from "./sektorkort.mjs";
import { kortFortalt, sektorerFor, trae, naesteMoede } from "./ideer.mjs";
import { VIS_FOTOS } from "./politikere.mjs";
import { ERHVERV_AABEN } from "./erhverv-kontakt.mjs";
import { minikasse, VIRKSOMHEDERNE } from "./kommunekassen.mjs";
import { dagsdato } from "./friskhed.mjs";
import { glasMenu } from "./nyforside.mjs";
import { APPAVIS, FORSIDE_LIVE, LIVE, VIS_AKTIER, VIS_SHOP, venter } from "./samlet-valg.mjs";

const ROD = join(import.meta.dirname, "..");
const laes = async (f) => JSON.parse(await readFile(join(ROD, f), "utf8"));
const findes = (f) => access(join(ROD, f)).then(() => true, () => false);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MDR = ["jan.", "feb.", "marts", "april", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
// "Nest-klasser" deles ikke ved bindestregen (ordbinder U+2060 efter stregen); "Kultur-, Fritids- og" er uændret
// og et beløb holder sammen: "15,3 mio. kr." (hårdt mellemrum).
// En bindestreg brugt som tankestreg bliver en rigtig, og linjen begynder ikke med den: "Vejle Erhvervshavn – Budget 2027".
const samlet = (t) => String(t || "").replace(/ [-–] /g, "\u00a0– ").replace(/(\p{L})-(?=\p{Ll}{3})|(\d)-(?=\d)/gu, (m) => `${m}\u2060`).replace(/(\d) (?=(?:mio|mia|kr|pct|procent)\b)/g, "$1\u00a0").replace(/\b(mio\.|mia\.) (?=kr\b)/g, "$1\u00a0");
const dato = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd}. ${MDR[m - 1]}`; };
// Overskriften på kortet begynder med emnet: "Godkendelse af Skema A for 26 boliger" bliver "Skema A for 26 boliger". Fem kort i træk
// begyndte ellers ens (Aalborg). Sagens egen side har stadig hele titlen.
const kortTitel = (t) => { const u = String(t || "").replace(/^(?:Godkendelse af|Orientering om|Orientering vedr(?:\.|ørende)?|Orientering:|Drøftelse af|Beslutning om|Stillingtagen til|Behandling af|Endelig vedtagelse:|Endelig vedtagelse af)\s+(?!at\b|,|om\b)/i, ""); return u.length >= 25 ? u.replace(/^./, (c) => c.toUpperCase()) : String(t || ""); };

// Er avisen som i appen (avis/avisen.mjs), skrives denne forside i avis/, som ikke lægges op: koden er stadig prøvet og kan slås til igen
const FORSIDE_FIL = APPAVIS ? "avis/forside-samlet.html" : LIVE ? "index.html" : "forside-samlet.html", KDIR = LIVE ? "kommune" : "kommune-samlet";
const SITE = (process.env.SITE_URL || "https://sagsvagt.dk/").replace(/\/?$/, "/");
// Prøvekørsel (tests): skriv i en anden mappe end sitet
const UD = process.env.SAMLET_UD || ROD;

const SAGER = await laes("assets/sager.json");
const NIV = await laes("assets/niveauer.json");
const KOMMUNER = await laes("avis/kommuner.json");
const BJ = await laes(venter("bjarvik-udvalg.json", VIS_AKTIER));
// Bjarvik uden aktier: virksomhederne i Københavns egne sager og Kommunekassen, som i appen (assets/selskaber.json fra avis/byg.mjs)
const SELSKABER = VIS_AKTIER ? [] : (await laes("assets/selskaber.json")).selskaber;
const AABNE_SLUGS = new Set((await laes("kommune/aabne.json")).map((k) => k.slug));
const IDAG = SAGER.opdateret;
// Kort fortalt og sag til sektor (avis/ideer.mjs): resuméerne i let sprog og koblingen fra emne til Bjarviks sektorer
const RES = (await laes("avis/resume.json")).sager;
const SAGSEK = (await laes("avis/sag-sektor.json")).emner;
const SEKTORER = (await laes(venter("bjarvik-sektorer.json", VIS_AKTIER))).sektorer;
const SEKFINDES = new Set(SEKTORER.map((x) => x.slug)), SEKNAVNE = Object.fromEntries(SEKTORER.map((x) => [x.slug, x.navn]));
const sagSektorer = (s) => (VIS_AKTIER ? sektorerFor(s.e, SAGSEK, SEKFINDES) : []);
const EMNER = SAGER.emner;

// Billeder: de små webp-udgaver, hvis de findes (avis/smaabilleder.mjs), ellers emnekortene
const lille = async (fil, w) => { const s = fil.replace(/^assets\//, "assets/smaa/").replace(/\.jpg$/, `-${w}.webp`); return (await findes(s)) ? s : fil; };
const emneKort = (e) => `assets/emner/kort/${e && EMNER[e] ? e : "generel"}.webp`;
async function billede(s, w = 480) {
  if (s.b) return lille(s.b, w);
  return emneKort((s.e || [])[0]);
}
const emneNavn = (s) => EMNER[(s.e || [])[0]]?.navn || s.u;
const farve = (s) => EMNER[(s.e || [])[0]]?.f || "b";

// Udvælgelse og rangering efter aktualitet 1–5 (avis/aktualitet.mjs, Asger 21/12-2026). Scoren står som "a" på sagen,
// når byg.mjs og niveauer.mjs har kørt; ellers regnes den her. Ved lige score: nyeste først, derefter de fine point.
const RUTINE = /^(deltagere|godkendelse af dagsorden|eventuelt|meddelelser|orientering fra|fra mødet|underskriftsark)/i;
const AKT = (s) => s.a ?? aktualitet(s, IDAG);
const unik = (l) => { const set = new Set(); return l.filter((s) => { const k = s.t.toLowerCase(); if (set.has(k)) return false; set.add(k); return true; }); };
// Samme sag behandlet i flere organer står kun én gang: den nyeste behandling med gruppens højeste score (aktualitet.mjs,
// slaaSammen). Det sker før reglen om højst 2 pr. møde og før nærheden i browseren.
let DUBLETTER = 0;
const mulige = (l) => { const d = slaaSammen(unik(l.filter((s) => s.st !== "kommer" && !s.r && s.t.length >= 25 && !RUTINE.test(s.t))), AKT); DUBLETTER += d.fjernet.length; return d.sager; };
const fin = (s) => point(s, IDAG);
// Højst 2 fra samme møde blandt de øverste (Asger 21/12-2026); mødet er organ og dato. De næste 10 efter de 23 kommer med i
// browserens liste, så der er nogen at rykke op, når nærheden eller reglen skubber en sag ned.
const moede = (s) => `${s.u}|${s.dato}`;
const rang = (l, top) => ranger([...l].sort((x, y) => fin(y) - fin(x)), AKT, top, moede);
const ANTAL = 23, RESERVE = 10;

// Redaktionen kan vælge tophistorien (avis/redaktion.json); den står øverst uanset score
const RED = await laes("avis/redaktion.json").catch(() => ({}));
const kkMulige = mulige(SAGER.sager.filter((s) => (s.v || 0) > 0));
const redTop0 = SAGER.sager.find((s) => s.id === RED.tophistorie);
const redTop = redTop0 && (kkMulige.find((s) => s.id === redTop0.id) || redTop0);
const kkAlle = rang(redTop && !kkMulige.includes(redTop) ? [redTop, ...kkMulige] : kkMulige, redTop);
const kk = kkAlle.slice(0, ANTAL), kkReserve = kkAlle.slice(ANTAL, ANTAL + RESERVE);
// Bydelenes sager kan rykke op, når læseren bor der (+1 i browseren). De to bedste fra hvert lokaludvalg kommer derfor med
// i browserens liste, selv om de ikke er blandt de 23 for alle.
const lokal = (u) => /Lokaludvalg$/.test(u || "");
const kkEkstra = [...new Set(kkMulige.filter((s) => lokal(s.u)).map((s) => s.u))].flatMap((u) => rang(kkMulige.filter((s) => s.u === u && !kk.includes(s) && !kkReserve.includes(s))).slice(0, 2));
const ftAlle = rang(mulige(NIV.sager.filter((s) => s.n === "ft")));
const ft = ftAlle.slice(0, ANTAL);
const regioner = NIV.regioner.map((r) => { const alle = rang(mulige(NIV.sager.filter((s) => s.n === "region" && s.id.startsWith(r.slug + "-")))); return { ...r, sager: alle.slice(0, ANTAL), reserve: alle.slice(ANTAL, ANTAL + RESERVE) }; });

// Kort
// Indstillingernes indledning ("Det foreslås, • at …") og punkttegn hører ikke hjemme i en teaser. Fejlen står i
// sager.json (fra referatet); her skæres indledningen væk, så teksten begynder ved det, der skal ske.
const renTekst = (t) => {
  const r = t.replace(/^det\s+fore?sl[aå]s,?\s*(?:•|\d+\.)?\s*at\s+/i, "").replace(/\s*•\s*/g, " ").replace(/\s{2,}/g, " ").trim();
  return r.charAt(0).toUpperCase() + r.slice(1);
};
const erKort = (src) => /\/plankort\//.test(src); // plankort: titel øverst til venstre; stedkort: nederst
// Det, browseren skal bruge for at tegne og rangere et kort. k, rg og b er til nærheden (aktualitet.mjs, medNaerhed):
// kommunen, regionen og bydelens lokaludvalg. p er de fine point, der skiller sager med samme score og dato.
async function data(s, fuld) {
  const kf = fuld ? kortFortalt(RES[s.id]?.resume) : [], sk = sagSektorer(s);
  const b4 = await billede(s), b9 = await billede(s, 960), tekst = renTekst(s.ud || s.d || "");
  return {
    u: s.url, t: samlet(kortTitel(s.t)), en: emneNavn(s), f: farve(s), b4, kb: erKort(b4) ? 1 : /\/stedkort\//.test(b4) ? 2 : 0, m: `${s.u} · ${dato(s.dato)}`,
    // Teksten vises kun under den store nyhed; reserverne når sjældent derop, så de får en kortere, og forsiden bliver lettere
    x: tekst.length > (fuld ? 150 : 90) ? tekst.slice(0, fuld ? 147 : 87).replace(/\s+\S*$/, "") + " …" : tekst, dato: s.dato, ...(s.st === "behandlet" ? { bh: 1 } : {}), a: AKT(s), p: Math.round(fin(s) * 10) / 10, e: s.e || [],
    ...(b9 !== b4.replace("-480.", "-960.") ? { b9 } : {}),
    ...(kf.length >= 2 ? { kf } : {}), ...(sk.length ? { sk: sk.map((x) => [x, SEKNAVNE[x]]) } : {}), // Kort fortalt og sektorerne under den store nyhed
    ...(s.bk ? { bk: s.bk } : {}), // kreditten for et frit billede (avis/billedvalg.mjs), samles under forsiden
    ...(s.n === "region" ? { rg: s.rg || s.id.split("-").slice(0, 2).join("-") } : s.n ? {} : { k: "koebenhavn", ...(lokal(s.u) ? { b: s.u } : {}) }),
  };
}

// Kortene tegnes af de samme funktioner på serveren og i browseren (toString), så forsiden kan rangeres om, når profilen er
// hentet. ES5 og uden noget udefra end esc. s er den score, kortet er rangeret efter (med nærhed); den vises ikke.
function storHtml(o, s, esc, rod) {
  rod = rod || ""; // sider i en undermappe (kommunesiderne) sætter "../" foran links og billeder
  return '<article class="stor" data-s="' + s + '"><a class="stor-kort" href="' + esc(rod + o.u) + '"><span class="stor-lag" aria-hidden="true"><span class="stor-lys"></span>'
    + '<img class="stor-bg' + (o.kb === 2 ? ' sted' : '') + '" src="' + esc(rod + (o.b9 || o.b4.replace("-480.", "-960."))) + '" alt="" width="1200" height="674" fetchpriority="high"></span><span class="stor-top"><span class="emne ' + o.f + '">' + esc(o.en) + '</span></span>'
    + '<h2>' + esc(o.t) + '</h2><span class="stor-meta">' + esc(o.m) + '</span></a>' + (o.kf ? '<ul class="stor-kf" aria-label="Kort fortalt">' + o.kf.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : o.x ? '<p class="stor-tekst">' + esc(o.x) + '</p>' : '')
    + (o.sk ? '<p class="stor-sek"><span>Sektorer</span>' + o.sk.map(function (x) { return '<a href="' + esc(rod) + 'sektor/' + esc(x[0]) + '.html">' + esc(x[1]) + '</a>'; }).join('') + '</p>' : '') + '</article>';
}
function kortHtml(o, s, esc, skjult, rod) {
  rod = rod || "";
  return '<a class="kort" href="' + esc(rod + o.u) + '" data-s="' + s + '"' + (skjult ? ' hidden' : '') + '><span class="kort-b' + (o.kb ? ' kortbillede' + (o.kb === 2 ? ' sted' : '') : '') + '"><img src="' + esc(rod + o.b4)
    + '" alt="" width="480" height="270" loading="lazy"><span class="emne ' + o.f + '">' + esc(o.en) + '</span></span><b>' + esc(o.t) + '</b><span class="meta">' + esc(o.m).replace(/^(.*) · (?=[^·]*$)/, '<span class="meta-u">$1 · </span>') + '</span></a>'; // på telefonen kun datoen
}
// Pladserne i en fane: Stor Nyhed, 2 kort, 3 kort og resten under "Vis flere" (skitsen)
function fordel(l) { return { stor: l[0], to: l.slice(1, 3), tre: l.slice(3, 6), flere: l.slice(6) }; }

// Samme foto må ikke gå igen blandt seks kort i træk (22/12-2026: i Vejle stod rådhuset på fire af de seks øverste sager). Har et af
// de fem kort før det samme foto, får sagen et andet af Asgers fotos til sine emner, ellers kommunens natkort. Uden for København
// bruges fotos af københavnske steder (landemaerker) ikke, som i avis/billedvalg.mjs. Plankort og stedkort rører vi ikke.
const EGNE_FOTOS = await laes("identitet/fotos-sagsvagt.json");
const LANDEMAERKE = new Set(EGNE_FOTOS.landemaerker || []);
const emneFotos = (e, kbh) => (EGNE_FOTOS.emner?.[e] || []).map((foto, i) => ({ foto, fil: `assets/emner/${e}${i ? `-${i + 1}` : ""}.jpg` })).filter((x) => kbh || !LANDEMAERKE.has(x.foto));
const fotoNavn = (sti) => { const nk = sti.match(/natkort\/16x9\/([a-z-]+?)(?:-\d{3})?\.(?:jpg|webp)$/); if (nk) return `natkort-${nk[1]}`; const m = sti.match(/emner\/([a-z]+?)(?:-(\d))?(?:-\d{3})?\.(?:jpg|webp)$/), n = m && EGNE_FOTOS.emner?.[m[1]]?.[(+m[2] || 1) - 1]; return n || sti.replace(/-\d{3}\.webp$/, "").replace(/^assets\/smaa\//, "assets/"); };
async function varier(l, slug = "koebenhavn") {
  const kbh = slug === "koebenhavn", set = [];
  for (const o of l) {
    const optaget = (n) => set.slice(-5).includes(n);
    let navn = fotoNavn(o.b4);
    if (!o.kb && optaget(navn)) {
      const muligt = [...o.e.flatMap((e) => emneFotos(e, kbh)), ...emneFotos("generel", kbh), { foto: `natkort-${slug}`, fil: `assets/natkort/16x9/${slug}.jpg` },
        ...["bolig", "trafik", "byggeri", "klima", "skole"].flatMap((e) => emneFotos(e, kbh))].filter((x) => !optaget(x.foto));
      for (const x of muligt) if (await findes(x.fil)) {
        o.b4 = await lille(x.fil, 480); const b9 = await lille(x.fil, 960);
        if (b9 !== o.b4.replace("-480.", "-960.")) o.b9 = b9; else delete o.b9;
        delete o.bk; navn = x.foto; break;
      }
    }
    set.push(navn);
  }
  return l;
}

const PANELER = [
  { id: "p-kommunal", navn: "Kommunal", sager: kk, ekstra: [...kkReserve, ...kkEkstra] },
  ...regioner.map((r) => ({ id: `p-${r.slug}`, navn: r.navn, sager: r.sager, ekstra: r.reserve, region: r.slug })),
  { id: "p-stat", navn: "Stat", sager: ft, ekstra: ftAlle.slice(ANTAL, ANTAL + RESERVE) },
];
const RANG = {};
// Kort fortalt følger kun med til de sager, der står i fanen for alle (ikke reserven), så siden ikke bliver tung
for (const p of PANELER) RANG[p.id] = await varier(await Promise.all([...p.sager.map((s) => data(s, true)), ...p.ekstra.map((s) => data(s))]), p.region || "koebenhavn");
// Frie billeder (Wikimedia Commons) på forsidens kort krediteres samlet nederst, ved siden af Asgers egne fotos
const FRIE = [...new Map(Object.values(RANG).flat().filter((o) => o.bk).map((o) => [o.bk.kilde, o.bk])).values()];
const friKredit = FRIE.length ? ` Øvrige fotos via Wikimedia Commons: ${FRIE.map((k) => `<a href="${esc(k.kilde)}" rel="noopener nofollow">${esc(k.fotograf)}</a> (<a href="${esc(k.licensUrl || k.kilde)}" rel="noopener nofollow license">${esc(k.licens)}</a>, beskåret)`).join(", ")}.` : "";
const RED_URL = redTop?.url || "";
function panel(p, skjult) {
  const l = RANG[p.id].slice(0, p.sager.length), f = fordel(l), k = (o) => kortHtml(o, o.a, esc);
  const attr = `class="panel" id="${p.id}" role="tabpanel" aria-label="${esc(p.navn)}"${skjult ? " hidden" : ""}${p.region ? ` data-region="${p.region}"` : ""}`;
  if (!l.length) return `<section ${attr}><p class="tom">Ingen nye sager her endnu.</p></section>`;
  return `<section ${attr}>
${storHtml(f.stor, f.stor.a, esc)}
<a class="ned-pil" href="#${p.id}-mere" aria-label="Flere nyheder"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg></a>
<div class="gitter to" id="${p.id}-mere">${f.to.map(k).join("")}</div>
<div class="gitter tre">${f.tre.map(k).join("")}</div>
</section>`;
}
// De næste sager i hver fane: står over "Vis flere" nederst på siden (skitse 1) og vises seks ad gangen
const flereHtml = PANELER.map((p) => `<div class="gitter tre flere" data-for="${p.id}" hidden>${fordel(RANG[p.id].slice(0, p.sager.length)).flere.map((o) => kortHtml(o, o.a, esc, true)).join("")}</div>`).join("\n");
const panelHtml = PANELER.map((p, i) => panel(p, i > 0)).join("\n");

// Aktiebåndet og karrusellen. Point og analyser hedder Bjarvik (Asger 24/12-2026: navnet skal tilbage, også på hjemmesiden;
// 22/12 var det helt væk). Ingen links til bjarvik.com, som han lukker.
const pct = (x) => { const n = Math.round(x * 100); return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)} %`; };
const retning = (x) => (Math.round((x || 0) * 100) > 0 ? "op" : Math.round((x || 0) * 100) < 0 ? "ned" : "");
// Båndet: navn, sektor og point. Ingen kurser eller kursændringer, før der er en licens til dem (21/12).
const SEKNAVN = Object.fromEntries((await laes(venter("bjarvik-sektorer.json", VIS_AKTIER))).sektorer.map((x) => [x.industri, x.navn]));
const baand = BJ.analyser.filter((a) => a.score > 0).map((a) =>
  `<li><b>${esc(a.navn)}</b> <span>${esc(SEKNAVN[a.industri] || a.industri)}</span> <span class="point">${a.score} point</span></li>`).join("");
// Sektorerne (Asger 21/12: "ikke aktier, men hvordan sektorer har bevæget sig"): ét kort pr. sektor, der fører til en
// sektorside med aktierne. Tallet er sektorens snit af vores egne point. Kursudviklingen er en TradingView-graf for det nærmeste
// Nasdaq Nordic-brancheindeks; den hentes først, når læseren trykker "Vis kurser fra TradingView" (se TV_JS).
const SEK = await laes(venter("bjarvik-sektorer.json", VIS_AKTIER));
const TV = await laes("avis/tradingview.json");
// Alle sektorkort er lige store, men hver sektor har sin egen farveovergang (Asger 21/12-2026: "Sektorer skal ikke være brune
// farver. Lav farve overgange til hver sektor med farver der passer"). Farverne står i avis/sektor-farver.json; fotoet er gråt
// under gradienten, så kortet får sektorens farve. Ingen ren rød eller grøn, så det ikke ligner kurs op eller ned.
const SF = await laes("avis/sektor-farver.json");
const rgba = (h, a) => `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(",")},${a})`;
const sekFarve = (slug, let_ = false) => {
  const c = SF.sektorer[slug], d = let_ ? [0.5, 0.58, 0.72] : SF.daekning;
  if (!c) throw new Error(`sektor-farver.json mangler ${slug}`);
  return `--ak:linear-gradient(165deg,${rgba(c.top, d[0])} 0%,${rgba(c.midte, d[1])} 50%,${rgba(c.bund, d[2])} 100%);--ak-bund:${c.bund}`
    + (c.glod ? `;--ak-glod:radial-gradient(60% 42% at 88% 100%,${rgba(c.glod, 0.3)},transparent)` : "");
};
const FOTO = (rod, slug, sizes) => `<img class="ak-foto" src="${rod}assets/sektorer/${slug}-480.webp" srcset="${rod}assets/sektorer/${slug}-480.webp 480w, ${rod}assets/sektorer/${slug}-960.webp 960w" sizes="${sizes}" width="480" height="320" alt="" loading="lazy" decoding="async">`;
// Kortene (avis/sektorkort.mjs): farveforløb og fotoet indrammet. Det store tal er månedens udvikling, når der er en lovlig
// kilde i avis/sektor-maaned.json; den findes ikke endnu (ingen licens til kurser, 21/12), så kortet viser Bjarviks snit.
const MAANED_FIL = process.env.SEKTOR_MAANED || "avis/sektor-maaned.json"; // SEKTOR_MAANED: kun til testtal
const MAANED = await access(join(ROD, MAANED_FIL)).then(() => laes(MAANED_FIL), () => null);
const sektorKortFor = (sti, rod) => SEK.sektorer.map((x) => etKort({ x, farver: SF, maaned: MAANED, tv: TV.sektorindeks, sti, rod, esc })).join("\n");
const sektorKort = sektorKortFor("sektor/", "");

// Fælles sidehoved og menu
const LOGO = (rod) => `<img class="logo-lys" src="${rod}assets/sagsvagt-ord-lys.svg" width="694" height="180" alt="Sagsvagt"><img class="logo-moerk" src="${rod}assets/sagsvagt-ord-moerk.svg" width="694" height="180" alt="Sagsvagt">`;
const IKON = {
  sd: `<path d="M3 11h18"/><path d="M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/><path d="M12 5v6"/><path d="M4 11l2 9h12l2-9"/>`,
  erhverv: `<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>`,
  shop: `<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`,
};
const DELE = (rod) => [
  { id: "sd", navn: "Sæt Dagsordenen", url: "https://saetdagsordenen.dk/?fra=sagsvagt&del=sd" },
  ...(ERHVERV_AABEN ? [{ id: "erhverv", navn: "Erhverv", url: `${rod}erhverv.html?del=erhverv` }] : []),
  ...(VIS_SHOP ? [{ id: "shop", navn: "Shop", url: `${rod}shop/?del=shop` }] : []),
];
// I lanceringens trin 1 ligger forsiden på /index.html, og sagsvagt.dk/ er stadig tilmeldingen; fra trin 2 er den på /
const forsideUrl = (rod) => (FORSIDE_LIVE ? rod || "/" : `${rod}${LIVE ? "index.html" : FORSIDE_FIL}`);
// Menuens sider findes for hver kommune (kommune/<slug>/moeder.html …). data-k: scriptet FAELLES_JS peger dem på læserens kommune.
const MENU = [["moeder", "Møder"], ["hoeringer", "Høringer"], ["soeg", "Find"]];
const hoved = (rod, aktiv = "") => `<header class="sh">
  <a class="sh-logo" href="${forsideUrl(rod)}" aria-label="Sagsvagt, forsiden">${LOGO(rod)}</a>
  <div class="sh-hoejre">
    <a class="sh-op kun-ude" href="${rod}vagt.html?fra=forside#tilmeld">Skriv dig op</a>
    <a class="sh-rund" href="${rod}min/" data-profil aria-label="Log ind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></a>
    <button class="sh-rund" type="button" data-menu aria-expanded="false" aria-controls="menu" aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg></button>
  </div>
</header>
<nav class="menu" id="menu" aria-label="Menu" hidden>
  <a href="${forsideUrl(rod)}">Avisen</a>${MENU.map(([k, n]) => `<a href="${rod}${k}.html" data-k="${k}">${n}</a>`).join("")}<a href="${rod}gade.html">Din gade</a><a href="${rod}politikere/">Politikere</a><a href="${rod}kommune/">Kommuner</a>
  <hr>
  ${DELE(rod).map((d) => `<a href="${esc(d.url)}" data-del="${d.id}"${aktiv === d.id ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${IKON[d.id]}</svg>${esc(d.navn)}</a>`).join("")}
  <hr>
  <a class="kun-ude" href="${rod}min/">Log ind</a><a class="kun-ude" href="${rod}vagt.html?fra=menu#tilmeld">Skriv dig op</a><a class="kun-inde" href="${rod}min/#mandagsmail">Indstillinger</a>
  <button type="button" data-nat aria-pressed="false">Nattilstand</button>
</nav>`;
// Bundbjælken på telefonen er den samme som på resten af siden (avis/nyforside.mjs, glasMenu), så man finder rundt på samme
// måde, når man går fra forsiden til en sag. Glaspanelet til computeren vises ikke her (samlet.css): her er ≡ i sidehovedet.
const bund = (rod, aktiv = "") => glasMenu({ rod, aktiv, esc, nat: false }).replaceAll(`href="${rod}index.html"`, `href="${forsideUrl(rod)}"`).replace(/x\.href="[^"]*"/, `x.href=${JSON.stringify(forsideUrl(rod))}`);
// Sidefoden: samme tekst og links som på resten af siden (sidefod i avis/byg.mjs); CVR og adresse skal kunne findes på alle sider
const fod = (rod, aktiv = "") => `<footer class="fod"><p>Sagsvagt bygger på kommunernes offentlige dagsordener og referater. Læs altid den originale sag.</p>
<nav aria-label="Om Sagsvagt">${[["om.html", "Om Sagsvagt"], ["priser.html", "Priser"], ...(ERHVERV_AABEN ? [["erhverv.html", "Erhverv"]] : []), ["boks.html", "Sæt Sagsvagt på din hjemmeside"], ["salgsbetingelser.html", "Salgsbetingelser"], ["privatliv.html", "Privatliv"]].map(([h, t]) => `<a href="${rod}${h}">${t}</a>`).join("")}</nav>
<p>Sagsvagt · CVR 46841514 · Ørestads Boulevard 59C, 2. 226, 2300 København S</p></footer>
${bund(rod, aktiv)}`;
// Søg din gade eller kommune (avis/gader.mjs, assets/gadesoeg.js): samme felt på forsiden og kommunesiderne
const soegefelt = (rod, her = "") => `<form class="felt-form" data-felt="kommunal" data-gadesoeg data-rod="${rod}"${her ? ` data-her="${her}"` : ""} data-kommune-side="${LIVE ? `${rod}kommune/{slug}.html` : `${rod}kommune-samlet/{slug}.html`}" role="search" novalidate>
    <label class="skjult" for="kommune">Gade, by, kommune eller emne</label>
    <div class="felt"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="kommune" name="k" type="text" placeholder="Gade, by eller emne" autocomplete="off" autocapitalize="words" enterkeyhint="search"><button type="submit">Find</button></div>
  </form>`;

const HEAD = (rod, titel, klasse = "", { sti = "", forsiden = false, beskrivelse = "Sagsvagt læser dagsordener og referater fra kommunerne, regionerne og Folketinget og viser, hvad politikerne beslutter.", ld = null } = {}) => `<!doctype html>
<html lang="da"${klasse ? ` class="${klasse}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${LIVE ? "" : '<meta name="robots" content="noindex">\n'}<script>${LIVE && forsiden ? `/* Links til tilmeldingen på forsiden (sagsvagt.dk/?fra=…#tilmeld) fra mails og opslag */(function t(e){if(location.hash==="#tilmeld")location.replace("/vagt.html"+location.search+location.hash);else if(!e)addEventListener("hashchange",t)})();` : ""}try{var r=document.documentElement;localStorage.getItem("sv-inde")?r.classList.add("inde"):r.classList.add("ude");var t=localStorage.getItem("sv-tema");if(t)r.dataset.tema=t;var k=JSON.parse(localStorage.getItem("svKommune")||"null");if(k&&k.s)r.classList.add("kendt");if(k&&k.s&&k.s!=="koebenhavn"&&/(?:forside-samlet|index)\\.html$|\\/$/.test(location.pathname)&&document.currentScript.closest("head")){r.classList.add("skifter");setTimeout(function(){r.classList.remove("skifter")},2000)}}catch(e){}</script>
<title>${esc(titel)}</title>
<meta name="description" content="${esc(beskrivelse)}">
<link rel="canonical" href="${SITE}${sti}">
<meta name="theme-color" content="#F2EEE7" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0B0C10" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(titel)}"><meta property="og:description" content="${esc(beskrivelse)}"><meta property="og:url" content="${SITE}${sti}"><meta property="og:image" content="${SITE}assets/og-billede.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="da_DK"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${rod}favicon.ico" sizes="48x48"><link rel="icon" href="${rod}favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${rod}apple-touch-icon.png"><link rel="manifest" href="${rod}site.webmanifest">
<link rel="stylesheet" href="${rod}assets/samlet.css">
<link rel="stylesheet" href="${rod}assets/gadesoeg.css">
<script src="${rod}assets/dele.js" defer></script>
<script src="${rod}assets/konto.js" defer></script>
<script src="${rod}assets/gadesoeg.js" defer></script>${ld ? `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}${LIVE ? `\n${BESOEG}` : ""}
<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
</head>
<body>
<a class="spring" href="#indhold">Spring til indholdet</a>`;

// Besøgstælleren (api/besoeg.php), samme linje som på resten af siden (avis/byg.mjs); kun når siderne er live
const BESOEG = `<script>try{if(!/^(localhost|127[.])/.test(location.hostname)&&navigator.doNotTrack!=="1"){var f=new URLSearchParams(location.search).get("fra"),r=document.referrer&&new URL(document.referrer).hostname;fetch("/api/besoeg.php",{method:"POST",keepalive:true,headers:{"Content-Type":"text/plain"},body:JSON.stringify({s:location.pathname,k:(f||(r&&r!==location.hostname?r:"")).slice(0,60)})}).catch(function(){})}}catch(e){}</script>`;
// Menuen, nattilstand, logget ind og de valgte dele. profil.dele (fx ["sd","erhverv"]) fra api/mig.php sættes, når man er
// kommet ind ad en af vejene (?del=…, assets/dele.js og api/dele.php) eller har slået delen til i Min avis. De dele, browseren
// har set, men endnu ikke fået gemt på kontoen (sv-del-venter), vises også, så de ikke blinker væk lige efter login.
// TradingView (Asger 21/12: "Ja, TradingView"). Intet hentes fra TradingView, før læseren trykker "Vis kurser fra
// TradingView"; valget huskes i localStorage (sv-tv) og kan slås fra igen. Vi viser kun deres widgets og regner intet selv.
const TV_JS = `<script>(function(){var r=document.documentElement,K="sv-tv",B=${JSON.stringify(TV.baand)};
function moerk(){var t=r.dataset.tema;return t?t==="nat":matchMedia("(prefers-color-scheme: dark)").matches}
function widget(el,navn,cfg){var c=document.createElement("div");c.className="tradingview-widget-container";var w=document.createElement("div");w.className="tradingview-widget-container__widget";c.appendChild(w);var s=document.createElement("script");s.src="https://s3.tradingview.com/external-embedding/embed-widget-"+navn+".js";s.async=true;s.text=JSON.stringify(cfg);c.appendChild(s);el.appendChild(c)}
function start(){if(r.classList.contains("tv"))return;r.classList.add("tv");
var b=document.querySelector("[data-tv-baand]");if(b)widget(b,"ticker-tape",{symbols:B,showSymbolLogo:true,isTransparent:true,displayMode:"compact",colorTheme:moerk()?"dark":"light",locale:"da_DK"});
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io.unobserve(e.target);var d=e.target.dataset;widget(e.target,"mini-symbol-overview",{symbol:d.sym,width:"100%",height:+d.h||110,locale:"da_DK",dateRange:"1M",colorTheme:d.tema||(moerk()?"dark":"light"),isTransparent:true,noTimeScale:true})})},{rootMargin:"0px 300px"});
document.querySelectorAll("[data-sym]").forEach(function(el){io.observe(el)})}
document.querySelectorAll("[data-tv]").forEach(function(k){k.addEventListener("click",function(){try{localStorage.setItem(K,"ja")}catch(e){}start()})});
document.querySelectorAll("[data-tv-fra]").forEach(function(k){k.addEventListener("click",function(){try{localStorage.removeItem(K)}catch(e){}location.reload()})});
try{if(localStorage.getItem(K)==="ja")start()}catch(e){}})();</script>`;
const FAELLES_JS = `<script>(function(){var r=document.documentElement,m=document.getElementById("menu"),k=document.querySelector("[data-menu]"),ven=[];try{ven=JSON.parse(localStorage.getItem("sv-del-venter")||"[]")}catch(e){}
function aab(o){m.hidden=!o;k.setAttribute("aria-expanded",o);if(o){var a=m.querySelector("a");a&&a.focus()}}
k.onclick=function(e){e.stopPropagation();aab(m.hidden)};document.addEventListener("click",function(e){if(!m.hidden&&!m.contains(e.target))aab(false)});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!m.hidden){aab(false);k.focus()}});
var n=m.querySelector("[data-nat]"),nat=function(){return r.dataset.tema?r.dataset.tema==="nat":matchMedia("(prefers-color-scheme: dark)").matches};
n.setAttribute("aria-pressed",nat());n.onclick=function(){r.dataset.tema=nat()?"dag":"nat";n.setAttribute("aria-pressed",nat());try{localStorage.setItem("sv-tema",r.dataset.tema)}catch(e){}};
/* Menuen og bundbjælken fører til læserens egen kommunes møder, høringer og søgning (svKommune), når kommunen har dem.
   Kaldes igen, når profilen er hentet. */
window.svVeje=function(){try{var ks=(JSON.parse(localStorage.getItem("svKommune")||"null")||{}).s,L=${JSON.stringify(KOMMUNER.filter((k) => !AABNE_SLUGS.has(k.slug)).map((k) => k.slug))};if(!ks||L.indexOf(ks)>=0)return;
document.querySelectorAll("[data-k],.gm-faner a").forEach(function(a){a.href=a.getAttribute("href").replace(/^((?:\\.\\.\\/)*)(?:kommune\\/[a-z-]+\\/)?(moeder|hoeringer|soeg)\\.html$/,"$1"+(ks==="koebenhavn"?"":"kommune/"+ks+"/")+"$2.html")})}catch(e){}};svVeje();
function dele(l){document.querySelectorAll("[data-del]").forEach(function(x){x.hidden=l!==null&&l.indexOf(x.dataset.del)<0});var v=document.querySelector(".veje");if(v)v.hidden=l!==null&&!l.length}
if(r.classList.contains("inde")){var p=document.querySelector("[data-profil]");p.setAttribute("aria-label","Min avis");dele([]);
fetch("api/mig.php",{credentials:"same-origin"}).then(function(x){return x.ok?x.json():null}).then(function(j){if(!j||!j.profil)return;window.svProfil=j.profil;window.svTilm=j.tilmelding;dele((j.profil.dele||[]).concat(ven));
if(j.profil.navn){p.textContent=j.profil.navn.trim().slice(0,1).toUpperCase();p.classList.add("bogstav")}document.dispatchEvent(new Event("sv-profil"))}).catch(function(){})}else dele(null)})();</script>`;

// Siden dit sidste besøg og Du følger (Asger 21/12-2026: "Læg dette under aktierne der kører"): samme blok som i Min avis
// (min/index.html, #siden og #mine), lige under aktiebåndet. Kun logget ind; tegnes i browseren ud fra den samme rangering
// som forsiden (aktualitet, nærhed, højst 2 pr. møde, dubletter). Emnerne under Du følger er filtre på forsiden.
// Hilsenen øverst (Asger 22/12-2026: "avisen når man er logget ind … tag også lidt inspiration fra de vi allerede har bygget
// fra appen"): appens natkort fra Din avis (ios/Sagsvagt/AvisForside.swift) med kommune og dato, "Godmorgen, navn" og tre
// tal: besluttet og på vej inden for 14 dage om ens emner, og gemte sager. Altid mørkt, også i lys tilstand. Ingen
// forklarende tekst. Tallene er læserens egen kommunes: Københavns står i siden (HILSEN_TAL), de andres i assets/forside/<slug>.json.
const dageFoer = (d, n) => new Date(Date.parse(d + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);
const HILSEN_FRA = dageFoer(IDAG, 14);
const hilsenTal = (l) => l.filter((x) => (x.st === "besluttet" && x.dato >= HILSEN_FRA && x.dato <= IDAG) || x.st === "kommer").map((x) => [x.st === "kommer" ? 1 : 0, x.e || []]);
const HILSEN_TAL = hilsenTal(SAGER.sager);
const blokHtml = `<section class="blok" data-blok aria-labelledby="fem-h" hidden>
    <div class="hilsen" data-hilsen>
      <p class="hilsen-top"><a data-hilsen-kommune href="${KDIR}/koebenhavn.html">København</a><span data-hilsen-dato></span></p>
      <p class="hilsen-h" data-hilsen-h>Goddag</p>
      <ul class="hilsen-tal" data-hilsen-tal hidden>
        <li class="besluttet"><b data-tal="besluttet">0</b><span>besluttet<small>14 dage</small></span></li>
        <li class="paa-vej"><a href="moeder.html"><b data-tal="paa-vej">0</b><span>på vej<small>til møde</small></span></a></li>
        <li class="gemte"><a href="min/index.html#gemte"><b data-tal="gemte">0</b><span>gemte<small>sager</small></span></a></li>
      </ul>
    </div>
    <div class="blok-fem" data-fem hidden>
      <h2 class="blok-h" id="fem-h">Fem ting i dag</h2>
      <ol class="fem" data-fem-liste></ol>
    </div>
    <div class="blok-siden" data-siden hidden>
      <h2 class="blok-h"><span class="blok-prik" aria-hidden="true"></span><span data-siden-h>Siden dit sidste besøg</span></h2>
      <p class="blok-sum" data-siden-sum></p>
      <div class="blok-liste" data-siden-liste></div>
    </div>
    <div class="blok-foelg" data-foelg hidden><span class="blok-lbl">Du følger</span><div class="blok-rul" data-foelg-rul role="group" aria-label="Vis kun sager om emnet"></div></div>
  </section>`;
// Politikere du følger (Asger 21/12-2026: "Eventuelt politikere du følger under nyhederne"): under de 6 nyheder og over
// sektorerne. Kun logget ind og kun, når profil.foelger har mindst én politiker (udvalg tæller ikke). Tegnes i browseren
// ud fra assets/politikere.json. Portrætterne følger VIS_FOTOS i avis/politikere.mjs: slået fra 22/12-2026, til Sagsvagt er
// anmeldt til Pressenævnet, så partimærket står i ringen, og fotos.json hentes ikke. Slået til vises kun fotos med tilladelse,
// med kreditten fra fotos.json.
const polHtml = `<section class="pol" data-pol aria-labelledby="pol-h" hidden>
    <h2 id="pol-h">Politikere du følger</h2>
    <div class="pol-rul" data-pol-rul></div>
    <p class="pol-kredit" data-pol-kredit></p>
  </section>`;
// Resten af appens Din avis til loggede ind (Asger 22/12-2026: "Alt"): Fra din bydel, Det blev besluttet som citat,
// Afstemninger med for/imod-bjælke og ét bånd pr. emne, man følger (ios/Sagsvagt/AvisForside.swift, ForsidePlan). Står under
// fanens nyheder og kun på Kommunal, for sagerne er Københavns. Data ligger i assets/avis-inde.json og hentes først, når man
// er logget ind, så forsiden ikke bliver tungere for alle andre. Ingen forklarende tekst: én overskrift pr. afsnit.
const bydelSlug = (u) => u.replace(/\s*Lokaludvalg$/, "").toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const INDE_ST = { besluttet: 0, behandlet: 1, kommer: 2 };
const indeSag = (s) => ({ u: s.url, t: s.t, s: INDE_ST[s.st] ?? 1, m: s.u, d: dato(s.dato), e: s.e || [] });
const indeUd = (s) => renTekst(s.ud || "");
const INDE_NY = dageFoer(IDAG, 45);
const stemmer = (s) => (s.tal ? (s.tal.for || 0) + (s.tal.imod || 0) + (s.tal.undlod || 0) : 0);
const delImod = (s) => 1 - (s.tal.for || 0) / stemmer(s); // de tætteste afstemninger først, når datoen er den samme
const UD_AFVIGER = /forkast|ikke vedtaget|udsat|trukket|tilføjelse|bemærkning|rettelse|ændring|omformulering|\bidet\b/i;
// Stemmetallet i sager.json er fra den afstemning, udfaldet nævner. Den kan være om et ændringsforslag eller om at sende
// sagen i udvalg, og så ville bjælken modsige overskriften ("er godkendt" med 10 for og 41 imod). Kun afstemninger om selve
// sagen vises: udfaldet skal begynde med indstillingen, medlemsforslaget eller forslaget.
const HOVEDAFSTEMNING = (s) => /^(Indstillingens?|Medlemsforslaget|Forslaget|At-punkt(et)?|Budgettet|Høringssvaret) blev\b/.test(s.ud || "") && !/ÆF ?\d|ændringsforslag|udvalgshenvisning/i.test(s.ud || "");
// Din avis for en kommunes sager (22/12-2026: alle kommuner, ikke kun København): citater, afstemninger og bånd pr. emne
const indeFor = (alle) => {
  const sket = slaaSammen(unik(alle.filter((s) => s.st !== "kommer" && !s.r && s.t.length >= 25 && !RUTINE.test(s.t))), AKT).sager.sort((x, y) => fin(y) - fin(x)), udAntal = {};
  for (const x of alle) { const c = indeUd(x); if (c) udAntal[c] = (udAntal[c] || 0) + 1; }
  return {
    // Udfaldet, som det står i referatet. Kun hele, korte sætninger, og ikke de faste vendinger ("Indstillingen blev godkendt
    // uden afstemning." står på hundredvis af sager og siger intet som citat). Udfald, der afviger (forkastet, udsat, trukket,
    // godkendt med en tilføjelse), står først. Sager med stemmetal står under Afstemninger.
    besluttet: sket.filter((s) => s.st === "besluttet" && s.dato >= INDE_NY && !stemmer(s)).map((s) => [s, indeUd(s)])
      .filter(([, c]) => c.length >= 24 && c.length <= 200 && udAntal[c] <= 2 && /^[A-ZÆØÅ].*\bblev\b.*\.$/.test(c) && !/^ad\b|^at.punkt|…|•|at-punkt|ÆF ?\d|OFS|\bpkt\b|af stemning|\(\d/i.test(c))
      .sort((x, y) => UD_AFVIGER.test(y[1]) - UD_AFVIGER.test(x[1])).slice(0, 24).map(([s, c]) => ({ ...indeSag(s), c })),
    // Afstemninger: nyeste først, og dem med stemmer imod eller undladt før de enstemmige
    afstemninger: sket.filter((s) => stemmer(s) > 0 && HOVEDAFSTEMNING(s)).sort((x, y) => y.dato.localeCompare(x.dato)).slice(0, 60)
      .sort((x, y) => (stemmer(y) > (y.tal.for || 0)) - (stemmer(x) > (x.tal.for || 0)) || y.dato.localeCompare(x.dato) || delImod(y) - delImod(x)).slice(0, 18)
      .map((s) => ({ ...indeSag(s), f: s.tal.for || 0, i: s.tal.imod || 0, ul: s.tal.undlod || 0 })),
    emner: Object.fromEntries(Object.keys(EMNER).map((e) => [e, { n: sket.filter((s) => (s.e || []).includes(e)).length, s: sket.filter((s) => (s.e || [])[0] === e).slice(0, 8).map(indeSag) }])),
    bydele: {},
  };
};
const INDE = indeFor(SAGER.sager);
for (const u of [...new Set(SAGER.sager.map((s) => s.u).filter(lokal))]) {
  const l = unik(SAGER.sager.filter((s) => s.u === u && !s.r && s.t.length >= 25 && !RUTINE.test(s.t))).sort((x, y) => y.dato.localeCompare(x.dato)).slice(0, 6);
  // Bydelssiden hedder som bydelen ("Christianshavns Lokaludvalg" har bydel/christianshavn.html)
  const sider = [bydelSlug(u), bydelSlug(u).replace(/s$/, "")].map((x) => `bydel/${x}.html`);
  const side = (await findes(sider[0])) ? sider[0] : (await findes(sider[1])) ? sider[1] : "";
  INDE.bydele[u] = { navn: u.replace(/\s*Lokaludvalg$/, "").replace(side === sider[1] && side !== sider[0] ? /s$/ : /^$/, ""), side, s: await Promise.all(l.map(async (s) => ({ ...indeSag(s), b: await billede(s) }))) };
}
const indeHtml = `<section class="inde" data-inde aria-label="Din avis" hidden>
    <div class="inde-afsnit" data-inde-bydel hidden><h2 class="inde-h">Fra din bydel<a data-inde-bydel-navn></a></h2><div class="inde-rul" data-inde-liste></div></div>
    <div class="inde-afsnit" data-inde-besluttet hidden><h2 class="inde-h">Det blev besluttet</h2><div class="inde-citater" data-inde-liste></div></div>
    <div class="inde-afsnit" data-inde-stemmer hidden><h2 class="inde-h">Afstemninger</h2><div class="inde-rul" data-inde-liste></div></div>
    <div class="inde-baand" data-inde-emner></div>
  </section>`;
// De kommende møder i København, tidligst først (til linjen "Næste møde" under kommunefeltet)
const kommendeMoeder = (l) => (l || []).filter((m) => m.dato >= IDAG).sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 8).map((m) => [m.dato, m.u]);
const MOEDER = kommendeMoeder(SAGER.moeder);
const kommuneValg = KOMMUNER.map((k) => `<option value="${esc(k.navn)}">`).join("");
const regionValg = NIV.regioner.map((r) => `<option value="${r.slug}"${r.slug === "region-oestdanmark" ? " selected" : ""}>${esc(r.navn)}</option>`).join("");
const KSLUG = Object.fromEntries(KOMMUNER.map((k) => [k.navn.toLowerCase(), k.slug]));
// De kommuner, vi har sager fra (kommune/aabne.json fra avis/kommuner.mjs): de har en kommuneside i det nye design
const AABNE = await laes("kommune/aabne.json");
// "Senest hentet 14. december", når robotten ikke har hentet fra kommunen i mere end to dage (avis/friskhed.mjs), ellers ""
const HENTET_DATO = Object.fromEntries(AABNE.filter((k) => k.hentet).map((k) => [k.slug, k.hentet]));
const hentetTekst = (slug) => (HENTET_DATO[slug] ? `Senest hentet ${dagsdato(HENTET_DATO[slug])}` : "");

const forside = `${HEAD("", "Sagsvagt – det, politikerne beslutter", "", { sti: LIVE && !FORSIDE_LIVE ? "index.html" : "", forsiden: true, beskrivelse: "Hvad besluttede politikerne om din gade? Søg i dagsordener og referater fra kommunerne, regionerne og Folketinget.",
  ld: { "@context": "https://schema.org", "@type": "NewsMediaOrganization", name: "Sagsvagt", url: SITE, logo: `${SITE}icon-512.png`, vatID: "DK46841514", email: "mansa@sagsvagt.dk", areaServed: "DK" } })}
${hoved("")}
<main id="indhold">
  <div class="faner" role="tablist" aria-label="Niveau">
    <button role="tab" id="t-kommunal" aria-selected="true" aria-controls="p-kommunal" data-fane="kommunal">Kommunal</button>
    <button role="tab" id="t-regional" aria-selected="false" aria-controls="p-region-oestdanmark" data-fane="regional" tabindex="-1">Regional</button>
    <button role="tab" id="t-stat" aria-selected="false" aria-controls="p-stat" data-fane="stat" tabindex="-1">Stat</button>
  </div>

${VIS_AKTIER ? `  <section class="baand" aria-label="Aktier">
    <div class="baand-rul"><ul>${baand}</ul><ul aria-hidden="true">${baand}</ul></div>
    <div class="baand-tv" data-tv-baand></div>
    <button class="baand-knap" type="button" data-tv>Vis kurser<span class="kun-stor"> fra TradingView</span></button>
    <span class="tv-kilde baand-kilde">Kurser fra <a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">TradingView</a>, forsinket. <button class="tv-fra" type="button" data-tv-fra>Slå fra</button></span>
  </section>
` : ""}
  ${blokHtml}

  <h1 class="f-h1">Hvad besluttede politikerne om din gade?</h1>
  ${soegefelt("")}
  <p class="felt-moede" data-felt="kommunal" data-moede></p>
  <div class="felt" data-felt="regional" hidden>
    <label for="region">Region</label>
    <select id="region">${regionValg}</select>
  </div>
  <div class="felt fast" data-felt="stat" hidden><span>Folketinget</span></div>

  ${panelHtml}

  <section class="op-baand kun-ude" aria-labelledby="op-h"><h2 id="op-h">Din egen avis med de sager, du følger</h2><a href="vagt.html?fra=forside#tilmeld">Skriv dig op</a></section>

  ${indeHtml}

  ${polHtml}

${SELSKABER.length ? `  <section class="bjarvik" id="bjarvik" aria-labelledby="bjarvik-h"><div class="bjarvik-h"><h2 id="bjarvik-h">Bjarvik: pengene bag byen</h2><a class="pille" href="bjarvik.html">Se alle</a></div>
    <div class="bjarvik-r">${SELSKABER.slice(0, 3).map((x) => `<a class="selskab" href="${esc(x.url)}"><b>${esc(x.navn)}</b><p>${esc(x.tekst)}</p></a>`).join("")}</div>
    <a class="kassen" href="kommunekassen.html">${minikasse()}<div><b>Kommunekassen</b><p>Virksomhederne lagde ${VIRKSOMHEDERNE.tal} i kassen i ${VIRKSOMHEDERNE.aar}.</p></div></a></section>` : ""}
${VIS_AKTIER ? `  <section class="analyser" aria-labelledby="ak-h" style="--scene:${kortFarver(SF.sektorer[SEK.sektorer[0].slug], SF).scene}">
    <div class="ak-hoved">
      <h2 id="ak-h">Bjarvik: sektorer</h2>
      <div class="ak-pile"><a class="pille" href="sektor/">Se alle</a><button type="button" data-bla="-1" aria-label="Forrige sektorer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><button type="button" data-bla="1" aria-label="Næste sektorer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div>
    </div>
    <ul class="ak-rul" tabindex="0" aria-label="Sektorer">${sektorKort}</ul>
    <div class="ak-prik" aria-hidden="true">${SEK.sektorer.map((_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</div>
    <p class="ak-note"><span>${sektorNote(MAANED, esc)}Ikke investeringsrådgivning. Fotos: Sagsvagt og <a href="sektor/#fotos">Wikimedia Commons</a>.</span> <button class="pille lille" type="button" data-tv>Vis kurser fra TradingView</button></p>
  </section>
` : ""}
  ${flereHtml}
  <button class="vis-flere" type="button" data-flere>Læs mere</button>
  <a class="alle-sager" href="soeg.html" data-alle hidden>Søg i alle sager</a>

  <section class="veje" aria-labelledby="veje-h">
    <h2 id="veje-h">Mere fra Sagsvagt</h2>
    <div class="veje-r">${DELE("").map((d) => `<a class="vej ${d.id}" href="${esc(d.url)}" data-del="${d.id}"><img class="vej-b" src="assets/fotos/vej-${d.id}-480.webp" srcset="assets/fotos/vej-${d.id}-480.webp 480w, assets/fotos/vej-${d.id}-960.webp 960w" sizes="(max-width:820px) 112px, 33vw" width="480" height="320" alt="" loading="lazy"><b>${esc(d.navn)}</b></a>`).join("")}</div>
  </section>
  <p class="vej-foto">Fotos: Sagsvagt.${friKredit}</p>
</main>
${fod("", "forside")}
${FAELLES_JS}
${VIS_AKTIER ? TV_JS : ""}
<script>(function(){var r=document.documentElement,faner=[].slice.call(document.querySelectorAll("[role=tab]")),reg=document.getElementById("region");
function aktivPanel(f){return f==="regional"?document.getElementById("p-"+reg.value):document.getElementById("p-"+f)}
function vis(f,fokus){faner.forEach(function(t){var a=t.dataset.fane===f;t.setAttribute("aria-selected",a);t.tabIndex=a?0:-1;if(a&&fokus)t.focus()});
document.querySelectorAll(".panel").forEach(function(p){p.hidden=true});var p=aktivPanel(f);p.hidden=false;
document.getElementById("t-regional").setAttribute("aria-controls","p-"+reg.value);
document.querySelectorAll("[data-felt]").forEach(function(x){x.hidden=x.dataset.felt!==f});flere()}
faner.forEach(function(t,i){t.onclick=function(){vis(t.dataset.fane)};t.onkeydown=function(e){var d=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;if(d){e.preventDefault();vis(faner[(i+d+3)%3].dataset.fane,true)}}});
reg.onchange=function(){vis("regional")};
var KS=${JSON.stringify(KSLUG)},NYK=${JSON.stringify(Object.fromEntries(AABNE.map((k) => [k.slug, 1])))};
/* Læs mere: seks kort mere i den aktive fane; er der ikke flere, står der et link til alle sagerne i stedet */
var vf=document.querySelector("[data-flere]"),al=document.querySelector("[data-alle]");function gitter(){var p=document.querySelector(".panel:not([hidden])");return p&&document.querySelector('.flere[data-for="'+p.id+'"]')}
function flere(){document.querySelectorAll(".flere").forEach(function(g){g.hidden=g!==gitter()||!g.querySelector(".kort:not([hidden])")});var g=gitter();vf.hidden=!g||!g.querySelector(".kort[hidden]");
/* Er der ikke flere kort, er der en vej videre: søgningen i kommunen, regionens side eller Folketingets */
var pa=(document.querySelector(".panel:not([hidden])")||{}).id||"",kn=KNU||"koebenhavn",v=pa==="p-stat"?["folketinget/","Alle lovforslag"]:pa.indexOf("p-region-")===0?["region/"+pa.slice(9)+"/","Alle sager fra regionen"]:[(kn==="koebenhavn"?"":"kommune/"+kn+"/")+"soeg.html","Søg i alle sager"];
al.href=v[0];al.textContent=v[1];al.hidden=!vf.hidden;tegnBlok()}
vf.onclick=function(){var g=gitter(),l=g.querySelectorAll(".kort[hidden]");for(var i=0;i<Math.min(6,l.length);i++)l[i].hidden=false;flere();l[0]&&l[0].focus({preventScroll:true});l[0]&&l[0].scrollIntoView({block:"nearest"})};flere();
/* Karrusellen: pilene bladrer én skærm ad gangen */
var rul=document.querySelector(".ak-rul");if(rul)(function(){document.querySelectorAll("[data-bla]").forEach(function(b){b.onclick=function(){rul.scrollBy({left:+b.dataset.bla*rul.clientWidth*.8,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}});
/* Fladen bag kortene tager farve efter det kort, der er i fokus, og prikkerne viser, hvor langt man er bladret */
var akl=[].slice.call(rul.children),an=rul.closest(".analyser"),prik=an.querySelectorAll(".ak-prik i"),akn=0;
function pile(){var a=document.querySelectorAll("[data-bla]");a[0].disabled=rul.scrollLeft<8;a[1].disabled=rul.scrollLeft+rul.clientWidth>rul.scrollWidth-8;
var m=rul.scrollWidth-rul.clientWidth,i=m>0?Math.round(Math.min(1,Math.max(0,rul.scrollLeft/m))*(akl.length-1)):0;if(i!==akn){akn=i;an.style.setProperty("--scene",akl[i].style.getPropertyValue("--ak-scene"));prik.forEach(function(p,n){p.classList.toggle("on",n===i)})}}rul.addEventListener("scroll",pile,{passive:true});pile()})();
/* Rangering efter aktualitet (avis/aktualitet.mjs). Logget ind får sager tæt på, hvor man bor, +1 (højst 5), og blokken under
   aktiebåndet viser det, der er besluttet siden sidste besøg, og de emner, man følger, som filtre. Logget ud står serverens rækkefølge. */
var RANG=${JSON.stringify(RANG)},ANT=${JSON.stringify(Object.fromEntries(PANELER.map((p) => [p.id, p.sager.length])))},TOP=${JSON.stringify(RED_URL)},KR=${JSON.stringify(NIV.kommuner)},hjem=null,filter="",emner=[],sidst=null,EM=${JSON.stringify(EMNER)},MD=["januar","februar","marts","april","maj","juni","juli","august","september","oktober","november","december"],blok=document.querySelector("[data-blok]");try{sidst=localStorage.getItem("sv-sidst")}catch(e){}
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
${[medNaerhed, ranger, storHtml, kortHtml, fordel].map(String).join("\n")}
function sc(o){return medNaerhed(o,hjem)}
function pred(f){return f?function(o){return o.e.indexOf(f)>=0}:null}
function rangeret(l,top){return ranger(l.slice().sort(function(x,y){return y.p-x.p}),sc,top,function(o){return o.m})}
function liste(id,f){var p=pred(f),l=p?RANG[id].filter(p):RANG[id];return rangeret(l,f?null:l.filter(function(o){return o.u===TOP})[0]).slice(0,ANT[id])}
function hjemAf(p,t){var k=[],rg=[];(p.kommuner||[]).concat(p.kommune?[p.kommune]:[],t&&t.kommuner?String(t.kommuner).split(","):[]).forEach(function(x){x=String(x).trim().toLowerCase();var s=KS[x]||(KR[x]?x:"");if(s&&k.indexOf(s)<0)k.push(s)});
if(p.bydel&&k.indexOf("koebenhavn")<0)k.push("koebenhavn");k.forEach(function(s){if(KR[s]&&rg.indexOf(KR[s])<0)rg.push(KR[s])});return{kommuner:k,regioner:rg,bydel:p.bydel||""}}
function tegn(){Object.keys(RANG).forEach(function(id){var p=document.getElementById(id),g=document.querySelector('.flere[data-for="'+id+'"]'),l=liste(id,filter),f=fordel(l),k=function(o){return kortHtml(o,sc(o),esc)};
if(!RANG[id].length)return;p.innerHTML=l.length?storHtml(f.stor,sc(f.stor),esc)+'<a class="ned-pil" href="#'+id+'-mere" aria-label="Flere nyheder"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg></a><div class="gitter to" id="'+id+'-mere">'+f.to.map(k).join("")+'</div><div class="gitter tre">'+f.tre.map(k).join("")+'</div>'
:'<p class="tom">Intet her om '+esc((EM[filter]||{}).navn||"emnet").toLowerCase()+'.</p>';
g.innerHTML=f.flere.map(function(o){return kortHtml(o,sc(o),esc,true)}).join("")});flere()}
function aktiv(){var p=document.querySelector(".panel:not([hidden])");return p&&RANG&&RANG[p.id]?p.id:null}
/* Læserens egen kommune under fanen Kommunal: profilens, ellers den, man sidst valgte (svKommune). København står i siden;
   de andre hentes fra assets/forside/<slug>.json. Kan filen ikke hentes, bliver København stående. */
var KNU="koebenhavn",KBH=null;
function egenKommune(){try{return(JSON.parse(localStorage.getItem("svKommune")||"null")||{}).s||""}catch(e){return""}}
function husKommune(s){try{localStorage.setItem("svKommune",JSON.stringify({s:s,n:KN[s]}))}catch(e){}}
function saetKommune(s){if(!KBH)KBH={n:"København",a:ANT["p-kommunal"],r:RANG["p-kommunal"],m:MOEDER,t:HT,i:null,h:HENTET};
function vis(d){KNU=s;RANG["p-kommunal"]=d.r;ANT["p-kommunal"]=d.a;NIVEAU["p-kommunal"]=d.n;MOEDER=d.m;HENTET=d.h||"";HT=d.t;IND=d.i;r.classList.remove("skifter");moede();tegn()}
if(!s||!NYK[s]||s===KNU){r.classList.remove("skifter");return}if(s==="koebenhavn"){vis(KBH);return}
fetch("assets/forside/"+s+".json").then(function(x){if(!x.ok)throw 0;return x.json()}).then(vis).catch(function(){r.classList.remove("skifter")})}
/* Fem ting i dag: de to øverste i kommunen, den øverste i regionen og de to øverste i Folketinget, så man ser alle tre
   niveauer uden at skifte fane. Samme rangering som fanerne (nærhed, højst 2 pr. møde). */
var NIVEAU=${JSON.stringify(Object.fromEntries(PANELER.map((p) => [p.id, p.id === "p-kommunal" ? "København" : p.id === "p-stat" ? "Folketinget" : p.navn])))};
function femTing(){var rg=(hjem&&hjem.regioner[0])||reg.value,l=[];[["p-kommunal",2],["p-"+rg,1],["p-stat",2]].forEach(function(x){if(RANG[x[0]])l=l.concat(liste(x[0],"").slice(0,x[1]).map(function(o){return{o:o,n:NIVEAU[x[0]]}}))});return l.slice(0,5)}
/* Hilsenen: kommune og dato, hilsen efter klokken med fornavn, og tre tal. Tallene er Københavns (alle sager de sidste 14
   dage og de kommende møder), talt for de emner man følger, eller for alle emner når man ingen har valgt. */
var MOEDER=${JSON.stringify(MOEDER)},HENTET=${JSON.stringify(hentetTekst("koebenhavn"))};
var HT=${JSON.stringify(HILSEN_TAL)},KN=${JSON.stringify(Object.fromEntries(KOMMUNER.map((k) => [k.slug, k.navn])))},UGE=["søndag","mandag","tirsdag","onsdag","torsdag","fredag","lørdag"];
function hilsen(){var el=blok.querySelector("[data-hilsen]"),p=window.svProfil||{},t=new Date(),h=t.getHours(),n=String(p.navn||"").trim().split(/\\s+/)[0],k=(hjem&&hjem.kommuner[0])||"koebenhavn",a=el.querySelector("[data-hilsen-kommune]");
el.querySelector("[data-hilsen-h]").textContent=(h<5?"Godaften":h<10?"Godmorgen":h<18?"Goddag":"Godaften")+(n?", "+n:"");
el.querySelector("[data-hilsen-dato]").textContent=UGE[t.getDay()]+" "+t.getDate()+". "+MD[t.getMonth()];
a.textContent=KN[k]||"København";a.href=(NYK[k]?"${KDIR}/":"kommune/")+k+".html";
var fe=emner.filter(function(e){return EM[e]}),med=function(x){return!fe.length||x[1].some(function(e){return fe.indexOf(e)>=0})},tal=el.querySelector("[data-hilsen-tal]"),g=(p.gemte||[]).length;
var v={besluttet:HT.filter(function(x){return!x[0]&&med(x)}).length,"paa-vej":HT.filter(function(x){return x[0]&&med(x)}).length,gemte:g};
Object.keys(v).forEach(function(q){var b=tal.querySelector('[data-tal="'+q+'"]');b.textContent=v[q];b.closest("li").hidden=!v[q]});tal.hidden=k!==KNU||!(v.besluttet||v["paa-vej"]||v.gemte);tal.querySelector(".paa-vej a").href=KNU==="koebenhavn"?"moeder.html":"kommune/"+KNU+"/moeder.html"}
function tegnBlok(){var id=aktiv();if(!blok||blok.hidden||!id)return;hilsen();
var fem=femTing();blok.querySelector("[data-fem]").hidden=fem.length<3;
blok.querySelector("[data-fem-liste]").innerHTML=fem.map(function(x){var o=x.o;return'<li><a href="'+esc(o.u)+'"><b>'+esc(o.t)+'</b><span class="meta">'+esc(x.n+" · "+o.m.split(" · ").pop())+'</span></a></li>'}).join("");
var femU={};if(fem.length>=3)fem.forEach(function(x){femU[x.o.u]=1});
var alle=sidst?RANG[id].filter(function(o){return o.dato>sidst}):[],ny=rangeret(alle).filter(function(o){return!femU[o.u]}).slice(0,8),d=sidst&&sidst.split("-");
blok.querySelector("[data-siden]").hidden=!ny.length;
if(ny.length){blok.querySelector("[data-siden-h]").textContent="Siden dit sidste besøg "+(+d[2])+". "+MD[d[1]-1];
blok.querySelector("[data-siden-sum]").textContent=alle.length+(alle.length===1?" sag har":" sager har")+" skiftet status";
blok.querySelector("[data-siden-liste]").innerHTML=ny.map(function(o){return'<a class="blok-kort" href="'+esc(o.u)+'"><span class="blok-tid"><span class="blok-mrk">'+(o.bh?"Mødet er holdt":"Nu besluttet")+'</span> · '+esc(o.en)+'</span><b>'+esc(o.t)+'</b></a>'}).join("")}
var fe=emner.filter(function(e){return EM[e]});blok.querySelector("[data-foelg]").hidden=!fe.length;
blok.querySelector("[data-foelg-rul]").innerHTML=fe.map(function(e){var n=RANG[id].filter(pred(e)).length,on=filter===e;return'<button type="button" class="blok-emne" data-emne="'+esc(e)+'" aria-pressed="'+on+'"'+(!n&&!on?" disabled":"")+'>'+esc(EM[e].navn)+'<span class="n">'+n+'</span></button>'}).join("");
tegnInde()}
/* Resten af Din avis under fanens nyheder: bydel, citater, afstemninger og bånd pr. emne (assets/avis-inde.json). Kun på
   Kommunal og kun for København. En sag står kun ét sted: ikke i afsnittene, hvis den er blandt fanens seks øverste, og ikke
   i to afsnit. Sager om ens emner kommer først. */
var inde=document.querySelector("[data-inde]"),IND=null,ST=["Besluttet","Behandlet","På vej"];
function stHtml(o){return'<span class="inde-st s'+o.s+'">'+ST[o.s]+'</span>'}
function mHtml(o){return'<span class="meta to"><span>'+esc(o.m)+'</span><span>'+esc(o.d)+'</span></span>'}
function tegnInde(){if(!inde)return;var k=(hjem&&hjem.kommuner[0])||"koebenhavn";if(!r.classList.contains("inde")||k!==KNU||aktiv()!=="p-kommunal"){inde.hidden=true;return}
if(!IND){if(IND===null){IND=0;fetch("assets/avis-inde.json").then(function(x){return x.json()}).then(function(d){if(KBH)KBH.i=d;if(KNU==="koebenhavn"){IND=d;tegnInde()}}).catch(function(){})}return}
var fe=emner.filter(function(e){return EM[e]}),brugt={},mit=function(o){return fe.length&&o.e.some(function(e){return fe.indexOf(e)>=0})?1:0};
liste("p-kommunal",filter).slice(0,6).forEach(function(o){brugt[o.u]=1});
function tag(l,n,sorter){var v=(sorter?l.slice().sort(function(x,y){return mit(y)-mit(x)}):l).filter(function(o){return!brugt[o.u]}).slice(0,n);v.forEach(function(o){brugt[o.u]=1});return v}
function saet(q,h){var el=inde.querySelector(q);el.hidden=!h;el.querySelector("[data-inde-liste]").innerHTML=h;return!!h}
var by=hjem&&hjem.bydel&&IND.bydele[hjem.bydel],a=inde.querySelector("[data-inde-bydel-navn]"),noget=false;
if(by){a.textContent=by.navn;if(by.side)a.href=by.side;else a.removeAttribute("href")}
noget=saet("[data-inde-bydel]",by?tag(by.s,5).map(function(o){return'<a class="inde-kort smalt" href="'+esc(o.u)+'"><img src="'+esc(o.b)+'" alt="" width="240" height="120" loading="lazy" decoding="async"><span class="inde-krop">'+stHtml(o)+'<b>'+esc(o.t)+'</b><span class="meta">'+esc(o.d)+'</span></span></a>'}).join(""):"")||noget;
noget=saet("[data-inde-besluttet]",tag(IND.besluttet,3,true).map(function(o){return'<a class="inde-kort citat" href="'+esc(o.u)+'"><q>'+esc(o.c)+'</q><b>'+esc(o.t)+'</b><span class="meta">'+esc(o.m+" · "+o.d)+'</span></a>'}).join(""))||noget;
noget=saet("[data-inde-stemmer]",tag(IND.afstemninger,6,true).map(function(o){var n=o.f+o.i+o.ul;return'<a class="inde-kort stemme" href="'+esc(o.u)+'"><b>'+esc(o.t)+'</b><span class="stemmer" role="img" aria-label="'+o.f+' stemte for, '+o.i+' imod'+(o.ul?", "+o.ul+" undlod":"")+'"><span class="bjaelke">'+(o.f?'<i class="for" style="flex-grow:'+o.f+'"></i>':'')+(o.i?'<i class="imod" style="flex-grow:'+o.i+'"></i>':'')+(o.ul?'<i class="undlod" style="flex-grow:'+o.ul+'"></i>':'')+'</span><span class="tal"><span class="for">'+o.f+' for</span><span class="imod">'+o.i+' imod</span>'+(o.ul?'<span class="undlod">'+o.ul+' undlod</span>':'')+'</span></span>'+mHtml(o)+'</a>'}).join(""))||noget;
var bh=fe.map(function(e){var d=IND.emner[e],l=d?tag(d.s,6):[];if(l.length<2){l.forEach(function(o){delete brugt[o.u]});return""}
return'<div class="inde-afsnit"><h2 class="inde-h emnebaand"><a href="'+(KNU==="koebenhavn"?"":"kommune/"+KNU+"/")+'emne/'+esc(e)+'.html"><img src="assets/emner/kort/'+esc(e)+'.webp" alt="" width="40" height="40" loading="lazy" decoding="async"><span>'+esc(EM[e].navn)+'</span><small>'+d.n+'</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></a></h2><div class="inde-rul">'+l.map(function(o){return'<a class="inde-kort tekst" href="'+esc(o.u)+'">'+stHtml(o)+'<b>'+esc(o.t)+'</b>'+mHtml(o)+'</a>'}).join("")+'</div></div>'}).join("");
inde.querySelector("[data-inde-emner]").innerHTML=bh;inde.hidden=!(noget||bh)}
if(blok){blok.hidden=!r.classList.contains("inde");blok.addEventListener("click",function(e){var b=e.target.closest("[data-emne]");if(!b)return;filter=filter===b.dataset.emne?"":b.dataset.emne;tegn();var ny=blok.querySelector('[data-emne="'+b.dataset.emne+'"]');ny&&ny.focus()})}
/* Næste møde: én stille linje under kommunefeltet (nedtællingen i den gamle forside fyldte for meget, Asger 22/12-2026) */
${String(naesteMoede)}
function moede(){var e=document.querySelector("[data-moede]"),d=new Date(),n=naesteMoede(MOEDER,d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2));if(!e)return;
var side="${KDIR}/"+KNU+".html";
e.innerHTML='<a class="felt-kommune" href="'+side+'">'+esc(KN[KNU])+'</a>'+(n?'<span> · </span><a href="'+(KNU==="koebenhavn"?"moeder.html":"kommune/"+KNU+"/moeder.html")+'">Næste møde '+esc(n.hvornaar)+'</a><span> · '+esc(n.organ)+'</span>':HENTET?'<span> · '+esc(HENTET)+'</span>':"")}
moede();
/* Politikere du følger: profil.foelger (samme liste som i Min avis og knappen på politikernes sider), kun politikere, ikke udvalg.
   assets/politikere.json hentes kun, når der er nogen at vise. */
var pol=document.querySelector("[data-pol]"),MDK=["jan.","feb.","mar.","apr.","maj","jun.","jul.","aug.","sep.","okt.","nov.","dec."];
function tegnPol(ids){if(!pol)return;ids=(ids||[]).filter(function(x){return!/^udv:/.test(x)}).slice(0,12);if(!ids.length){pol.hidden=true;return}
Promise.all(${JSON.stringify(["assets/politikere.json", ...(VIS_FOTOS ? ["assets/politikere/fotos.json"] : [])])}.map(function(u){return fetch(u).then(function(x){return x.ok?x.json():{}})})).then(function(d){var P=d[0],F=d[1]||{},kr=[];
var h=ids.filter(function(id){return P[id]}).map(function(id){var x=P[id],s=(x.s||[])[0],fo=F[id],k=fo&&fo.kredit.replace(/^Foto:\\s*/,"");if(k&&kr.indexOf(k)<0)kr.push(k);var dd=s&&s.d?s.d.split("-"):null;
return'<a class="pol-kort" href="'+esc(x.url)+'"><span class="pol-b" style="--p:'+esc(x.f||"#8A8F99")+'">'+${VIS_FOTOS ? `(fo?'<img src="assets/politikere/foto/'+esc(fo.fil)+'" alt="" width="56" height="56" loading="lazy" decoding="async">':esc(x.b||x.n.charAt(0)))` : `esc(x.b||x.n.charAt(0))`}+'</span>'
+'<span class="pol-t"><b>'+esc(x.n)+'</b><span class="pol-p">'+esc(x.p||"")+'</span>'+(s?'<span class="pol-s">'+esc(s.t)+'</span><span class="pol-m">'+esc([s.k,dd?(+dd[2])+". "+MDK[dd[1]-1]:""].filter(Boolean).join(" · "))+'</span>':'')+'</span></a>'}).join("");
pol.querySelector("[data-pol-rul]").innerHTML=h;pol.querySelector("[data-pol-kredit]").textContent=kr.length?"Fotos: "+kr.join(", "):"";pol.hidden=!h}).catch(function(){})}
/* Profilen kan komme fra api/mig.php, før dette script når at lytte (hurtigt eller cachet svar): så tegnes den med det samme */
function profil(){var p=window.svProfil||{};emner=p.emner||[];hjem=hjemAf(p,window.svTilm);var h0=hjem.kommuner[0];if(h0&&NYK[h0]){husKommune(h0);svVeje();saetKommune(h0)}else saetKommune(egenKommune());tegn();if(r.classList.contains("inde"))tegnPol(p.foelger)}
document.addEventListener("sv-profil",profil);if(window.svProfil)profil();else saetKommune(egenKommune());
if(r.classList.contains("inde"))addEventListener("pagehide",function(){try{localStorage.setItem("sv-sidst","${IDAG}")}catch(e){}})})();</script>
</body>
</html>
`;

// Shoppen: plakaterne fra undervisningsmaterialet (undervisning/pdf/plakater.pdf, A3). Ingen betaling endnu:
// moms, fortrydelsesret, fjernsalg, fragt og betalingsløsning beslutter Asger (hjerne/byggeliste.md, punkt 3b).
// Shoppen (Asger 21/12-2026): "Plakaterne på shoppen skal være de kommune plakater vi har bygget. Ikke skolemateriale" og
// "Shoppen skal have det nye Sagsvagt design". Én vare: kommuneplakaten i udgaven "Midt" (fysisk-shop/kommuneplakat/bedste),
// 50×70 cm, lys eller mørk, til hver af de 98 kommuner. Kun Frederiksberg og Albertslund er lavet; de andre laves ved
// bestilling. Pris 299 kr. inkl. moms + fragt (Asger 21/12). Betalingen er ikke åben, så knappen er en attrap.
// Asger 22/12-2026 fra iPhone: "Shoppen virker ikke når man skifter kommune": Tårnby viste Frederiksbergs plakat med
// Frederiksbergs navne. Nu viser shoppen altid den valgte kommunes egen plakat (assets/shop/kommuneplakat-<slug>-<udgave>.webp,
// lavet af identitet/shop-plakater.sh). Mangler billedet for en kommune, står kommunens navn på en tom plakat i stedet.
// Der må aldrig stå en anden kommunes navne.
const SHOPFILER = new Set(await readdir(join(ROD, "assets/shop")));
const PLAKAT_LAVET = Object.fromEntries(KOMMUNER.filter((k) => ["lys", "moerk"].every((u) => SHOPFILER.has(`kommuneplakat-${k.slug}-${u}.webp`))).map((k) => [k.slug, 1]));
const PLAKAT_FOERST = "koebenhavn";
if (!PLAKAT_LAVET[PLAKAT_FOERST]) throw new Error("assets/shop mangler plakaten til " + PLAKAT_FOERST);
const plakatBillede = (slug, udgave) => `src="../assets/shop/kommuneplakat-${slug}-${udgave}.webp"`;
const PIL_NED = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
const shop = `${HEAD("../", "Shop – Sagsvagt", "nat-side")}
${hoved("../", "shop")}
<main id="indhold" class="shop">
  <h1>Shop</h1>
  <section class="vare" aria-label="Kommuneplakaten">
    <div class="vare-kort">
      <span class="ak-top"><svg viewBox="0 0 24 24" aria-hidden="true">${IKON.shop}</svg>Plakat · 50×70 cm</span>
      <span class="vare-ramme" data-ramme data-udgave="lys"><img id="plakat" ${plakatBillede(PLAKAT_FOERST, "lys")} width="800" height="1120" alt="Kommuneplakaten til København, lys udgave"><span class="vare-tom" data-tom hidden><b data-tom-navn></b><small>Sagsvagt</small></span></span>
    </div>
    <form class="vare-valg" action="#" data-vare>
      <b class="vare-navn">Kommuneplakaten</b>
      <label class="vare-felt"><span>Kommune</span><span class="vare-vaelg"><select name="kommune" data-kommune>
${KOMMUNER.map((k) => `        <option value="${k.slug}"${k.slug === PLAKAT_FOERST ? " selected" : ""}>${esc(k.navn)}</option>`).join("\n")}
      </select>${PIL_NED}</span></label>
      <fieldset class="vare-felt"><legend>Udgave</legend><span class="vare-udgave">
        <label><input type="radio" name="udgave" value="lys" checked><span>Lys</span></label>
        <label><input type="radio" name="udgave" value="moerk"><span>Mørk</span></label>
      </span></fieldset>
      <p class="vare-status" data-status aria-live="polite"></p>
      <p class="vare-pris"><b>299 kr.</b> inkl. moms + fragt</p>
      <button class="knap-lys" type="button" aria-disabled="true" data-bestil>Bestil</button>
      <small class="vare-kredit">Kort © OpenStreetMap/ODbL</small>
    </form>
  </section>
</main>
${fod("../")}
${FAELLES_JS.replace('fetch("api/mig.php"', 'fetch("../api/mig.php"')}
<script>(function(){var f=document.querySelector("[data-vare]"),img=document.getElementById("plakat"),st=document.querySelector("[data-status]"),ra=document.querySelector("[data-ramme]"),tom=document.querySelector("[data-tom]"),L=${JSON.stringify(PLAKAT_LAVET)};
function vis(){var k=f.kommune.value,u=f.udgave.value,n=f.kommune.selectedOptions[0].textContent,har=!!L[k];ra.dataset.udgave=u;
img.hidden=!har;tom.hidden=har;if(har){img.src="../assets/shop/kommuneplakat-"+k+"-"+u+".webp";img.alt="Kommuneplakaten til "+n+", "+(u==="lys"?"lys":"mørk")+" udgave"}else{img.removeAttribute("src");img.alt="";tom.querySelector("[data-tom-navn]").textContent=n}
st.textContent=har?"":"Laves ved bestilling"}
img.addEventListener("error",function(){if(!img.hidden&&img.getAttribute("src")){delete L[f.kommune.value];vis()}});
document.addEventListener("sv-profil",function(){var p=window.svProfil||{},k=p.kommune||(p.kommuner||[])[0];if(k&&!f.dataset.valgt&&f.kommune.querySelector('option[value="'+k+'"]')){f.kommune.value=k;vis()}});
f.kommune.addEventListener("change",function(){f.dataset.valgt="1"});
f.addEventListener("change",vis);f.addEventListener("submit",function(e){e.preventDefault()});
document.querySelector("[data-bestil]").addEventListener("click",function(){st.textContent="Ikke åben endnu"})})();</script>
</body>
</html>
`;

// Sektorfotos: Asgers egne, og frie fotos fra Wikimedia Commons til de sektorer, hans fotos ikke viser (avis/sektor-fotos.json).
// Kreditten står på sektorens egen side og samlet nederst på sektor/ (id="fotos"), som forsiden linker til.
const SEKFOTO = (await laes("avis/sektor-fotos.json")).fotos;
const fotoKredit = (x) => `<a href="${esc(x.side)}" rel="noopener nofollow">${esc(x.fotograf)}</a> (${x.licensUrl ? `<a href="${esc(x.licensUrl)}" rel="noopener nofollow license">${esc(x.licens)}</a>` : esc(x.licens)}, beskåret)`;
// Sektorsiderne: sektor/<slug>.html med aktierne efter point, og sektor/ med alle sektorer.
// Aktiens tekst står på selve siden og foldes ud under rækken (Asger 22/12-2026: bjarvik.com lukker; før førte hver række til bjarvik.com/da/stocks/). Teksten kommer fra avis/aktie-tekster.json, som
// avis/aktietekster.mjs har renset for kurser, kursmål og gamle pointtal. Rækken har id "a-<side>", så sektor/x.html#a-<side>
// åbner aktien.
const AKTIETEKST = (await laes(venter("aktie-tekster.json", VIS_AKTIER))).tekster;
const pointKlasse = (n) => (n >= 70 ? "hoej" : n >= 40 ? "mid" : "lav");
const aktieRaekke = (a, i) => {
  const [foerst, ...rest] = (a.side && AKTIETEKST[a.side]) || [];
  const indre = `<span class="ar-point ${pointKlasse(a.score)}" aria-label="${a.score} point">${a.score}</span>
  <span class="ar-tekst"><b>${esc(a.navn)}</b><small>${esc(a.ticker)} · analyseret ${dato(a.dato)}</small>${foerst ? `<span>${esc(foerst)}</span>` : ""}</span>`;
  const skjul = i >= 25 ? " hidden" : "";
  return rest.length ? `<li${skjul}><details id="a-${esc(a.side)}"><summary class="ar">${indre}<svg class="ar-pil" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><p class="ar-mere">${esc(rest.join(" "))}</p></details></li>` : `<li${skjul}><div class="ar">${indre}<span></span></div></li>`;
};
const sektorSide = (x) => `${HEAD("../", `${x.navn} – sektorer – Sagsvagt`)}
${hoved("../")}
<main id="indhold" class="sektor">
  <a class="tilbage" href="./">Alle sektorer</a>
  <div class="s-foto" style="${sekFarve(x.slug, true)}">${FOTO("../", x.slug, "(max-width:900px) 100vw, 860px").replace(' loading="lazy"', "")}</div>
  <h1>${esc(x.navn)}</h1>
  <p class="s-tal"><span><b>${x.antal}</b> aktier</span><span><b>${x.snit}</b> Bjarviks snit</span></p>
  <div class="s-tv"><small class="s-dag">I dag</small><div class="s-tv-graf" data-sym="${esc(TV.sektorindeks[x.slug][0])}" data-h="180"></div>
    <p><button class="pille" type="button" data-tv>Vis kurser fra TradingView</button> <span class="tv-kilde"><b class="s-maaned">En måned</b> · ${esc(TV.sektorindeks[x.slug][1])}. Kurser fra <a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">TradingView</a>, forsinket. <button class="tv-fra" type="button" data-tv-fra>Slå fra</button></span></p></div>
  <ol class="aktier">
${x.aktier.map(aktieRaekke).join("\n")}
  </ol>
  ${x.aktier.length > 25 ? `<button class="vis-flere vis-alle" type="button" data-vis-alle>Vis alle ${x.antal}</button>` : ""}
  ${sektorSager(x.slug)}
  <p class="ak-note">Point og analyser: Bjarvik. Ikke investeringsrådgivning. Foto: ${SEKFOTO[x.slug] ? `${fotoKredit(SEKFOTO[x.slug])} via Wikimedia Commons` : "Sagsvagt"}.</p>
</main>
${fod("../")}
${FAELLES_JS.replace('fetch("api/mig.php"', 'fetch("../api/mig.php"')}
${TV_JS}
<script>document.querySelector("[data-vis-alle]")?.addEventListener("click",function(){var l=document.querySelectorAll(".aktier li[hidden]");l.forEach(function(x){x.hidden=false});l[0]&&l[0].querySelector("summary,div").focus?.();this.remove()});
(function(){var e=location.hash.length>1&&document.getElementById(decodeURIComponent(location.hash.slice(1)));if(!e||e.tagName!=="DETAILS")return;e.parentNode.hidden=false;e.open=true;e.scrollIntoView({block:"center"})})()</script>
</body>
</html>
`;
// Alle sektorer som ét billede: feltets størrelse følger antallet af aktier (dæmpet med potensen 0,6, så de mindste
// sektorer stadig kan læses), farven er sektorens, og tallet er Bjarviks snit. To udgaver: bred til skærm, høj til telefon.
const traeHtml = (forhold, navn, potens = 0.6) => `<nav class="trae ${navn}" aria-label="Sektorerne efter antal aktier" style="aspect-ratio:${+forhold.toFixed(4)}">${trae(SEK.sektorer.map((x) => ({ slug: x.slug, navn: x.navn, antal: x.antal, snit: x.snit, vaegt: Math.pow(x.antal, potens) })), forhold).map((f) =>
  `<a href="${f.slug}.html" style="left:${f.x}%;top:${f.y}%;width:${f.w}%;height:${f.h}%;--f:${SF.sektorer[f.slug].forloeb.maettet}" aria-label="${esc(f.navn)} ${f.snit}, snit af ${f.antal} aktier"><span><b>${esc(f.navn)}</b> <i>${f.snit}</i></span></a>`).join("")}</nav>`;
// Sager, der rører sektoren (avis/sag-sektor.json): de tre nyeste fra København, som er behandlet eller besluttet
const sektorSager = (slug) => { const l = unik(SAGER.sager.filter((s) => s.st !== "kommer" && !s.r && s.t.length >= 25 && !RUTINE.test(s.t) && sagSektorer(s).includes(slug))).sort((a, b) => b.dato.localeCompare(a.dato) || AKT(b) - AKT(a)).slice(0, 3);
  return l.length ? `<section class="s-sager" aria-labelledby="s-sager-h"><h2 id="s-sager-h">Sager</h2><ul>${l.map((s) => `<li><a href="../${esc(s.url)}"><b>${esc(s.t)}</b><span class="meta">${esc(s.u)} · ${dato(s.dato)}</span></a></li>`).join("")}</ul></section>` : ""; };
const sektorOversigt = `${HEAD("../", "Sektorer – Sagsvagt")}
${hoved("../")}
<main id="indhold" class="sektor">
  <h1>Sektorer</h1>
  ${traeHtml(2, "bred")}
  ${traeHtml(4 / 7, "hoej", 0.28)}
  <ul class="ak-net" aria-label="Sektorer">${sektorKortFor("", "../")}</ul>
  <p class="ak-note">${sektorNote(MAANED, esc)}Ikke investeringsrådgivning.</p>
  <p class="vej-foto" id="fotos">Fotos: Sagsvagt og Wikimedia Commons: ${SEKTORER.filter((x) => SEKFOTO[x.slug]).map((x) => `${esc(x.navn)} ${fotoKredit(SEKFOTO[x.slug])}`).join(", ")}.</p>
</main>
${fod("../")}
${FAELLES_JS.replace('fetch("api/mig.php"', 'fetch("../api/mig.php"')}
</body>
</html>
`;
// Kommunesiderne i det nye design (Asger 22/12-2026: "Hvis man trykker vis, så kan man ikke se mere af siden"): én side pr.
// kommune, vi har sager fra, i kommune-samlet/ (kommune/ ryddes og bygges af avis/kommuner.mjs i det gamle design). Samme
// kort, rangering og regler som forsiden: aktualitet, højst 2 pr. møde, dubletter slået sammen. 6 øverst, resten under Læs mere.
const KANTAL = 24;
const kommuneUdvalg = async (slug) => {
  const d = slug === "koebenhavn" ? SAGER : await laes(`kommune/${slug}/sager.json`), foer = DUBLETTER;
  const vigtige = d.sager.filter((s) => (s.v || 0) > 0), alle = rang(mulige(vigtige.length >= 6 ? vigtige : d.sager));
  DUBLETTER = foer;
  return { d, alle, moeder: kommendeMoeder(d.moeder) };
};
// Forsiden for læserens egen kommune (22/12-2026: før stod der København under Kommunal for alle). Siden er bygget med København,
// og har læseren en anden kommune (profilen eller den, man sidst valgte, svKommune), henter den assets/forside/<slug>.json: sagerne
// til fanen, de kommende møder, hilsenens tal og resten af Din avis. Samme felter som i siden selv (data, indeFor, hilsenTal).
const forsideFil = async (k) => {
  const { d, alle, moeder } = await kommuneUdvalg(k.slug), valgt = alle.slice(0, ANTAL), reserve = alle.slice(ANTAL, ANTAL + RESERVE);
  const egne = await varier(await Promise.all([...valgt.map((s) => data(s, true)), ...reserve.map((s) => data(s))]), k.slug);
  for (const o of egne) o.k = k.slug;
  const h = hentetTekst(k.slug);
  return { n: k.navn, a: valgt.length, r: egne, m: moeder, t: hilsenTal(d.sager), i: indeFor(d.sager), ...(h ? { h } : {}) };
};
// Vejene ind i kommunens egne sider (kommune/<slug>/…): kun dem, der findes
const kommuneVeje = async (k) => {
  const kbh = k.slug === "koebenhavn", r = kbh ? "" : `kommune/${k.slug}/`;
  const l = [[`${r}moeder.html`, "Møder"], [`${r}hoeringer.html`, "Høringer"], [`${r}emne/index.html`, "Emner"], [kbh ? "udvalg/index.html" : `${r}udvalg.html`, "Udvalg"], [`${r}partier.html`, "Partier"], [`kommune/${k.slug}/politikere/index.html`, "Politikere"], [`${r}bydel/index.html`, "Bydele"], [`${r}sted/index.html`, "Steder"], [`gade.html?k=${k.slug}`, "Gader"], [`${r}soeg.html`, "Søg i alle sager"]], ud = [];
  // En tom side (ingen bydele, ingen høringer) er noindex og får intet link, så ingen bliver sendt i en blindgyde
  const tom = async (h) => (await readFile(join(ROD, h), "utf8")).slice(0, 4000).includes('name="robots" content="noindex"');
  for (const [h, t] of l) { const fil = h.split("?")[0]; if (await findes(fil) && (fil !== h || !(await tom(fil)))) ud.push(`<a href="../${h.replace(/index\.html$/, "")}">${t}</a>`); }
  return `<nav class="k-veje" aria-label="Mere om ${esc(k.navn)}">${ud.join("")}</nav>`;
};
const kommuneSide = async (k) => {
  const { alle, moeder } = await kommuneUdvalg(k.slug), valgt = alle.slice(0, KANTAL);
  const l = await varier(await Promise.all(valgt.map((s) => data(s, true))), k.slug), f = fordel(l), kort = (o, skjult) => kortHtml(o, o.a, esc, skjult, "../");
  const frie = [...new Map(l.filter((o) => o.bk).map((o) => [o.bk.kilde, o.bk])).values()];
  return `${HEAD("../", `${k.navn}: det besluttede politikerne – Sagsvagt`, "", { sti: `${KDIR}/${k.slug}.html`, beskrivelse: `Sager fra byrådet og udvalgene i ${k.kommune || k.navn}: hvad der er besluttet, og hvad der er på vej.` })}
${hoved("../")}
<main id="indhold" class="kommune-s">
  <h1>${esc(k.navn)}</h1>
  ${await kommuneVeje(k)}
  ${soegefelt("../", k.slug).replace(' data-felt="kommunal"', "")}
  <p class="felt-moede" data-moede></p>
  ${HENTET_DATO[k.slug] ? `<p class="felt-moede felt-hentet"><span>${hentetTekst(k.slug)}</span> <a href="${esc(k.web)}" rel="nofollow noopener">Se nyere hos ${esc(k.kommune || k.navn)}</a></p>` : ""}
  <section class="panel" aria-label="Sager i ${esc(k.navn)}">
${l.length ? `${storHtml(f.stor, f.stor.a, esc, "../")}
<div class="gitter to">${f.to.map((o) => kort(o)).join("")}</div>
<div class="gitter tre">${f.tre.map((o) => kort(o)).join("")}</div>` : `<p class="tom">Ingen nye sager her endnu.</p>`}
  </section>
  ${f.flere.length ? `<div class="gitter tre flere" hidden>${f.flere.map((o) => kort(o, true)).join("")}</div>
  <button class="vis-flere" type="button" data-flere>Læs mere</button>` : ""}
  <a class="alle-sager" href="../${k.slug === "koebenhavn" ? "" : `kommune/${k.slug}/`}soeg.html" data-alle${f.flere.length ? " hidden" : ""}>Søg i alle sager</a>
  <p class="vej-foto">Fotos: Sagsvagt.${frie.length ? ` Øvrige fotos via Wikimedia Commons: ${frie.map((x) => `<a href="${esc(x.kilde)}" rel="noopener nofollow">${esc(x.fotograf)}</a> (<a href="${esc(x.licensUrl || x.kilde)}" rel="noopener nofollow license">${esc(x.licens)}</a>, beskåret)`).join(", ")}.` : ""}</p>
</main>
${fod("../")}
${FAELLES_JS.replace('fetch("api/mig.php"', 'fetch("../api/mig.php"')}
<script>(function(){function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
/* Den første kommune, man åbner, bliver forsidens; derefter skifter man den i søgefeltet (assets/gadesoeg.js) eller i profilen */
try{localStorage.getItem("svKommune")||localStorage.setItem("svKommune",JSON.stringify({s:${JSON.stringify(k.slug)},n:${JSON.stringify(k.navn)}}))}catch(e){}
var vf=document.querySelector("[data-flere]"),g=document.querySelector(".flere");
if(vf)vf.onclick=function(){g.hidden=false;var l=g.querySelectorAll(".kort[hidden]");for(var i=0;i<Math.min(6,l.length);i++)l[i].hidden=false;vf.hidden=!g.querySelector(".kort[hidden]");document.querySelector("[data-alle]").hidden=!vf.hidden;l[0]&&l[0].focus({preventScroll:true});l[0]&&l[0].scrollIntoView({block:"nearest"})};
${String(naesteMoede)}
var e=document.querySelector("[data-moede]"),d=new Date(),n=naesteMoede(${JSON.stringify(moeder)},d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2));
if(n)e.innerHTML='<a href="${k.slug === "koebenhavn" ? "../moeder.html" : `../kommune/${k.slug}/moeder.html`}">Næste møde '+esc(n.hvornaar)+'</a><span> · '+esc(n.organ)+'</span>'})();</script>
</body>
</html>
`;
};
await mkdir(join(UD, KDIR), { recursive: true });
await rm(join(UD, "assets", "forside"), { recursive: true, force: true });
await mkdir(join(UD, "assets", "forside"), { recursive: true });
for (const a of AABNE) {
  const k = KOMMUNER.find((x) => x.slug === a.slug); if (!k) continue;
  await writeFile(join(UD, KDIR, `${k.slug}.html`), await kommuneSide(k));
  if (k.slug !== "koebenhavn") await writeFile(join(UD, "assets", "forside", `${k.slug}.json`), JSON.stringify(await forsideFil(k)));
}
// Slået fra i avis/samlet.json: siderne skrives ikke, og de, der ligger der, fjernes
if (VIS_AKTIER) {
  await mkdir(join(UD, "sektor"), { recursive: true });
  await writeFile(join(UD, "sektor", "index.html"), sektorOversigt);
  for (const x of SEK.sektorer) await writeFile(join(UD, "sektor", `${x.slug}.html`), sektorSide(x));
} else await rm(join(UD, "sektor"), { recursive: true, force: true });
await mkdir(join(UD, FORSIDE_FIL, ".."), { recursive: true }); await writeFile(join(UD, FORSIDE_FIL), forside);
await mkdir(join(UD, "assets"), { recursive: true });
await writeFile(join(UD, "assets", "avis-inde.json"), JSON.stringify(INDE));
if (VIS_SHOP) { await mkdir(join(UD, "shop"), { recursive: true }); await writeFile(join(UD, "shop", "index.html"), shop); }
else await rm(join(UD, "shop"), { recursive: true, force: true });
// Min avis (min/index.html) er håndskrevet, men sidehoved, menu, sidefod, bundbjælke, det fælles script og kortene er
// forsidens egne dele, så Min avis ikke glider fra forsiden igen (Asger 23/12-2026: "samme udseende som forsiden").
// De skrives ind mellem mærkerne <!-- samlet:navn --> og <!-- /samlet:navn -->; resten af filen røres ikke.
// tests/unit/min-avis-dele.test.mjs kræver, at filen i repoet er skrevet af denne kørsel.
{
  const MIN_DELE = { hoved: hoved("../"), fod: fod("../", "min"), js: FAELLES_JS.replace('fetch("api/mig.php"', 'fetch("../api/mig.php"'), kort: `<script>${storHtml}\n${kortHtml}</script>` };
  const kilde = await readFile(join(ROD, "min", "index.html"), "utf8").catch(() => null); // en kopi uden Min avis (tests/unit/htaccess.test.mjs)
  if (kilde !== null) {
    const ny = kilde.replace(/(<!-- samlet:(\w+) -->)[\s\S]*?(<!-- \/samlet:\2 -->)/g, (hel, a, navn, b) => (MIN_DELE[navn] ? `${a}\n${MIN_DELE[navn]}\n${b}` : hel));
    await mkdir(join(UD, "min"), { recursive: true });
    if (ny !== kilde || UD !== ROD) await writeFile(join(UD, "min", "index.html"), ny);
  }
}
console.log(`${FORSIDE_FIL}${LIVE ? " (live)" : ""}: København ${kk.length}, Folketinget ${ft.length}, regionerne ${regioner.map((r) => r.sager.length).join("/")}, sektorer ${SEK.sektorer.length}, dubletter slået sammen ${DUBLETTER}`);
