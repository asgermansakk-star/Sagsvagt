// Tjekker, at serverens mandagsmail (api/_mandagsmail_lav.php) er den samme som browserens (assets/mandagsmail.js og
// assets/profil.js), tegn for tegn, for en række forskellige tilmeldte og tre uger. Kræver php på stien.
// Folketinget og regionerne (assets/niveauer.json, assets/niveauvalg.js) er med, også Gratis med én region og Plus/Pro med flere.
// Kør: node avis/tjek-mandagsmail.mjs            (fejler, hvis bare én mail er forskellig)
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { lavMandagsmail, lavVentemail, fraMm } from "../assets/mandagsmail.js";
import { existsSync } from "node:fs";
import { profilFor } from "../assets/profil.js";

const ROD = join(import.meta.dirname, "..");
const SITE = "https://sagsvagt.dk/";
// Også de kommuner, avisen er lukket i for en tid (avis/aabning.json): mailene skal være ens for flere kommuner, også når de åbner igen
const liste = async (navn) => JSON.parse(await readFile(join(ROD, "kommune", navn), "utf8").catch(() => "[]"));
const aabne = [...await liste("aabne.json"), ...(await liste("lukkede.json")).filter((k) => existsSync(join(ROD, "kommune", k.slug, "sager.json")))];
const fil = (slug) => join(ROD, slug === "koebenhavn" ? "assets/sager.json" : `kommune/${slug}/sager.json`);
const CACHE = new Map();
// Folketinget og regionerne, som serveren læser dem (mm_niveauer i api/_mandagsmail.php)
const NIVEAUER = JSON.parse(await readFile(join(ROD, "assets", "niveauer.json"), "utf8").catch(() => "{}"));
const hent = async (slug) => { if (!CACHE.has(slug)) CACHE.set(slug, JSON.parse(await readFile(fil(slug), "utf8"))); return CACHE.get(slug); };

// Søgeord i hele sagsteksten, som ord_fund i api/_ord.php, men ved at læse hele ordindekset (avis/ordindeks.mjs)
const INDEKS = new Map(), MAKS_LINJER = 3000;
const indeks = (slug) => {
  if (!INDEKS.has(slug)) INDEKS.set(slug, readFile(join(ROD, "api", `_ord-${slug}.txt`), "utf8")
    .then((t) => { const [hoved, ...l] = t.trimEnd().split("\n"); return { n: +hoved.slice(1), l: l.map((x) => x.split("\t")) }; }).catch(() => null));
  return INDEKS.get(slug);
};
const ordAf = (t) => [...new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((o) => o.length > 1 && !/^\d+$/.test(o)))];
async function fundFor(slug, soegeord, sager) {
  const ix = await indeks(slug), ud = {};
  if (!ix || ix.n !== sager.length) return ud;
  for (const s of soegeord.map((x) => x.trim()).filter(Boolean)) {
    let f = null;
    for (const o of ordAf(s).slice(0, 6)) {
      const linjer = ix.l.filter(([w]) => (o.length < 3 ? w === o : w.startsWith(o))).slice(0, MAKS_LINJER);
      const m = new Set(linjer.flatMap(([, t]) => t.split(",").map(Number)));
      f = f === null ? m : new Set([...f].filter((i) => m.has(i)));
      if (!f.size) break;
    }
    for (const i of f || []) if (sager[i]) (ud[s.toLowerCase()] ||= {})[sager[i].id] = true;
  }
  return ud;
}

// Forskellige slags tilmeldte: Min avis-profil, fritekst, egne ord, bydel, flere kommuner, ingen åben kommune, ingen emner
const enAf = (...s) => s.find((x) => aabne.some((k) => k.slug === x)) || aabne[1].slug;
const p = (o) => JSON.stringify(o);
const TILMELDTE = [
  { email: "a@test.invalid", kommuner: "København", emner: "", profil: p({ emner: ["trafik", "klima"], ord: ["Lersøparken"], bydel: "Valby Lokaludvalg", navn: "Asger" }) },
  { email: "b@test.invalid", kommuner: "Herning", emner: "Trafik og cykler, Klima og grønt", profil: null },
  { email: "c@test.invalid", kommuner: "Lyngby, Albertslund", emner: "Byplan, børn, ældre, vej og park", profil: null },
  { email: "d@test.invalid", kommuner: "Esbjerg og Odense", emner: "skoler", profil: p({ kommuner: [enAf("odense", "herning"), enAf("horsens", "viborg")], emner: [], ord: ["skole"] }) },
  { email: "e@test.invalid", kommuner: "Aarhus", emner: "affald", profil: null },
  { email: "f@test.invalid", kommuner: "", emner: "", profil: null },
  { email: "g@test.invalid", kommuner: "Viborg", emner: "", profil: null },
  { email: "h@test.invalid", kommuner: "Københavns Kommune", emner: "Solceller", profil: p({ navn: "Inge", emner: ["byggeri"], ord: ["Kommunehospitalet", "metro"] }) },
  { email: "i@test.invalid", kommuner: "Guldborgsund", emner: "solceller, trafik og klima", profil: null },
  // Kommuner i to regioner: Gratis får kun regionen for den første, Plus og Pro begge
  { email: "j@test.invalid", kommuner: "Aarhus, Odense", emner: "Ældre og sundhed, skoler", profil: null, pakke: null },
  { email: "k@test.invalid", kommuner: "Aarhus, Odense, Aalborg", emner: "", profil: p({ emner: ["aeldre", "social"], ord: ["psykiatri"] }), pakke: "plus" },
  { email: "l@test.invalid", kommuner: "Herning og København", emner: "budget", profil: null, pakke: "pro" },
];
const AFMELD = "https://sagsvagt.dk/api/afmeld.php?id=1&t=abc";
const UGER = ["2026-10-19", "2026-10-26", "2026-12-14"];

// Som forbered() i min/admin.html
async function jsMail(a, uge) {
  const slugs = aabne.map((k) => k.slug), navnPaa = Object.fromEntries(aabne.map((k) => [k.slug, k.navn]));
  const EMNER = (await hent("koebenhavn")).emner;
  const pr = profilFor(a, EMNER, slugs);
  const skrevne = (t) => (t || "").split(/,|\/|\s+og\s+/i).map((x) => x.trim().replace(/\s+kommunes?$/i, "")).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
  if (!pr.kommuner.length) return lavVentemail({ kommuner: skrevne(a.kommuner), aabne: aabne.map((k) => k.navn), idag: uge, navn: pr.navn, modtager: a.email, afmeld: AFMELD });
  const udenEmner = !pr.emner.length && !pr.ord.length;
  const data = await Promise.all(pr.kommuner.map(async (s) => { const x = await hent(s); return { ...x, sager: x.sager.map((y) => ({ et: [], v: 0, r: 0, ...y, ks: s, kn: navnPaa[s] })) }; }));
  const fund = {};
  for (const s of pr.kommuner) for (const [o, ids] of Object.entries(await fundFor(s, pr.ord, (await hent(s)).sager))) fund[o] = { ...fund[o], ...ids };
  const m = lavMandagsmail({ data: { emner: data[0].emner, sager: data.flatMap((x) => x.sager), fund, niveauer: NIVEAUER }, profil: udenEmner ? { ...pr, emner: Object.keys(EMNER) } : pr, idag: uge, modtager: a.email, afmeld: AFMELD, linkTil: (s) => fraMm(SITE + s.url) });
  return udenEmner ? { ...m, emne: m.emne.replace(/ om dine emner$/, " i din kommune") } : m;
}

const php = `<?php
require ${JSON.stringify(join(ROD, "api", "_mandagsmail_lav.php"))};
$in = json_decode(stream_get_contents(STDIN), true);
$cache = [];
$hent = function ($slug) use (&$cache, $in) { return $cache[$slug] ??= json_decode(file_get_contents($in['filer'][$slug]), true); };
$ud = [];
foreach ($in['uger'] as $uge) foreach ($in['tilmeldte'] as $a) $ud[] = mm_mail_til($a, $uge, $in['aabne'], $hent, $in['afmeld'], '', $in['niveauer'])['mail'];
echo json_encode($ud, JSON_UNESCAPED_UNICODE);`;
const filer = Object.fromEntries(aabne.map((k) => [k.slug, fil(k.slug)]));
const kort = join(await mkdtemp(join(tmpdir(), "mm-")), "tjek.php");
await writeFile(kort, php);
const phpUd = JSON.parse(execFileSync("php", ["-d", "memory_limit=1G", "-d", "display_errors=stderr", kort],
  { input: JSON.stringify({ uger: UGER, tilmeldte: TILMELDTE, aabne, filer, afmeld: AFMELD, niveauer: NIVEAUER }), encoding: "utf8", maxBuffer: 1 << 28 }));

let i = 0, fejl = 0;
for (const uge of UGER) for (const a of TILMELDTE) {
  const js = await jsMail(a, uge), ph = phpUd[i++];
  for (const k of ["emne", "preheader", "html", "tekst"]) {
    if (js[k] === ph?.[k]) continue;
    fejl++;
    const n = [...js[k]].findIndex((c, j) => c !== [...(ph?.[k] || "")][j]);
    console.log(`FORSKEL ${uge} ${a.email} ${k} ved tegn ${n}:\n  JS:  ${JSON.stringify(js[k].slice(Math.max(0, n - 60), n + 80))}\n  PHP: ${JSON.stringify((ph?.[k] || "").slice(Math.max(0, n - 60), n + 80))}`);
  }
}
// Folketinget og regionerne skal faktisk være med i nogle af mailene, ellers tjekker vi ikke noget
const medNiveauer = phpUd.filter((m) => /folketinget\/[^"]*\?fra=mm/.test(m?.html || "")).length, medRegion = phpUd.filter((m) => /region\/[^"]*\?fra=mm/.test(m?.html || "")).length;
if (NIVEAUER.sager?.length && !medNiveauer) { fejl++; console.log("Ingen af mailene har Folketinget med."); }
console.log(fejl ? `${fejl} forskelle i ${i} mails.` : `Ens: ${i} mails, ${UGER.length} uger, ${TILMELDTE.length} slags tilmeldte (${medNiveauer} med Folketinget, ${medRegion} med en region).`);
process.exit(fejl ? 1 : 0);
