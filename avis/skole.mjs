// Skolereferatet: assets/skole.json og en fil pr. kommune i assets/skole/, som Sæt Dagsordenens skolemateriale bygger på (skoleplanen, Del 1, trin 2,
// godkendt af Asger 15/12-2026). Den bygges af de samme data som avisen og bruger ingen AI: resuméer, "Hvad betyder det
// for dig?" og "For og imod" kommer kun med, hvor de allerede findes (avis/resume.json og avis/perspektiv.json).
//
// Felterne (planens tabel):
//   id, url            sagens faste adresse på sagsvagt.dk, efter "site" i assets/skole.json (avis/adresser.mjs sender
//                      videre, hvis sagen skifter id)
//   niveau             "kommune", "region" eller "ft"
//   kommune, udvalg, dato, type ("dagsorden"/"referat" eller Folketingets "Lovforslag"/"Beslutningsforslag")
//   overskrift, resume resumé i almindeligt sprog (liste af afsnit), kun hvor det findes
//   status             "besluttet", "kommer" (på dagsordenen) eller "behandlet" (beslutningen er ikke lagt ud endnu)
//   besluttet          beslutningen med sagens egne ord, eller "Ikke besluttet endnu."
//   sikker             true, når "besluttet" kan bruges i undervisningen uden at læse hele sagen: et klart udfald, ingen
//                      ændringsforslag og ingen tvivl. SD bruger kun sager med sikker: true (planens regel).
//   stemmer            partierne for, imod og undlod, kun når referatet viser det
//   naeste, frist      næste skridt og høringsfrist, hvor de findes
//   hverdag, berorer, for_imod   fra avis/perspektiv.json, kun når teksten passer til sagens type
//   ordliste           svære ord i sagen; forklaringerne står én gang i "ordbog" i assets/skole.json
//   emner, kilde       Sagsvagts emner og linket til sagen hos kommunen
//   tjekket            mangler, til et menneske har læst sagen (Asger har ikke besluttet, hvem der tjekker; planens Del 5)
//
// Filerne: assets/skole.json er indgangen (site, ordbog og listen over filer med antal sager). Hver kommune, region og
// Folketinget har sin egen fil, assets/skole/<slug>.json, så en skole kun henter sin kommune. Filerne har ingen dato,
// så en kommune uden nye sager giver den samme fil (og intet nyt i git).
//
// Hvilke sager: alle sager fra de sidste 120 dage og alle kommende, uden rutinesager, plus alle sager med et resumé
// eller "For og imod". Filen er til skolerne, ikke til søgning; søgningen bruger assets/sager.json.
import { writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { ordliste, ORDBOG_FORKLARING } from "./beriget.mjs";

export const DAGE = 120;
const UDFALD = /\b(godkend|vedt[ao]g|anbefal|tiltr[æå]d|forkast|nedstem|taget til efterretning|drøftet|udsat|oversendt|besluttede|bevilge)/i;

// Kan beslutningen bruges, uden at læreren læser hele referatet? Et klart udfald ("Indstillingen blev godkendt") er
// sikkert. Uden det skal den korte beslutning sige, hvad der skete, og der må ikke være ændringsforslag, flere afstemninger
// eller en lang tekst, hvor afgørelsen kan gemme sig.
export function erSikker(s) {
  if (s.status === "kommer") return true;
  if (s.status !== "besluttet") return false;
  if (s.niveau === "ft") return Boolean(s.udfald);
  if (s.udfald) return true;
  const kort = s.kortBesl || "";
  return Boolean(kort) && kort.length <= 300 && UDFALD.test(kort)
    && !/ændringsforslag/i.test(s.beslutning || "") && (s.afstemninger?.length || 0) <= 1;
}

const tekster = (s) => (s.afsnit || []).map((a) => a.tekst).join("\n");

export function skoleSag(s, { perspektiv = {} } = {}) {
  const p = perspektiv[s.id];
  const pOk = p && p.type === s.type;
  const besluttet = s.status === "besluttet"
    ? (s.niveau === "ft" ? `Folketinget har ${s.udfald} forslaget.` : s.resumeStatus || s.udfald || s.kortBesl || s.statusTekst || "")
    : s.status === "kommer" ? "Ikke besluttet endnu." : "";
  const argument = (a) => ({ tekst: a.tekst, grundlag: a.grundlag || undefined, kilde: a.kilde || undefined, citat: a.daekning || undefined });
  const ud = {
    id: s.id, url: s.url, niveau: s.niveau || "kommune", kommune: s.kommune, udvalg: s.udvalg, dato: s.dato, type: s.type,
    overskrift: s.titel,
    resume: Array.isArray(s.resume) ? s.resume : undefined,
    status: s.status, besluttet, sikker: erSikker(s),
    stemmer: s.stemmer || undefined, stemmetal: s.tal || undefined,
    naeste: s.naeste || undefined, frist: s.frist || undefined, hoering: s.hoering || undefined,
    hverdag: pOk ? p.hverdag || undefined : undefined,
    berorer: pOk && p.berorer?.length ? p.berorer : undefined,
    for_imod: pOk && (p.for?.length || p.imod?.length) ? { for: (p.for || []).map(argument), imod: (p.imod || []).map(argument) } : undefined,
    ordliste: (() => { const o = ordliste(`${s.titel}\n${s.resume?.join?.("\n") || ""}\n${s.niveau === "ft" ? s.resume || "" : tekster(s)}`); return o.length ? o : undefined; })(),
    emner: s.emner, kilde: s.kilde,
  };
  return ud;
}

export function udvaelg(sager, perspektiv, resumeer, idag) {
  const graense = new Date(Date.parse(idag) - DAGE * 864e5).toISOString().slice(0, 10);
  return sager.filter((s) => (s.dato >= graense && !s.rutine) || Array.isArray(s.resume) || perspektiv[s.id] || resumeer[s.id]);
}

export async function bygSkole(rod, { kommuneSager, ftSager = [], regionSager = [], perspektiv = {}, resumeer = {}, idag, site, filnavn }) {
  const valgt = [
    ...udvaelg(kommuneSager, perspektiv, resumeer, idag),
    ...ftSager,
    ...udvaelg(regionSager.map((s) => ({ ...s, niveau: "region" })), perspektiv, resumeer, idag),
  ];
  const sager = valgt.map((s) => skoleSag(s, { perspektiv }));
  const prFil = new Map();
  for (const x of sager) { const f = filnavn(x); if (!prFil.has(f)) prFil.set(f, { navn: x.niveau === "kommune" ? x.kommune : x.niveau === "ft" ? "Folketinget" : x.kommune, niveau: x.niveau, sager: [] }); prFil.get(f).sager.push(x); }
  await rm(join(rod, "assets", "skole"), { recursive: true, force: true });
  await mkdir(join(rod, "assets", "skole"), { recursive: true });
  for (const [f, v] of prFil) await writeFile(join(rod, "assets", "skole", `${f}.json`), JSON.stringify({ navn: v.navn, niveau: v.niveau, sager: v.sager }));
  await writeFile(join(rod, "assets", "skole.json"), JSON.stringify({
    opdateret: idag, site,
    om: "Skolereferater fra Sagsvagt til Sæt Dagsordenens undervisning. Brug kun sager med sikker: true. Adressen er site + url. Se avis/skole.mjs.",
    filer: [...prFil].map(([f, v]) => ({ navn: v.navn, niveau: v.niveau, fil: `assets/skole/${f}.json`, sager: v.sager.length, sikre: v.sager.filter((x) => x.sikker).length }))
      .sort((a, b) => ["ft", "region", "kommune"].indexOf(a.niveau) - ["ft", "region", "kommune"].indexOf(b.niveau) || a.navn.localeCompare(b.navn, "da")),
    ordbog: ORDBOG_FORKLARING,
  }));
  return sager;
}
