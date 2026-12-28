// Et tegnet kort til hver sag om et sted (Asger 28/12-2026: "Denne skal have et nyt design. En artikel må aldrig have det samme billede
// som et andet." og om de tre idéer: "skråt"). Byen ses skråt fra luften i samme farveblyant og gouache som tegningerne.
// Afløser de mørke stedkort (avis/stedkort.mjs) i København. De lukkede kommuner beholder deres, til de åbner.
//
// Hvilke sager: karakteren er mindst MINDST (avis/tegninger.mjs), og stedet står i overskriften, så kortet altid handler om sagen. Er stedet
// kun nævnt inde i sagen, kan den skrives ind i "ekstra" i avis/sagskort.json. Krisecentre og herberger får aldrig et kort.
// Kortet skal pege på det rigtige sted: "Ørestad Syd" er ikke Ørestad, og "Lille Langebro" er ikke Langebro. Kvarterer, vi kun kender som en
// station (Ørestad, Nordhavn, Nørre Campus), får intet kort, for nålen ville stå ved stationen.
// Uden figur er to kort over det samme sted næsten ens, så kun en lang gade kan få flere af dem.
// Udsnit, retning og figur vælges ud fra sagens id (avis/sagskort/udsnit.mjs) og gemmes i avis/sagskort.json, så et nyt kort aldrig ligner et,
// stedet har i forvejen. Findes der ikke et nyt udsnit, får sagen intet kort.
// Figuren viser emnet, ikke hvor noget sker, og sættes kun på, når overskriften siger det samme som figuren.
// Kortdata: OpenStreetMap (ODbL) fra Overpass. MAKS_SAGSKORT (standard 4) nye kort pr. kørsel; SAGSKORT=0 slår nye fra.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SKJULT = /krisecent|herberg|beskyttet bolig|hemmelig adresse/i;
const FIGURER = [
  ["cykelroedt", /højresving.*(?:cykl|rødt)|(?:cykl|rødt).*højresving|højre for rødt/i],
  ["bus", /\b(?:\p{L}+)?bus(?:s(?:er|en)|løsning(?:en)?|linjer?|bane)?\b|\bBRT\b/iu],
  ["boligskole", /bolig.*\bskole|\bskole.*bolig/i],
  ["lys", /belysning|gadelamp|gadelys|lyskunst/i],
  ["gravko", /skybrud|kloak|gravearbejd|vejarbejd|anlægsarbejd/i],
  ["byggeri", /renover|nybyg|byggeri|byggeregler/i],
];
/** Figuren til en overskrift, eller "ingen" */
export const figurTil = (titel = "") => FIGURER.find(([, re]) => re.test(titel))?.[0] || "ingen";

const FORAN = "Lille|Store|Gammel|Gamle|Gl\\.|Ny|Nye|Nordre|Søndre|Indre|Ydre", EFTER = "Syd|Nord|Øst|Vest|City|Station";
const naevner = (titel, sted) => new RegExp(`(?<!\\p{L}|(?:${FORAN}) )${sted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L}{3}| (?:${EFTER})(?!\\p{L}))`, "iu").test(titel); // også "Badstuestrædes"
/** Er stedet et kvarter, vi kun kender som sin station? */
export const kunStation = (k = {}) => /^(platform|halt|station|stop)/.test(k.type || "");
/** Må sagen få et kort? */
export const maaHaveKort = (s, sted, ekstra = {}) => !SKJULT.test(`${s.titel} ${s.kommunensTitel || ""}`) && (naevner(s.titel, sted) || !!ekstra[s.id]);

const filnavn = (id) => id.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-");
const BREDDER = [[960, 78], [1600, 82]];

/**
 * @param kandidater [{ s, noegle: "101|Frederikssundsvej" }], de vigtigste først
 * @returns {Map} sagens id → { fil, stor, sted }
 */
export async function bygSagskort(ROD, kandidater, { maks = +(process.env.MAKS_SAGSKORT ?? 4) } = {}) {
  const sti = join(ROD, "avis", "sagskort.json"), alt = existsSync(sti) ? JSON.parse(readFileSync(sti, "utf8")) : { ekstra: {}, sager: {} };
  const fil = (id, w) => `assets/sagskort/${filnavn(id)}-${w}.jpg`, findes = (id) => BREDDER.every(([w]) => existsSync(join(ROD, fil(id, w))));
  let nye = 0, fejl = 0, intet = 0;
  const KOORD = JSON.parse(readFileSync(join(ROD, "avis", "steder-koordinater.json"), "utf8"));
  const mangler = process.env.SAGSKORT === "0" ? [] : kandidater.filter(({ s, noegle }) => KOORD[noegle] && !kunStation(KOORD[noegle]) && !(alt.sager[s.id] && findes(s.id)) && !alt.sager[s.id]?.intet && maaHaveKort(s, noegle.split("|")[1], alt.ekstra));
  if (mangler.length && maks > 0) {
    const [{ tegn }, { udsnit }, { hent, midte }, { gem }] = await Promise.all(["kort", "udsnit", "hent", "maler"].map((n) => import(`./sagskort/${n}.mjs`)));
    const data = process.env.SAGSKORT_DATA || join(tmpdir(), "sagskort");
    mkdirSync(data, { recursive: true }); mkdirSync(join(ROD, "assets", "sagskort"), { recursive: true });
    for (const { s, noegle } of mangler.slice(0, maks)) {
      try {
        const { k, E } = await hent(noegle, KOORD[noegle], data), figur = figurTil(s.titel);
        const brugt = Object.entries(alt.sager).filter(([id, x]) => id !== s.id && x.noegle === noegle && x.udsnit).map(([, x]) => x.udsnit);
        const igen = figur === "ingen" && brugt.some((b) => !b.figur) && midte(k).b < 1500;
        const o = igen ? null : alt.sager[s.id]?.udsnit || udsnit(k, { id: s.id, figur }, "b", brugt);
        if (!o) { alt.sager[s.id] = { noegle, intet: true }; intet++; continue; }
        const billede = tegn(k, E, { sag: o });
        for (const [w, kv] of BREDDER) writeFileSync(join(ROD, fil(s.id, w)), gem(billede, w, kv));
        alt.sager[s.id] = { noegle, udsnit: o }; nye++;
      } catch (e) { fejl++; console.warn(`Sagskort: ${noegle} fejlede: ${e.message}`); if (fejl > 1) break; } // serveren er nede: prøv igen ved næste kørsel
    }
    writeFileSync(sti, JSON.stringify(alt, null, 1) + "\n");
  }
  const ud = new Map();
  for (const { s, noegle } of kandidater) if (alt.sager[s.id]?.udsnit && findes(s.id) && maaHaveKort(s, noegle.split("|")[1], alt.ekstra)) ud.set(s.id, { fil: fil(s.id, 960), stor: fil(s.id, 1600), sted: noegle.split("|")[1] });
  console.log(`Sagskort: ${ud.size} sager har et tegnet kort (${nye} nye, ${fejl} fejl, ${Math.max(0, mangler.length - nye - intet)} venter).`);
  return ud;
}
