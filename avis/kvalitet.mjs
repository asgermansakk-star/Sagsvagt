// Kvalitetstjek af hver kommunes data: er der kommet møder, kan PDF'erne læses, har referaterne en beslutning,
// og er titlerne til at læse? Skriver avis/kvalitet.json og en tabel til GitHub Actions' oversigt.
// Det er ikke en test, der fejler kørslen; det er en liste over, hvor parseren skal forbedres.
//
// Alarmer (december 2026): ting, der betyder, at en kommune er i stykker lige nu (Esbjerg og Skive havde i månedsvis
// næsten ingen sager, og Aarhus' og Københavns beslutninger manglede, uden at nogen fik besked). De står øverst i
// oversigten og som advarsler (::warning::) i kørslen. Kun de seneste 30 dage tæller, så en rettet fejl forsvinder igen.
//
// Kør: node avis/kvalitet.mjs
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { harBeslutning } from "./moedekilder.mjs";

const ROD = join(import.meta.dirname, "..");
const laengde = (s) => (s.afsnit || []).reduce((n, a) => n + a.tekst.length, 0);

// Grænserne for alarmerne
export const GRAENSER = {
  dage: 30,            // så langt tilbage alarmerne ser
  tyndeMoeder: 0.4,    // andel af møderne, der gav 0 eller 1 punkt
  minMoeder: 5,        // ... når der er mindst så mange møder
  udenBeslutning: 0.25, // andel af referaterne uden mødets beslutning
  minReferater: 10,    // ... når der er mindst så mange referater
  stortPunkt: 30000,   // tegn; et punkt så langt med flere sagsnumre er flere punkter klistret sammen
  referatDage: 21,     // intet nyt referat i så mange dage, selvom der har været møder
  hentetDage: 2,       // data ikke opdateret i så mange dage
};

// Vurderer én kommunes data (g = data/<kommune>.json). kk: København, som ikke har dokumenter (møder) i sine data.
export function vurder(kommune, g, idag, { kk = false } = {}) {
  const dageSiden = (iso) => Math.round((Date.parse(idag) - Date.parse(iso)) / 864e5);
  const fra = new Date(Date.parse(idag) - GRAENSER.dage * 864e5).toISOString().slice(0, 10);
  const S = Object.values(g.sager || {}), D = Object.values(g.dokumenter || {});
  const rigtige = S.filter((s) => laengde(s) > 250);
  const ref = rigtige.filter((s) => s.type === "referat");
  // Kun mødets egen beslutning tæller; "Behandling i …" er et andet udvalgs eller en tidligere behandling
  const udenBeslutning = ref.filter((s) => !harBeslutning(s));
  const nulMoeder = D.filter((d) => d.punkter === 0);
  const versaler = S.filter((s) => s.titel.length > 12 && s.titel === s.titel.toUpperCase());
  const nyeste = S.reduce((m, s) => (s.dato <= idag && s.dato > m ? s.dato : m), "");
  const nyesteReferat = S.reduce((m, s) => (s.type === "referat" && s.dato <= idag && s.dato > m ? s.dato : m), "");
  const r = {
    kommune, moeder: D.length, udvalg: new Set(D.map((d) => d.udvalg)).size, punkter: S.length, sager: rigtige.length,
    referater: ref.length, udenBeslutning: udenBeslutning.length, nulMoeder: nulMoeder.length, versaltitler: versaler.length,
    nyesteMoede: nyeste, nyesteReferat, opdateret: g.opdateret?.slice(0, 10),
  };
  const fejl = [];
  if (!kk && !D.length) fejl.push("Ingen møder fundet i sitemappet");
  if (D.length && nulMoeder.length / D.length > 0.25) fejl.push(`${nulMoeder.length} af ${D.length} møder gav ingen punkter (PDF'en kunne ikke læses)`);
  if (ref.length >= 10 && udenBeslutning.length / ref.length > 0.15) fejl.push(`${udenBeslutning.length} af ${ref.length} referater mangler beslutningen`);
  if (versaler.length > 5) fejl.push(`${versaler.length} titler med versaler`);
  if (nyeste && dageSiden(nyeste) > 45) fejl.push(`Seneste møde er ${dageSiden(nyeste)} dage gammelt`);

  const alarmer = [];
  // Møderne de seneste 30 dage, der gav 0 eller 1 punkt (PDF'en kan ikke læses, eller punkterne er klistret sammen)
  const nyeMoeder = D.filter((d) => d.dato && d.dato >= fra && d.dato <= idag);
  const tynde = nyeMoeder.filter((d) => d.punkter <= 1);
  if (nyeMoeder.length >= GRAENSER.minMoeder && tynde.length / nyeMoeder.length >= GRAENSER.tyndeMoeder)
    alarmer.push(`${tynde.length} af ${nyeMoeder.length} møder de seneste ${GRAENSER.dage} dage gav 0 eller 1 punkt`);
  // Referater de seneste 30 dage uden mødets beslutning
  const nyeRef = ref.filter((s) => s.dato >= fra);
  const nyeUden = nyeRef.filter((s) => !harBeslutning(s));
  if (nyeRef.length >= GRAENSER.minReferater && nyeUden.length / nyeRef.length > GRAENSER.udenBeslutning)
    alarmer.push(`${nyeUden.length} af ${nyeRef.length} referater de seneste ${GRAENSER.dage} dage mangler beslutningen (fx ${nyeUden[0].id})`);
  // Sammenklistrede punkter: meget lange punkter med flere sagsnumre eller sagstyper i teksten
  const klistret = S.filter((s) => s.dato >= fra && laengde(s) > GRAENSER.stortPunkt
    && ((s.afsnit || []).map((a) => a.tekst).join("\n").match(/\n(?:\d+\.\s*)?(?:Beslutningssag|Orienteringssag|Drøftelsessag) - |Sagsnr\.:|Sags ID:/g) || []).length >= 2);
  if (klistret.length) alarmer.push(`${klistret.length} sager ser ud til at være flere punkter klistret sammen (fx ${klistret[0].id})`);
  // Intet nyt referat i lang tid, selvom der har været møder (dagsordener) siden
  if (nyesteReferat && dageSiden(nyesteReferat) > GRAENSER.referatDage && nyeste > nyesteReferat)
    alarmer.push(`Nyeste referat er ${dageSiden(nyesteReferat)} dage gammelt, men der har været møder til og med ${nyeste}`);
  if (r.opdateret && dageSiden(r.opdateret) > GRAENSER.hentetDage) alarmer.push(`Ikke hentet siden ${r.opdateret}`);
  r.fejl = fejl;
  r.alarmer = alarmer;
  r.eksempler = udenBeslutning.slice(0, 3).map((s) => s.kilde);
  return r;
}

// Køres som script (ikke når vurder importeres i en test)
if (process.argv[1]?.endsWith("kvalitet.mjs")) {
  const idag = new Date().toISOString().slice(0, 10);
  const fa = JSON.parse(await readFile(join(import.meta.dirname, "firstagenda.json"), "utf8"));
  const rapport = {};
  // København (kk.dk) står ikke i firstagenda.json, men skal også tjekkes
  for (const k of [{ slug: "kk", kommune: "København", kk: true }, ...fa.filter((k) => k.aktiv)]) {
    const g = await readFile(join(ROD, "data", `${k.slug}.json`), "utf8").then(JSON.parse).catch(() => null);
    if (!g) { rapport[k.slug] = { kommune: k.kommune, fejl: ["Ingen data endnu"], alarmer: [] }; continue; }
    rapport[k.slug] = vurder(k.kommune, g, idag, { kk: !!k.kk });
  }
  await writeFile(join(import.meta.dirname, "kvalitet.json"), JSON.stringify({ lavet: idag, kommuner: rapport }, null, 1) + "\n");

  const medAlarm = Object.values(rapport).filter((r) => r.alarmer?.length).sort((a, b) => a.kommune.localeCompare(b.kommune, "da"));
  // Advarsler, som GitHub viser i kørslens oversigt (skal stå først på linjen)
  for (const r of medAlarm) for (const a of r.alarmer) console.log(`::warning title=Kvalitet ${r.kommune}::${a}`);
  const alarmTekst = medAlarm.length
    ? `### Alarmer (${medAlarm.length} kommuner)\n\n${medAlarm.map((r) => `- **${r.kommune}**: ${r.alarmer.join("; ")}`).join("\n")}\n\n`
    : "### Alarmer\n\nIngen.\n\n";
  const linjer = ["| Kommune | Møder | Udvalg | Sager | Referater uden beslutning | Tomme møder | Seneste møde | Problemer |", "|---|---|---|---|---|---|---|---|"];
  for (const r of Object.values(rapport).sort((a, b) => (b.alarmer?.length || 0) - (a.alarmer?.length || 0) || (b.fejl?.length || 0) - (a.fejl?.length || 0) || a.kommune.localeCompare(b.kommune, "da"))) {
    linjer.push(`| ${r.kommune} | ${r.moeder ?? 0} | ${r.udvalg ?? 0} | ${r.sager ?? 0} | ${r.udenBeslutning ?? "-"} | ${r.nulMoeder ?? "-"} | ${r.nyesteMoede || "-"} | ${[...(r.alarmer || []), ...r.fejl].join("; ") || "OK"} |`);
  }
  const tekst = `## Kvalitet pr. kommune (${idag})\n\n${alarmTekst}${linjer.join("\n")}\n`;
  console.log(tekst);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, tekst);
}
