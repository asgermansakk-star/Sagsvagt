// Robotten, der skriver resuméer i almindeligt sprog (Asger 3/12-2026: "Ja byg det", efter prøven med Haiku i to runder).
// Skriver et resumé til hver sag fra København fra RESUME_FRA (standard 1/11-2026) og fra de andre kommuner fra
// RESUME_FRA_ALLE (standard 17/12-2026; Asger 16/12: "ja, fremover", gamle sider bygges ikke om), som ikke allerede har et
// resumé af samme type (dagsorden/referat). Bliver en dagsorden til et referat, eller kommer beslutningen i et referat, der manglede
// den, skrives resuméet om. Resuméer, der allerede er der, også de fem, der blev skrevet i hånden 2/12, bliver stående.
//
// Hvert resumé tjekkes (tal, der ikke står i sagen, fagord, længde), og modellen får én chance for at rette det
// (avis/resume-ai.mjs). Resultatet gemmes løbende i avis/resume.json, så en afbrudt kørsel ikke spilder noget.
//
// Kør: RELEVANS_NOEGLE=… node avis/resume-lav.mjs
//   RESUME_MAKS=50     højst så mange sager i denne kørsel (standard: alle)
//   RESUME_DOLLAR=2    stop, når kørslen har brugt så mange dollar (standard 2)
//   RESUME_OMSKRIV=100 skriv også så mange resuméer om, der er skrevet efter de gamle regler (dem, de nye tjek finder fejl i, først)
//   TOER=1             vis kun, hvilke sager der ville blive skrevet       TOER=2  brug et opdigtet svar i stedet for AI
import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { klient, opsaetningsfejl } from "./claude.mjs";
import { RUTINE, REGLER, skrivMedTjek, falskKlient, tjek, problemer, sagsTekst } from "./resume-ai.mjs";
import { resumeKandidater } from "./resume.mjs";
import { sagErAaben } from "./aabning.mjs";

const ROD = join(import.meta.dirname, "..");
const FIL = join(ROD, "avis", "resume.json");
const MODEL = "claude-haiku-5-5";
const FRA = process.env.RESUME_FRA || "2026-11-01";
const FRA_ALLE = process.env.RESUME_FRA_ALLE || "2026-12-17";
const MAKS = Number(process.env.RESUME_MAKS) || Infinity;
const DOLLAR = Number(process.env.RESUME_DOLLAR) || 2;
const OMSKRIV = Number(process.env.RESUME_OMSKRIV) || 0;
const ARBEJDERE = 6;

async function gem(data) {
  const sager = Object.fromEntries(Object.entries(data.sager).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(FIL, JSON.stringify({ ...data, sager }, null, 1) + "\n");
}

async function main() {
  const data = JSON.parse(await readFile(FIL, "utf8"));
  const kk = Object.values(JSON.parse(await readFile(join(ROD, "data", "kk.json"), "utf8")).sager);
  // De andre kommuners sager (data/<kommune>.json, som avis/byg.mjs læser dem); filer uden sager springes over
  const andre = [];
  for (const f of (await readdir(join(ROD, "data"))).filter((f) => f.endsWith(".json") && f !== "kk.json" && f !== "folketinget.json").sort()) {
    let d; try { d = JSON.parse(await readFile(join(ROD, "data", f), "utf8")); } catch { continue; }
    if (d?.sager && typeof d.sager === "object" && !Array.isArray(d.sager)) andre.push(...Object.values(d.sager).filter((s) => s?.id && s.dato && sagErAaben(s)));
  }
  const sager = [...kk, ...andre];
  // Også resuméer skrevet, før referatets beslutning kom (resume.mjs: resumeForaeldet). Samme beløbsgrænse som før.
  const mangler = resumeKandidater(kk, andre, data.sager, { fra: FRA, fraAlle: FRA_ALLE, rutine: RUTINE }).slice(0, MAKS);
  // Resuméer efter ældre regler (uden "regler" eller med et lavere nummer) skrives kun om, når RESUME_OMSKRIV er sat.
  // De, som de nuværende tjek finder fejl i, kommer først.
  const nye = new Set(mangler.map((s) => s.id));
  const omskriv = OMSKRIV ? sager
    .filter((s) => !nye.has(s.id) && s.afsnit?.length && data.sager[s.id]?.model && (data.sager[s.id].regler || 1) < REGLER)
    .map((s) => ({ s, fejl: problemer(data.sager[s.id], tjek(data.sager[s.id], sagsTekst(s))).length }))
    .sort((a, b) => b.fejl - a.fejl || b.s.dato.localeCompare(a.s.dato) || a.s.id.localeCompare(b.s.id))
    .slice(0, OMSKRIV).map((x) => x.s) : [];
  mangler.push(...omskriv);
  console.log(`${mangler.length - omskriv.length} sager mangler et resumé (København fra ${FRA}, de andre kommuner fra ${FRA_ALLE}).${OMSKRIV ? ` ${omskriv.length} skrives om efter de nye regler.` : ""}`);
  if (process.env.TOER === "1") return;

  const client = process.env.TOER === "2" ? falskKlient() : klient();
  if (!client) throw new Error("Ingen RELEVANS_NOEGLE");
  let ok = 0, fejl = 0, brugt = 0, rettet = 0, stop = "", naeste = 0, siden = 0;
  const tilbage = []; // sager, hvor tjekket stadig fandt noget efter rettelsen
  await Promise.all(Array.from({ length: ARBEJDERE }, async () => {
    while (!stop && naeste < mangler.length) {
      const s = mangler[naeste++];
      try {
        const r = await skrivMedTjek(client, MODEL, s);
        brugt += r.pris; ok++; if (r.forsoeg > 1) rettet++;
        if (r.problemer.length) tilbage.push(`${s.id}: ${r.problemer.join(" ")}`);
        data.sager[s.id] = {
          type: s.type, lavet: new Date().toISOString().slice(0, 10), model: MODEL, regler: REGLER, overskrift: r.overskrift, resume: r.resume,
          status: r.status, ...(r.naeste ? { naeste: r.naeste } : {}), ...(r.problemer.length ? { problemer: r.problemer } : {}),
        };
        if (++siden >= 25) { siden = 0; await gem(data); }
      } catch (e) {
        fejl++; console.error(`${s.id}: ${e.message}`);
        if (opsaetningsfejl(e, ok, fejl)) stop = `opsætningsfejl: ${e.message}`;
      }
      if (brugt >= DOLLAR) stop = `beløbsgrænsen på ${DOLLAR} dollar er nået`;
    }
  }));
  await gem(data);
  console.log(`${ok} resuméer skrevet, ${rettet} af dem rettet én gang, ${fejl} fejl. Pris: ${brugt.toFixed(3)} dollar.${stop ? ` Stoppet: ${stop}.` : ""}`);
  if (tilbage.length) console.log(`Stadig noget at rette i ${tilbage.length}:\n${tilbage.join("\n")}`);
  if (mangler.length && !ok) process.exitCode = 1; // en kørsel uden et eneste resumé skal ikke se grøn ud
}

main().catch((e) => { console.error(e.message); process.exit(1); });
