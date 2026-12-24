// Opsummering af robottens hentning (sidste trin i .github/workflows/opdater-avisen.yml). Hentetrinnene har
// continue-on-error, så én kommune ikke kan stoppe kørslen; derfor er kørslen grøn, selv om en hentning fejler.
// Dette trin skriver en oversigt i kørslens Summary og en advarsel (::warning::) med de trin, der fejlede.
// Fejler en hel kilde (fx alle FirstAgenda-kommuner), står det øverst i oversigten og som ::error::.
// Kørslen bliver ikke rød af det; næste kørsel prøver igen.
//
// Input: STEPS (toJSON(steps) fra workflowet), logfilerne $RUNNER_TEMP/hent/<id>.log (tee i hentetrinnene) og
// avis/firstagenda.json (hvilke kommuner hver kilde skal hente).
// Hentescriptene skriver "<Kommune>: N punkter gemt, M i alt" for hver kommune, der lykkes, og "<Kommune>: <fejl>",
// når en kommune fejler (avis/hent-firstagenda.mjs og avis/moedekilder.mjs). København skriver "Færdig: …".
import { readFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { erAaben } from "../../avis/aabning.mjs";

const ROD = join(import.meta.dirname, "..", "..");

// Kilderne med kommuner. id er trinnets id i workflowet.
export const KILDER = [
  { id: "kk", navn: "København (kk.dk)", system: "kk" },
  { id: "firstagenda", navn: "FirstAgenda", system: "firstagenda" },
  { id: "aabendagsorden", navn: "Åben Dagsorden", system: "aabendagsorden" },
  { id: "kommunesider", navn: "Kommunernes egne hjemmesider", system: "kommuneside" },
];
// De andre trin i hentningen, der også har continue-on-error
export const ANDRE = {
  nyekommuner: "Find og åbn nye kommuner",
  natkort: "Natkort til nye kommuner",
  kommunekort: "Kommunekort til nye kommuner",
  kvalitet: "Kvalitet pr. kommune",
  perspektiv: "Skriv For og imod med AI",
  resume: "Resuméer i almindeligt sprog",
  medier: "Find mediernes artikler om sagerne",
  naerhed: "Nær dig (radaren i Min avis)",
};

// Kommunerne, en kilde skal hente (som i avis/hent-firstagenda.mjs og koerAlle i avis/moedekilder.mjs)
export function forventede(kommuner, system) {
  if (system === "kk") return ["København"];
  return kommuner.filter((k) => k.aktiv && (system === "firstagenda" ? !k.system : k.system === system)).map((k) => k.kommune);
}

// Kommunerne, der blev hentet uden fejl, ifølge loggen
export function hentet(log, system) {
  if (system === "kk") return new Set(/^Færdig: /m.test(log) ? ["København"] : []);
  return new Set([...log.matchAll(/^(.+?): \d+ punkter gemt, \d+ i alt\s*$/gm)].map((m) => m[1].trim()));
}

export function opsummer({ trin, logs, kommuner }) {
  const raekker = [], helt = [], delvist = [], andre = [];
  for (const k of KILDER) {
    const udfald = trin[k.id]?.outcome ?? "skipped";
    const alle = forventede(kommuner, k.system);
    if (udfald === "skipped") { raekker.push(`| ${k.navn} | sprunget over | – |`); continue; }
    const log = logs[k.id];
    // Uden log kan vi kun se trinnets udfald
    const fejlede = log == null ? (udfald === "success" ? [] : alle) : alle.filter((n) => !hentet(log, k.system).has(n));
    const ok = alle.length - fejlede.length;
    raekker.push(`| ${k.navn} | ${ok} af ${alle.length} | ${alle.length > 1 && fejlede.length === alle.length ? "alle" : fejlede.join(", ") || (udfald === "failure" ? "trinnet fejlede" : "–")} |`);
    if (alle.length && fejlede.length === alle.length) helt.push({ ...k, alle: alle.length });
    else if (fejlede.length || udfald === "failure") delvist.push({ ...k, fejlede });
  }
  for (const [id, navn] of Object.entries(ANDRE)) if (trin[id]?.outcome === "failure") andre.push(navn);

  const md = ["## Hentning", ""];
  for (const h of helt) md.push(`> **HELE KILDEN FEJLEDE: ${h.navn}.** Ingen af ${h.alle} kommuner blev hentet i denne kørsel. Se loggen for trinnet.`, "");
  md.push("| Kilde | Hentet | Fejlede |", "|---|---|---|", ...raekker, "");
  md.push(andre.length ? `Andre trin, der fejlede: ${andre.join(", ")}.` : "Alle andre hentetrin lykkedes.");
  if (!helt.length && !delvist.length && !andre.length) md.push("", "Ingen fejl i hentningen.");

  const annoteringer = [];
  for (const h of helt) annoteringer.push(`::error title=Hele kilden fejlede::${h.navn}: ingen af ${h.alle} kommuner blev hentet. Se kørslens Summary.`);
  const dele = [
    ...delvist.map((d) => `${d.navn}${d.fejlede.length ? ` (${d.fejlede.length}: ${d.fejlede.slice(0, 10).join(", ")}${d.fejlede.length > 10 ? " …" : ""})` : ""}`),
    ...andre,
  ];
  if (dele.length) annoteringer.push(`::warning title=Hentetrin fejlede::${dele.join("; ")}. Se kørslens Summary.`);
  return { markdown: md.join("\n") + "\n", annoteringer };
}

if (process.argv[1]?.endsWith("hentestatus.mjs")) {
  const trin = JSON.parse(process.env.STEPS || "{}");
  const kommuner = JSON.parse(await readFile(join(ROD, "avis", "firstagenda.json"), "utf8")).filter((k) => erAaben(k.slug)); // lukkede kommuner hentes ikke
  const logs = {};
  for (const k of KILDER) logs[k.id] = await readFile(join(process.env.RUNNER_TEMP || "/tmp", "hent", `${k.id}.log`), "utf8").catch(() => undefined);
  const { markdown, annoteringer } = opsummer({ trin, logs, kommuner });
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
  else console.log(markdown);
  for (const a of annoteringer) console.log(a);
}
