// Billedet øverst på sagen (Asger 21/12-2026: "Hvis der er nyheder du føler du ikke kan benytte dig af nogle af disse
// billeder, så søg først online om der er noget du kan bruge der er gratis at benytte sig af, ellers så skriv det på en
// billede liste og tilføj et billede af et kort over stedet istedet"). Fast regel pr. sag:
//   Først avisens egen tegning af netop den sag (avis/tegninger.mjs, Asger 28/12-2026).
//   0. Plankortet (lokalplanens grænse) står først, som før: det er oplysning, ikke pynt.
//   1. Et af Asgers fotos (Foto: Sagsvagt, identitet/fotos-sagsvagt.json): stedfotoet, hvis sagen handler om et sted, et
//      af fotoene viser; ellers emnefotoet, når sagen ikke har et bestemt sted. Uden for København bruges fotos af
//      genkendelige københavnske steder (landemaerker) ikke som emnefoto.
//   2. Har sagen et bestemt sted, som Asgers fotos ikke viser: et frit billede fra Wikimedia Commons, hvis det er fundet
//      og tjekket (identitet/billeder-sager.json, status "godkendt", laves af avis/hent-frie-billeder.mjs; robotten søger
//      aldrig selv online).
//   Fra 28/12-2026 er emnefotoet i punkt 1 ude i København, og to sager har aldrig det samme billede (eneret i avis/tegninger.mjs).
//   3. Ellers kortet over stedet (stedkortet, eller kommunens natkort, når der intet sted er), og sagen kommer på
//      billedlisten (identitet/billedliste.md), så Asger kan fotografere stedet på næste fototur.
import { readFileSync, existsSync } from "node:fs";
import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import jpeg from "jpeg-js";
import { skalerNed } from "./smaabilleder.mjs";
import { eneret } from "./tegninger.mjs";

const slugFoto = (n) => n.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const laes = (sti, std) => { try { return JSON.parse(readFileSync(sti, "utf8")); } catch { return std; } };
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Hvad Asger skal fotografere, ud fra stedets type i OpenStreetMap (avis/steder-koordinater.json)
const HVAD = [
  [/quarter|neighbourhood|suburb|village|hamlet|town|city/, "kvarteret set fra en typisk gade eller plads"],
  [/bridge/, "broen set fra siden, fra kajen eller fortovet"],
  [/harbour|marina|pier|quay/, "havnen eller kajen set fra land"],
  [/school|college|university|kindergarten/, "skolen eller institutionen udefra, fra fortovet"],
  [/park|recreation_ground|garden|nature_reserve|wood|forest|meadow|grass|wetland|water|lake/, "et bredt billede af området, gerne med en sti eller kant, der viser stedet"],
  [/residential|primary|secondary|tertiary|street|pedestrian|living_street|unclassified|road|service/, "gaden set langs med fra et hjørne"],
  [/square|marketplace|plaza/, "pladsen set fra en af siderne"],
  [/station|halt|platform|railway/, "stationen eller banen set fra offentlig vej"],
  [/sports|pitch|stadium|sports_centre/, "anlægget set udefra"],
  [/library|community_centre|arts_centre|place_of_worship|townhall/, "bygningen udefra"],
];
const hvadFor = (type = "") => (HVAD.find(([re]) => re.test(type)) || [null, "stedet set fra gaden"])[1] + ", uden tydelige ansigter og nummerplader";

/**
 * @returns {{ valg: Function, figur: Function, skrivListe: Function, fordeling: Function }}
 */
export function lavBilledvalg({ ROD, tegninger = new Map(), karakter = () => 1, plankort, stedKort, stederFor, erKK, KOMMUNE, emneId, emneFil, KORTKILDE = "Kort: © OpenStreetMap-bidragydere" }) {
  const FOTOS = laes(join(ROD, "identitet", "fotos-sagsvagt.json"), { emner: {}, steder: {}, landemaerker: [] });
  const FRI = laes(join(ROD, "identitet", "billeder-sager.json"), { steder: {} });
  const KOORD = laes(join(ROD, "avis", "steder-koordinater.json"), {});
  const LANDEMAERKE = new Set(FOTOS.landemaerker || []);
  const stedFotos = Object.entries(FOTOS.steder || {}).map(([foto, navne]) => ({
    foto, fil: `assets/fotos/sted/${slugFoto(foto)}.jpg`, re: new RegExp(`(?<![A-Za-zÆØÅæøå])(?:${navne.map(reEsc).join("|")})(?![A-Za-zÆØÅæøå])`),
  })).filter((x) => existsSync(join(ROD, x.fil)));
  const kode = (s) => (erKK(s) ? 101 : KOMMUNE[s.kommune]?.kode);
  const kommuneSlug = (s) => (erKK(s) ? "koebenhavn" : KOMMUNE[s.kommune]?.slug);
  const kommuneNavn = (s) => (erKK(s) ? "København" : s.kommune);
  const liste = new Map(); // nøgle → { sted, kommune, adresse, hvad, sager: [] }
  const tilListe = (noegle, l, s) => { if (!liste.has(noegle)) liste.set(noegle, { noegle, ...l, sager: [] }); liste.get(noegle).sager.push(s); };
  const cache = new Map(), natkort = new Set();

  const INTET = { type: "intet", fil: "" };
  function valg(s) {
    if (cache.has(s.id)) return cache.get(s.id);
    const v = vaelg(s); cache.set(s.id, v); return v;
  }
  function vaelg(s) {
    const tg = tegninger.get(s.id);
    if (tg) return { type: "tegning", fil: tg.fil, kredit: "Tegning: Sagsvagt" };
    const pk = plankort.get(s.id);
    if (pk?.fil) return { type: "plan", fil: pk.fil };
    const sk = stedKort.get(s.id), navne = [...(stederFor(s) || []), ...(sk?.sted ? [sk.sted] : [])];
    if (sk?.stor && sk.fil) return { type: "kort", fil: sk.fil, sted: sk.sted, kredit: `${sk.sted}. Tegning: Sagsvagt. ${KORTKILDE}` }; // sagens eget tegnede kort
    // 1a. Asgers foto af netop det sted (stednavnet i sagens steder eller i titlen)
    const tekst = [...navne, s.titel || "", s.kommunensTitel || ""].join(" | ");
    const sf = stedFotos.find((x) => x.re.test(tekst));
    if (sf && (erKK(s) || !LANDEMAERKE.has(sf.foto) || sf.foto === "Sneglen")) return { type: "asger", fil: sf.fil, foto: sf.foto, kredit: "Foto: Sagsvagt" };
    // 2. Et bestemt sted, som Asgers fotos ikke viser: frit billede, hvis det er tjekket, ellers kortet og billedlisten
    if (sk) {
      const n = `${kode(s)}|${sk.sted}`, fri = FRI.steder?.[n], k = KOORD[n] || {};
      if (fri?.status === "godkendt" && fri.fil && existsSync(join(ROD, fri.fil))) return { type: "fri", fil: fri.fil, fri, kredit: friKredit(fri), sted: sk.sted };
      tilListe(n, { sted: sk.sted, kommune: kommuneNavn(s), adresse: fri?.adresse || "", lat: sk.lat, lon: sk.lon, osm: k.type || "", soeg: "sted", hvad: hvadFor(k.type) }, s);
      if (sk.fil) return { type: "kort", fil: sk.fil, sted: sk.sted, kredit: `${sk.sted} på kortet. ${KORTKILDE} · Sagsvagt` };
    }
    // 1b. København: intet billede, til sagen har fået sin egen tegning. De lukkede kommuner beholder deres emnefotos, til de åbner
    if (erKK(s)) return INTET;
    const id = emneId(s), fil = emneFil(s), m = fil.match(/\/([a-z]+)(?:-(\d))?\.jpg$/), l = FOTOS.emner?.[id] || [];
    const foto = l[(m?.[2] ? +m[2] : 1) - 1];
    if (erKK(s) || !LANDEMAERKE.has(foto)) return { type: "asger", fil, foto, kredit: "Foto: Sagsvagt" };
    const alm = l.findIndex((f) => !LANDEMAERKE.has(f));
    if (alm >= 0) return { type: "asger", fil: `assets/emner/${id}${alm ? `-${alm + 1}` : ""}.jpg`, foto: l[alm], kredit: "Foto: Sagsvagt" };
    // 2/3. Intet af Asgers fotos passer (budget og erhverv uden for København): rådhusets frie billede, ellers kommunens natkort,
    // og rådhuset kommer på billedlisten
    const rn = `raadhus|${s.kommune}`, fri = FRI.steder?.[rn];
    if (fri?.status === "godkendt" && fri.fil && existsSync(join(ROD, fri.fil))) return { type: "fri", fil: fri.fil, fri, kredit: friKredit(fri), sted: `${s.kommune} Rådhus` };
    const ks = kommuneSlug(s), nk = ks && existsSync(join(ROD, "assets", "natkort", `${ks}.jpg`)) && `assets/natkort/16x9/${ks}.jpg`;
    tilListe(rn, { sted: `${s.kommune} Rådhus`, kommune: kommuneNavn(s), adresse: "", soeg: "raadhus", hvad: `rådhuset udefra (til sager om ${emneNavn(id).toLowerCase()}), uden tydelige ansigter og nummerplader` }, s);
    if (nk) { natkort.add(ks); return { type: "kort", fil: nk, kredit: `${s.kommune} på kortet. ${KORTKILDE} · Sagsvagt` }; }
    return { type: "asger", fil, foto, kredit: "Foto: Sagsvagt" };
  }
  const EMNENAVN = { trafik: "Trafik", bolig: "Boliger", byggeri: "Byggeri", klima: "Klima og grønt", skole: "Skoler og børn", budget: "Budget og økonomi", affald: "Affald", social: "Det sociale", kultur: "Kultur og fritid", aeldre: "Ældre og sundhed", unge: "Unge og uddannelse", erhverv: "Erhverv og job", generel: "Generelt" };
  const emneNavn = (id) => EMNENAVN[id] || id;

  // Alt-teksten siger, hvad billedet viser: stedet, Asgers eget navn for fotoet eller kommunen på kortet
  const altTekst = (v, s) => v.type === "fri" ? v.sted : v.type === "asger" ? (v.foto || "").replace("Laventkaj", "Levantkaj").replace("lejeplads", "legeplads").replace(/ \d$/, "") : `Kort over ${s.kommune}`;

  // Figuren på sagssiden for fotos (Asgers og de frie); kortene har deres egne figurer (stedkort.mjs, plankort.mjs)
  function figur(s, rod, esc) {
    const v = valg(s);
    if (v.type !== "asger" && v.type !== "fri" && !(v.type === "kort" && /natkort/.test(v.fil))) return "";
    const st = v.type === "kort" ? ' class="emne-figur natkort-figur"' : ' class="emne-figur"';
    const kredit = v.type === "fri" ? friKreditHtml(v.fri, esc) : esc(v.kredit);
    return `<figure${st}><img class="emnebillede" src="${rod}${esc(v.fil)}" width="1200" height="674" alt="${esc(altTekst(v, s))}"><figcaption>${kredit}</figcaption></figure>`;
  }

  // Billedlisten til Asgers næste fototur: ét punkt pr. sted, flest sager først
  async function skrivListe(IDAG, sagUrl) {
    const l = [...liste.values()].map((x) => ({ ...x, sager: x.sager.sort((a, b) => (b.dato || "").localeCompare(a.dato || "")) }))
      .sort((a, b) => b.sager.length - a.sager.length || (b.sager[0].dato || "").localeCompare(a.sager[0].dato || ""));
    const linje = (x) => {
      const s = x.sager[0], adr = x.adresse || (x.lat ? `[${x.lat.toFixed(5)}, ${x.lon.toFixed(5)}](https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=17/${x.lat}/${x.lon})` : `rådhuset i ${x.kommune} Kommune`);
      return `- **${x.sted}** (${x.kommune}) · ${adr} · ${x.sager.length} ${x.sager.length === 1 ? "sag" : "sager"}, nyeste: [${s.titel}](https://sagsvagt.dk/${sagUrl(s)}) (${s.dato}) · Fotografér: ${x.hvad}`;
    };
    const tekst = `# Billedliste til næste fototur\n\nSager, som hverken Asgers fotos eller et tjekket frit billede passer til; de har et kort over stedet i stedet.\nLaves af avis/byg.mjs (avis/billedvalg.mjs) ved hver kørsel, ${IDAG}. Når et sted er fotograferet: læg fotoet i\nassets/fotos/sted/ og stednavnet under "steder" i identitet/fotos-sagsvagt.json.\n\n${l.length} steder · ${l.reduce((n, x) => n + x.sager.length, 0)} sager\n\n${l.map(linje).join("\n")}\n`;
    await writeFile(join(ROD, "identitet", "billedliste.md"), tekst);
    // Samme liste til avis/hent-frie-billeder.mjs, som søger frie billeder til stederne (kun når den køres med hånden)
    await writeFile(join(ROD, "identitet", "billedliste.json"), JSON.stringify(l.map(({ sager, ...x }) => ({ ...x, sager: sager.length, nyeste: sager[0].dato })), null, 1) + "\n");
    return l;
  }
  const fordeling = (sager) => sager.reduce((t, s) => { const v = valg(s).type; t[v] = (t[v] || 0) + 1; return t; }, {});
  // Vælger billede til alle sager og laver de kommunekort i 16:9 (1200×674, fra assets/natkort/), som mangler
  async function forbered(sager) {
    for (const s of sager) valg(s);
    const kbh = sager.filter(erKK), alene = eneret(kbh, (s) => valg(s).fil, karakter);
    for (const s of kbh) if (!alene.has(s)) cache.set(s.id, INTET);
    let nye = 0;
    for (const ks of natkort) {
      const til = join(ROD, "assets", "natkort", "16x9", `${ks}.jpg`);
      if (existsSync(til)) continue;
      const b = jpeg.decode(readFileSync(join(ROD, "assets", "natkort", `${ks}.jpg`)), { useTArray: true, maxMemoryUsageInMB: 256 });
      const bw = Math.min(b.width, Math.round((b.height * 1200) / 674)), bh = Math.round((bw * 674) / 1200), x0 = (b.width - bw) >> 1, y0 = (b.height - bh) >> 1;
      const ud = Buffer.alloc(bw * bh * 4);
      for (let y = 0; y < bh; y++) b.data.subarray(((y0 + y) * b.width + x0) * 4, ((y0 + y) * b.width + x0 + bw) * 4).forEach((v, i) => { ud[y * bw * 4 + i] = v; });
      await mkdir(dirname(til), { recursive: true });
      const sk = skalerNed({ data: ud, width: bw, height: bh }, 1200), H = 674, ny = Buffer.alloc(1200 * H * 4); // afrunding: præcis 674 rækker
      for (let y = 0; y < H; y++) sk.data.copy(ny, y * 4800, Math.min(y, sk.height - 1) * 4800, (Math.min(y, sk.height - 1) + 1) * 4800);
      await writeFile(til, jpeg.encode({ data: ny, width: 1200, height: H }, 74).data);
      nye++;
    }
    if (nye) console.log(`${nye} kommunekort i 16:9 til sager uden foto (assets/natkort/16x9/)`);
  }
  // Kreditten til sager.json (bk), når billedet er et frit billede; forsiden (avis/samlet.mjs) samler dem nederst
  const kredit = (s) => { const v = valg(s); return v.type === "fri" ? { fotograf: v.fri.fotograf, licens: v.fri.licens, licensUrl: v.fri.licensUrl || "", kilde: v.fri.kilde } : undefined; };
  return { valg, figur, skrivListe, fordeling, kredit, forbered };
}

// Kreditten under et frit billede: fotograf, licens (med link, som CC BY og CC BY-SA kræver) og kilden
export const friKredit = (f) => `Foto: ${f.fotograf || "ukendt fotograf"}, ${f.licens}, via Wikimedia Commons`;
export const friKreditHtml = (f, esc) => `Foto: <a href="${esc(f.kilde)}" rel="noopener nofollow">${esc(f.fotograf || "ukendt fotograf")}</a>, ${f.licensUrl ? `<a href="${esc(f.licensUrl)}" rel="noopener nofollow license">${esc(f.licens)}</a>` : esc(f.licens)}, via Wikimedia Commons${f.beskaaret ? ". Beskåret" : ""}`;
