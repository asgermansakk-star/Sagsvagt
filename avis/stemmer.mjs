// Stemmerne i de andre kommuners og regionernes referater (23/12-2026).
//
// København skriver altid "… med 38 stemmer mod 17" og partierne nedenunder; dem læser afstemninger() i beriget.mjs. De andre skriver
// på mindst ti måder, og før talte siden, hvor mange navne eller tal der stod på listen: "For stemte: 29" blev til 1 for, og budgettet
// i Aalborg stod med "1 for, 1 imod" (29 mod 2). Her læses tallet, når det står der. Ellers tælles kun lister, hvor hver stemme er en
// navngiven politiker. Er et af tallene ukendt, er tal null, og siden viser ingen tal.
import { PARTIER } from "./beriget.mjs";

// Partinavne og forkortelser i referaterne → bogstavet. Q, L, N, S, T og andre bogstaver er lokale lister uden for København og får
// ikke et landspartis navn.
const LANDSPARTI = "ABCFIMOVÆØÅ";
const NAVN = [[/^social-?demokrat(?:iet|erne|isk)?$|^S$/i, "A"], [/^(?:det )?radikale? venstre$|^RV$/i, "B"], [/^(?:de |det )?konservative?(?: folkeparti)?$|^DKF$/i, "C"],
  [/^socialistisk folkeparti$|^SF$/i, "F"], [/^liberal alliance$|^LA$/i, "I"], [/^moderaterne$/i, "M"], [/^dansk folkeparti$|^DF$/i, "O"], [/^venstre$/i, "V"],
  [/^danmarksdemokraterne(?: [-–] inger støjberg)?$|^DD$/i, "Æ"], [/^enhedslisten(?: de rød-?grønne)?$|^EL$/i, "Ø"], [/^alternativet$/i, "Å"]];
const bogstavFor = (t) => (NAVN.find(([re]) => re.test(t)) || [])[1] || "";
const parti = (b) => ({ b, navn: LANDSPARTI.includes(b) ? PARTIER[b] : `Liste ${b}` });
const LOKALLISTE = /liste|parti|demokrat|venstre|alliance|\bnyt?\b|borger|fælles|kommune|gruppe/i;

// Deler ved komma, semikolon og "og", men ikke inde i en parentes
function del(t) {
  const ud = []; let dybde = 0, x = "";
  for (const o of t.split(/(\(|\)|,|;|\s+og\s+|\s+samt\s+)/)) {
    if (o === undefined || o === "") continue;
    if (o === "(") dybde++; else if (o === ")") dybde = Math.max(0, dybde - 1);
    if (!dybde && /^(?:,|;|\s+(?:og|samt)\s+)$/.test(o)) { ud.push(x); x = ""; } else x += o;
  }
  return [...ud, x].map((y) => y.trim().replace(/^(?:(?:liste|gruppe|partiet|partierne|forligspartierne|budgetforligspartierne|byrådsgruppen fra|medlemmerne|medlemmer af|nemlig)\s+)+/i, "").replace(/[.:]+$/, "").trim()).filter(Boolean);
}
// "A" · "V (5)" · "Venstre" · "Karina Vincentz (N)" → { b, navn, antal? } eller { navn, parti? }; null, når det ikke er til at tælle
function hvem(x) {
  let m;
  if (/^undtagen|^alle\b|^øvrige|^resten/i.test(x)) return { navn: x, uklar: true };
  if ((m = x.match(/^([A-ZÆØÅ])$/))) return parti(m[1]);
  if ((m = x.match(/^([A-ZÆØÅ]{1,2})\s*\(\s*(\d{1,2})(?:\s*stemmer?)?\s*\)$/))) return { ...(bogstavFor(m[1]) || m[1].length === 1 ? parti(bogstavFor(m[1]) || m[1]) : { navn: m[1] }), antal: +m[2] };
  if ((m = x.match(/^(.+?)\s*\(\s*(\d{1,2})(?:\s*(?:stemmer?|medlem\p{L}*))?\s*\)$/u))) { const b = bogstavFor(m[1]); return { ...(b ? parti(b) : { navn: m[1] }), antal: +m[2] }; }
  if (bogstavFor(x)) return parti(bogstavFor(x));
  if ((m = x.match(/^(\p{Lu}[\p{L}.'’´-]*(?:\s+[\p{L}.'’´-]+)+)\s*\(\s*([\p{L} ]{1,24}?)\s*\)$/u))) {
    const b = bogstavFor(m[2]) || (/^[A-ZÆØÅ]$/.test(m[2]) ? m[2] : "");
    return { navn: m[1], person: true, parti: b };
  }
  if ((m = x.match(/^(.+?)\s*\(\s*([A-ZÆØÅ])\s*\)$/)) && bogstavFor(m[1])) return parti(m[2]); // "Venstre (V)"
  if (/^\p{Lu}[\p{L}.'’´-]*(?:\s+[\p{L}.'’´-]+)+$/u.test(x) && !LOKALLISTE.test(x)) return { navn: x, person: true, parti: "" };
  if (/^[\p{Lu}][\p{L} .'’&-]{1,40}$/u.test(x)) return { navn: x };
  return { navn: x, uklar: true };
}
const INGEN = /^[\s:.,–-]*(?:ingen|0|nul|-)?[\s.:,–-]*$/i;

// Resten af linjen efter "For stemte": { antal, hvem }. antal er null, når den ikke kan tælles.
export function laesListe(rest) {
  let t = rest.replace(/^\s*(?:at stemme|stemte|stemmer|stemme|medlemmer(?:ne)?)?\s*[:,]?\s*/i, "");
  if (INGEN.test(t)) return { antal: 0, hvem: [] };
  let antal = null, m;
  if ((m = t.match(/^\(\s*(\d{1,2})\s*\)\s*:?/))) { antal = +m[1]; t = t.slice(m[0].length); } // Kalundborg: "For stemte: (24): V, A, O"
  const tag = (re) => { const x = t.match(re); if (x) { antal ??= +x[1]; t = `${t.slice(0, x.index)} ${t.slice(x.index + x[0].length)}`; } };
  tag(/[=,]?\s*(?:med\s+)?\bi\s*[–-]?\s*alt\s*:?\s*(\d{1,2})\b(?:\s*(?:stemmer?|medlemmer))?/i);
  tag(/\bmed\s+(\d{1,2})\s+stemmer?\b/i);
  tag(/^\s*(\d{1,2})\b(?![.)])(?:\s*(?:stemmer?|medlem(?:mer)?|personer?|politikere))?\s*[:,]?\s*(?:nemlig|bestående af|fra|[-–](?=\s))?/i);
  tag(/\s[-–]\s*(\d{1,2})\s*\.?\s*$/);
  t = t.replace(/^\s*:\s*/, "").replace(/[\s.:,–-]+$/, "").trim();
  // "(A, C og I)" i én stor parentes
  if (t.startsWith("(") && t.endsWith(")")) { let d = 0, hel = true; for (let i = 0; i < t.length - 1; i++) { d += t[i] === "(" ? 1 : t[i] === ")" ? -1 : 0; if (!d) hel = false; } if (hel) t = t.slice(1, -1); }
  let dele = INGEN.test(t) ? [] : del(t);
  // "B, E, F, Q, T (5)": tallet efter den sidste gælder hele listen
  if (dele.length > 1 && (m = dele.at(-1).match(/^(.*?)\s*\(\s*(\d{1,2})\s*\)$/)) && !dele.slice(0, -1).some((x) => /\(\s*\d+/.test(x)) && +m[2] >= dele.length) { antal ??= +m[2]; dele = [...dele.slice(0, -1), m[1]]; }
  const h = dele.map(hvem);
  if (antal == null && h.length && !h.some((x) => x.uklar) && h.every((x) => x.person || x.antal != null)) antal = h.reduce((n, x) => n + (x.antal ?? 1), 0);
  // Politikere fra samme parti samles: { b: "V", navn: "Venstre", medlemmer: [...] }
  const ud = [];
  for (const x of h) {
    if (x.uklar) continue;
    if (x.person && x.parti) { const p = ud.find((y) => y.b === x.parti && y.medlemmer); if (p) p.medlemmer.push(x.navn); else ud.push({ ...parti(x.parti), medlemmer: [x.navn] }); } else ud.push(x.b ? { b: x.b, navn: x.navn } : { navn: x.navn });
  }
  return { antal, hvem: ud };
}

const SIDER = (x) => (/undl|hverken/i.test(x) ? "undlod" : /mod/i.test(x) ? "imod" : "for");
const EMNE = "(?:\\s+(?:at stemme|(?:den |det |de )?(?:\\p{L}+ ){0,2}?\\p{L}*(?:forslaget?|indstilling(?:en|erne)?|sagen|punktet|afvisning)(?:\\s+\\d+)?))?";
// Store og små bogstaver skelnes: "For A og B" er en liste, "For at bidrage til" er det ikke
const LINJE = new RegExp(`^(?:[Ff]ølgende\\s+)?([Ff]or|FOR|[Ii] ?mod|IMOD|[Uu]ndlod(?:\\s+at\\s+stemme)?|[Uu]ndlader(?:\\s+at\\s+stemme)?|(?:[Ss]temte\\s+)?[Hh]verken(?:\\s+for)?\\s+eller\\s+i ?mod)\\b${EMNE}\\s*(?:stemte|stemmer|stemme)?\\s*((?:[:\\d(]|=|[Ll]iste|[Gg]ruppe|de |alle|ingen|(?=\\p{Lu})).*|)$`, "u");
const ANTAL_FOERST = new RegExp(`^(\\d{1,2})\\s+(?:\\p{L}+\\s+)?(?:stemte|stemmer|undlod(?:\\s+at\\s+stemme)?)\\s*(for|i ?mod)?\\b${EMNE}(.*)$`, "iu");
const KAN = /^(.{5,400}?)\s+(?:kan|kunne)\s+(ikke\s+)?(?:godkende|tiltræde|anbefale)\b/i;

// En linje med stemmer: { side, antal, hvem } eller null
export function stemmelinje(l) {
  let m;
  l = l.replace(/^(?:(?:ad|at|pkt|punkt)\.?\s*)?(?:\d{1,2}|[a-e])\s*[.):]+\s*(?=(?:for|i ?mod)\b)/i, ""); // "1) For: 4 (A, V, T og C)"
  if ((m = l.match(/^i alt\s*:?\s*(\d{1,3})\s*\.?$/i))) return { side: "ialt", antal: +m[1], hvem: [] }; // Region Østdanmark: "I alt 45."
  if ((m = l.match(LINJE)) && (m[2] || /:\s*$|undlod/i.test(l) || /stemt?e/i.test(l))) return { side: SIDER(m[1]), ...laesListe(m[2]) };
  if ((m = l.match(ANTAL_FOERST)) && (m[2] || /undlod/i.test(l))) { const r = laesListe(m[3]); return { side: m[2] ? SIDER(m[2]) : "undlod", antal: +m[1], hvem: r.hvem }; }
  // "Lasse Olsen, Jane Østergaard og Susanne Juhl Krebs kan godkende indstillingen."
  if ((m = l.match(KAN)) && !/flertal|udvalg|byråd|kommunalbestyrelse|\bråd/i.test(m[1])) {
    const r = laesListe(m[1].replace(/^(?:liste|gruppe)\s+/i, ""));
    if (r.hvem.length && r.antal != null) return { side: m[2] ? "imod" : "for", ...r, kan: true };
  }
  return null;
}
// Tallene i selve afgørelsen: "vedtaget med 19 stemmer for og 2 stemmer imod", "Med stemmerne 22 for og 5 imod blev …",
// "Tiltrådt med 4 stemmer for (A, C) og 3 stemmer i mod (F, I, Ø)", "forkastet med 23 stemmer mod 2" (flertallet først eller sidst)
export function indlejret(l, vandt) {
  const r = {};
  for (const m of l.matchAll(/\b(\d{1,2})\s*(?:stemmer?|medlemmer|personer)?\s*(?:stemte\s+)?(for|i\s?mod)\b(?:\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\))?/gi)) {
    const k = SIDER(m[2]); if (r[k]) continue;
    r[k] = { antal: +m[1], hvem: m[3] ? laesListe(m[3]).hvem : [] };
  }
  if (r.for && r.imod) return r;
  // "tiltrædes med 13 stemmer (A, B, Ø og F) imod 6 stemmer (C og O)", "forkastet med 23 stemmer mod 2"
  const PAR = "(?:\\s*\\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\))?";
  const m = l.match(new RegExp(`\\b(\\d{1,2})\\s+stemmer?${PAR}\\s+(?:i)?mod\\s+(\\d{1,2})\\b(?:\\s+stemmer?)?${PAR}`, "i"));
  if (!m) return null;
  const x = { antal: +m[1], hvem: m[2] ? laesListe(m[2]).hvem : [] }, y = { antal: +m[3], hvem: m[4] ? laesListe(m[4]).hvem : [] };
  const [f, i] = x.antal === y.antal || !vandt || (vandt === "for") === (x.antal > y.antal) ? [x, y] : [y, x];
  return { for: f, imod: i };
}

// { for: 29, imod: 2, undlod: 0 } eller null, når referatet ikke giver begge tal
export function stemmetalAf(v) {
  const f = v.for?.antal, u = v.undlod?.antal;
  let i = v.imod?.antal;
  if (i == null && !v.imod && f != null && u != null && !v.kan && v.ialt == null) i = 0; // "For stemte 4 … Undlod at stemme 1": der var ingen imod
  // Region Østdanmark skriver kun mindretallet og summen: "Imod stemte: C (7), i alt 7. … I alt 45." Resten er flertallet
  const n = v.ialt?.antal;
  if (n != null) { if (f == null && i != null && !v.for) return { for: n - i - (u || 0), imod: i, undlod: u ?? null }; if (i == null && f != null && !v.imod) i = n - f - (u || 0); if (i < 0) return null; }
  if (f == null || i == null || f + i === 0 || f + i + (u || 0) > 180) return null;
  return { for: f, imod: i, undlod: u ?? null };
}
