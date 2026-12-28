// Papirforsiden på sagsvagt.dk (vagt.html, Asger 22/11-2026): de dele, der skifter med sagerne. byg.mjs skriver dem i del/,
// og serveren sætter dem ind i vagt.html (server-side include), så robotten holder forsiden frisk uden at røre vagt.html.
//   del/forside-collage.html  billedet øverst: en åben høring fra avis/forside.json, ellers en ny sag med kort
//   del/forside-sager.html    Dagens sag (opslagets billeder fra avis/forside.json, ellers sagens eget billede) og seks nye sager
// Links går fra roden (/). Alt er escapet, så en sags tekst ikke kan indeholde server-direktiver.
import { EMNER } from "./beriget.mjs";
import { emneId } from "./emnebilleder.mjs";

const MD = ["jan.", "feb.", "mar.", "apr.", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
const dag = (iso) => { const [, m, t] = iso.split("-").map(Number); return `${t}. ${MD[m - 1]}`; };
const DAGE = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const ugedag = (iso) => DAGE[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const KORT = /assets\/(plankort|stedkort)\//;
// Stedkortet (800×450) vises helt på forsiden, uden at kanterne skæres af (Asger 19/12-2026: "ørre Campus" og "…penhavns Kommune").
// Stedet, kommunen og kreditten står desuden som tekst under kortet, for på en telefon er kortets egen skrift for lille til at læse.
const STED = /assets\/stedkort\//;
const kortLinje = (k, esc) => `${esc(k.sted)}, ${esc(k.kommune)} · Kort:\u00a0©\u00a0OpenStreetMap-bidragydere`;
const ANTAL = 6;
// Forsiden skifter hver dag (Asger 9/12-2026: "noget nyt hver dag som minimum"). Før stod Dagens sag, til mødet var holdt
// (Marmormolen 30/11–8/12), og det håndvalgte billede øverst, så længe høringen var åben (Jernbanebyen i tre uger).
const ROTATION = 5; // Dagens sag skiftes mellem de fem vigtigste kommende sager
const NYE = 2; // så mange af de seks sager er de nyeste, uanset vægt

export const dagNr = (iso) => Math.floor(Date.parse(`${iso}T12:00:00Z`) / 864e5);
const plusDage = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Dagens element af en fast liste: listen gennemløbes én om dagen, så to dage i træk aldrig giver det samme (med mindst to)
export const hverDag = (liste, idag) => (liste.length ? liste[dagNr(idag) % liste.length] : null);

// De kommende sager, Dagens sag vælges blandt: sager med opslag først, derefter de vigtigste
function kandidater(sager, dag, valg) {
  const kommer = sager.filter((s) => s.status === "kommer" && s.dato >= dag && !s.rutine);
  const harOpslag = (s) => (valg.opslag || []).some((o) => o.sag === s.id);
  const orden = (a, b) => harOpslag(b) - harOpslag(a) || (b.vaegt || 0) - (a.vaegt || 0) || (b.score || 0) - (a.score || 0) || a.dato.localeCompare(b.dato) || a.id.localeCompare(b.id);
  return [...kommer].sort(orden).slice(0, ROTATION);
}

// Dagens sag: en ny hver dag blandt de vigtigste kommende sager (dem med opslag først), ellers avisens tophistorie
// Kandidaterne ændrer sig, når et møde er holdt, så valget regnes frem fra to uger tilbage: hver dag tages listens sag for
// dagen, og er det den samme som dagen før, den næste. Så står den samme sag aldrig to dage i træk.
export function dagensSag({ sager, top, idag, valg = {} }) {
  let valgt = null;
  for (let n = -14; n <= 0; n++) {
    const dag = plusDage(idag, n), liste = kandidater(sager, dag, valg), i = dagNr(dag) % (liste.length || 1);
    valgt = !liste.length ? null : liste.length > 1 && liste[i].id === valgt?.id ? liste[(i + 1) % liste.length] : liste[i];
  }
  return valgt || top || sager[0];
}

const unikke = (liste) => [...new Map(liste.map((s) => [s.id, s])).values()];
// Sagens status med ét ord. "Besluttet" kun, når referatet har en beslutning; et holdt møde uden beslutning er "Behandlet"
// (Københavns forside skrev 9/12-2026 "Besluttet" over "Økonomiudvalget skal godkende 119,9 mio. kr. …").
export const statusOrd = (s) => (s.status === "besluttet" ? "Besluttet" : s.status === "kommer" ? "På dagsordenen" : "Behandlet");
const hvornaar = (s) => s.status === "kommer" ? `Til beslutning ${ugedag(s.dato)} ${dag(s.dato)}` : `${statusOrd(s)} ${dag(s.dato)}`;

export function forsideDele({ sager, gitter, top, idag, hoeringer = [], valg = {}, H, flere = [] }) {
  const { esc, hvorNavn, billedeSti } = H, href = (s) => `/${s.url}`;
  const sted = (s) => (STED.test(billedeSti(s)) && H.stedkort?.(s)) || null;
  const leder = dagensSag({ sager, top, idag, valg });
  if (!leder) return { collage: "", sager: "" };
  const findSag = (id) => sager.find((s) => s.id === id);
  const aaben = (id, paa = idag) => hoeringer.find((h) => String(h.id) === String(id) && h.aaben !== false && h.frist && h.frist >= paa);
  const maerkat = (link, tekst) => `<div class="maerkat"><img src="/assets/nyt/maerkat.webp" alt="" width="660" height="341"><a href="${esc(link)}">${esc(tekst)}</a></div>`;

  // Collagen øverst skifter hver dag. Er der håndvalgte billeder (åbne høringer i avis/forside.json), står de hver anden dag
  // på skift, og de andre dage en sag med kort. Ellers skiftes der mellem de første sager med kort. Listen af sager ændrer
  // sig, når et møde er holdt, så valget regnes frem fra to uger tilbage som Dagens sag: er dagens billede det samme som
  // dagen før, tages det næste (Testpipeline 9/12-2026).
  const haandFor = (paa) => (valg.collager || []).map((c) => ({ ...c, h: aaben(c.hoering, paa) })).filter((c) => c.h);
  const autoFor = (paa) => {
    const l = paa === idag ? leder : dagensSag({ sager, top, idag: paa, valg });
    const andre = unikke([...sager.filter((s) => s.status === "kommer" && s.dato >= paa && !s.rutine), ...gitter].filter((s) => s.id !== l?.id));
    const medKort = andre.filter((x) => KORT.test(billedeSti(x))).slice(0, 4);
    return medKort.length ? medKort : [andre[0] || l].filter(Boolean);
  };
  let valgt = null, auto = null, forrige = null;
  for (let n = -14; n <= 0; n++) {
    const paa = plusDage(idag, n), nr = dagNr(paa), haand = haandFor(paa);
    if (haand.length && nr % 2 === 0) { valgt = haand[Math.floor(nr / 2) % haand.length]; auto = null; forrige = valgt.billede; continue; }
    const liste = autoFor(paa), start = (haand.length ? Math.floor(nr / 2) : nr) % (liste.length || 1);
    const i = [...liste.keys()].map((k) => (start + k) % liste.length).find((k) => billedeSti(liste[k]) !== forrige) ?? start;
    valgt = null; auto = liste[i] || null; forrige = auto ? billedeSti(auto) : null;
  }
  let collage;
  if (valgt) {
    const s = findSag(valgt.sag);
    // "udgaver" i forside.json: mindre webp-udgaver af billedet. Fotoet vises ca. 320 px bredt på en telefon og 564 px på computeren
    // (assets/stilren.css), så telefonen skal ikke hente det fulde billede (Testpipeline 7/12-2026: det var forsidens LCP).
    const srcset = (valgt.udgaver || []).length ? ` srcset="${valgt.udgaver.map((u) => `/${esc(u.billede)} ${u.bredde}w`).join(", ")}" sizes="(max-width: 899px) calc(100vw - 56px), 564px"` : "";
    collage = `<img class="foto" src="/${esc(valgt.billede)}"${srcset} width="${valgt.bredde}" height="${valgt.hoejde}" alt="${esc(valgt.alt)}" fetchpriority="high">
      ${maerkat(s ? href(s) : valgt.h.url, `Høring til ${dag(valgt.h.frist)}`)}
      <figcaption>${esc(valgt.tekst)}</figcaption>`;
  } else {
    const s = auto || leder, sti = billedeSti(s), k = sted(s);
    collage = `<img class="foto riv-foto${KORT.test(sti) ? " riv-kort" : ""}${k ? " sted-kort" : ""}" src="/${esc(sti)}" width="${k ? 800 : 1000}" height="${k ? 450 : 656}" alt="" fetchpriority="high">
      ${maerkat(href(s), s.status === "kommer" ? `Beslutning ${dag(s.dato)}` : `${statusOrd(s)} ${dag(s.dato)}`)}
      <figcaption>${esc(s.titel)}${k ? ` · ${kortLinje(k, esc)}` : KORT.test(sti) ? " · Kort: © OpenStreetMap-bidragydere" : ""}</figcaption>`;
  }

  // Dagens sag
  const opslag = (valg.opslag || []).find((o) => o.sag === leder.id);
  const indhold = opslag
    ? `<div class="strimmel-ydre"><div class="strimmel" tabindex="0" role="region" aria-label="Sagen i ${opslag.billeder.length} billeder"><div>${opslag.billeder.map((b, i) => `<img src="/${esc(b)}" width="640" height="800" alt="${esc(opslag.alt?.[i] || "")}"${i > 1 ? ' loading="lazy"' : ""} decoding="async">`).join("")}</div></div></div>`
    : H.billedeFil && !H.billedeFil(leder) ? "" // sagen har ikke sit eget billede: så intet, aldrig et, andre også har (Asger 28/12-2026)
    : `<a class="dagens-billede" href="${href(leder)}" tabindex="-1" aria-hidden="true"><img class="riv-foto${KORT.test(billedeSti(leder)) ? " riv-kort" : ""}${sted(leder) ? " sted-kort" : ""}" src="/${esc(billedeSti(leder))}" width="${sted(leder) ? 800 : 1000}" height="${sted(leder) ? 450 : 656}" alt="" loading="lazy" decoding="async">${sted(leder) ? `<span class="kort-linje">${kortLinje(sted(leder), esc)}</span>` : ""}</a>`;

  // Seks sager, nyeste øverst: først de to nyeste (så der altid er noget nyt), derefter de vigtigste fra de sidste 14 dage,
  // ellers ældre. Højst to fra samme udvalg og én fra et lokaludvalg.
  const graense = new Date(Date.parse(`${idag}T12:00:00Z`) - 14 * 864e5).toISOString().slice(0, 10), kort = [];
  const mulige = [top, ...gitter].filter((s) => s && s.id !== leder.id);
  const nyeste = [...mulige].sort((a, b) => b.dato.localeCompare(a.dato) || (b.score || 0) - (a.score || 0)).slice(0, NYE);
  const vigtigste = [...mulige].sort((a, b) => (b.dato >= graense) - (a.dato >= graense) || (b.score || 0) - (a.score || 0));
  // Har et stort møde fyldt hele gitteret (fx Borgerrepræsentationen 17/12-2026: de 72 nyeste kom fra to udvalg), fyldes der
  // op fra de øvrige sager (flere) med samme regler, så der stadig står seks (Testpipeline 18/12-2026)
  const fyld = flere.filter((s) => s && s.id !== leder.id && !mulige.includes(s)).sort((a, b) => (b.dato >= graense) - (a.dato >= graense) || (b.score || 0) - (a.score || 0));
  for (const s of [...nyeste, ...vigtigste, ...fyld]) {
    if (kort.length >= ANTAL) break;
    if (kort.includes(s) || s.id === leder.id || s.titel.toLowerCase() === leder.titel.toLowerCase()) continue;
    if (kort.filter((x) => x.udvalg === s.udvalg).length >= (H.erLokaludvalg(s.udvalg) ? 1 : 2)) continue;
    kort.push(s);
  }
  kort.sort((a, b) => b.dato.localeCompare(a.dato) || (b.score || 0) - (a.score || 0));
  const maerke = (s) => { const e = EMNER[emneId(s)]; return e ? `<span class="emne${e.f === "r" ? " r" : ""}">${esc(e.navn)}</span>` : "<span></span>"; };
  const udfald = (s) => { const t = (s.udfald || "").replace(/\.$/, ""); return s.status !== "kommer" && t && t.length <= 70 ? `${esc(t)} · ` : s.status === "kommer" ? "Kommer · " : ""; };
  const kortHtml = (s) => `<article class="sagkort"><div class="linje1">${maerke(s)}<time datetime="${s.dato}">${dag(s.dato)}</time></div><h3><a href="${href(s)}">${esc(s.titel)}</a></h3><p>${udfald(s)}${esc(hvorNavn(s.udvalg))}</p></article>`;

  return {
    collage: `${collage}\n`,
    sager: `<section class="papir" aria-labelledby="dagens-h"><img class="kant" src="/assets/nyt/kant-kalk.webp" alt="" width="1440" height="120">
  <div class="wrap papirafsnit"><div class="hoved"><div class="rubrikker"><span class="maerke"><img src="/assets/nyt/label-vin.webp" alt="" width="460" height="154"><b>DAGENS SAG</b></span><h2 id="dagens-h"><a href="${href(leder)}">${esc(leder.titel)}</a></h2></div><a class="laes" href="${href(leder)}">Læs sagen →</a></div>
  ${indhold}
  <p class="hvornaar">${esc(hvornaar(leder))} · ${esc(hvorNavn(leder.udvalg))}</p></div></section>
<section class="papir-m" aria-labelledby="sker-h"><img class="kant vend" src="/assets/nyt/kant-kalkmoerk.webp" alt="" width="1440" height="120" loading="lazy">
  <div class="wrap papirafsnit sidste"><div class="hoved"><div class="rubrikker"><span class="maerke bred"><img src="/assets/nyt/label-indigo.webp" alt="" width="460" height="138"><b>FRA DAGSORDENERNE</b></span><h2 id="sker-h">Det sker i København</h2></div><a class="laes" href="/kommune/">Find din kommune →</a></div>
    <div class="kort-gitter">
${kort.map(kortHtml).join("\n")}
    </div><a class="knap moerk" href="/index.html">Vis flere sager</a></div></section>
`,
  };
}

// Kommuner, der faktisk er læst de seneste `dage` dage (Asger 19/12-2026, "A"): en kommune tæller kun med, hvis robotten har
// hentet den (data/<slug>.json "opdateret"). Robotten kører flere gange om dagen, så 2 dage giver plads til én tabt dag, og
// teksten "læst hver dag" holder. Tallet falder, når en kilde lukker (FirstAgenda 14/12), og stiger af sig selv igen.
// `opdateret` er et opslag slug → ISO-tid; København ligger i data/kk.json.
export function aktiveKommuner({ aabne, opdateret, idag, dage = 2 }) {
  const fra = plusDage(idag, -dage);
  return (aabne || []).filter((k) => String(opdateret[k.slug] || "").slice(0, 10) >= fra);
}

// Tallene under "Find din kommune" (Asger 9/12-2026, som erhverv.html): hvor mange kommuner robotten læser, hvor mange sager der
// er på dagsordenerne i denne uge (mandag til søndag), og hvor mange sager der er i alt. Regnes ved hvert byg, så de altid passer.
export function forsideTal({ sager, kommuner, idag }) {
  const ugedagNr = (new Date(`${idag}T12:00:00Z`).getUTCDay() + 6) % 7, mandag = plusDage(idag, -ugedagNr), soendag = plusDage(mandag, 6);
  const uge = sager.filter((s) => s.dato >= mandag && s.dato <= soendag).length;
  const tal = (n) => n.toLocaleString("da-DK");
  // Er avisen kun åben i én kommune (avis/aabning.json), siger tallet ikke noget, så det udelades
  return `<div class="tillid">${kommuner > 1 ? `<div><b>${tal(kommuner)}</b><span>kommuner læst hver dag</span></div>` : ""}<div><b>${tal(uge)}</b><span>sager denne uge</span></div><div><b>${tal(sager.length)}</b><span>sager i alt</span></div></div>\n`;
}
