// Prøve 2/12-2026 (Asger: "Lad os lave 20 sager med hver model"): Claude Haiku 5.5 og Claude Sonnet 5.5 skriver hver et
// resumé i almindeligt sprog af de samme 20 sager fra København (fra 1/11-2026), så Asger kan læse dem ved siden af
// hinanden og vælge model. Hvert resumé tjekkes automatisk: tal, der ikke står i sagen, fagord, sætningslængde og LIX.
//
// Resultatet gemmes i avis/resume-proeve.json og som en side til at læse dem i, resume-proeve.html. Intet bliver vist
// på sagsvagt.dk. Overslag: under 0,50 dollar i alt.
//
// Kør: RELEVANS_NOEGLE=… node avis/resume-proeve.mjs     (uden nøgle: TOER=1 vælger sagerne og laver siden uden AI)
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { klient, opsaetningsfejl, pris as prisFor } from "./claude.mjs";

const ROD = join(import.meta.dirname, "..");
// Runde 2 (3/12, Asger: "Haiku"): strammere regler, kun Haiku. Workflowen sætter MODELLER=claude-haiku-5-5.
const MODELLER = process.env.MODELLER ? process.env.MODELLER.split(",") : ["claude-haiku-5-5", "claude-sonnet-5-5"];
const ANTAL = 20;
const FRA = "2026-11-01";
const TOER = process.env.TOER === "1";
const FALSK = process.env.TOER === "2"; // kun til test: et opdigtet svar i stedet for AI

const SKEMA = {
  type: "object",
  additionalProperties: false,
  required: ["overskrift", "resume", "status", "naeste"],
  properties: {
    overskrift: { type: "string", description: "Titel i almindeligt sprog, højst 10 ord. Siger ligeud, hvad sagen handler om. Intet billedsprog." },
    resume: { type: "array", items: { type: "string" }, description: "2-3 korte afsnit, hvert med 1-3 korte sætninger. Højst 80 ord i alt." },
    status: { type: "string", description: "Én til to sætninger om, hvad der blev besluttet. Følg reglerne om status." },
    naeste: { type: "string", description: "Én sætning om, hvad der sker nu. Tom tekst, hvis sagen ikke siger det." },
  },
};

const SYSTEM = `Du skriver for Sagsvagt, som gør sager fra kommunernes dagsordener og referater forståelige for alle borgere.

Skriv om sagen, så en elev i 9. klasse eller en, der aldrig har fulgt politik, kan forstå den.

Regler:
- Korte sætninger, helst under 15 ord. Almindelige ord. Skriv "kommunen" eller "kommunens medarbejdere" i stedet for "forvaltningen".
- Undgå fagord som indstilling, screening, belyse, bevilling, kommuneplantillæg, matrikel, at-punkt og protokolbemærkning. Kan et ord ikke undgås, så forklar det i samme sætning.
- Begynd med det, der betyder mest for borgerne: hvad sagen handler om, og hvad den ændrer.
- Skriv kun det, der står i sagen. Find ikke på tal, datoer, navne, steder eller grunde. Alle tal skal stå i sagen.
- Ingen holdninger og ingen vurderinger. Er der partier for og imod, så sig hvem, uden at give den ene side mere plads.
- Brug partiernes navne, ikke bogstaver. Står der kun bogstaver, så brug dem kun, hvis du er sikker på, hvilket parti det er; ellers nævn ikke partierne.
- Højst 3 afsnit og højst 80 ord i resuméet. Tag kun det vigtigste med.
- Højst ét eller to tal pr. afsnit. Vælg de tal, der betyder mest for borgerne, og skriv dem, som de står i sagen.
- Overskriften siger ligeud, hvad sagen handler om. Intet billedsprog, og kald ikke et møde noget andet, end det er.

Regler for status (den vigtigste linje):
- "Type: referat" betyder, at mødet er holdt. Skriv aldrig "ikke besluttet endnu" om et referat.
- Står der et afsnit "Beslutning", så skriv status ud fra det. Blev et ændringsforslag stemt ned, så bland det ikke sammen med selve beslutningen.
- Har et referat ikke noget afsnit "Beslutning", så skriv præcis: "Referatet viser ikke, hvad der blev besluttet." Gæt ikke ud fra indstillingen.
- Anbefaler et udvalg sagen videre, så skriv, at udvalget anbefalede den, og hvem der beslutter til sidst, hvis sagen siger det.
- "Type: dagsorden" betyder, at politikerne skal tage stilling på mødet. Skriv, hvad de skal tage stilling til.
- Er der en høring, så skriv fristen, og at borgerne kan svare, hvis sagen siger det.`;

const RUTINE = /godkendelse af dagsorden|meddelelser|eventuelt|lukket punkt|godkendelse af referat|^orientering fra|^siden sidst|^formanden|^næste møde/i;

function sagsTekst(s) {
  // Beslutningen står sidst hos kommunen, men sendes først, så den ikke bliver klippet væk i lange sager
  const besl = (a) => /^beslutning/i.test(a.titel);
  const afsnit = [...s.afsnit.filter(besl), ...s.afsnit.filter((a) => !besl(a))];
  const t = [`Titel: ${s.titel}`, `Udvalg: ${s.udvalg}`, `Dato: ${s.dato}`, `Type: ${s.type}`,
    ...afsnit.map((a) => `## ${a.titel}\n${a.tekst}`)].join("\n\n");
  return t.length > 14000 ? `${t.slice(0, 14000)}\n[Teksten er afkortet]` : t;
}

// Fast udvalg: en spredning af Borgerrepræsentationen, fagudvalg, lokaludvalg, kommende møder og lange sager
function vaelg(sager) {
  const kandidater = sager.filter((s) => s.dato >= FRA && !RUTINE.test(s.titel) && s.afsnit.length);
  const h = (s) => [...s.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  kandidater.sort((a, b) => h(a) - h(b));
  const laengde = (s) => sagsTekst(s).length;
  const grupper = [
    ["Borgerrepræsentationen", (s) => s.udvalg === "Borgerrepræsentationen" && s.type === "referat", 5],
    ["fagudvalg", (s) => /udvalget$/i.test(s.udvalg) && s.type === "referat", 5],
    ["lokaludvalg", (s) => /lokaludvalg/i.test(s.udvalg), 4],
    ["kommende møde", (s) => s.type === "dagsorden", 4],
    ["lang sag", (s) => laengde(s) > 7000, 2],
  ];
  const valgt = [];
  const faste = ["kk-2026-11-26-borgerrepræsentationen-32", "kk-2026-11-05-borgerrepræsentationen-6"]; // dem, Asger har set
  for (const id of faste) { const s = sager.find((x) => x.id === id); if (s) valgt.push({ s, gruppe: "Asger har set den" }); }
  for (const [navn, ok, n] of grupper) {
    let tilbage = n - (navn === "Borgerrepræsentationen" ? valgt.length : 0);
    for (const s of kandidater) { if (tilbage <= 0) break; const sammeUdvalg = valgt.filter((v) => v.s.udvalg === s.udvalg && v.gruppe !== "Asger har set den").length;
      if (ok(s) && sammeUdvalg < (navn === "Borgerrepræsentationen" ? 9 : 1) && !valgt.some((v) => v.s.id === s.id)) { valgt.push({ s, gruppe: navn }); tilbage--; } }
  }
  return valgt.slice(0, ANTAL);
}

// Automatiske tjek af et resumé
const FAGORD = ["indstilling", "forvaltning", "screening", "belyse", "hensyntagen", "bevilling", "kommuneplantillæg", "temalokalplan", "matrikel",
  "vvm", "miljøkonsekvensrapport", "at-punkt", "protokolbemærkning", "ændringsforslag", "implementering", "parkeringsnorm", "etageareal",
  "bebyggelsesprocent", "jf.", "mhp.", "herunder", "henblik", "endelig vedtagelse", "rammeaftale", "anlægsudgift", "driftsudgift"];
function tjek(r, kilde) {
  const tekst = [r.overskrift, ...r.resume, r.status, r.naeste].join(" ");
  const kildeTal = new Set((kilde.match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]$/, "").replace(/\./g, "")));
  const fremmedeTal = [...new Set((tekst.match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]$/, "").replace(/\./g, "")))]
    .filter((t) => !kildeTal.has(t) && !kildeTal.has(t.replace(",", ".")));
  const lav = tekst.toLowerCase();
  const fagord = FAGORD.filter((o) => lav.includes(o));
  const broed = r.resume.join(" ");
  const saetninger = broed.split(/[.!?]+\s/).filter((x) => x.trim()).length || 1;
  const ord = broed.split(/\s+/).filter(Boolean);
  const lange = ord.filter((o) => o.replace(/[^a-zæøåA-ZÆØÅ]/g, "").length > 6).length;
  const lix = Math.round(ord.length / saetninger + (100 * lange) / Math.max(1, ord.length));
  return { fremmedeTal, fagord, ordPrSaetning: Math.round((ord.length / saetninger) * 10) / 10, lix, ord: ord.length };
}

async function skriv(client, model, s) {
  const svar = await client.messages.create({
    model,
    max_tokens: 4000,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SKEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: sagsTekst(s) }],
  });
  if (svar.stop_reason === "refusal") throw new Error("afvist");
  if (svar.stop_reason === "max_tokens") throw new Error("svaret blev afkortet");
  const j = JSON.parse(svar.content.find((b) => b.type === "text")?.text || "{}");
  if (!j.overskrift || !Array.isArray(j.resume)) throw new Error("ugyldigt svar");
  const ind = svar.usage?.input_tokens || 0, ud = svar.usage?.output_tokens || 0;
  return { ...j, tokens: { ind, ud }, pris: prisFor(model, ind, ud) };
}

const esc = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (t) => t.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

function side(res) {
  const koloner = [...new Set(res.sager.flatMap((x) => Object.keys(x.svar)).concat(MODELLER))].sort((a, b) => ORDEN.indexOf(a) - ORDEN.indexOf(b));
  const samlet = Object.fromEntries(koloner.map((m) => [m, res.sager.reduce((a, x) => a + (x.svar[m]?.pris || 0), 0)]));
  const navn = { "haiku-runde1": "Haiku, runde 1", "claude-haiku-5-5": "Haiku, nye regler", "claude-sonnet-5-5": "Sonnet, runde 1" };
  const kort = (m, r) => {
    if (!r || r.venter) return `<div class="kort"><h3>${navn[m]}</h3><p class="mangler">Ikke skrevet endnu.</p></div>`;
    if (r.fejl) return `<div class="kort"><h3>${navn[m]}</h3><p class="mangler">Fejl: ${esc(r.fejl)}</p></div>`;
    const t = r.tjek;
    const advarsler = [...t.fremmedeTal.map((x) => `Tallet ${esc(x)} står ikke i sagen`), ...t.fagord.map((o) => `Fagord: ${esc(o)}`)];
    return `<div class="kort"><h3>${navn[m]}</h3>
      <p class="titel">${esc(r.overskrift)}</p>
      ${r.resume.map((p) => `<p>${esc(p)}</p>`).join("")}
      <p class="status"><b>Status:</b> ${esc(r.status)}</p>
      ${r.naeste ? `<p class="status"><b>Næste skridt:</b> ${esc(r.naeste)}</p>` : ""}
      <p class="maal">LIX ${t.lix} · ${t.ordPrSaetning} ord pr. sætning · ${t.ord} ord · ${(r.pris * 100).toFixed(2)} cent</p>
      ${advarsler.length ? `<ul class="adv">${advarsler.map((a) => `<li>${a}</li>`).join("")}</ul>` : `<p class="ok">Ingen advarsler</p>`}
    </div>`;
  };
  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Resuméprøve</title>
<style>
:root{--flade:#f4efe6;--tekst:#1d1b19;--svag:#5f5a53;--kant:#d8d0c3;--kort:#fffdf8;--adv:#8a2a1c;--ok:#2f6b3a}
@media (prefers-color-scheme:dark){:root{--flade:#151412;--tekst:#ece6dc;--svag:#a59e93;--kant:#35322d;--kort:#1f1d1a;--adv:#f08b78;--ok:#8fcf98}}
body{margin:0;background:var(--flade);color:var(--tekst);font:16px/1.55 system-ui,-apple-system,sans-serif}
main{max-width:1400px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:1.6rem;margin:0 0 8px}.svag{color:var(--svag)}
section{border-top:1px solid var(--kant);padding:24px 0}
h2{font-size:1.05rem;margin:0 0 4px}.gruppe{font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;color:var(--svag)}
.par{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;margin-top:12px}
.kort{background:var(--kort);border:1px solid var(--kant);border-radius:8px;padding:16px}
.kort h3{margin:0 0 8px;font-size:.85rem;text-transform:uppercase;letter-spacing:.06em;color:var(--svag)}
.titel{font-weight:700;font-size:1.1rem}.kort p{margin:0 0 10px}.status{font-size:.95rem}
.maal{font-size:.8rem;color:var(--svag)}.adv{color:var(--adv);font-size:.85rem;margin:0;padding-left:18px}.ok{color:var(--ok);font-size:.85rem}
a{color:inherit}.mangler{color:var(--svag)}
</style></head><body><main>
<h1>Resuméprøve</h1>
<p class="svag">${res.sager.length} sager fra København fra ${FRA}. Runde 1 (2/12): Haiku og Sonnet med de første regler. Nye regler (3/12): kortere, færre tal, beslutningen sendes først, og et referat kaldes aldrig "ikke besluttet". Advarslerne er automatiske: tal, der ikke står i sagen, og fagord. LIX under 35 er let at læse. ${res.koert ? `Kørt ${esc(res.koert)} (UTC).` : "Ikke kørt endnu."} Pris i alt: ${koloner.map((m) => `${navn[m]} ${samlet[m].toFixed(3)} dollar`).join(", ")}.</p>
${res.sager.map((x) => `<section><p class="gruppe">${x.gruppe === x.udvalg ? "" : `${esc(x.gruppe)} · `}${esc(x.udvalg)} · ${esc(x.dato)} · ${esc(x.type)}</p>
<h2>${esc(x.titel)}</h2><p class="svag"><a href="https://sagsvagt.dk/sag/${slug(x.id)}.html">Sagen på Sagsvagt</a> · <a href="${esc(x.kilde)}" rel="nofollow">Hos kommunen</a> · ${x.tegn} tegn</p>
<div class="par">${koloner.map((m) => kort(m, x.svar[m])).join("")}</div></section>`).join("\n")}
</main></body></html>`;
}

function falskKlient() {
  const tekst = JSON.stringify({ overskrift: "Prøve", resume: ["Kommunen vil bruge 999 kr. på en screening.", "Det er en kort sætning."], status: "Ikke besluttet.", naeste: "" });
  return { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: tekst }], usage: { input_tokens: 1000, output_tokens: 200 } }) } };
}

const ORDEN = ["haiku-runde1", "claude-haiku-5-5", "claude-sonnet-5-5"];

async function main() {
  if (process.env.KUN_SIDE) { // laver kun siden igen ud fra avis/resume-proeve.json
    await writeFile(join(ROD, "resume-proeve.html"), side(JSON.parse(await readFile(join(ROD, "avis", "resume-proeve.json"), "utf8"))));
    return;
  }
  const sager = Object.values(JSON.parse(await readFile(join(ROD, "data", "kk.json"), "utf8")).sager);
  const valgt = vaelg(sager);
  const res = { koert: TOER ? null : new Date().toISOString().slice(0, 16).replace("T", " "), sager: valgt.map(({ s, gruppe }) => ({ id: s.id, gruppe, titel: s.titel, udvalg: s.udvalg, dato: s.dato, type: s.type, kilde: s.kilde, tegn: sagsTekst(s).length, svar: {} })) };
  const client = TOER ? null : FALSK ? falskKlient() : klient();
  if (!TOER && !client) throw new Error("Ingen RELEVANS_NOEGLE");
  const tomme = []; // modeller uden et eneste resumé: så skal kørslen stå som fejlet
  if (client) {
    for (const model of MODELLER) {
      let stop = false; // gælder kun denne model, så en fejl hos Haiku ikke stopper Sonnet
      let ok = 0, fejl = 0;
      await Promise.all([0, 1, 2, 3].map(async () => {
        for (let i; !stop && (i = res.sager.findIndex((x) => !x.svar[model])) >= 0; ) {
          const x = res.sager[i]; x.svar[model] = { venter: true };
          const s = valgt[i].s;
          try { const r = await skriv(client, model, s); x.svar[model] = { ...r, tjek: tjek(r, sagsTekst(s)) }; ok++; }
          catch (e) { fejl++; x.svar[model] = { fejl: e.message }; if (opsaetningsfejl(e, ok, fejl)) stop = true; }
        }
      }));
      console.log(`${model}: ${ok} resuméer, ${fejl} fejl`);
      if (!ok) tomme.push(model);
    }
  }
  await writeFile(join(ROD, "avis", "resume-proeve.json"), JSON.stringify(res, null, 1));
  await writeFile(join(ROD, "resume-proeve.html"), side(res));
  if (tomme.length) { process.exitCode = 1; console.error(`Ingen resuméer fra ${tomme.join(", ")}. Se fejlene i avis/resume-proeve.json.`); }
  console.log(`Prøve: ${res.sager.length} sager. ${valgt.map((v) => v.gruppe).join(", ")}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
