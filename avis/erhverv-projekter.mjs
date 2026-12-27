// Projekterne på Erhvervs side og på landingssiden (25/12-2026): appens eget eksempel, så siden viser det samme som appen. Overskrifterne er
// skrevet med AI ud fra kommunens referater og læst igennem; tallene er kommunens. Skriver assets/erhverv/projekter.json.
// Kør, når appens eksempel er lavet om: node avis/erhverv-projekter.mjs /sti/til/Erhverv/eksempel.json
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plads, UDSNIT } from "./gadekort.mjs";
import { tal } from "./kommunekassen.mjs";

const STADIER = ["ide", "forslag", "hoering", "endelig", "vedtaget", "igang"], NAVNE = ["Idé", "Forslag", "Høring", "Til vedtagelse", "Vedtaget", "I gang"];
const OPGAVER = { "metro og bro": "Metro og bro", "ny plan": "Ny plan", "vej og cykel": "Vej og cykel", "skybrud og klima": "Skybrud og klima" };
const d = JSON.parse(readFileSync(process.argv[2], "utf8"));
const projekter = d.signaler.filter((s) => s.f?.overskrift && s.f.er_projekt !== false).map((s) => {
  const nr = STADIER.indexOf(s.sd) + 1, p = s.geo && plads(UDSNIT.erhverv, ...s.geo), o = s.f.opgave || "";
  return { t: s.f.overskrift, o: OPGAVER[o] || (o && o[0].toUpperCase() + o.slice(1)), b: s.f.bygherre || "", kr: s.f.beloeb_kr >= 1e6 ? `${tal(s.f.beloeb_kr / 1e6)} kr.` : "", m: s.f.areal_m2 ? `${s.f.areal_m2.toLocaleString("da-DK")} m²` : "",
    nr, s: NAVNE[nr - 1] || "Behandlet", se: s.f.se_efter || "", til: s.f.muligheder || [], v: s.f.beloeb_kr || 0, rv: s.f.relevans || 0, dato: s.dato, url: s.url, ...(p && p.every((x) => x > 0 && x < 100) ? { p } : {}) };
});
writeFileSync(join(import.meta.dirname, "..", "assets/erhverv/projekter.json"), JSON.stringify({ by: "København", hentet: d.meta.genereret.slice(0, 10), projekter }));
console.log(projekter.length, "projekter,", projekter.filter((x) => x.p).length, "på kortet");
