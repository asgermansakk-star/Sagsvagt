// "For og imod" og "Hvad betyder det for dig?" på sagssiden.
//
// Teksterne ligger i avis/perspektiv.json, én pr. sag. De skrives af Claude (AI) ud fra kommunens egen tekst:
//   - enten i Claude Code (som forenklet.json), eller
//   - automatisk i GitHub Actions med Claude Sonnet 5.5, når hemmeligheden RELEVANS_NOEGLE er sat (node avis/perspektiv.mjs,
//     se avis/claude.mjs). Asger sagde ja 27/10; loftet er 10 sager pr. kørsel (ca. 0,10 dollar), styret af PERSPEKTIV_MAKS.
// Som forenklet.json vises en tekst kun, når sagen stadig har samme type (dagsorden/referat), som da den blev skrevet.
//
// Neutralitet: hvert argument har et grundlag. "sagen" = står i kommunens tekst (forvaltningen, høringssvar, økonomi).
// "partier" = et parti eller medlem har sagt det i referatet. "debatten" = et almindeligt argument, sagen ikke selv
// nævner; dem markerer siden tydeligt, og der skal være lige mange for og imod af dem.
// Dækning (Asger 8/11): hvert argument fra sagen eller referatet har et ordret citat ("daekning"), som scriptet tjekker står
// i sagens tekst; ellers smides argumentet væk. Nævner et argument et alternativ, skal det sige, hvad alternativet er.
// Kravet gælder tekster skrevet fra 8/11 ("v": 2); de ældre vises uændret og skrives ikke om (Asger 8/11).
//
// Kør: node avis/perspektiv.mjs                 (skriv nye med Claude API; kræver RELEVANS_NOEGLE)
//      MAKS=20 node avis/perspektiv.mjs         (højst 20 sager i denne kørsel, standard 10)
//      node avis/perspektiv.mjs --udtraek 25    (skriv de 25 vigtigste sager uden tekst til avis/perspektiv-koe.json)
import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { klient, opsaetningsfejl, pris } from "./claude.mjs";
import { sagErAaben } from "./aabning.mjs";
import { retDobbelt } from "./tekst.mjs";

const DIR = import.meta.dirname, ROD = join(DIR, "..");
const FIL = join(DIR, "perspektiv.json");
const MODEL = process.env.PERSPEKTIV_MODEL || "claude-sonnet-5-5";
const MAKS = Number(process.env.MAKS || 10);

export async function laesPerspektiv() {
  try { return JSON.parse((await readFile(FIL, "utf8")).replace(/(?<=")[^"\\]{3,}(?=")/g, retDobbelt)).sager || {}; } catch { return {}; }
}

// ---------- Visning (bruges af byg.mjs) ----------
const GRUNDLAG = { sagen: "Fra sagen", partier: "Fra referatet", debatten: "Almindeligt argument" }; // ikke "Fra debatten": det lød som noget, der blev sagt i salen
// Sagssiden (avis/sagsside.mjs) sætter "Hvad betyder det for dig?" under Overblik og "For og imod" under Partier
export const hverdagBoks = (s, P, esc) => perspektivBokse(s, P, esc, "hverdag");
export const forImodBoks = (s, P, esc) => perspektivBokse(s, P, esc, "forImod");
export function perspektivBokse(s, P, esc, kun = "") {
  const p = P[s.id];
  if (!p || p.type !== s.type) return "";
  const arg = (a) => `<li><span class="fi-tekst">${esc(a.tekst)}</span>${a.daekning ? `<q class="fi-daekning">${esc(a.daekning)}</q>` : ""}${a.kilde || a.grundlag ? `<span class="fi-kilde${a.grundlag === "debatten" ? " debat" : ""}">${esc(a.grundlag === "debatten" ? GRUNDLAG.debatten : a.kilde || GRUNDLAG[a.grundlag] || "")}</span>` : ""}</li>`;
  const liste = (l, tom) => (l?.length ? `<ul>${l.map(arg).join("")}</ul>` : `<p class="fi-tom">${tom}</p>`);
  const debat = [...(p.for || []), ...(p.imod || [])].some((a) => a.grundlag === "debatten");
  const hverdag = p.hverdag ? `<section class="kf hverdag" aria-labelledby="hverdag-h">
          <h2 id="hverdag-h">Hvad betyder det for dig?</h2>
          <p class="hverdag-tekst">${esc(p.hverdag)}</p>
          ${p.berorer?.length ? `<p class="hverdag-hvem"><span>Berører især</span> ${p.berorer.map((b) => `<span class="hvem-tag">${esc(b)}</span>`).join(" ")}</p>` : ""}
        </section>` : "";
  const forImod = (p.for?.length || p.imod?.length) ? `<section class="kf for-imod" aria-labelledby="fi-h">
          <h2 id="fi-h">For og imod${p.emne ? ` ${esc(p.emne)}` : ""}</h2>
          <div class="fi-grid">
            <div class="fi-for"><h3>For</h3>${liste(p.for, "Sagen nævner ingen argumenter for.")}</div>
            <div class="fi-imod"><h3>Imod</h3>${liste(p.imod, "Sagen nævner ingen argumenter imod.")}</div>
          </div>
          <p class="kf-mere">Argumenterne er samlet af Sagsvagt med hjælp fra AI ud fra kommunens egen tekst${debat ? '. Punkter mærket "Almindeligt argument" står ikke i sagen, men er skrevet af Sagsvagt med AI' : ""}. De er ikke Sagsvagts holdning. Læs hele sagen herunder.</p>
        </section>` : "";
  return kun === "hverdag" ? hverdag : kun === "forImod" ? forImod : hverdag + forImod;
}

// ---------- Udvælgelse ----------
const STOEJ = /^(\d+\.\s*)?(godkendelse af (dagsorden|referat)|eventuelt|meddelelser|orientering$|underskrift|spørgetid|kommende sager|næste møde|lukket punkt)/i;
const TOP = /(borgerrepræsentation|kommunalbestyrelse|byråd|økonomiudvalg)/i;
const laengde = (s) => (s.afsnit || []).reduce((n, a) => n + a.tekst.length, 0);

async function kandidater(P = {}) {
  const idag = new Date().toISOString().slice(0, 10);
  const fra = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
  const alle = [];
  // folketinget.json (avis/hent-ft.mjs) har ingen kommunesager
  for (const f of (await readdir(join(ROD, "data"))).filter((f) => f.endsWith(".json") && f !== "folketinget.json")) {
    for (const s of Object.values(JSON.parse(await readFile(join(ROD, "data", f), "utf8")).sager || {})) {
      if (!sagErAaben(s) || s.dato < fra || STOEJ.test(s.titel) || /fortrolig|lukket/i.test(s.titel) || laengde(s) < 700) continue;
      if (P[s.id]?.type === s.type) continue;
      // Vigtigst: byråd/økonomiudvalg, sager med økonomi og sager på vej (dagsordener), og lange sager
      const score = (TOP.test(s.udvalg) ? 3 : 1) + (s.dato >= idag ? 1 : 0) + Math.min(laengde(s) / 4000, 2) + (/mio\. kr|kr\./.test(JSON.stringify(s.afsnit)) ? 0.5 : 0);
      alle.push({ s, score });
    }
  }
  // Samme sag behandles i flere udvalg: tag kun den nyeste udgave af hver titel pr. kommune
  const set = new Set();
  return alle.sort((a, b) => b.score - a.score || b.s.dato.localeCompare(a.s.dato)).filter(({ s }) => {
    const k = `${s.kommune}|${s.titel.toLowerCase().replace(/^\d+\.\s*/, "")}`;
    return !set.has(k) && set.add(k);
  }).map(({ s }) => s);
}

const sagsTekst = (s) => `Kommune: ${s.kommune || "København"}\nUdvalg: ${s.udvalg}\nMøde: ${s.dato} (${s.type})\nTitel: ${s.titel}\n\n` +
  (s.afsnit || []).map((a) => `## ${a.titel}\n${a.tekst}`).join("\n\n").slice(0, 24000);

// ---------- Claude API ----------
const SYSTEM = `Du skriver for Sagsvagt, en partineutral, gratis avis om kommunalpolitik for almindelige borgere, også unge.
Du får én sag fra en kommunes dagsorden eller referat. Svar KUN med JSON i dette format:
{"hverdag": "...", "berorer": ["..."], "emne": "...", "for": [{"tekst": "...", "grundlag": "sagen|partier|debatten", "kilde": "...", "daekning": "..."}], "imod": [...]}

hverdag: 2-3 korte sætninger til borgeren i du-form om, hvad sagen konkret betyder i hverdagen: hvad ændrer sig, for hvem, hvornår, og hvad koster det, hvis sagen siger det. Brug tal og steder fra sagen. Skriv betinget, når det kun gælder nogle ("Bor du i …", "Har du børn i …"). Ændrer sagen intet, man mærker, så sig det ligeud og forklar med én sætning, hvad den handler om. Ingen gætterier om tal, der ikke står i sagen.
berorer: 1-4 korte grupper, der især berøres (fx "Børnefamilier i Vanløse", "Cyklister på Amagerbrogade"). Tom liste, hvis ingen særlige.
emne: kun når indstillingen er at sige nej til noget ("ikke genindføres", "afslag"): skriv på 1-4 ord med småt, hvad for og imod handler om, fx "gratis søndagsparkering", så læseren ikke tror, det er selve afvisningen. Argumenterne for skal så være for emnet. Ellers en tom streng.
for/imod: 2-4 argumenter hver vej, hver højst 35 ord, skrevet som en påstand ("Giver …", "Koster …"), ikke som et citat.
Peger et argument på et alternativ, et andet forslag, en sammenligning eller en følge ("det alternative forslag", "billigere end", "giver bedre forhold"), så skriv konkret, hvad alternativet er, og hvad forskellen er, fx "Forslaget om cykelsti i begge sider af Langebro ville give cyklister mere plads". Kan sagen ikke sige, hvad alternativet er, så udelad argumentet.
daekning: et ordret citat på højst 30 ord fra sagens tekst, som argumentet bygger på. Kopiér ordene præcis, som de står, uden at rette eller forkorte midt i. Ved grundlag "debatten" er daekning en tom streng. Findes der intet citat, der dækker påstanden, så udelad argumentet.
grundlag: "sagen" når argumentet står i kommunens tekst (forvaltningens begrundelse, høringssvar, risici, økonomi, fravalgte alternativer). "partier" når et parti eller medlem har sagt det i referatet (fx protokolbemærkning, ændringsforslag, stemmeforklaring); så er kilde partinavnet med bogstav, fx "Enhedslisten (Ø)". "debatten" kun når sagen ikke selv rummer argumenter den ene vej: et almindeligt, sagligt argument, som modstandere eller tilhængere typisk fremfører om den slags beslutninger. Brug "debatten" lige meget for og imod, og aldrig om personer.
kilde: kort, fx "Forvaltningen", "Høringssvar fra beboerne", "Økonomiafsnittet", "Socialdemokratiet (A)". For "debatten" skriv "Fra debatten".
Regler: Ingen holdning fra Sagsvagt. Ingen navne på privatpersoner. Ingen oplysninger, der ikke står i sagen, undtagen argumenter med grundlag "debatten". Er sagen ren administration (fx regnskab, udpegning), så giv højst ét argument hver vej og sig det i hverdag. Skriv enkelt dansk uden forvaltningssprog.`;

const ARGUMENT = {
  type: "object", additionalProperties: false, required: ["tekst", "grundlag", "kilde", "daekning"],
  properties: { tekst: { type: "string" }, grundlag: { type: "string", enum: ["sagen", "partier", "debatten"] }, kilde: { type: "string" }, daekning: { type: "string" } },
};
const SKEMA = {
  type: "object", additionalProperties: false, required: ["hverdag", "berorer", "emne", "for", "imod"],
  properties: { hverdag: { type: "string" }, berorer: { type: "array", items: { type: "string" } }, emne: { type: "string" }, for: { type: "array", items: ARGUMENT }, imod: { type: "array", items: ARGUMENT } },
};

async function spoerg(client, s, forbrug) {
  const svar = await client.messages.create({
    model: MODEL,
    max_tokens: 4000, // plads til adaptiv tænkning foran svaret
    output_config: { effort: "low", format: { type: "json_schema", schema: SKEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: sagsTekst(s) }],
  });
  forbrug.ind += svar.usage?.input_tokens || 0; forbrug.ud += svar.usage?.output_tokens || 0;
  if (svar.stop_reason === "refusal") throw new Error("afvist");
  if (svar.stop_reason === "max_tokens") throw new Error("svaret blev afkortet");
  const json = JSON.parse(svar.content.find((b) => b.type === "text")?.text || "{}");
  // Dækningen skal stå i sagen (bogstaver og tal sammenlignes, så tegnsætning og linjeskift ikke tæller); ellers ryger argumentet
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-zæøå0-9]+/g, " ").trim(), kilde = norm(sagsTekst(s));
  const daekket = (a) => a.grundlag === "debatten" || (norm(a.daekning).split(" ").length >= 4 && kilde.includes(norm(a.daekning)));
  const ren = (l) => (Array.isArray(l) ? l : []).filter((a) => a?.tekst && daekket(a)).slice(0, 4).map((a) => ({ tekst: String(a.tekst).trim(), grundlag: ["sagen", "partier", "debatten"].includes(a.grundlag) ? a.grundlag : "sagen", kilde: String(a.kilde || "").trim(), daekning: a.grundlag === "debatten" ? "" : String(a.daekning).trim() }));
  return { hverdag: String(json.hverdag || "").trim(), berorer: (json.berorer || []).slice(0, 4).map(String), ...(json.emne ? { emne: String(json.emne).trim().slice(0, 60) } : {}), for: ren(json.for), imod: ren(json.imod) };
}

async function gem(P) {
  const gammel = await readFile(FIL, "utf8").then(JSON.parse).catch(() => ({}));
  await writeFile(FIL, JSON.stringify({ om: gammel.om || "For og imod samt betydning i hverdagen, skrevet af Claude (AI) ud fra kommunens egen tekst. 'type' er dagsorden eller referat: teksten vises kun, når sagen stadig har samme type.", sager: P }, null, 1) + "\n");
}

if (process.argv[1]?.endsWith("perspektiv.mjs")) {
  const P = await laesPerspektiv();
  if (process.argv[2] === "--udtraek") {
    const k = (await kandidater(P)).slice(0, Number(process.argv[3] || 25));
    await writeFile(join(DIR, "perspektiv-koe.json"), JSON.stringify(k.map((s) => ({ id: s.id, type: s.type, tekst: sagsTekst(s) })), null, 1));
    console.log(`${k.length} sager skrevet til avis/perspektiv-koe.json`);
  } else if (!klient()) {
    console.log("RELEVANS_NOEGLE er ikke sat; springer For og imod over.");
  } else {
    const client = klient();
    const koe = (await kandidater(P)).slice(0, MAKS);
    console.log(`Skriver For og imod til ${koe.length} sager med ${MODEL} …`);
    const forbrug = { ind: 0, ud: 0 };
    let n = 0, fejl = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let s; (s = koe.shift()); ) {
        try { P[s.id] = { type: s.type, v: 2, lavet: new Date().toISOString().slice(0, 10), ...(await spoerg(client, s, forbrug)) }; n++; }
        catch (e) { fejl++; console.warn(`  ${s.id}: ${e.message}`); if (fejl > 10 || opsaetningsfejl(e, n, fejl)) koe.length = 0; }
        if (n % 20 === 0) await gem(P);
      }
    }));
    await gem(P);
    console.log(`For og imod: ${n} skrevet, ${fejl} fejl · ${forbrug.ind} tokens ind, ${forbrug.ud} ud ≈ ${pris(MODEL, forbrug.ind, forbrug.ud).toFixed(2)} dollar`);
  }
}
