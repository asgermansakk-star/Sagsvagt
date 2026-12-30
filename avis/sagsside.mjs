// Sagssiden stillet op som en aktieside i Nordnet (Asger 14/12-2026, bygget ind i alle sager 16/12-2026: "Byg den til alle sager").
// Prøven lå i proeve/sagsside.html (grenen design/sagsside-nordnet). Rækkefølgen er
//   1) faner: Overblik, Nøgletal, Partier og Hele sagen,
//   2) Overblik: referatet i et mørkt natkort ("Læs hele referatet"), så status og næste skridt som rækker med ikon,
//   3) Nøgletal: kort, der folder mere ud, når man trykker, og en informationstabel med link til referatet,
//   4) Partier: én række pr. parti med stemmen, som folder ud til partiets egne ord i referatet og partiets side om sagen,
//   5) Hele sagen: kommunens egen tekst, sammenfoldet.
// Alt kommer fra kommunens referat og de tekster, der allerede står på sagen (AI-resumé, forenklet forklaring, perspektiv).
// Intet opdigtes: mangler et tal, vises kortet ikke; har et parti ikke sagt noget i referatet, står der det.
// Der laves ingen nye AI-tekster her. Stilen står i avis/stil/sagsside.css, og fanerne og kortene styres af assets/sagsside.js.
import { erNej } from "./nejsag.mjs";
import { PARTIER } from "./beriget.mjs";
import { partiUdtalelser, partierI } from "./partiudtalelser.mjs";
import { vælg } from "./stemmegrafik.mjs";
import { udfaldEtiket, passerTal, erByraad } from "./udfald.mjs";
import { erOeverst, forum, NYLIG } from "./ekstra.mjs";

// Lucide-ikoner (lucide-static, ISC). De står én gang pr. side som symboler og bruges med <use>.
const IKON = {
  ai: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/>',
  kalender: '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  stemme: '<path d="m9 12 2 2 4-4"/><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z"/><path d="M22 19H2"/>',
  hoering: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  timeglas: '<path d="M5 22h14M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  penge: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  bilag: '<path d="M13.234 20.252 21 12.3"/><path d="m16 6-8.414 8.586a2 2 0 0 0 0 2.828 2 2 0 0 0 2.828 0l8.414-8.586a4 4 0 0 0 0-5.656 4 4 0 0 0-5.656 0l-8.415 8.585a6 6 0 1 0 8.486 8.486"/>',
  citat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 12a2 2 0 0 0 2-2V8H8M14 12a2 2 0 0 0 2-2V8h-2"/>',
  pil: '<path d="m6 9 6 6 6-6"/>',
  ud: '<path d="M7 7h10v10M7 17 17 7"/>',
  ja: '<path d="M20 6 9 17l-5-5"/>',
  nej: '<path d="M18 6 6 18M6 6l12 12"/>',
  aendring: '<path d="M12.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v9.5"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M13.378 15.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
  hoejre: '<path d="m9 18 6-6-6-6"/>',
  hvad: '<circle cx="12" cy="12" r="10" stroke="currentColor"/><path d="M12 8v4M12 16h.01"/>',
};

const MAANED = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const kortDato = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd}. ${MAANED[m - 1].slice(0, 3)}.`; };
const langDato = (d) => { const [y, m, dd] = d.split("-").map(Number); return `${dd}. ${MAANED[m - 1]} ${y}`; };
const liste = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} og ${l.at(-1)}`);
const saetn = (t = "") => (t.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+/g) || []).map((x) => x.trim());
const TALORD = { en: 1, et: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, syv: 7, otte: 8, ni: 9, ti: 10, tolv: 12 };
const KV = { første: 1, andet: 2, tredje: 3, fjerde: 4 };
const KVMDR = { 1: "januar–marts", 2: "april–juni", 3: "juli–september", 4: "oktober–december" };
const STEMME = { for: "For", imod: "Imod", undlod: "Undlod", delt: "Både for og imod" };

// Kommunens "Videre proces" er skrevet før mødet: "Når Borgerrepræsentationen har godkendt indstillingen, …". Har byrådet sagt ja, er
// det nu ("Nu hvor …"). Sagde det nej, eller handler betingelsen om et udvalg før byrådet, passer sætningen ikke længere (27/12-2026).
export function naesteEfterMoedet(t = "", { byraad, udfald } = {}) {
  if (!t || !byraad || !/^(?:Hvis|Når|Såfremt|Efter)\b[^.]*?(?:godkend|vedtag|anbefal|behandl|tiltræd)/.test(t)) return t;
  const m = /^(?:Vedtaget|Godkendt)/.test(udfald || "") && t.match(/^(?:Hvis|Når|Såfremt) Borgerrepræsentationen (?:(har (?:godkendt|vedtaget))|(godkender|vedtager)) ([^,]+),/);
  return m ? `Nu hvor Borgerrepræsentationen ${m[1] || (m[2] === "godkender" ? "har godkendt" : "har vedtaget")} ${m[3]}${t.slice(m[0].length - 1)}` : "";
}

// Hvad der skete med alle ændringsforslagene. Før stod der "5 af 12 blev stemt ned", og så måtte man selv regne ud, hvad der skete
// med de syv andre (Asger 30/12-2026: "Dette giver bare heller ikke mening")
export function aendringTal(ja, ned, alle, afvist = 0) {
  const samlet = (n) => (n === 2 ? "Begge" : `Alle ${n}`);
  if (ned === alle) return `${samlet(alle)} blev stemt ned`;
  if (ja === alle) return `${samlet(alle)} blev vedtaget`;
  if (afvist === alle) return `${samlet(alle)} blev afvist`;
  return ja + ned + afvist === alle ? [ja && `${ja} vedtaget`, ned && `${ned} stemt ned`, afvist && `${afvist} afvist`].filter(Boolean).join(", ") : `${alle} forslag`;
}

// "Radikale / Venstre" over to linjer ligner Venstre (Asger 30/12-2026), så navnet holdes samlet i al tekst på sagen.
// Teksten er den samme; kun linjeskiftet er væk. Partilistens navne (.p-navn) og links røres ikke: appen læser dem kun som ren tekst.
export const holdNavn = (html) => html.replace(/(<[^<>]*>)([^<]*Radikale Venstre[^<]*)/g, (hele, tag, t) => (/^<a |class="p-navn"/.test(tag) ? hele : tag + t.replaceAll("Radikale Venstre", '<span class="rv">Radikale Venstre</span>')));

// Udfaldet i et ord, som man siger det, læst af kommunens egen beslutning (avis/udfald.mjs). tekst er sagens statuslinje
// (AI-resuméets status, udfaldet eller beslutningen forkortet).
export function udfaldOrd(s, tekst = "") {
  if (s.status === "kommer") return "På dagsordenen";
  if (s.status !== "besluttet") return "Behandlet";
  return udfaldEtiket({ beslutning: s.beslutning || "", tekst, titel: s.titel, udvalg: s.udvalg, byraad: erByraad(s.udvalg), dato: s.dato, laest: s.laest, hoved: s.hovedstemme });
}

// "Vedtaget i Byrådet", "Økonomiudvalget sagde ja", "Sendt tilbage af Byrådet"
export const udfaldHos = (ord, hvor) => (/^Udvalget sagde/.test(ord) ? ord.replace("Udvalget", hvor) : `${ord} ${/^Sendt/.test(ord) ? "af" : "i"} ${hvor}`);

// o: { esc, rod, idag, link(b) → partiets side om sagen eller "", natkort (url eller ""), forenklet ({kort, afsnit} eller null),
//      status ({ tekst, link }: statuslinjen og evt. "Læs hele beslutningen"), hvor (udvalgets navn), sted ("Københavns Kommune"),
//      kildeNavn ("kommunens"/"regionens"), ugedag(d), datoTekst(d), overblik (html efter status), partier (html efter partierne),
//      hel (kommunens egen tekst som html), helKilde ("Kommunens egen tekst") }
export function sagsside(s, o) {
  const { esc, link = () => "", idag } = o;
  const brugt = new Set();
  const ikon = (n, k = "") => { brugt.add(n); return `<svg class="ik${k ? ` ${k}` : ""}" aria-hidden="true"><use href="#ss-${n}"/></svg>`; };
  const tekstAlt = (s.afsnit || []).map((a) => a.tekst).join(" ").replace(/\s+/g, " ");
  const afsnit = (re) => (s.afsnit || []).find((a) => re.test(a.titel))?.tekst.replace(/\s*\n\s*/g, " ").trim() || "";
  const kilde = s.kilde && /^https?:\/\//.test(s.kilde) ? s.kilde : "";
  const vaert = kilde ? new URL(kilde).hostname.replace(/^www\./, "") : "";
  const kildeHos = o.kildeNavn === "regionens" ? "regionen" : "kommunen";
  // Mødet er holdt, men vi har ingen beslutning. Vi ved ikke, om referatet er lagt ud, kun at vi ikke har det
  const udenSvar = s.type === "referat" ? "Vi kunne ikke læse beslutningen i referatet." : "Vi har ikke fået referatet endnu.";
  const linkUd = (t) => (kilde ? `<a href="${esc(kilde)}" rel="nofollow">${t}${ikon("ud")}</a>` : "");
  const citat = (t) => (t ? `<blockquote>${esc(t)}</blockquote><cite>Fra ${o.kildeNavn || "kommunens"} ${s.type === "referat" ? "referat" : "dagsorden"}</cite>` : "");

  // ---------- Afstemningen ----------
  // Hovedafstemningen og ændringsforslagene som på stemmegrafikken (avis/stemmegrafik.mjs). Er der kun stemt om
  // ændringsforslag, kendes sagens egen afstemning ikke.
  const v = vælg(s);
  const statusTekst = /\p{L}{3}/u.test(o.status?.tekst || "") ? o.status.tekst : ""; // nogle referater har kun overskriften ("Folkeoplysningsudvalgets beslutning på mødet den 1. december 2026:")
  const udfald = udfaldOrd(s, statusTekst);
  const total = (t) => t.for + t.imod + (t.undlod || 0);
  // Tallene og partierne vises kun, når de hører til det udfald, der står: "Vedtaget" med flest imod er en anden afstemning
  // Er der stemt om sagen punkt for punkt med forskellige tal, er ingen af dem sagens tal; de står samlet under Nøgletal
  const punktvis = v ? [...v.andre, v.hoved].filter((a) => a && !a.aendring && !a.partier && total(a.tal) > 0) : [];
  const delt = new Set(punktvis.map((a) => `${a.tal.for}-${a.tal.imod}`)).size > 1;
  // Blev et andet forslag vedtaget i stedet for indstillingen, eller blev sagen sendt i udvalg eller tilbage, er det afstemningen
  // om det, der hører til udfaldet
  const andet = /^(?:Andet forslag vedtaget|Sendt )/.test(udfald);
  const kandidat = andet ? [v?.hoved, ...(v?.andre || []).filter((a) => a.aendring)].filter((a) => a?.vandt === "for").at(-1) || null : !delt && v?.hoved && !v.hoved.aendring ? v.hoved : null;
  const hoved = kandidat && (!total(kandidat.tal) || kandidat.partier || passerTal(udfald, kandidat.tal)) ? kandidat : null;
  const aendring = v ? [v.hoved, ...v.andre].filter((a) => a && a !== hoved && a.aendring) : [];
  const tal = hoved && !hoved.partier && total(hoved.tal) > 0 ? hoved.tal : null;
  // Er indstillingen et nej, står der, hvad der blev stemt for: "43 for at afvise" (avis/nejsag.mjs)
  const nej = !!hoved && !hoved.aendring && erNej(s), forOrd = nej ? "for at afvise" : "for";
  const navnAf = (x) => x.navn || PARTIER[x.b] || x.b;
  // Partierne i hovedafstemningen; et parti kan stå i to grupper, når medlemmerne stemte forskelligt
  const partier = [];
  if (hoved) for (const k of ["for", "imod", "undlod"]) for (const x of hoved.lister[k]) if (x.b) partier.push({ b: x.b, navn: navnAf(x), medlemmer: x.medlemmer, stemme: k });
  // Punkt for punkt: et parti, der stemte ens hver gang, står med sin stemme; de andre står for sig
  const punktStemmer = new Map();
  if (delt && !hoved) for (const a of punktvis) for (const k of ["for", "imod", "undlod"]) for (const x of a.lister[k]) if (x.b) {
    const p = punktStemmer.get(x.b) || punktStemmer.set(x.b, { b: x.b, navn: navnAf(x), medlemmer: x.medlemmer, alle: new Set() }).get(x.b); p.alle.add(k);
  }
  for (const { alle, ...p } of punktStemmer.values()) partier.push({ ...p, stemme: alle.size === 1 ? [...alle][0] : "delt" });
  const udt = s.status === "besluttet" ? partiUdtalelser(s) : [];
  // Partier, der har ord i referatet uden at stå i afstemningen
  const kunOrd = [...new Set(udt.flatMap((u) => u.partier))].filter((b) => !partier.some((p) => p.b === b)).map((b) => ({ b, navn: PARTIER[b] || b, stemme: "" }));
  const fra = (a) => (a.om.match(/.*\baf (.+?) (?:(?:gen)?fremsatte|stillede)/i) || [])[1] || "";
  // "Forslag om udvalgshenvisning" er et forslag om at sende sagen i udvalg og ikke en ændring af den
  const iUdvalg = (a) => /udvalgshenvisning/i.test(a.om);
  const navnA = (a) => (iUdvalg(a) ? "Forslag om at sende sagen i udvalg" : fra(a) ? `Ændring fra ${fra(a)}` : a.nr ? `Ændringsforslag ${a.nr}` : "Forslag om ændring");
  // "Borgerrepræsentationen traf efter afstemning beslutning om, at … ændringsforslag var uden for rammen": et ja er et nej til forslaget,
  // og der er ikke stemt om selve forslaget (stod som "Vedtaget" til 30/12-2026)
  const udenfor = (a) => /uden\s?for (?:rammen|sagens rammer?)\b/i.test(a.om);
  const udfaldA = (a) => (udenfor(a) ? (a.vandt === "for" ? "Afvist" : "Stemt om") : a.vandt === "imod" ? "Stemt ned" : a.vandt === "for" ? "Vedtaget" : "Stemt om");
  // Hvert navn holdes på én linje. Delte et parti sig, står det i to grupper, og så skrives medlemmerne på
  const stemmeListe = (a) => {
    const grupper = ["for", "imod", "undlod"].filter((k) => a.lister[k].length), delte = (x) => x.b && x.medlemmer?.length && grupper.filter((k) => a.lister[k].some((y) => y.b === x.b)).length > 1;
    const navne = (l) => l.map((x, i) => { const komma = i < l.length - 2 ? "," : "", folk = delte(x) ? ` (${esc(liste(x.medlemmer))})${komma}` : "";
      return `${i && i === l.length - 1 ? "og " : ""}<span class="m-parti">${esc(navnAf(x))}${folk ? "" : komma}</span>${folk}`; }).join(" ");
    // Referatet skriver nogle gange et parti to steder uden navne. Vi ved ikke, om det delte sig, eller om det er en skrivefejl, så vi siger kun, hvad der står
    const alle = grupper.flatMap((k) => a.lister[k]), hvor = (n) => grupper.filter((k) => a.lister[k].some((y) => navnAf(y) === n));
    const uklare = [...new Set(alle.map(navnAf))].filter((n) => hvor(n).length > 1 && !alle.some((y) => navnAf(y) === n && y.medlemmer?.length));
    const note = uklare.map((n) => `<p class="m-note">${o.kildeNavn === "regionens" ? "Regionens" : "Kommunens"} referat skriver ${esc(n)} under både ${liste(hvor(n).map((k) => STEMME[k]))} uden at forklare hvorfor.</p>`).join("");
    return `<dl class="m-stemmer">${grupper.map((k) => `<div><dt>${STEMME[k]}</dt><dd>${navne(a.lister[k])}</dd></div>`).join("")}</dl>${note}`;
  };
  const tilPartier = `<a href="#partier">Se, hvad partierne sagde</a>`;

  // ---------- Status og næste skridt ----------
  const videre = afsnit(/^Videre proces/i), oekonomi = afsnit(/^Økonomi/i);
  const offentlig = /offentlig\s+høring/i.test(tekstAlt);
  const hoeringUger = tekstAlt.match(/høring i (\d+|en|to|tre|fire|fem|seks|syv|otte|ni|ti|tolv) uger/i);
  const uger = hoeringUger ? (Number(hoeringUger[1]) || TALORD[hoeringUger[1].toLowerCase()]) : null;
  const kvartal = videre.match(/(første|andet|tredje|fjerde|[1-4]\.) kvartal (\d{4})/i);
  const endelig = kvartal ? `${KVMDR[KV[kvartal[1].toLowerCase()] || kvartal[1].replace(".", "")]} ${kvartal[2]}` : "";
  const naar = `${o.ugedag(s.dato)} ${o.datoTekst(s.dato)}`;
  // Har økonomiudvalget eller byrådet haft sagen siden, er det deres beslutning, læseren vil kende (Sagens vej, avis/ekstra.mjs).
  // Før stod der "Venter på Borgerrepræsentationen" på en sag fra maj, der var vedtaget i juni
  const senere = (o.vej || []).filter((x) => x.dato > s.dato && erOeverst(x.udvalg)).at(-1), hos = senere ? forum(senere.udvalg) : "";
  const slut = !senere ? null : senere.status === "besluttet" ? udfaldHos(o.udfaldOrd(senere), hos) : senere.status === "kommer" ? `På dagsordenen i ${hos}` : `Behandlet i ${hos}`;
  const senereNaar = senere ? `${o.ugedag(senere.dato)} ${o.datoTekst(senere.dato)}` : "", seDen = (t) => `<a href="${o.rod || "../"}${senere.url}">${t}</a>`;
  // Er mødet længe siden, og ved vi ikke mere, siger vi ikke, at sagen venter
  const venter = (Date.parse(idag) - Date.parse(s.dato)) / 864e5 <= NYLIG;
  const udenOptalt = tal ? statusTekst.replace(/(?<=.) \d+ stemte for, \d+ imod(?: og \d+ undlod at stemme)?\.$/, "").replace(/(?<=[.!?]) Stemme(?:tallet|rne) var (\d+) for og (\d+) imod\.$/, (x, f, i) => (+f === tal.for && +i === tal.imod ? "" : x)) : statusTekst; // tallene står i forvejen ved siden af
  const raekker = [];
  if (s.status === "kommer") raekker.push({ ikon: "kalender", vaerdi: "På dagsordenen", etiket: `${esc(o.hvor)} tager stilling til sagen ${esc(naar)}.` });
  else if (s.status !== "besluttet") raekker.push({ ikon: "kalender", vaerdi: "Behandlet", etiket: `${esc(o.hvor)} havde sagen på mødet ${esc(naar)}. ${udenSvar}${kilde ? ` ${linkUd(s.type === "referat" ? `Se den hos ${kildeHos}` : `Se efter det hos ${kildeHos}`)}` : ""}` });
  else raekker.push({ ikon: "stemme", vaerdi: udfald, etiket: statusTekst ? `${esc(udenOptalt)}${o.status?.link || ""}` : `${o.kildeNavn === "regionens" ? "Regionens" : "Kommunens"} referat har ingen tekst om beslutningen.`, hoejre: tal ? `${tal.for} ${forOrd}, ${tal.imod} imod` : "", hoejreEt: tal?.undlod ? `${tal.undlod} undlod` : "" });
  const frist = s.frist && s.frist >= idag ? s.frist : "";
  const nu = s.status === "besluttet" ? naesteEfterMoedet(s.naeste, { byraad: erByraad(s.udvalg), udfald }) : s.naeste;
  const naeste = senere ? (senere.status === "besluttet" ? { ikon: "stemme", vaerdi: slut, etiket: `${senereNaar.replace(/^./, (c) => c.toUpperCase())}. ${seDen("Læs beslutningen")}` }
      : { vaerdi: `Næste: ${hos}`, etiket: senere.status === "kommer" ? `Sagen er på dagsordenen ${senereNaar}. ${seDen("Se den")}` : `Sagen var på mødet ${senereNaar}. Vi har ikke fået referatet endnu. ${seDen("Se den")}` })
    : udfald === "Udvalget sagde ja" && s.videre ? { vaerdi: `${venter ? "Næste:" : "Skulle videre til"} ${s.videre}`, etiket: esc(s.naeste || "") }
    : frist ? { ikon: "hoering", vaerdi: `Høringsfrist ${o.ugedag(frist)} ${o.datoTekst(frist)}`, etiket: offentlig ? "Alle kan sende et høringssvar til kommunen inden fristen." : "Læs i sagen, hvem høringen er for." }
    : nu ? { vaerdi: "Næste skridt", etiket: esc(nu) } : null;
  if (naeste) raekker.push({ ikon: "kalender", ...naeste, ...(senere ? {} : { hoejre: endelig, hoejreEt: endelig ? "Endelig beslutning" : "" }) });

  // ---------- Nøgletal ----------
  // Kun tal, sagen selv giver. Hvert kort kan trykkes på og folder mere ud (Asger 14/12-2026).
  const kort = [];
  const bjaelke = (f, i) => `<span class="g-bjaelke" aria-hidden="true"><i style="flex:${f}"></i><b style="flex:${i}"></b></span>`;
  // hvad: forklaringen bag udråbstegnet i boksens hjørne (Asger 30/12-2026: "for hver informations boks lave et udråbstegn som en etikette")
  if (tal) kort.push({ hvad: `${tal.for} af de ${total(tal)} politikere, der var med i afstemningen, stemte ${forOrd}.${tal.undlod ? " De, der undlod at stemme, er talt med i det samlede tal." : ""}`, etiket: "Politikere for", efter: nej ? "at afvise" : "", tal: `${tal.for} af ${total(tal)}`, graf: bjaelke(tal.for, tal.imod), sr: `${tal.for} for, ${tal.imod} imod${tal.undlod ? `, ${tal.undlod} undlod` : ""}`,
    mere: `<p>${total(tal)} ${total(tal) === 1 ? "politiker" : "politikere"} stemte: ${tal.for} ${forOrd} og ${tal.imod} imod${tal.undlod ? `, ${tal.undlod} undlod` : ""}.</p>${stemmeListe(hoved)}${partier.length ? tilPartier : ""}` });
  const unikke = [...new Map(partier.map((p) => [p.b, p])).values()];
  // Kun når referatet nævner partierne på begge sider: "22 for, 7 imod (SF, Enhedslisten …)" er ikke "0 af 3 partier for"
  const beggeSider = ["for", "imod"].every((k) => !hoved?.tal[k] || partier.some((p) => p.stemme === k));
  if (unikke.length > 1 && beggeSider && hoved) {
    const f = unikke.filter((p) => p.stemme === "for").length;
    kort.push({ hvad: `${f} af de ${unikke.length} partier stemte ${forOrd}. Hvert parti tæller som ét, uanset hvor mange politikere det har.`, etiket: "Partier for", efter: nej ? "at afvise" : "", tal: `${f} af ${unikke.length}`, graf: `<span class="g-prikker" aria-hidden="true">${unikke.map((p) => `<i class="${p.stemme}"></i>`).join("")}</span>`,
      mere: `<p>${f} af ${unikke.length} partier stemte ${forOrd}. Hver prik er et parti: fyldt stemte for, åben imod${unikke.some((p) => p.stemme === "undlod") ? ", grå undlod" : ""}.</p>${stemmeListe(hoved)}${tilPartier}` });
  }
  if (delt) kort.push({ hvad: `Politikerne stemte ${punktvis.length} gange, fordi sagen har flere punkter. Derfor er der ikke ét samlet stemmetal.`, etiket: "Afstemninger", tal: String(punktvis.length), ikon: "stemme",
    mere: punktvis.map((a) => `<p>${esc(a.om)}${/\d+\s+(?:stemmer?|for|i?mod)\b/i.test(a.om) ? "" : ` ${a.tal.for} stemte for, ${a.tal.imod} imod.`}</p>${stemmeListe(a)}`).join("<hr>") });
  kort.push({ hvad: s.status === "kommer" ? "Den dag, politikerne tager sagen op på et møde." : "Den dag, politikerne havde sagen på et møde.", etiket: "Mødedato", tal: kortDato(s.dato), ikon: "kalender",
    mere: `<p>${esc(o.hvor)} ${s.status === "kommer" ? "holder møde" : "holdt møde"} ${esc(naar)}. Sagen ${s.status === "kommer" ? "er" : "var"} punkt ${esc(String(s.nr))} på dagsordenen.</p>${linkUd("Se sagen hos " + (o.kildeNavn === "regionens" ? "regionen" : "kommunen"))}` });
  if (s.frist) kort.push({ hvad: offentlig ? `Den sidste dag, du kan sende din mening om sagen til ${kildeHos}.` : "Den sidste dag, der kan sendes svar i høringen.", etiket: "Høringsfrist", tal: kortDato(s.frist), ikon: "hoering",
    mere: `<p>${offentlig ? "Alle kan sende et høringssvar til kommunen" : "Sagen nævner en høring. Læs i sagen, hvem den er for. Fristen er"} ${offentlig ? "senest " : ""}${esc(o.ugedag(s.frist))} ${esc(o.datoTekst(s.frist))}.</p>${citat(saetn(tekstAlt).filter((x) => /høringsfrist/i.test(x)).slice(0, 1).join(" "))}` });
  else if (uger) kort.push({ hvad: `Så længe er der til at sende svar til ${kildeHos}, når høringen er åben.`, etiket: offentlig ? "Alle kan sige deres mening i" : "Høring", tal: uger === 1 ? "1 uge" : `${uger} uger`, ikon: "hoering",
    mere: `<p>${offentlig ? "I en offentlig høring kan alle sende deres mening til kommunen. Politikerne får svarene, før de beslutter endeligt." : "Sagen sendes i høring. Læs i sagen, hvem høringen er for."}</p>${citat(saetn(tekstAlt).filter((x) => /høring i/i.test(x)).slice(0, 1).join(" "))}` });
  if (endelig) kort.push({ hvad: `Det tidspunkt, hvor ${kildeHos} regner med, at sagen bliver helt afgjort. Det kan blive ændret.`, etiket: "Endelig beslutning", tal: endelig, ikon: "timeglas",
    mere: `<p>Kommunen regner med at træffe den endelige beslutning ${esc(endelig)}.</p>${citat(saetn(videre).find((x) => /kvartal/i.test(x)) || "")}` });
  const beloeb = oekonomi.match(/(\d[\d.,]*)\s*mio\.\s*kr/i);
  const ingenUdgift = /(ikke|ingen) (?:i sig selv )?(?:har )?(?:direkte )?økonomiske konsekvenser/i.test(oekonomi);
  if (beloeb || ingenUdgift) kort.push({ hvad: beloeb ? `Et beløb, ${kildeHos} nævner i sagens afsnit om økonomi. Det er ikke altid den samlede pris.` : "Selve beslutningen koster ikke noget nu. Det, den fører til, kan godt koste penge senere.", etiket: "Økonomi", tal: beloeb ? `${beloeb[1]} mio. kr.` : "Ingen udgift nu", ikon: "penge",
    mere: citat((beloeb ? saetn(oekonomi).find((x) => x.includes(beloeb[0])) : saetn(oekonomi)[0]) || "") + (beloeb ? "" : "<p>Beslutningen koster ikke noget i sig selv. Projektet kan godt koste penge senere.</p>") || `<p>${linkUd("Se økonomien i sagen")}</p>` });
  // Hvert ændringsforslag: hvem, hvad de foreslog med deres egne ord, og hvordan det gik
  const undernr = (a) => (/U\s*ÆF/i.test(a.om) ? a.nr.replace(/\D/g, "") || "?" : ""); // "UÆF til ÆF3" er en tilføjelse til forslag 3, ikke forslag 3
  const ordlyd = (a) => {
    const u = undernr(a); if (!a.nr || !fra(a) || u === "?") return "";
    const hvem = partierI(fra(a)), x = udt.filter((u) => u.nr === a.nr && hvem.every((b) => u.partier.includes(b)) && u.moeder.some((m) => m.forum === s.udvalg)).at(-1);
    // En tilføjelse står kun i beslutningen: "… fremsatte følgende underændringsforslag (UÆF) som tilføjelse til ÆF3: ”dog således …”"
    const raa = u ? (s.beslutning || "").match(new RegExp(`UÆF[^\\n]*ÆF ?${u}\\b[^\\n]*:\\s*["”“]([^"”“]+)`))?.[1] : x?.tekst;
    const t = (raa || "").split(/erstattes med:?/i).at(-1).replace(/["”“]/g, "").replace(/\s+/g, " ").trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (!/^(?:At|Dog) /.test(t) || /:$/.test(t)) return ""; // ikke selve forslaget, eller klippet midt i et citat
    return t.length > 240 ? `${t.slice(0, 240).replace(/[\s,.;:]*\S*$/, "")} …` : t;
  };
  const aendringMere = (a) => {
    const hvem = fra(a), under = undernr(a), t = ordlyd(a), egne = hvem ? partierI(hvem) : [], stemteSelv = (k) => egne.every((b) => a.lister[k].some((x) => x.b === b));
    const indled = !hvem ? "" : iUdvalg(a) ? "foreslog at sende sagen i udvalg." : under ? `foreslog en tilføjelse${t ? ":" : "."}` : t ? "foreslog:" : "foreslog at ændre indstillingen.";
    return `${indled ? `<p>${esc(hvem)} ${indled}</p>` : ""}${t ? `<blockquote>${esc(t)}</blockquote>` : ""}<p><strong>${udfaldA(a)}</strong>${a.partier || !total(a.tal) ? "" : ` med ${a.tal.for} for og ${a.tal.imod} imod`}.${udenfor(a) ? " Der blev kun stemt om, hvorvidt forslaget lå uden for sagen. For betyder her, at det gjorde." : ""}</p>${stemmeListe(a)}`
      + (!udenfor(a) && egne.length && stemteSelv("imod") && !egne.some((b) => a.lister.for.some((x) => x.b === b)) ? `<p class="m-note">${o.kildeNavn === "regionens" ? "Regionens" : "Kommunens"} referat skriver, at ${egne.length > 1 ? "partierne" : "partiet"} stemte imod ${egne.length > 1 ? "deres" : "sit"} eget forslag.</p>` : "");
  };
  if (aendring.length === 1) {
    const a = aendring[0];
    kort.push({ etiket: navnA(a), tal: udfaldA(a), ikon: "aendring", hvad: iUdvalg(a) ? "Et forslag om at lade et udvalg se på sagen, før den bliver afgjort." : "Et forslag om at lave noget om i sagen, før den blev afgjort. Boksen viser, hvordan det gik med forslaget.", mere: aendringMere(a) });
  } else if (aendring.length > 1) {
    const ned = aendring.filter((a) => a.vandt === "imod" && !udenfor(a)).length, ja = aendring.filter((a) => a.vandt === "for" && !udenfor(a)).length, afvist = aendring.filter((a) => udfaldA(a) === "Afvist").length;
    kort.push({ etiket: "Forslag om ændringer", tal: aendringTal(ja, ned, aendring.length, afvist), ikon: "aendring",
      hvad: `Partierne kan foreslå at lave noget om i sagen, før den bliver afgjort. Her blev der stemt om ${aendring.length} forslag. ${afvist ? "Et forslag bliver afvist, når flertallet mener, at det ligger uden for sagen." : ja + ned === aendring.length ? `${ja || "Ingen"} blev vedtaget, og ${ned || "ingen"} blev stemt ned.` : ""}`.trim(), mere: aendring.map(aendringMere).join("<hr>") });
  }
  const bilag = (s.bilag || []).filter((b) => /^https?:\/\//i.test(b.url || ""));
  if (bilag.length) kort.push({ hvad: `Antallet af filer, ${kildeHos} har lagt ved sagen, fx kort, breve og beregninger.`, etiket: "Dokumenter i sagen", tal: String(bilag.length), ikon: "bilag",
    mere: `<ul class="m-bilag">${bilag.map((b) => `<li><a href="${esc(b.url)}" rel="nofollow">${ikon("bilag")}<span>${esc(b.navn.replace(/^Bilag\s*\d+[a-z]?\s*[-–:.]\s*/i, ""))}</span>${ikon("ud")}</a></li>`).join("")}</ul>` });
  if (udt.length) {
    const hvem = [...new Set(udt.flatMap((u) => u.partier))].map((b) => PARTIER[b] || b);
    kort.push({ hvad: "Antallet af partier, der har fået en bemærkning eller et forslag skrevet ind i referatet.", etiket: "Partier med ord i referatet", tal: String(hvem.length), ikon: "citat",
      mere: `<p>${esc(liste(hvem))} har ${udt.length === 1 ? "en bemærkning" : "bemærkninger og forslag"} i referatet.</p><a href="#partier">Læs dem under Partier</a>` });
  }

  // ---------- Partiernes ståsteder ----------
  const typeTekst = (u) => [u.type === "Ændringsforslag" && u.nr ? `Ændringsforslag ${u.nr}` : u.type, u.udfald].filter(Boolean).join(", ");
  const partiRaekke = (p) => {
    const egne = udt.filter((u) => u.partier.includes(p.b));
    const ae = aendring.map((a) => { const k = ["for", "imod", "undlod"].find((x) => a.lister[x].some((d) => d.b === p.b)); return k ? `<li>${esc(iUdvalg(a) ? "Forslaget om at sende sagen i udvalg" : fra(a) ? `Ændringen fra ${fra(a)}` : a.nr ? `Ændringsforslag ${a.nr}` : "Forslaget om ændring")} (${udfaldA(a).toLowerCase()}): stemte ${k === "undlod" ? "hverken for eller imod" : udenfor(a) ? `${k} at afvise forslaget` : k}</li>` : ""; }).join("");
    const ord = egne.length ? egne.map((u) => {
      const andre = u.partier.filter((x) => x !== p.b).map((b) => PARTIER[b] || b);
      return `<figure class="p-citat"><blockquote>${u.tekst.split(/\n{2,}/).map((t) => `<p>${esc(t)}</p>`).join("")}</blockquote><figcaption>${esc(typeTekst(u))}${andre.length ? ` sammen med ${esc(liste(andre))}` : ""}</figcaption></figure>`;
    }).join("") : `<p class="p-tom">${ikon("citat")}Partiet har ingen bemærkning i referatet. Sagsvagt skriver ikke argumenter, som partiet ikke selv har givet.</p>`;
    const href = link(p.b);
    const smaa = [p.medlemmer?.length ? `${p.medlemmer.length} ${p.medlemmer.length === 1 ? "medlem" : "medlemmer"}` : "", egne.length ? (egne.length === 1 ? "1 bemærkning" : `${egne.length} bemærkninger`) : ""].filter(Boolean).join(" · ");
    return `<li><details class="ss-parti"><summary><span class="p-bogstav" aria-hidden="true">${esc(p.b)}</span><span class="p-navn">${esc(p.navn)}${smaa ? `<small>${smaa}</small>` : ""}</span>${p.stemme ? `<span class="p-stemme ${p.stemme === "delt" ? "undlod" : p.stemme}">${p.stemme === "undlod" || p.stemme === "delt" ? "" : ikon(p.stemme === "for" ? "ja" : "nej")}${STEMME[p.stemme]}</span>` : "<span></span>"}${ikon("pil", "p-pil")}</summary>
<div class="p-ind">${ord}${p.medlemmer?.length ? `<p class="p-folk">${esc(liste(p.medlemmer))}</p>` : ""}${ae ? `<ul class="p-aendring">${ae}</ul>` : ""}${href ? `<a class="p-side" href="${href}">Partiets side om sagen og dets medlemmer${ikon("hoejre")}</a>` : ""}</div></details></li>`;
  };
  const gruppe = (l, titel) => (l.length ? `<h3 class="ss-gruppe">${titel} <span>${l.length}</span></h3><ul class="ss-partier">${l.map(partiRaekke).join("")}</ul>` : "");
  const tomParti = s.status === "kommer" ? "Sagen er ikke behandlet endnu. Partiernes stemmer står her, når referatet er ude."
    : s.status !== "besluttet" ? (s.type === "referat" ? "Vi kunne ikke læse i referatet, hvordan partierne stemte." : "Vi har ikke fået referatet endnu. Partiernes stemmer står her, når vi har det.")
    : tal ? `Referatet viser ikke, hvordan de enkelte partier stemte, kun at ${tal.for} stemte ${forOrd} og ${tal.imod} imod.`
    : "Referatet viser ikke, hvordan partierne stemte. Mange sager vedtages uden afstemning.";
  // Kommunens referat kan nævne de forkerte partier ved en afstemning (avis/stemmetjek.mjs)
  const tvivl = hoved?.tvivl ? "Kommunens referat nævner partier, der ikke passer med stemmetallet. Derfor viser vi ikke, hvordan de enkelte partier stemte."
    : (s.afstemninger || []).some((a) => a.tvivl) ? "Ved en af de andre afstemninger nævner kommunens referat partier, der ikke passer med stemmetallet. Den er ikke med her." : "";
  const partiHtml = (tvivl && (partier.length || kunOrd.length) ? `<p class="p-tom ss-kort ss-tomkort">${ikon("citat")}${esc(tvivl)}</p>` : "") + (partier.length || kunOrd.length
    ? gruppe(partier.filter((p) => p.stemme === "for"), punktStemmer.size ? "Stemte for alle punkter" : `Stemte ${forOrd}`) + gruppe(partier.filter((p) => p.stemme === "imod"), punktStemmer.size ? "Stemte imod alle punkter" : "Stemte imod")
      + gruppe(partier.filter((p) => p.stemme === "undlod"), "Undlod at stemme") + gruppe(partier.filter((p) => p.stemme === "delt"), "Stemte forskelligt fra punkt til punkt") + gruppe(kunOrd, partier.length ? "Har ord i referatet" : "Partiernes ord i referatet")
    : `<p class="p-tom ss-kort ss-tomkort">${ikon("citat")}${esc(tvivl || tomParti)}</p>`);

  // ---------- Referatet ----------
  // AI-resuméet (avis/resume.json), ellers den forenklede forklaring (avis/forenklet.json), ellers kommunens egen tekst.
  const f = o.forenklet;
  const ai = !!(s.resume?.length || f);
  const afsnitAI = s.resume?.length ? s.resume : f ? [f.kort, ...f.afsnit.map((a) => `${a.titel}: ${a.tekst}`)] : [];
  const foerste = ai ? afsnitAI[0] : s.dek || s.punkter?.[0] || "";
  const resten = ai ? afsnitAI.slice(1).map((t) => `<p>${esc(t)}</p>`).join("")
    : s.punkter?.length > (s.dek ? 0 : 1) ? `<ul>${s.punkter.slice(s.dek ? 0 : 1).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
  const referat = foerste ? `<div class="ss-hoved"><h2 id="ai-h">Kort fortalt</h2>${s.resumeLavet ? `<time datetime="${esc(s.resumeLavet)}">Skrevet ${esc(kortDato(s.resumeLavet))}</time>` : ""}</div>
<div class="ss-ai${o.natkort ? "" : " uden-kort"}"${o.natkort ? ` style="--ss-nk:url(${esc(o.natkort)})"` : ""}>
${ai ? `<button class="ai-maerke" type="button" aria-expanded="false" aria-controls="ai-forkl" aria-describedby="ai-forkl" aria-label="Skrevet med AI. Sådan er teksten lavet">${ikon("ai")}</button><div class="ai-forkl" id="ai-forkl" hidden><p><strong>Skrevet med AI.</strong> En AI har læst ${o.kildeNavn || "kommunens"} ${s.type === "referat" ? "referat" : "dagsorden"} og skrevet det kort og i hverdagssprog. Den kan tage fejl, så tjek altid ${kilde ? `<a href="${esc(kilde)}" rel="nofollow">sagen på ${esc(vaert)}${ikon("ud")}</a>` : "sagen hos kommunen"}.</p></div>` : ""}<p>${esc(foerste)}</p>
${resten ? `<details><summary>${ai ? "Læs mere" : s.dek ? "Se forslaget" : "Se hele forslaget"}${ikon("pil")}</summary>${resten}</details>` : ""}
${ai ? "" : `<p class="ss-ai-kilde">Fra ${o.kildeNavn || "kommunens"} egen tekst.</p>`}
</div>` : "";

  // ---------- Informationen ----------
  const info = [
    [/^Region /.test(s.kommune || "") ? "Region" : "Kommune", esc(o.sted)],
    ["Udvalg", esc(o.hvor)],
    ["Mødedato", esc(`${o.ugedag(s.dato).replace(/^./, (c) => c.toUpperCase())} ${o.datoTekst(s.dato)}`)],
    ["Punkt", esc(String(s.nr))],
    ["Status", esc(slut ? `${slut} ${kortDato(senere.dato)}` : udfald === "Udvalget sagde ja" && s.videre && venter ? `Venter på ${s.videre}` : udfald)],
    kilde ? ["Kilde", `<a href="${esc(kilde)}" rel="nofollow">${s.type === "referat" ? "Referatet" : "Dagsordenen"} på ${esc(vaert)}${ikon("ud")}</a>`] : null,
  ].filter(Boolean);

  // Nøgletallene står to og to; et ulige sidste kort fylder hele rækken. Panelet med "mere" står under rækken.
  const gitter = kort.map((k, i) => {
    const sidst = i === kort.length - 1, bred = sidst && i % 2 === 0;
    // Appen læser etiketten i .ss-e ("Politikere for"), så tilføjelsen står ved siden af den
    const knap = `<div class="ss-boks${bred ? " bred" : ""}"><button class="ss-kort ss-tal" type="button" aria-expanded="false" aria-controls="m-${i}">${k.efter ? `<span class="ss-l"><span class="ss-e">${esc(k.etiket)}</span> ${esc(k.efter)}${ikon("pil", "k-pil")}</span>` : `<span class="ss-e">${esc(k.etiket)}${ikon("pil", "k-pil")}</span>`}<strong${k.sr ? ` aria-label="${esc(k.sr)}"` : ""}>${esc(k.tal)}</strong><span class="g">${k.graf || (k.ikon ? ikon(k.ikon) : "")}</span></button><button class="ss-hvad" type="button" aria-expanded="false" aria-controls="h-${i}" aria-label="${esc(`Hvad betyder ${k.etiket}?`)}">${ikon("hvad")}</button></div>`;
    const paneler = i % 2 || sidst ? [...new Set([i % 2 ? i - 1 : i, i])].map((j) => `<div class="ss-kort ss-mere ss-forklar" id="h-${j}" role="region" aria-label="${esc(`Forklaring: ${kort[j].etiket}`)}" hidden><p>${esc(kort[j].hvad)}</p></div><div class="ss-kort ss-mere" id="m-${j}" role="region" aria-label="${esc(kort[j].etiket)}" hidden>${kort[j].mere || ""}</div>`).join("") : "";
    return knap + paneler;
  }).join("");

  const faner = `<nav class="ss-faner" aria-label="Sagen"><a href="#overblik" aria-current="true">Overblik</a><a href="#noegletal">Nøgletal</a><a href="#partier">Partier</a><a href="#hele-sagen">Hele sagen</a></nav>`;
  const krop = `<section id="overblik" class="ss-sek" aria-label="Overblik">
${referat}
<h2>Status og næste skridt</h2>
<ul class="ss-haendelser">${raekker.map((h) => `<li class="ss-kort"><span class="ss-rund">${ikon(h.ikon || "kalender")}</span><span><span class="ss-v">${esc(h.vaerdi)}</span>${h.etiket ? `<span class="ss-e">${h.etiket}</span>` : ""}</span>${h.hoejre ? `<span class="ss-h"><span class="ss-v">${esc(h.hoejre)}</span>${h.hoejreEt ? `<span class="ss-e">${esc(h.hoejreEt)}</span>` : ""}</span>` : ""}</li>`).join("")}</ul>
${o.overblik || ""}
</section>
<section id="noegletal" class="ss-sek" aria-labelledby="tal-h">
<h2 id="tal-h">Nøgletal</h2>
<div class="ss-gitter">${gitter}</div>
<h2>Information</h2>
<dl class="ss-kort ss-info">${info.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${dd}</dd></div>`).join("")}</dl>
</section>
<section id="partier" class="ss-sek" aria-labelledby="parti-h">
<h2 id="parti-h">Politiske ståsteder</h2>
${partiHtml}
${o.partier || ""}
</section>
<details class="hel-sag ss-sek" id="hele-sagen">
<summary>Læs hele sagen <span>${esc(o.helKilde || "Kommunens egen tekst")}</span></summary>
${o.hel || ""}
</details>`;
  const sprite = `<svg class="ss-sprite" aria-hidden="true" width="0" height="0">${[...brugt].map((n) => `<symbol id="ss-${n}" viewBox="0 0 24 24">${IKON[n]}</symbol>`).join("")}</svg>`;
  return { krop: holdNavn(faner + sprite + krop), udfald };
}
