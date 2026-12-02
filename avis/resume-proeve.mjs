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
import { klient, opsaetningsfejl } from "./claude.mjs";
import { RUTINE, sagsTekst, tjek, skriv, falskKlient } from "./resume-ai.mjs";

const ROD = join(import.meta.dirname, "..");
// Runde 2 (3/12, Asger: "Haiku"): strammere regler, kun Haiku. Workflowen sætter MODELLER=claude-haiku-5-5.
const MODELLER = process.env.MODELLER ? process.env.MODELLER.split(",") : ["claude-haiku-5-5", "claude-sonnet-5-5"];
const ANTAL = 20;
const FRA = "2026-11-01";
const TOER = process.env.TOER === "1";
const FALSK = process.env.TOER === "2"; // kun til test: et opdigtet svar i stedet for AI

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
