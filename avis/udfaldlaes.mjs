// Stemmerne om selve sagen, læst af kommunens sætning, som i appen (Logik/Udfald.swift og Forside.hovedstemmer i Redaktion.swift).
// Sætninger om ændringsforslag og enkelte at-punkter siger ikke, hvordan sagen endte, og er ikke med.
const BEGYND = [["indstillingen blev ", "indstilling"], ["medlemsforslaget blev ", "forslag"], ["sagen blev ", "sag"], ["punktet blev ", "sag"], ["forslaget blev ", "forslag"], ["orienteringen blev ", "orientering"], ["indstillingerne blev ", "indstilling"], ["borgerforslaget blev ", "forslag"],
  ...["den således ændrede ", "den ændrede ", "den samlede "].flatMap((t) => [[`${t}indstilling blev `, "indstilling"], [`${t}sag blev `, "sag"]]),
  ...["det således ændrede ", "det ændrede ", "det samlede "].flatMap((t) => [[`${t}medlemsforslag blev `, "forslag"], [`${t}borgerforslag blev `, "forslag"], [`${t}forslag blev `, "forslag"]])];
const FYLD = new Set(["herefter", "derefter", "hermed", "dermed", "derfor", "så", "således", "også", "enstemmigt", "samlet", "ikke"]);
/** Første sætning. Et punktum efter et tal ("den 17. september") slutter den ikke */
const foerste = (t) => { const m = String(t || "").replace(/\s+/g, " ").trim().match(/^(.*?[^\d\s])\.(?:\s|$)/s); return (m ? m[1] : String(t || "").trim()).replace(/[.\s]+$/, "").toLowerCase(); };

/** { om, ja } eller null. ja er null, når sætningen hverken er et ja eller et nej */
export function laes(udfald, titel = "") {
  const s = foerste(udfald), b = BEGYND.find(([o]) => s.startsWith(o)); if (!b) return null;
  const om = b[1], rest = s.slice(b[0].length), t = titel.toLowerCase();
  if (/ansøgninger|puljemidler|meddelelser/.test(t)) return null;
  if (om === "forslag" && !/medlemsforslag|borgerforslag|medlemsinitiativ|initiativret/.test(t) && !/medlemsforslag|borgerforslag/.test(s)) return null;
  const ord = rest.split(" ").map((o) => o.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "")); let ikke = false;
  while (ord.length && FYLD.has(ord[0])) { if (ord[0] === "ikke") ikke = true; ord.shift(); }
  const svar = (ja) => ({ om, ja, saetning: s });
  if (/^(?:godkendt|vedtaget|tiltrådt|anbefalet)$/.test(ord[0])) return ikke ? svar(false) : /forkast|bortfald|ikke godkendt|ikke vedtaget|undtag/.test(rest) ? null : svar(true);
  if (ikke) return null;
  return /^(?:forkastet|nedstemt|afvist)$/.test(ord[0]) ? svar(false) : /^(?:udsat|udskudt|trukket|taget|sendt)$/.test(ord[0]) ? svar(null) : null;
}
/** "Forkastet med 32 stemmer mod 23" og "forkastet med 3 stemmer mod 8" skrives begge om et nej; så er det altid de fleste, der var imod */
export function stemmerneOm(l) {
  if (!l || l.ja === null || !/mod | imod/.test(l.saetning)) return null;
  let m = l.saetning.match(/(\d+)(?: stemmer?)? for(?:,| og) (\d+)(?: stemmer?)? i?mod/), a, b;
  if (m) [a, b] = [+m[1], +m[2]];
  else if ((m = l.saetning.match(/med (\d+)(?: stemmer?)? i?mod (\d+)/))) { const [x, y] = [+m[1], +m[2]]; [a, b] = l.ja ? [x, y] : [Math.min(x, y), Math.max(x, y)]; } else return null;
  return a + b > 0 && (l.ja ? a >= b : b >= a) ? [a, b] : null;
}
/** [for, imod, hvad "for" er for] eller null. s: en sag fra assets/sager.json. Tallet i filen kan være om et ændringsforslag, så de to skal sige det samme */
export function hovedstemmer(s) {
  if (s.st !== "besluttet") return null;
  const l = laes(s.ud, `${s.kt || ""} ${s.t}`), x = stemmerneOm(l); if (!x || (s.tal && (s.tal.for !== x[0] || s.tal.imod !== x[1]))) return null;
  return [...x, l.om === "forslag" ? "for" : l.ja && x[0] > x[1] ? "bag beslutningen" : "for indstillingen"];
}
