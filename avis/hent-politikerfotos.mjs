// Henter politikernes fotos fra de institutioner, der har sagt ja (Asger 16/12-2026, "A": kreditlinje under hvert foto).
// Tilladelserne står i hjernens billedtilladelser.csv:
//   Folketinget (presse) 14/12: alle folketingsmedlemmers billeder, når Folketinget krediteres
//   Region Midtjylland 15/12: regionsrådets medlemmer, kredit "Region Midtjylland"
//   Region Syddanmark 15/12: regionsrådets medlemmer, kredit "Foto: Maria Tuxen Hedegaard"
//   Region Østdanmark 15/12: regionsrådets medlemmer, kredit "Region Østdanmark" (medlemssiden flyttede 16/12)
//   Københavns Borgerrepræsentation 17/12: pressefotoet under hvert medlems profil på kk.dk, kredit "Foto: Claudia Dons"
//   Folketingsmedlemmer, der selv har sendt et foto, og ministeriernes pressefotos, hvor siden tillader det (EGNE herunder)
// Region Nordjylland venter på svar: ingen fotos derfra. Kreditlinjen begynder altid med "Foto:".
//
// ft.dk viser en Cloudflare-robotkontrol, når billederne hentes automatisk (18/12-2026). Den omgås ikke, så "ft"
// virker kun, hvis ft.dk åbner for det igen; ellers springes medlemmerne over og står i listen "Uden foto".
//
// Kører på Mac'en (sips og cwebp), ikke i robotten: fotos skifter sjældent, så de lægges i git.
// Skriver assets/politikere/foto/<id>.webp (240×240, beskåret fra toppen) og assets/politikere/fotos.json
// ({ id: { fil, kredit } }), som avis/politikere.mjs læser.
//
// Kald: node avis/hent-politikerfotos.mjs [ft] [ft-egne] [kbh] [region-midtjylland] [region-syddanmark] [region-oestdanmark]
//   ft-egne læser de tilsendte filer fra mappen i FOTO_SVAR (de ligger ikke i git).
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
  "region-oestdanmark": "Foto: Region Østdanmark",
  kbh: "Foto: Claudia Dons",
};

// Folketingsmedlemmer, der selv har sagt ja (billedtilladelser.csv): fil er det tilsendte foto, url ministeriets pressefoto.
// Asger 19/12-2026: de tilsendte uden kreditering får "Foto: Privat"; Lidegaard får fotografen, ministeriet skrev.
// Ministeriernes fotos kun, hvor siden selv giver lov og kreditten: Kulturministeriet ("Ved brug af billederne skal
// fotografen Mew krediteres") og Justitsministeriet (pressebilleder til download, "Foto: Morten Fauerby Montgomery").
// Udenrigsministeriets mediebibliotek viser hverken fotograf eller retningslinjer ved Løkkes fotos, så han er ikke med.
export const EGNE = [
  { navn: "Mohammad Rona", fil: "mohammad-rona.jpg", kredit: "Foto: Moderaterne" },
  { navn: "Lise Bertelsen", fil: "lise-bertelsen.jpg", kredit: "Foto: Det Konservative Folkeparti" },
  { navn: "Jens Meilvang", fil: "jens-meilvang.jpg", kredit: "Foto: Privat", udsnit: [0.27, 0.018, 0.35] },
  { navn: "Frida Bruun", fil: "frida-bruun.png", kredit: "Foto: Privat" },
  { navn: "Pernille Vermund", fil: "pernille-vermund.jpg", kredit: "Foto: Privat" },
  { navn: "Christian Vigilius", fil: "christian-vigilius.jpg", kredit: "Foto: Privat" },
  { navn: "Anders Storgaard", fil: "anders-storgaard.jpg", kredit: "Foto: Privat", udsnit: [0.145, 0.0075, 0.65] },
  { navn: "Martin Lidegaard", fil: "martin-lidegaard.jpg", kredit: "Foto: Maja Mohr Mortensen" },
  { navn: "Zenia Stampe", url: "https://kum.dk/fileadmin/_processed_/4/8/csm_Zenia_Stampe-fotograf_Mew_243_a4c434df6a.jpg", kredit: "Foto: Mew", udsnit: [0.295, 0.159, 0.45] },
  { navn: "Nicolai Wammen", url: "https://www.justitsministeriet.dk/wp-content/uploads/2026/11/ONT7140.jpg", kredit: "Foto: Morten Fauerby Montgomery", udsnit: [0.246, 0.231, 0.6] },
];

// Borgerrepræsentationen: medlemssiden på kk.dk har et afsnit "Pressefoto" med et link til fotoet i fuld størrelse
export function pressefoto(html) {
  const i = html.search(/<h2[^>]*>\s*Pressefoto\s*<\/h2>/i);
  if (i < 0) return null;
  const slut = html.indexOf("</section>", i);
  return html.slice(i, slut < 0 ? undefined : slut).match(/href="([^"]+\.(?:jpe?g|png))"/i)?.[1] || null;
}

async function hent(url, type = "text") {
  await sleep(PAUSE_MS);
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (r.headers.get("cf-mitigated")) throw Object.assign(new Error(`robotkontrol fra ${new URL(url).host}`), { robot: true });
  if (!r.ok) throw new Error(`${r.status} fra ${url}`);
  return type === "buf" ? Buffer.from(await r.arrayBuffer()) : r.text();
}

// Kvadrat fra toppen af et portræt (ansigtet sidder øverst), skaleret til STR×STR WebP
const TMP = join(tmpdir(), `sv-foto-${process.pid}`);
// udsnit: [x, y, side] som brøkdele af billedets bredde, når ansigtet ellers bliver for lille i cirklen (brede pressefotos)
async function gem(id, url, udsnit) {
  const buf = url.startsWith("fil:") ? await readFile(url.slice(4)) : await hent(url, "buf");
  await mkdir(TMP, { recursive: true });
  const raa = join(TMP, "raa");
  await writeFile(raa, buf);
  const ud = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", raa], { encoding: "utf8" });
  const b = Number(ud.match(/pixelWidth: (\d+)/)[1]), h = Number(ud.match(/pixelHeight: (\d+)/)[1]);
  let s = Math.min(b, h), x = Math.round((b - s) / 2), y = h > b ? Math.round((h - s) * 0.12) : 0;
  if (udsnit) [x, y, s] = udsnit.map((v) => Math.round(v * b));
  if (x < 0 || y < 0 || x + s > b || y + s > h) throw new Error(`udsnittet går uden for billedet (${b}×${h})`);
  const fil = `${id}.webp`;
  execFileSync("cwebp", ["-quiet", "-q", "80", "-crop", `${x}`, `${y}`, `${s}`, `${s}`, "-resize", `${STR}`, `${STR}`, raa, "-o", join(UD, fil)]);
  return fil;
}

// Regionernes filnavne staves ikke altid som navnet i medlemslisten ("soren" for Søren, "hofmann" for Hoffmann,
// "jacob" for Jakob, "sara-darling" for Sara Darling Jørgensen, "guel" for Gül). Sammenlign uden æ/ø/å-stavemåder, k/c og dobbelte
// bogstaver: først hele navnet, så for- og efternavn, så et filnavn på mindst to ord, der er starten af navnet.
// Kun et entydigt match bruges.
const naer = (s) => s.replace(/ue/g, "u").replace(/oe/g, "o").replace(/aa/g, "a").replace(/ae/g, "a").replace(/k/g, "c").replace(/([a-z])\1/g, "$1");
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

export const oestNoegle = (f) => navnSlug(decodeURIComponent(f).replace(/-region-oe[a-z]*$/, "").replace(/^(.+)-\1$/, "$1"));

async function main() {
  const fotos = existsSync(KORT) ? JSON.parse(await readFile(KORT, "utf8")) : {};
  const mangler = [];
  let robot = false; // stop ved første robotkontrol i stedet for at blive ved med at banke på
  async function tag(id, url, kredit, udsnit) {
    try { fotos[id] = { fil: await gem(id, url, udsnit), kredit }; }
    catch (e) { if (e.robot) robot = true; mangler.push(`${id} (${e.message})`); }
  }
  await mkdir(UD, { recursive: true });

  if (skal("ft")) {
    const ft = JSON.parse(await readFile(join(DATA, "ft.json"), "utf8"));
    for (const m of ft.medlemmer) {
      if (robot) { mangler.push(`${m.id} ${m.navn} (springes over efter robotkontrol)`); continue; }
      const a = JSON.parse(await hent(`https://oda.ft.dk/api/Akt%C3%B8r(${m.oda})?$format=json`));
      const url = (a.biografi || "").match(/<pictureMiRes>([^<]+)<\/pictureMiRes>/)?.[1];
      if (!url || !/^https:\/\/www\.ft\.dk\//.test(url)) { mangler.push(`${m.id} ${m.navn} (intet foto i biografien)`); continue; }
      await tag(m.id, url, KREDIT.ft);
    }
  }

  const reg = JSON.parse(await readFile(join(DATA, "regioner.json"), "utf8")).regioner;
  // Samme id som avis/politikere.mjs giver regionspolitikerne: `${region}-${navnSlug(navn)}`, "-2" ved navnesammenfald
  const regionIder = (slug) => { const brugt = new Set(); return reg[slug].medlemmer.map((m) => { let s = navnSlug(m.navn); while (brugt.has(s)) s += "-2"; brugt.add(s); return { m, id: `${slug}-${s}`, s }; }); };

  async function region(slug, kilde, re, noegle = (x) => x) {
    const html = await hent(kilde);
    const filer = new Map([...html.matchAll(re)].map((x) => [noegle(x[2]), x[1]]));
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
  // Filnavnene hedder "<navn>-region-oestdanmark.jpg" (af og til stavet "oestdanmarl" eller "oestdamark")
  if (skal("region-oestdanmark")) await region("region-oestdanmark", "https://www.regionoest.dk/politik/politiske-udvalg/regionsraadet/regionsraadets-medlemmer",
    /(https:\/\/[a-z0-9.-]+\/media\/[a-z0-9]+\/([^"?&/]+?)\.jpe?g)/g, oestNoegle);

  if (skal("kbh")) {
    const kbh = JSON.parse(await readFile(join(DATA, "kbh.json"), "utf8"));
    for (const m of kbh.medlemmer) {
      if (!m.url) { mangler.push(`${m.id} (ingen side på kk.dk)`); continue; }
      try {
        const sti = pressefoto(await hent(m.url));
        if (!sti) { mangler.push(`${m.id} (intet pressefoto på kk.dk)`); continue; }
        await tag(m.id, new URL(sti, m.url).href, KREDIT.kbh);
      } catch (e) { mangler.push(`${m.id} (${e.message})`); }
    }
  }

  if (hvad.includes("ft-egne")) {
    const mappe = process.env.FOTO_SVAR;
    if (!mappe) throw new Error("Sæt FOTO_SVAR til mappen med de tilsendte fotos");
    const ft = JSON.parse(await readFile(join(DATA, "ft.json"), "utf8"));
    for (const e of EGNE) {
      const m = ft.medlemmer.filter((x) => x.navn === e.navn);
      if (m.length !== 1) { mangler.push(`${e.navn} (${m.length} folketingsmedlemmer med det navn)`); continue; }
      await tag(m[0].id, e.url || `fil:${join(mappe, e.fil)}`, e.kredit, e.udsnit);
    }
  }

  await rm(TMP, { recursive: true, force: true });
  await writeFile(KORT, JSON.stringify(Object.fromEntries(Object.entries(fotos).sort()), null, 1) + "\n");
  console.log(`Fotos: ${Object.keys(fotos).length} i alt.`);
  if (mangler.length) console.log(`Uden foto (${mangler.length}):\n  ${mangler.join("\n  ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
