// Mødets egen beslutning, når den står inde i sagens tekst (23/12-2026). Nogle kommuners referater har intet afsnit, der hedder
// "Beslutning", eller PDF-læseren har lagt den ind i afsnittet før. Så stod sagen som "Behandlet", og siden skrev, at kommunens
// referat ikke var ude, selv om svaret stod længere nede: lukningen af Børnehuset Mariehønen i Frederikshavn, takststigningen
// samme sted med 21 for og 8 imod og budgettet i Gentofte. Her deles beslutningen ud i sit eget afsnit, før berig() (byg.mjs) læser sagen.
//
// Der er fire former, og hver kræver, at det er dette mødes beslutning og ikke et andet udvalgs:
//   A  afsnittet "Behandling i Økonomiudvalget 10. december 2025", når udvalg og dato er mødets egne (Sønderborg, Gentofte)
//   B  linjen "Aktuel beslutning på Byråd 2026-2029 24-06-2026" (Kerteminde, Nordfyn); "aktuel" er altid dette møde
//   C  "Beslutninger:" eller "BESLUTNING" alene på en linje, kun når den står én gang i sagen (Frederikshavn, Gentofte, Aarhus)
//   D  "BESLUTNINGER OMSORGS- OG SUNDHEDSUDVALGET 2026-2029 DEN 06-10-" med mødets dag (Helsingør)
// Er der tvivl (flere punkter klistret sammen, et andet udvalg, tegn læst forkert), røres sagen ikke: ingen beslutning er bedre end
// en forkert. Kan køres igen uden at ændre noget.
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const to = (n) => String(n).padStart(2, "0");
const BEHANDLING = /^Behandling i (.+?),? (\d{1,2})\. ([a-zæøå]+) (\d{4})$/i;
const AKTUEL = /^[ \t]*Aktuel beslutning på [^\n]{3,160}$/gim;
const ALENE = /^[ \t]*Beslutning(?:er)?[ \t]*:?[ \t]*$/gim;
const VERSAL = /^[ \t]*BESLUTNING(?:ER)?[ \t]+[^\n]{3,120}?\bDEN (\d{2})-(\d{2})-(?:\d{4})?[ \t]*$/gm;

// Udvalgets navn uden valgperiode, småord og tegn: "2022 - 2025: Økonomiudvalget" og "Økonomiudvalget" er det samme
const kerne = (u) => String(u || "").toLowerCase().replace(/(?<=\p{L})-(?=(?!og\b)\p{L})/gu, "").replace(/\b\d{4}\s*[-–]\s*\d{2,4}\b/g, " ").replace(/^møde i /, "").replace(/\b(?:ældre|senior)råd(?:et)?\b/g, "seniorråd")
  .replace(/[^a-zæøåé]+/g, " ").replace(/\b(?:og|for|i|af|kommune|udvalget|udvalg)\b/g, " ").replace(/\s+/g, " ").trim();
export const sammeUdvalg = (a, b) => { const x = kerne(a), y = kerne(b); return x.length > 3 && y.length > 3 && (x === y || x.includes(y) || y.includes(x)); };
const dage = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

// Det, der ikke hører til beslutningen: ordstyrer og talere foran (Gentofte), punktnummeret (Aarhus), en dato alene på linjen
// (Kerteminde) og det, der kommer efter: supplerende sagsfremstilling, selve forslaget og næste punkts overskrift
// ("Indstillingen kom til afstemning: …" er en del af beslutningen, så overskrifterne skal stå alene på linjen)
const EFTER = /^[ \t]*(?:Supplerende sagsfremstilling\b|(?:Sagsfremstilling|Indstilling|Bilag)[ \t]*:?[ \t]*$|(?:BESLUTNINGS|BUDGET)?FORSLAG FRA\b|\d{1,2}\. [A-ZÆØÅ][^\n]{12,}[^.\n]$)/m;
export function rens(t) {
  let r = String(t || "").replace(/^[\s:]*(?:Punktnummer:[ \t]*\d+[ \t]*\n)?(?:[ \t]*\d{2}-\d{2}-\d{4}[ \t]*\n)?/i, "");
  const v = r.match(/^Vedtagelse:[ \t]*/m);
  if (v && /^\s*(?:Forelæggelse af|Indlæg af|Vedtagelse):/.test(r)) r = r.slice(v.index + v[0].length);
  const e = r.match(EFTER);
  if (e) r = r.slice(0, e.index);
  r = r.replace(/^[ \t]*Overslags år \d[ \t]*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  r = r.split(/\n{2,}/).filter((x, i, l) => l.indexOf(x) === i).join("\n\n"); // samme afsnit to gange (Kerteminde)
  // "Udg?r." og "Aktuel beslutning p?": tegn, PDF-læseren ikke kunne læse
  return /\p{L}{3}/u.test(r) && !/\p{L}\?\p{L}/u.test(r) ? r : "";
}

// Deler afsnit nr. i i teksten før linjen og beslutningen efter den
const delt = (afsnit, i, m) => {
  const a = afsnit[i], tekst = rens(a.tekst.slice(m.index + m[0].length)), foer = a.tekst.slice(0, m.index).trim();
  return tekst ? [...afsnit.slice(0, i), ...(foer ? [{ ...a, tekst: foer }] : []), ...afsnit.slice(i + 1), { titel: "Beslutning", tekst }] : afsnit;
};
const fund = (afsnit, re) => afsnit.flatMap((a, i) => [...a.tekst.matchAll(re)].map((m) => [i, m]));

// Hvis beslutning er det? (23/12-2026) Et referat kan have flere beslutninger om samme sag, og kun én er mødets egen. Fredensborg,
// Svendborg, Vejen og Region Syddanmark skriver det første udvalgs svar under dets navn med versaler, og siden viste det som byrådets:
// "Et enigt udvalg stemmer imod administrationens indstilling", hvor byrådet havde godkendt sagen. Næstved skriver udvalgene efter
// hinanden med dato, og Syddjurs og Norddjurs lader beslutningen fra et tidligere møde stå ("Udsat.") over den nye.
// Her bliver de andres beslutninger til afsnittet "Behandling i <udvalg>", og kun mødets egen hedder "Beslutning".
const VERSALER = "[A-ZÆØÅ][A-ZÆØÅ ,.&\\/–-]*?";
const VERSALHOVED = new RegExp(`^[ \\t]*:?[ \\t]*(?:BESLUTNING(?:ER)?[ \\t]+)?(?:I[ \\t]+)?((?!BESLUTNINGSFORSLAG)(?:${VERSALER})?(?:UDVALG(?:ET)?|BYRÅD(?:ET)?|KOMMUNALBESTYRELSEN?|RÅD(?:ET)?)(?:[ \\t]+FOR[ \\t]+${VERSALER})?)(?:[ \\t]*\\(?\\d{4}[ \\t]*-[ \\t]*\\d{2,4}\\)?)?(?:(?:[ \\t]*\\n[ \\t]*[A-ZÆØÅ][A-ZÆØÅ ,.&/–-]{2,60}?)?[ \\t]+DEN\\b[ \\t\\d./-]*)?[ \\t]*$`, "gm"); // et langt navn fylder to linjer
const NAVN = "(?:(?:(?:[A-ZÆØÅ][\\p{L}-]*|og|for|i|af),? )*[\\p{L}-]*(?:udvalget|byrådet|Byrådet|kommunalbestyrelsen|Kommunalbestyrelsen|rådet)|Udvalget for [\\p{L}, -]{3,90}?)";
const DATOHOVED = new RegExp(`^[ \\t]*(?=\\p{Lu})(${NAVN}),? (\\d{2})[.-](\\d{2})[.-](\\d{4})\\.?[ \\t]*$`, "gmu"); // "Fritidsudvalget, 08.10.2026"
const FRAHOVED = /^[ \t]*Beslutning fra ([^\n]{4,90}?),? (?:den )?(\d{1,2})\. ([a-zæøå]+) (\d{4})[^\n]*(?:\n[ \t]*punkt \d+[ \t]*:?[ \t]*)?$/gim; // Halsnæs: "Beslutning fra Udvalget for Plan og Byg, den 23. november 2026, punkt 85:"
const pænt = (n) => n.toLowerCase().replace(/(?<![\p{L}])(?!(?:og|for|i|af|det)(?!\p{L}))\p{L}/gu, (c) => c.toUpperCase());
// En overskrift uden noget efter ("Historisk", "Tidligere beslutninger") er tilbage, når de andres beslutninger er taget ud
const KUN_LABEL = /(?:^|\n)[ \t]*(?:FRA FAGUDVALG|Historisk|Historik|Beslutningshistorik|Sagens forløb|Sagsforløb|Behandlingsforløb|Tidligere (?:beslutning|behandling)(?:er)?)[ \t]*:?[ \t]*$/i;
function blokke(t, moede) {
  const plan = t.search(/^[ \t]*Kommende behandlingsforløb/im); // datoerne under den er de næste møder og ikke beslutninger
  const h = [
    ...[...t.matchAll(VERSALHOVED)].filter((m) => !/\bFRA\b/.test(m[1])).map((m) => ({ fra: m.index, til: m.index + m[0].length, udvalg: pænt(m[1].trim()), dato: (m[0].match(/DEN (\d{2})-(\d{2})-(\d{4})[ \t]*$/) || []).slice(1).reverse().join("-") })),
    ...[...t.matchAll(DATOHOVED)].filter((m) => (plan < 0 || m.index < plan) && (!moede || `${m[4]}-${m[3]}-${m[2]}` <= moede)).map((m) => ({ fra: m.index, til: m.index + m[0].length, udvalg: m[1], dato: `${m[4]}-${m[3]}-${m[2]}` })),
    ...[...t.matchAll(FRAHOVED)].map((m) => ({ fra: m.index, til: m.index + m[0].length, udvalg: m[1], dato: `${m[4]}-${to(MDR.indexOf(m[3].toLowerCase()) + 1)}-${to(m[2])}` })),
  ].sort((a, b) => a.fra - b.fra);
  if (!h.length) return [{ udvalg: "", dato: "", tekst: t.trim() }];
  const foer = t.slice(0, h[0].fra).trim().replace(KUN_LABEL, "").trim();
  return [...(foer ? [{ udvalg: "", dato: "", tekst: foer }] : []), ...h.map((x, i) => ({ ...x, tekst: t.slice(x.til, h[i + 1]?.fra ?? t.length).trim() }))].filter((b) => b.tekst);
}
const erBeslutning = (a) => /^beslutning(?:er)?$/i.test(a.titel || "");
const datoOrd = (d) => { const [aar, m, dag] = d.split("-"); return `${+dag}. ${MDR[+m - 1]} ${aar}`; };
export function egenBeslutning(afsnit, s) {
  // Mødets eget navn og dato midt i teksten er sidehovedet i PDF'en (Furesø: "Byrådet 25-11-2026"), så dér fortsætter beslutningen
  const samlet = (l) => l.reduce((ud, b) => {
    const f = ud.at(-1), min = (x) => x.udvalg && x.dato && dage(x.dato, s.dato) <= 1 && sammeUdvalg(x.udvalg, s.udvalg);
    if (f && min(b) && (!f.udvalg || min(f))) f.tekst = `${f.tekst}\n${b.tekst}`; else ud.push({ ...b });
    return ud;
  }, []);
  const alle = afsnit.flatMap((a, i) => (erBeslutning(a) ? samlet(blokke(a.tekst || "", s.dato)).map((b) => ({ ...b, i })) : []));
  if (!alle.length) return afsnit;
  // "Beslutning" fra "Beslutningstema" (Allerød) er ikke en beslutning
  const egen = (b) => (b.udvalg ? sammeUdvalg(b.udvalg, s.udvalg) && (!b.dato || dage(b.dato, s.dato) <= 1) : !/^tema\b/i.test(b.tekst));
  // Kendes navnet ikke, er det mødets dato, der tæller, når kun én beslutning har den
  const samme = alle.filter((b) => b.dato && b.dato === s.dato), mulige = alle.some(egen) || samme.length !== 1 ? alle.filter(egen) : samme;
  // En PDF kan have de næste punkter med i samme sag, så her er den første beslutning sagens. Syddjurs og Norddjurs har en side pr. sag
  // med de tidligere mødes beslutninger øverst, så dér er det den sidste.
  const egenSide = /\/\/(?:aabendagsorden\.|[^/]*meetingsplus\.)/.test(s.kilde || ""), valgt = egenSide ? mulige.at(-1) : mulige[0];
  // Det almindelige: én beslutning uden et navn over
  if (valgt && alle.every((b) => b === valgt || (egen(b) && b.i > valgt.i)) && valgt.tekst === (afsnit[valgt.i].tekst || "").trim()) return afsnit;
  return afsnit.flatMap((a, i) => {
    const b = alle.filter((x) => x.i === i);
    if (!erBeslutning(a) || !b.length) return [a];
    return b.map((x) => (x === valgt ? { ...a, titel: "Beslutning", tekst: x.tekst }
      : x.udvalg && !egen(x) ? { titel: `Behandling i ${x.udvalg}${x.dato ? ` ${datoOrd(x.dato)}` : ""}`, tekst: x.tekst }
        : { ...a, titel: !valgt || egenSide || i < valgt.i || !egen(x) ? "Tidligere beslutning" : a.titel, tekst: x.tekst }));
  });
}

export function medBeslutning(s) {
  const afsnit = s.afsnit || [];
  if (afsnit.some(erBeslutning)) return egenBeslutning(afsnit, s);
  if (s.type !== "referat" || !afsnit.length) return afsnit;
  // A: datoen må være en dag ved siden af. Gentoftes byråd mødtes 28/9-2026, men referatet skriver 29. september
  const A = afsnit.map((a, i) => [i, a.titel.match(BEHANDLING)]).filter(([, m]) => m && sammeUdvalg(m[1], s.udvalg) && dage(`${m[4]}-${to(MDR.indexOf(m[3].toLowerCase()) + 1)}-${to(m[2])}`, s.dato) <= 1);
  if (A.length === 1) {
    const [i] = A[0], tekst = rens(afsnit[i].tekst);
    return tekst ? [...afsnit.slice(0, i), ...afsnit.slice(i + 1), { titel: "Beslutning", tekst }] : afsnit;
  }
  if (A.length) return afsnit;
  const B = fund(afsnit, AKTUEL);
  if (B.length) return B.length === 1 ? delt(afsnit, ...B[0]) : afsnit;
  const D = fund(afsnit, VERSAL).filter(([, m]) => `${m[2]}-${m[1]}` === s.dato.slice(5));
  if (D.length) return D.length === 1 ? delt(afsnit, ...D[0]) : afsnit;
  const C = fund(afsnit, ALENE);
  return C.length === 1 ? delt(afsnit, ...C[0]) : afsnit;
}
