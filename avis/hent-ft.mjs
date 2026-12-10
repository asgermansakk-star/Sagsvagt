// Prøvekørsel (fase 0b i PLAN-folketing-regioner.md): henter lovforslag (L) og beslutningsforslag (B) fra den aktuelle
// samling i Folketingets Åbne Data (oda.ft.dk, OData v3, intet login) og skriver data/folketinget.json i samme form som
// kommunernes sager. Bygger ingen sider og sender ingen mail. Med --rapport skrives også, hvor mange sager der sker noget
// med hver uge, og hvor mange der rammer hvert af vores emner, så vi kan se, om Folketinget giver stof nok til avisen.
//
// Skånsomt: én side á 100 sager ad gangen med 1,5 sekunds pause (3–5 kald pr. kørsel). Vi henter ikke tabellen Stemme
// (hvert medlems stemme), §20-spørgsmål, debatter eller bilag (se planens afsnit 5).
//
// Brug: node avis/hent-ft.mjs [--rapport]
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { emnerFor, EMNER } from "./beriget.mjs";

const ROD = join(import.meta.dirname, "..");
const API = "https://oda.ft.dk/api";
const TYPER = { 3: "Lovforslag", 5: "Beslutningsforslag" };
// Sagstrin, hvor der sker noget, man kan skrive om (navnene er Folketingets egne)
const HAENDELSE = /^(Fremsættelse|1\. behandling|2\. behandling|3\. behandling|Betænkning|Afstemning|Ændringsforslag)/;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function hent(sti) {
  for (let forsoeg = 1; ; forsoeg++) {
    const r = await fetch(sti.startsWith("http") ? sti : API + sti, { headers: { Accept: "application/json", "User-Agent": "Sagsvagt (sagsvagt.dk)" } });
    if (r.ok) return r.json();
    if (forsoeg >= 3) throw new Error(`oda.ft.dk svarede ${r.status} på ${sti}`);
    await pause(5000 * forsoeg);
  }
}
const q = (o) => "?" + Object.entries({ $format: "json", ...o }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

// Den aktuelle samling er den nyeste periode med en titel som "2026-27" (perioderne "2026" er kalenderår)
async function samling() {
  const p = await hent("/Periode" + q({ $orderby: "id desc", $top: 10 }));
  const s = p.value.find((x) => /^\d{4}-\d{2}/.test(x.titel));
  if (!s) throw new Error("Fandt ingen samling i Periode");
  return s;
}

async function alleSager(periodeid) {
  // OData v3 giver ingen næste side, når $top er sat, så vi blader selv med $skip, til en side er kortere end 100
  const ud = [];
  for (let skip = 0; ; skip += 100) {
    const d = await hent("/Sag" + q({ $filter: `periodeid eq ${periodeid} and (typeid eq 3 or typeid eq 5)`, $expand: "Sagstrin", $orderby: "id", $top: 100, $skip: skip }));
    ud.push(...d.value);
    if (d.value.length < 100 || skip > 2000) return ud;
    await pause(1500);
  }
}

const dag = (t) => (t || "").slice(0, 10);
function somSag(s, periode) {
  const trin = (s.Sagstrin || []).map((t) => ({ titel: t.titel, dato: dag(t.dato) })).filter((t) => t.dato).sort((a, b) => a.dato.localeCompare(b.dato));
  const tekst = [s.titel, s.titelkort, s.resume].filter(Boolean).join(" ");
  const nr = s.nummer.replace(/\s+/g, "");
  return {
    id: `ft-${periode.kode || periode.id}-${nr}`,
    niveau: "ft",
    nummer: s.nummer,
    type: TYPER[s.typeid],
    titel: s.titelkort || s.titel,
    fuld_titel: s.titel,
    dato: trin[0]?.dato || dag(s.opdateringsdato),
    resume: s.resume || "",
    afstemning: s.afstemningskonklusion || "",
    trin,
    emner: emnerFor(tekst),
    kilde: `https://www.ft.dk/samling/${periode.kode}/${s.nummer.startsWith("L") ? "lovforslag" : "beslutningsforslag"}/${nr.toLowerCase()}/index.htm`,
  };
}

// Mandag i ugen (ISO) for en dato
const uge = (d) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };

function rapport(sager, periode) {
  const idag = new Date().toISOString().slice(0, 10);
  const uger = {};
  for (const s of sager) for (const t of s.trin) {
    if (!HAENDELSE.test(t.titel) || t.dato > idag) continue;
    const u = (uger[uge(t.dato)] ||= { sager: new Set(), emner: new Set(), L: new Set() });
    u.sager.add(s.id);
    if (s.emner.length) u.emner.add(s.id);
    if (s.type === "Lovforslag") u.L.add(s.id);
  }
  const linjer = [`Samling ${periode.titel}: ${sager.length} sager (${sager.filter((s) => s.type === "Lovforslag").length} lovforslag, ${sager.filter((s) => s.type === "Beslutningsforslag").length} beslutningsforslag).`,
    `Med resumé: ${sager.filter((s) => s.resume).length}. Med afstemning: ${sager.filter((s) => s.afstemning).length}. Rammer mindst ét af vores emner: ${sager.filter((s) => s.emner.length).length}.`, "",
    "Uge (mandag)  | sager med en hændelse | heraf lovforslag | heraf med et af vores emner"];
  for (const [u, v] of Object.entries(uger).sort()) linjer.push(`${u}    | ${String(v.sager.size).padStart(21)} | ${String(v.L.size).padStart(16)} | ${String(v.emner.size).padStart(26)}`);
  linjer.push("", "Sager pr. emne (hele samlingen):");
  for (const id of Object.keys(EMNER)) linjer.push(`  ${EMNER[id].navn}: ${sager.filter((s) => s.emner.includes(id)).length}`);
  linjer.push(`  (intet af vores emner): ${sager.filter((s) => !s.emner.length).length}`);
  return linjer.join("\n");
}

const periode = await samling();
periode.kode = periode.kode || periode.titel.replace(/^(\d{4})-\d{2}.*$/, "$11"); // "2026-27" → "20261" som i ft.dk-adresserne
const raa = await alleSager(periode.id);
const sager = raa.map((s) => somSag(s, periode));
await mkdir(join(ROD, "data"), { recursive: true });
await writeFile(join(ROD, "data", "folketinget.json"), JSON.stringify({ hentet: new Date().toISOString(), samling: periode.titel, kilde: "Folketingets Åbne Data (oda.ft.dk)", sager: Object.fromEntries(sager.map((s) => [s.id, s])) }, null, 1));
console.log(`Skrev data/folketinget.json: ${sager.length} sager fra ${periode.titel}`);
if (process.argv.includes("--rapport")) console.log("\n" + rapport(sager, periode));
