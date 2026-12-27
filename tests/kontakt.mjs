// Hvor det nye design ligger (avis/samlet.json): på prøvesiderne, til det er slået til, og derefter på sagsvagt.dk's forside og
// kommunesider. Aktier og shop kan være slået fra; så findes deres sider ikke, og testene om dem springes over med begrundelse.
import { readFileSync } from "node:fs";
const K = JSON.parse(readFileSync(new URL("../avis/samlet.json", import.meta.url), "utf8"));
export const LIVE = K.live === true, AKTIER = K.aktier !== false, SHOP = K.shop !== false;
export const FORSIDE_FIL = K.live === true && K.appavis === true ? "avis/forside-samlet.html" : LIVE ? "index.html" : "forside-samlet.html", KDIR = LIVE ? "kommune" : "kommune-samlet";
export const UDEN_AKTIER = { skip: !AKTIER && "aktierne er slået fra i avis/samlet.json" }, UDEN_SHOP = { skip: !SHOP && "shoppen er slået fra i avis/samlet.json" };
// Avisens forside er appens (avis/avisen.mjs, tests/e2e/avis.spec.mjs). Forsiden med Kommunal, Regional og Stat ligger så i avis/ og lægges ikke op
export const APPAVIS = LIVE && K.appavis === true;
// Landingssiden er sagsvagt.dk/ (start.html), og det enkelte selskabs skat og pressesiden venter på et ja
export const LANDING = LIVE && K.forside !== true && K.landing === true, SKAT = K.selskabsskat !== false, PRESSE = K.presse !== false;
// Avisen ligger på /index.html, og sagsvagt.dk/ er en anden side (landingssiden)
export const TRIN1 = LIVE && K.forside !== true;
