// Det, partierne selv har sagt om en sag, fra kommunens eget referat (Asger 15/12-2026): protokolbemærkninger,
// protokoltilførsler, stemmeforklaringer, udtalelser og ændringsforslag med partiets navn, fra udvalgene
// ("Oversigt over politisk behandling") og fra Borgerrepræsentationen ("Beslutning").
// Referater og beslutningsprotokoller er offentlige dokumenter (ophavsretsloven § 9), så teksten gengives ordret
// med kilden. Kun fra den enkelte sag; der laves ingen samlet side med alt, hvad én politiker har sagt (§ 26).
import { PARTIER } from "./beriget.mjs";

// Partiet genkendes på navnet, som referaterne staver forskelligt ("SF", "Socialistisk Folkeparti", "Radikale")
const NAVNE = [
  [/^enhedslisten/i, "Ø"], [/^(sf|socialistisk folkeparti)\b/i, "F"], [/^socialdemokrat/i, "A"], [/^(det )?konservative/i, "C"],
  [/^(det )?radikale/i, "B"], [/^venstre/i, "V"], [/^liberal alliance/i, "I"], [/^alternativet/i, "Å"], [/^dansk folkeparti/i, "O"],
  [/^frie grønne/i, "Q"], [/^moderaterne/i, "M"], [/^danmarksdemokrat/i, "Æ"], [/^borgernes parti/i, "H"],
];
const bogstav = (navn) => {
  const t = navn.trim().replace(/^(og|samt)\s+/i, "").replace(/s gruppe$/i, "");
  const p = t.match(/\(([A-ZÆØÅ])\)\s*$/); if (p) return p[1]; // "Line Barfod (Ø)"
  return NAVNE.find(([re]) => re.test(t))?.[1] || "";
};
// "Enhedslisten, SF, Radikale Venstre og Alternativet" → ["Ø", "F", "B", "Å"]; tomt, hvis et led ikke er et parti
export const partierI = (tekst) => {
  tekst = tekst.replace(/^[”"“]\s*/, "").trim();
  const en = tekst.match(/^[^,]*\(([A-ZÆØÅ])\)$/); if (en) return [en[1]]; // "Sundheds- og Omsorgsborgmesteren Jens-Kristian Lütken (V)"
  const led = tekst.split(/,\s*|\s+og\s+|\s+samt\s+/).map((x) => x.trim()).filter(Boolean);
  const l = led.map(bogstav);
  return l.length && l.every(Boolean) ? [...new Set(l)] : [];
};

const TYPER = { protokolbemærkning: "Protokolbemærkning", protokoltilførsel: "Protokoltilførsel", stemmeforklaring: "Stemmeforklaring", udtalelse: "Udtalelse", ændringsforslag: "Ændringsforslag", tilføjelsesforslag: "Ændringsforslag" };
const HOVED = /^(.{2,200}?) (?:har |havde )?(?:(?:gen)?(?:fremsatte|fremsætter|fremsat|fremsagde)|afgav|videreførte|stillede|står bag|gav|tilførte)(?: herefter| desuden| også)? følgende (protokolbemærkning|protokoltilførsel|stemmeforklaring|udtalelse|ændringsforslag|tilføjelsesforslag)\b([^\n]*)$/i;
// "…følgende protokolbemærkning, som Det Konservative Folkeparti og Liberal Alliance tilsluttede sig:"
const TILSLUT = /,? som (.+?) (?:tilsluttede|tilslutter|støttede|bakkede op)/i;
const MOEDE = /^(.+?)s beslutning (?:i mødet )?den (\d{1,2}\. \p{L}+ \d{4})/u;
const UDFALD = /^(?:Det af (.+?) fremsatte (?:ændrings|tilføjelses)forslag|Ændringsforslaget)(?: \((ÆF ?\d+)\))?.*?\b(vedtaget|forkastet|godkendt|anbefalet|ikke anbefalet|faldt)\b(.*)$/i;
const MDR = { januar: "01", februar: "02", marts: "03", april: "04", maj: "05", juni: "06", juli: "07", august: "08", september: "09", oktober: "10", november: "11", december: "12" };
const isoDato = (d) => { const m = d.match(/(\d{1,2})\. (\p{L}+) (\d{4})/u); return m && MDR[m[2].toLowerCase()] ? `${m[3]}-${MDR[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}` : ""; };

// Én sags udtalelser: [{ type, nr, partier, forum, dato, tekst, udfald }]
export function partiUdtalelser(s) {
  const ud = [], sete = new Map();
  for (const a of s.afsnit || []) {
    if (!/^(Beslutning|Oversigt over politisk behandling)$/.test(a.titel)) continue;
    // "fremsatte følgende\n\nændringsforslag (ÆF1) …" står nogle gange på to linjer
    const linjer = a.tekst.replace(/følgende\s*\n+\s*(?=(protokol|stemme|udtal|ændrings|tilføjelses))/gi, "følgende ").split("\n").map((x) => x.trim());
    let forum = a.titel === "Beslutning" ? s.udvalg : "", dato = a.titel === "Beslutning" ? s.dato : "";
    const blok = []; // udtalelserne i det aktuelle møde, så udfaldet af et ændringsforslag kan sættes på
    for (let i = 0; i < linjer.length; i++) {
      const l = linjer[i];
      const m = l.match(MOEDE);
      if (m) { forum = m[1]; dato = isoDato(m[2]) || dato; blok.length = 0; continue; }
      const u = l.match(UDFALD);
      if (u) {
        const nr = (u[2] || "").replace(/\s/g, ""), aendr = blok.filter((x) => x.type === "Ændringsforslag");
        const x = (nr && aendr.find((y) => y.nr === nr)) || (aendr.length === 1 ? aendr[0] : null);
        if (x && !x.udfald) x.udfald = `${u[3][0].toUpperCase()}${u[3].slice(1)}${u[4].replace(/\.\s.*$/, "").replace(/[.:]$/, "").replace(/ efter afstemning/, "").replace(/ med følgende stemme\p{L}+$/u, "")}`;
        continue;
      }
      const h = l.match(HOVED);
      if (!h) continue;
      const partier = partierI(h[1]);
      const tils = h[3].match(TILSLUT); if (tils && partier.length) for (const b of partierI(tils[1])) if (!partier.includes(b)) partier.push(b);
      if (!partier.length) continue;
      // Teksten: et citat i ”…” (kan gå over flere afsnit) eller ellers det næste afsnit
      let j = i + 1; while (j < linjer.length && !linjer[j]) j++;
      let tekst = "";
      if (/^[”"“]/.test(linjer[j] || "")) {
        const dele = [];
        for (; j < linjer.length; j++) {
          const t = linjer[j];
          if (dele.length && (HOVED.test(t) || UDFALD.test(t) || MOEDE.test(t))) break; // citatet blev aldrig lukket
          dele.push(t);
          if (/[”"]\.?$/.test(t) && (dele.length > 1 || /^[”"“].+[”"]\.?$/.test(t))) break;
        }
        tekst = dele.join("\n").replace(/\n{2,}/g, "\n\n").replace(/^[”"“]\s*|\s*[”"]\.?$/g, "").trim();
      } else if (linjer[j] && !HOVED.test(linjer[j]) && !UDFALD.test(linjer[j])) tekst = linjer[j];
      if (!tekst) continue;
      const type = TYPER[h[2].toLowerCase()], nr = (h[3].match(/\((ÆF ?\d+)\)/i)?.[1] || "").replace(/\s/g, "");
      // Samme tekst i udvalget og igen i Borgerrepræsentationen ("videreførte"): én udtalelse med begge møder
      const nøgle = `${type}|${tekst.replace(/\s+/g, " ").slice(0, 300)}`;
      if (sete.has(nøgle)) { const x = sete.get(nøgle); if (!x.moeder.some((y) => y.forum === forum)) x.moeder.push({ forum, dato }); blok.push(x); continue; }
      const x = { type, nr, partier, moeder: [{ forum, dato }], tekst, udfald: "" };
      sete.set(nøgle, x); ud.push(x); blok.push(x);
    }
  }
  return ud;
}

export const partiNavn = (b) => PARTIER[b] || b;
