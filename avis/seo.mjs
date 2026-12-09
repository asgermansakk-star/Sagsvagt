// Titel, beskrivelse, datoer og noindex til sagssiderne (teknisk gennemgang 9/12-2026, fund 1, 9 og 10).
// Halvdelen af sagssiderne havde samme <title> som en anden side ("Gensidig orientering – Sagsvagt" ×169), fordi titlen
// kun var sagens overskrift. Nu står kommune, mødedato og (når der er plads, eller det skal til) udvalget efter overskriften,
// så hver side har sin egen titel.

export const TITEL_MAKS = 65; // Google viser omkring 60-65 tegn
const BRAND = " – Sagsvagt";
const MDR_KORT = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const dag = (iso) => new Date(`${iso}T12:00:00Z`);
export const kortDatoAar = (iso) => `${dag(iso).getUTCDate()}. ${MDR_KORT[dag(iso).getUTCMonth()]} ${dag(iso).getUTCFullYear()}`;
const langDato = (iso) => `${dag(iso).getUTCDate()}. ${MDR[dag(iso).getUTCMonth()]} ${dag(iso).getUTCFullYear()}`;

// Klipper ved et helt ord og sætter … på. Teksten må højst være max tegn inklusive …
export function klip(t, max) {
  if (t.length <= max) return t;
  const del = t.slice(0, max - 1);
  // Lander snittet midt i et ord, fjernes resten af ordet
  const kort = (/\s/.test(t[max - 1]) ? del : del.replace(/\s+\S*$/, "")).replace(/[\s,.;:–-]+$/, "");
  return `${kort || t.slice(0, max - 1)}…`;
}

// Hvor sagen er fra: "Teknik- og Miljøudvalget, Aarhus". Står kommunens navn allerede i udvalget ("Aarhus Byråd"), gentages det ikke.
const hvor = (s) => {
  const k = s.kommune || "København";
  return s.udvalg.toLowerCase().includes(k.toLowerCase()) ? s.udvalg : `${s.udvalg}, ${k}`;
};

// Sidens titel: overskriften først, så kommune og mødedato og, når der er plads, udvalget ("Gensidig orientering · Teknisk
// Udvalg, Aarhus 3. dec. 2026"). Rækkefølgen af forsøg, til titlen er højst TITEL_MAKS tegn: med udvalg og " – Sagsvagt",
// med udvalg, med kun kommunen og " – Sagsvagt", med kun kommunen. Er den stadig for lang, klippes overskriften ved et helt
// ord, men højst ned til ca. minOverskrift tegn. niveau 1: udvalget står der altid (to sager fra samme kommune og dag med
// samme overskrift); niveau 2: også punktnummeret (samme overskrift på samme møde). Se sagTitler.
export function sagTitel(s, { niveau = 0, minOverskrift = 40 } = {}) {
  const dato = kortDatoAar(s.dato);
  const medUdvalg = ` · ${hvor(s)} ${dato}${niveau > 1 ? `, pkt. ${s.nr}` : ""}`;
  const haler = niveau ? [medUdvalg] : [medUdvalg, ` · ${s.kommune || "København"} ${dato}`];
  for (const h of haler) for (const b of [BRAND, ""]) if ((s.titel + h + b).length <= TITEL_MAKS) return s.titel + h + b;
  const h = haler.at(-1);
  return klip(s.titel, Math.max(TITEL_MAKS - h.length, minOverskrift)) + h;
}

// Titler og beskrivelser til alle sager på én gang, så ingen to sagssider deler titel eller beskrivelse: sager, der ville
// få samme titel, får udvalget og derefter punktnummeret med; sager, der ville få samme beskrivelse, får overskriften med.
// Returnerer Map sag → { titel, beskrivelse }.
export function sagTitler(sager, kommunensNavn) {
  const niveau = new Map(sager.map((s) => [s, 0]));
  const tael = (f) => { const n = new Map(); for (const s of sager) { const t = f(s); n.set(t, (n.get(t) || 0) + 1); } return n; };
  for (let runde = 0; runde < 2; runde++) {
    const titel = (s) => sagTitel(s, { niveau: niveau.get(s) }), n = tael(titel);
    for (const s of sager) if (n.get(titel(s)) > 1) niveau.set(s, Math.min(niveau.get(s) + 1, 2));
  }
  const beskrivelse = (s, medTitel) => sagBeskrivelse(s, kommunensNavn ? kommunensNavn(s) : undefined, { medTitel });
  const nb = tael((s) => beskrivelse(s, false));
  return new Map(sager.map((s) => [s, { titel: sagTitel(s, { niveau: niveau.get(s) }), beskrivelse: beskrivelse(s, nb.get(beskrivelse(s, false)) > 1) }]));
}

export const BESKRIVELSE_MAKS = 200;
// Beskrivelsen: status, udvalg, kommune og dato, og så sagens resumé (eller underrubrik). Før stod kun underrubrikken,
// og den var ofte bare "Godkendt." eller "Anbefales.".
// medTitel: overskriften står efter datoen, når beskrivelsen ellers er den samme som en andens (se sagTitler).
export function sagBeskrivelse(s, kommunensNavn = `${s.kommune || "København"}s Kommune`, { medTitel = false } = {}) {
  const status = s.status === "besluttet" ? "Besluttet" : s.status === "kommer" ? "På dagsordenen" : "Behandlet";
  const foran = `${status} i ${s.udvalg}, ${kommunensNavn}, ${langDato(s.dato)}`;
  let tekst = (s.resume?.[0] || s.dek || "").replace(/\s+/g, " ").trim();
  // En meget kort underrubrik ("Godkendt.") får beslutningens udfald med. Siger udfaldet det samme og mere
  // ("Indstillingen blev godkendt med 7 stemmer mod 2."), står udfaldet i stedet.
  const udfald = (s.udfald || s.kortBesl || "").replace(/\s+/g, " ").trim();
  if (tekst.length < 60 && udfald.length > tekst.length) {
    tekst = udfald.toLowerCase().includes(tekst.toLowerCase().replace(/\.$/, "")) ? udfald : `${tekst} ${udfald}`;
  }
  const titel = medTitel ? ` – ${s.titel.replace(/[.:]$/, "")}` : "";
  if (!tekst) return klip(`${foran}${titel}. Læs sagen og kommunens egen tekst.`, BESKRIVELSE_MAKS);
  return klip(`${foran}${titel}: ${tekst}`, BESKRIVELSE_MAKS);
}

// Datoerne til de strukturerede data. datePublished må aldrig ligge i fremtiden: for et kommende møde er det dagen, sagen blev
// hentet (eller i dag), ikke mødedatoen. dateModified er den seneste hentning, dog aldrig før datePublished eller efter i dag.
export function sagDatoer(s, idag) {
  const hentet = /^\d{4}-\d{2}-\d{2}/.test(s.hentet || "") ? s.hentet.slice(0, 10) : null;
  const min = (...l) => l.filter(Boolean).sort()[0], maks = (...l) => l.filter(Boolean).sort().at(-1);
  const publiceret = min(s.dato, hentet, idag);
  const aendret = min(maks(publiceret, hentet), idag);
  return { datePublished: publiceret, dateModified: aendret };
}

// Tynde sider, der ikke skal i Google (fund 10): rutinesager (s.rutine), rene orienterings- og underskriftspunkter,
// og Skanderborgs politikerhåndbog, som kommer med i hentningen, men ikke er sager. Siderne bygges stadig og kan læses.
const PROCEDURE = /^(gensidig orientering|orienteringspunkter|orienteringssager|digital underskriftsside|underskriftsside|underskriftsblad)\b/i;
export const skalNoindex = (s) => !!s.rutine || PROCEDURE.test(s.titel || "") || /politikerhåndbog/i.test(s.udvalg || "");
