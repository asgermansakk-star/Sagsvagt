// Politikernes egne udtalelser om sagerne (Asger 14/12-2026: "under sagerne hvis de har sagt noget", fx da SF talte om
// krydstogtafgiften og turismen i København). Kilden er partigruppernes pressemeddelelser i Københavns Borgerrepræsentation,
// som de selv udsender gennem Ritzau (via.ritzau.dk, ét nyhedsrum pr. parti med åbent RSS). Ingen AI og ingen betaling:
//   1) hent hvert partis RSS (de seneste ca. 25), og for nye meddelelser selve siden for at finde de navngivne politikere,
//   2) gem dem i data/politikere/udtalelser-kbh.json (nye lægges til, gamle bliver),
//   3) koblingen til sagerne sker på sagssiden (se koblUdtalelser nedenfor): fælles sjældne ord i titlen og teksten.
// Vi viser kun titel, dato, parti, navne og en kort indledning med link til hele meddelelsen hos Ritzau.
//
// Kør: node avis/udtalelser.mjs
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ROD = join(import.meta.dirname, "..");
const FIL = join(ROD, "data", "politikere", "udtalelser-kbh.json");
export const RITZAU_KBH = {
  13563167: "Enhedslisten", 13563168: "Socialistisk Folkeparti", 13563169: "Socialdemokratiet", 13563170: "Det Konservative Folkeparti",
  13563171: "Radikale Venstre", 13563172: "Venstre", 13563173: "Liberal Alliance", 13563174: "Alternativet",
  13563175: "Dansk Folkeparti", 13563176: "Frie Grønne",
};
const UA = { "user-agent": "Sagsvagt (sagsvagt.dk)" };
const ent = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();
const tag = (x, t) => ent((x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1] || "");

export async function laesUdtalelser() {
  try { return JSON.parse(await readFile(FIL, "utf8")); } catch { return { hentet: "", kilde: "via.ritzau.dk", meddelelser: [] }; }
}

async function hent() {
  const data = await laesUdtalelser();
  const kendte = new Map(data.meddelelser.map((m) => [m.id, m]));
  const medlemmer = JSON.parse(await readFile(join(ROD, "data", "politikere", "kbh.json"), "utf8")).medlemmer;
  let nye = 0;
  for (const [pid, parti] of Object.entries(RITZAU_KBH)) {
    const r = await fetch(`https://via.ritzau.dk/rss/releases/latest?publisherId=${pid}&lang=da`, { headers: UA });
    if (!r.ok) { console.warn(`${parti}: RSS svarede ${r.status}`); continue; }
    for (const it of (await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []) {
      const link = tag(it, "link"), id = (link.match(/pressemeddelelse\/(\d+)/) || [])[1];
      if (!id || kendte.has(id)) continue;
      const side = await fetch(link, { headers: UA }).then((x) => (x.ok ? x.text() : "")).catch(() => "");
      // Selve meddelelsen ligger som base64-kodet JSON i siden (window.__INITIAL_STATE__). Kun indledning, brødtekst og
      // kontaktpersoner bruges, ikke resten af siden, hvor Ritzau også viser andre partiers meddelelser.
      let v = {};
      try { v = JSON.parse(decodeURIComponent(Buffer.from(side.match(/__INITIAL_STATE__ = '([^']+)'/)[1], "base64").toString("latin1"))).release[id].versions.da; } catch {}
      const ren = (h) => ent(String(h || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      const tekst = `${ren(v.leadtext)} ${ren(v.body?.complete)} ${(v.contacts?.cards || []).map((c) => c.name).join(" ")}`;
      const beskr = ren(v.metadescription) || ren(v.leadtext) || tag(it, "description");
      kendte.set(id, {
        id, parti, titel: tag(it, "title"), dato: new Date(tag(it, "pubDate")).toISOString().slice(0, 10), link: link.replace(/\?.*$/, ""),
        indledning: beskr, navne: medlemmer.filter((m) => tekst.includes(m.navn)).map((m) => m.id),
      });
      nye++;
      await new Promise((ok) => setTimeout(ok, 400)); // skån Ritzau
    }
  }
  data.meddelelser = [...kendte.values()].sort((a, b) => b.dato.localeCompare(a.dato));
  data.hentet = new Date().toISOString();
  await writeFile(FIL, JSON.stringify(data, null, 1) + "\n");
  console.log(`Udtalelser: ${nye} nye, ${data.meddelelser.length} i alt`);
}

// Kobl meddelelser til en sag: sjældne ord, som både sagen og meddelelsens titel og indledning bruger (ikke resten af siden,
// som også rummer Ritzaus menu og andre meddelelser), inden for 90 dage før til 45 dage efter mødet. Ordenes vægt er deres
// sjældenhed blandt alle sager (idf). Mindst ét af ordene skal stå i sagens titel, og mindst to forskellige sjældne ord skal være fælles.
const STOP = new Set("københavn københavns københavnske københavnerne københavnernes millioner milliarder kommune kommunens borgerrepræsentationen borgerrepræsentation forslag forslaget partiet politisk politiske ordfører borgere borgerne skal derfor gruppe gruppen pressemeddelelse udvalget udvalg mødet møde flertal sammen mener siger samtidig blandt allerede mellem efter gennem nemlig andre alle meget herunder bliver blevet kunne skulle derudover ligesom imidlertid desuden sagsvagt sagen behandling beslutning indstilling forvaltningen forvaltningens".split(" "));
// Partiernes og politikernes navne kobler ikke en sag (de står i næsten alle meddelelser)
const NAVNEORD = new Set([...Object.values(RITZAU_KBH).join(" ").toLowerCase().split(/\s+/), "konservative", "radikale", "enhedslistens", "alternativets", "venstres", "socialdemokratiets", "folkepartis", "liberal", "alliance", "grønnes"]);
// navne: politikernes navne, så "Line Barfod jubler over …" ikke kobles til en sag, fordi hun også er nævnt i den
export function lavKobler(alleSager, navne = []) {
  const df = new Map(), N = alleSager.length || 1;
  const NAVNE = new Set(navne.flatMap((n) => n.toLowerCase().split(/\s+/).flatMap((w) => [w, ...w.split("-")])));
  const ordI = (s) => new Set((s.match(/[a-zæøåé-]{6,}/gi) || []).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w)));
  for (const s of alleSager) for (const w of ordI(`${s.titel} ${(s.afsnit || []).map((a) => a.tekst).join(" ").slice(0, 3000)}`)) df.set(w, (df.get(w) || 0) + 1);
  const idf = (w) => Math.log(N / (1 + (df.get(w) || 0)));
  return (sag, meddelelser) => {
    const titel = ordI(sag.titel), krop = ordI((sag.afsnit || []).map((a) => a.tekst).join(" ").slice(0, 3000));
    const t0 = Date.parse(sag.dato);
    return meddelelser.map((m) => {
      const d = (Date.parse(m.dato) - t0) / 864e5;
      if (d < -90 || d > 45) return null;
      let point = 0, iTitel = 0; const faelles = [];
      for (const w of ordI(`${m.titel} ${m.indledning}`)) {
        if (NAVNEORD.has(w) || NAVNE.has(w) || idf(w) < 3.5) continue;
        const v = titel.has(w) ? 3 : krop.has(w) ? 1 : 0;
        if (v) { point += v * idf(w); faelles.push(w); iTitel += titel.has(w); }
      }
      const stammer = new Set(faelles.map((w) => w.slice(0, 7))); // "folkeskole" og "folkeskoler" er ét ord
      return iTitel && stammer.size >= 2 && point >= 30 ? { ...m, point: Math.round(point), faelles } : null;
    }).filter(Boolean).sort((a, b) => b.point - a.point).slice(0, 4);
  };
}

if (process.argv[1] === import.meta.filename) await hent();
