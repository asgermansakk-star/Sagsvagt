// Henter politikernes fotos fra de institutioner, der har sagt ja (Asger 16/12-2026, "A": kreditlinje under hvert foto).
// Tilladelserne står i hjernens billedtilladelser.csv:
//   Folketinget (presse) 14/12: alle folketingsmedlemmers billeder, når Folketinget krediteres
//   Region Midtjylland 15/12: regionsrådets medlemmer, kredit "Region Midtjylland"
//   Region Syddanmark 15/12: regionsrådets medlemmer, kredit "Foto: Maria Tuxen Hedegaard"
// Region Østdanmark har også sagt ja, men flyttede sine medlemssider 16/12; tilføjes, når de er fundet igen.
// Region Nordjylland og Københavns Borgerrepræsentation venter på svar: ingen fotos derfra.
//
// Kører på Mac'en (sips og cwebp), ikke i robotten: fotos skifter sjældent, så de lægges i git.
// Skriver assets/politikere/foto/<id>.webp (240×240, beskåret fra toppen) og assets/politikere/fotos.json
// ({ id: { fil, kredit } }), som avis/politikere.mjs læser.
//
// Kald: node avis/hent-politikerfotos.mjs [ft] [region-midtjylland] [region-syddanmark]
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { navnSlug } from "./politikere.mjs";

const ROD = join(import.meta.dirname, "..");
const DATA = join(ROD, "data", "politikere");
const UD = join(ROD, "assets", "politikere", "foto");
const KORT = join(ROD, "assets", "politikere", "fotos.json");
const UA = "SagsvagtBot/0.1 (+https://sagsvagt.dk/om.html)";
const PAUSE_MS = Number(process.env.PAUSE_MS || 300);
const STR = 240;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hvad = process.argv.slice(2);
const skal = (x) => !hvad.length || hvad.includes(x);

export const KREDIT = {
  ft: "Foto: Folketinget",
  "region-midtjylland": "Foto: Region Midtjylland",
  "region-syddanmark": "Foto: Maria Tuxen Hedegaard",
};

async function hent(url, type = "text") {
  await sleep(PAUSE_MS);
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status} fra ${url}`);
  return type === "buf" ? Buffer.from(await r.arrayBuffer()) : r.text();
}

// Kvadrat fra toppen af et portræt (ansigtet sidder øverst), skaleret til STR×STR WebP
const TMP = join(tmpdir(), `sv-foto-${process.pid}`);
async function gem(id, url) {
  const buf = await hent(url, "buf");
  await mkdir(TMP, { recursive: true });
  const raa = join(TMP, "raa");
  await writeFile(raa, buf);
  const ud = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", raa], { encoding: "utf8" });
  const b = Number(ud.match(/pixelWidth: (\d+)/)[1]), h = Number(ud.match(/pixelHeight: (\d+)/)[1]);
  const s = Math.min(b, h), x = Math.round((b - s) / 2), y = h > b ? Math.round((h - s) * 0.12) : 0;
  const fil = `${id}.webp`;
  execFileSync("cwebp", ["-quiet", "-q", "80", "-crop", `${x}`, `${y}`, `${s}`, `${s}`, "-resize", `${STR}`, `${STR}`, raa, "-o", join(UD, fil)]);
  return fil;
}

// Regionernes filnavne staves ikke altid som navnet i medlemslisten ("soren" for Søren, "hofmann" for Hoffmann,
// "jacob" for Jakob, "sara-darling" for Sara Darling Jørgensen). Sammenlign uden æ/ø/å-stavemåder, k/c og dobbelte
// bogstaver: først hele navnet, så for- og efternavn, så et filnavn på mindst to ord, der er starten af navnet.
// Kun et entydigt match bruges.
const naer = (s) => s.replace(/oe/g, "o").replace(/aa/g, "a").replace(/ae/g, "a").replace(/k/g, "c").replace(/([a-z])\1/g, "$1");
export function findFoto(slug, filer) {
  const n = naer(slug), d = n.split("-");
  const kand = [...filer.keys()];
  for (const ok of [(f) => naer(f) === n, (f) => naer(f) === `${d[0]}-${d.at(-1)}`, (f) => f.includes("-") && n.startsWith(`${naer(f)}-`)]) {
    const fund = kand.filter(ok);
    if (fund.length === 1) return filer.get(fund[0]);
    if (fund.length > 1) return null;
  }
  return null;
}

async function main() {
  const fotos = existsSync(KORT) ? JSON.parse(await readFile(KORT, "utf8")) : {};
  const mangler = [];
  async function tag(id, url, kredit) {
    try { fotos[id] = { fil: await gem(id, url), kredit }; }
    catch (e) { mangler.push(`${id} (${e.message})`); }
  }
  await mkdir(UD, { recursive: true });

  if (skal("ft")) {
    const ft = JSON.parse(await readFile(join(DATA, "ft.json"), "utf8"));
    for (const m of ft.medlemmer) {
      const a = JSON.parse(await hent(`https://oda.ft.dk/api/Akt%C3%B8r(${m.oda})?$format=json`));
      const url = (a.biografi || "").match(/<pictureMiRes>([^<]+)<\/pictureMiRes>/)?.[1];
      if (!url || !/^https:\/\/www\.ft\.dk\//.test(url)) { mangler.push(`${m.id} ${m.navn} (intet foto i biografien)`); continue; }
      await tag(m.id, url, KREDIT.ft);
    }
  }

  const reg = JSON.parse(await readFile(join(DATA, "regioner.json"), "utf8")).regioner;
  // Samme id som avis/politikere.mjs giver regionspolitikerne: `${region}-${navnSlug(navn)}`, "-2" ved navnesammenfald
  const regionIder = (slug) => { const brugt = new Set(); return reg[slug].medlemmer.map((m) => { let s = navnSlug(m.navn); while (brugt.has(s)) s += "-2"; brugt.add(s); return { m, id: `${slug}-${s}`, s }; }); };

  async function region(slug, kilde, re) {
    const html = await hent(kilde);
    const filer = new Map([...html.matchAll(re)].map((x) => [x[2], x[1]]));
    for (const { id, s } of regionIder(slug)) {
      const sti = findFoto(s, filer);
      if (!sti) { mangler.push(`${id} (intet foto hos regionen)`); continue; }
      await tag(id, new URL(sti, kilde).href, KREDIT[slug]);
    }
  }
  if (skal("region-midtjylland")) await region("region-midtjylland", "https://www.rm.dk/politik/udvalg-og-modefora/politiske-udvalg/regionsradet/regionsradets-medlemmer/",
    /src="(\/siteassets\/[^"?]*\/squared\/([a-z0-9-]+?)-sq(?:d|-ny)?\.jpg)/g);
  if (skal("region-syddanmark")) await region("region-syddanmark", "https://regionsyddanmark.dk/om-region-syddanmark/presse-og-nyheder/pressefoto/regionsradets-medlemmer",
    /(\/media\/[a-z0-9]+\/([a-z0-9-]+)\.(?:png|jpe?g))/g);

  await rm(TMP, { recursive: true, force: true });
  await writeFile(KORT, JSON.stringify(Object.fromEntries(Object.entries(fotos).sort()), null, 1) + "\n");
  console.log(`Fotos: ${Object.keys(fotos).length} i alt.`);
  if (mangler.length) console.log(`Uden foto (${mangler.length}):\n  ${mangler.join("\n  ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
