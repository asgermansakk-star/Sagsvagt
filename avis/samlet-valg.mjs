// Kontakterne til det nye design (avis/samlet.json, 22/12-2026), læst ét sted. live lægger siderne, hvor de skal være på
// sagsvagt.dk, forside gør sagsvagt.dk/ til den nye forside (lanceringens trin 2), og aktier og shop kan slås fra, så resten kan gå
// live, før juristen og betalingen er på plads. Miljøet vinder over filen: SAMLET_LIVE=1 SAMLET_FORSIDE=1 SAGSBILLEDER=0 AKTIER=0 SHOP=0 (tests).
import { existsSync, readFileSync } from "node:fs";

let K = {};
try { K = JSON.parse(readFileSync(new URL("./samlet.json", import.meta.url), "utf8")); } catch { /* uden filen: prøvesiderne */ }
const til = (navn, std) => (process.env[navn] !== undefined ? process.env[navn] === "1" : std);
export const LIVE = til("SAMLET_LIVE", K.live === true), FORSIDE_LIVE = LIVE && til("SAMLET_FORSIDE", K.forside === true);
// Billedet øverst på sagssiderne: 44.000 sider og lige så mange filer i assets/sager/ skifter med det, og robotten lægger forsiderne op
// til sidst. Derfor har det sin egen kontakt, så det nye design kan gå live på omkring en time og sagerne følge efter bagefter.
export const SAGSBILLEDER = til("SAGSBILLEDER", K.sagsbilleder !== false);
// Landingssiden på sagsvagt.dk/ (start.html). Det enkelte selskabs skat og pressesiden venter på et ja
export const LANDING = LIVE && !FORSIDE_LIVE && til("LANDING", K.landing === true), VIS_SKAT = til("SELSKABSSKAT", K.selskabsskat !== false), VIS_PRESSE = til("PRESSE", K.presse !== false);
export const APPAVIS = LIVE && til("APPAVIS", K.appavis === true); // avisens forside er appens (avis/avisen.mjs)
export const VIS_AKTIER = til("AKTIER", K.aktier !== false), VIS_SHOP = til("SHOP", K.shop !== false);
// Aktievurderinger og selskabernes skat ligger i avis/venter/ (kun lokalt), til juristen har set dem. Repoet har en tom udgave
export const venter = (navn, til) => (til && existsSync(new URL(`./venter/${navn}`, import.meta.url)) ? `avis/venter/${navn}` : `avis/${navn}`);
