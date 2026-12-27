// Fælles regler for resuméer i almindeligt sprog (Asger 2/12-2026: "Det er meget vigtigt at en der går i 9. klasse kan
// forstå det"). Bruges af prøven (avis/resume-proeve.mjs) og af robotten, der skriver resuméerne (avis/resume-lav.mjs).
import { pris as prisFor } from "./claude.mjs";

export const SKEMA = {
  type: "object",
  additionalProperties: false,
  required: ["overskrift", "resume", "status", "naeste"],
  properties: {
    overskrift: { type: "string", description: "Titel i almindeligt sprog, højst 10 ord. Siger ligeud, hvad sagen handler om. Intet billedsprog." },
    resume: { type: "array", items: { type: "string" }, description: "2-3 korte afsnit, hvert med 1-3 korte sætninger. Højst 80 ord i alt." },
    status: { type: "string", description: "Højst to korte sætninger om, hvad der blev besluttet. Følg reglerne om status." },
    naeste: { type: "string", description: "Én sætning om, hvad der sker nu. Lad feltet være helt tomt (\"\"), hvis sagen ikke siger det." },
  },
};

export const SYSTEM = `Du skriver for Sagsvagt, som gør sager fra kommunernes dagsordener og referater forståelige for alle borgere.

Skriv om sagen, så en elev i 9. klasse eller en, der aldrig har fulgt politik, kan forstå den.

Regler:
- Korte sætninger, helst under 15 ord. Almindelige ord.
- Skriv fejlfrit dansk, som man siger det. Tjek bøjning, nutids-r og ental og flertal: "begge forslag", ikke "alle 2 forslag", og "Københavns og Frederiksberg Kommuner". Hold øje med, hvad "den", "det" og "de" peger på.
- Blev et forslag stemt ned, så skriv om det i datid: "Parkeringen skulle være gratis", ikke "Parkeringen er gratis".
- Skriv aldrig disse fagord, heller ikke i overskriften: forvaltning (skriv "kommunen" eller "kommunens medarbejdere"; navne som Økonomiforvaltningen må gerne stå), indstilling (skriv "forslaget"), ændringsforslag (skriv "forslag om at ændre"), bevilling (skriv "penge"), kommuneplantillæg (skriv "en ændring af kommuneplanen"), anlægsudgift (skriv "penge til byggeri"), "tog til efterretning" (skriv "fik orienteringen" eller "noterede sig"), tiltrådte (skriv "sagde ja til"), udmøntning (skriv "hvordan pengene skal bruges"), bevilgede (skriv "gav"), varetager (skriv "står for"), indskyde (skriv "sætte penge i"), screening, belyse, matrikel, at-punkt, protokolbemærkning og herunder. Kan et andet fagord ikke undgås, så forklar det i samme sætning.
- Nævner du Borgerrepræsentationen, så skriv første gang "Borgerrepræsentationen (Københavns byråd)".
- Skriv kommunens forkortelser ud, fx BIU, KL, MKB og ØU. Navne på firmaer, foreninger og partier må gerne stå, som de er.
- Begynd med det, der betyder mest for borgerne: hvad sagen handler om, og hvad den ændrer.
- Skriv kun det, der står i sagen. Find ikke på tal, datoer, navne, steder eller grunde. Alle tal skal stå i sagen.
- Ingen holdninger og ingen vurderinger. Er der partier for og imod, så sig hvem, uden at give den ene side mere plads.
- Brug partiernes navne, ikke bogstaver. Står der kun bogstaver, så brug dem kun, hvis du er sikker på, hvilket parti det er; ellers nævn ikke partierne.
- Højst 3 afsnit og højst 80 ord i resuméet. Tag kun det vigtigste med.
- Højst ét eller to tal pr. afsnit. Vælg de tal, der betyder mest for borgerne, og skriv dem, som de står i sagen.
- Overskriften siger ligeud, hvad sagen handler om. Intet billedsprog, og kald ikke et møde noget andet, end det er.

Regler for status (den vigtigste linje):
- Højst to korte sætninger. Skriv kun beslutningen, ikke hvad referatet viser eller ikke viser om mødet eller afstemningen.
- Var der en afstemning, så skriv stemmetallet, fx "8 stemte for og 2 imod". Det tæller med i de to sætninger.
- Skriv en dagsorden som det, politikerne skal tage stilling til, fx "Udvalget skal tage stilling til, om ...".
- "Type: referat" betyder, at mødet er holdt. Skriv aldrig "ikke besluttet endnu" om et referat.
- Står der et afsnit "Beslutning", så skriv status ud fra det. Blev et ændringsforslag stemt ned, så bland det ikke sammen med selve beslutningen.
- Har et referat ikke noget afsnit "Beslutning", så skriv præcis: "Referatet viser ikke, hvad der blev besluttet." Gæt ikke ud fra indstillingen.
- Anbefaler et udvalg sagen videre, så skriv, at udvalget anbefalede den, og hvem der beslutter til sidst, hvis sagen siger det.
- "Type: dagsorden" betyder, at politikerne skal tage stilling på mødet. Skriv, hvad de skal tage stilling til.
- Er der en høring, så skriv fristen, og at borgerne kan svare, hvis sagen siger det.

Regler for "næste":
- "Dato" er mødets dato. Det, der sker næste gang, ligger efter den dato. Skriv aldrig om noget, der allerede er sket på eller før mødet, som om det kommer.
- "(2. behandling)" i titlen betyder, at det er sidste gang, sagen behandles. Skriv ikke, at den skal behandles igen.
- Står det ikke i sagen, hvad der sker nu, så lad "næste" være tom.`;

// Reglernes nummer gemmes på hvert resumé, så resuméer efter ældre regler kan findes og skrives om (resume-lav.mjs).
// 1: 3/12-2026. 2: 14/12-2026, bl.a. ingen "til efterretning", status højst to sætninger, forkortelser skrevet ud og "næste" efter mødet.
export const REGLER = 2;

export const RUTINE = /godkendelse af dagsorden|meddelelser|eventuelt|lukket punkt|godkendelse af referat|^orientering fra|^siden sidst|^formanden|^næste møde/i;

export function sagsTekst(s) {
  // Beslutningen står sidst hos kommunen, men sendes først, så den ikke bliver klippet væk i lange sager
  const besl = (a) => /^beslutning/i.test(a.titel);
  const afsnit = [...s.afsnit.filter(besl), ...s.afsnit.filter((a) => !besl(a))];
  const t = [`Titel: ${s.titel}`, `Udvalg: ${s.udvalg}`, `Dato: ${s.dato}`, `Type: ${s.type}`,
    ...afsnit.map((a) => `## ${a.titel}\n${a.tekst}`)].join("\n\n");
  return t.length > 14000 ? `${t.slice(0, 14000)}\n[Teksten er afkortet]` : t;
}

// Automatiske tjek af et resumé
export const FAGORD = ["indstilling", "forvaltning", "screening", "belyse", "hensyntagen", "bevilling", "kommuneplantillæg", "temalokalplan", "matrikel",
  "vvm", "miljøkonsekvensrapport", "at-punkt", "protokolbemærkning", "ændringsforslag", "implementering", "parkeringsnorm", "etageareal",
  "bebyggelsesprocent", "jf.", "mhp.", "herunder", "henblik", "endelig vedtagelse", "rammeaftale", "anlægsudgift", "driftsudgift",
  "efterretning", "tiltrådt", "tiltræd", "udmønt", "bevilg", "varetag", "indskyde"];
// Kommunens egne forkortelser, som en læser ikke kender. De må kun stå i en parentes efter det fulde navn: "Teknik- og Miljøforvaltningen (TMF)"
export const FORKORTELSER = ["BR", "ØU", "BIU", "KFU", "SOU", "SUU", "TMU", "BUU", "BEU", "KTF", "TMF", "BUF", "ØKF", "SOF", "SUF", "KFF", "BIF", "BEF", "MKB", "KL", "ÆF", "AMU", "MED"];
// Sætninger om referatet i stedet for om beslutningen
const META = /mødet er holdt|referatet viser ikke, hvordan|referatet viser, at/i;
const MDR = { januar: 1, februar: 2, marts: 3, april: 4, maj: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, december: 12 };
// Datoer skrevet som "19. november" eller "19. november 2026", som ÅÅÅÅ-MM-DD (uden år: mødets år)
export function datoerI(t, aar) {
  return [...t.matchAll(/(\d{1,2})\. (januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december)(?: (\d{4}))?/g)]
    .map((m) => `${m[3] || aar}-${String(MDR[m[2]]).padStart(2, "0")}-${m[1].padStart(2, "0")}`);
}
export function tjek(r, kilde) {
  const tekst = [r.overskrift, ...r.resume, r.status, r.naeste].join(" ");
  const kildeTal = new Set((kilde.match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]$/, "").replace(/\./g, "")));
  const fremmedeTal = [...new Set((tekst.match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]$/, "").replace(/\./g, "")))]
    .filter((t) => !kildeTal.has(t) && !kildeTal.has(t.replace(",", ".")));
  // Kun ord, der begynder med fagordet: "forvaltningen" tæller, men navnet "Økonomiforvaltningen" gør ikke
  const lav = ` ${tekst.toLowerCase()}`;
  const fagord = FAGORD.filter((o) => new RegExp(`[^a-zæøå]${o.replace(/[.]/g, "\\.")}`).test(lav));
  const broed = r.resume.join(" ");
  const saetninger = broed.split(/[.!?]+\s/).filter((x) => x.trim()).length || 1;
  const ord = broed.split(/\s+/).filter(Boolean);
  const lange = ord.filter((o) => o.replace(/[^a-zæøåA-ZÆØÅ]/g, "").length > 6).length;
  const lix = Math.round(ord.length / saetninger + (100 * lange) / Math.max(1, ord.length));
  const forkortelser = FORKORTELSER.filter((f) => new RegExp(`(^|[^(\\p{L}])${f}(?![\\p{L})])`, "u").test(tekst));
  const statusSaetninger = (r.status.match(/[.!?](\s|$)/g) || []).length;
  const meta = META.test(r.status);
  // Et referat er et møde, der er holdt: "næste" må ikke handle om mødets egen dag eller tiden før
  const dato = kilde.match(/^Dato: (\d{4}-\d{2}-\d{2})/m)?.[1], referat = /^Type: referat/m.test(kilde);
  const fortid = dato && referat && r.naeste ? datoerI(r.naeste, dato.slice(0, 4)).filter((d) => d <= dato) : [];
  return { fremmedeTal, fagord, forkortelser, statusSaetninger, meta, fortid, ordPrSaetning: Math.round((ord.length / saetninger) * 10) / 10, lix, ord: ord.length };
}

// Det, der skal rettes i et resumé, i ord, modellen kan bruge, når den skriver om
export function problemer(r, t) {
  return [
    ...t.fremmedeTal.map((x) => `Tallet ${x} står ikke i sagen. Fjern det, eller skriv det præcis som i sagen.`),
    ...t.fagord.map((o) => `Ordet "${o}" er et fagord. Skriv et almindeligt ord i stedet.`),
    ...(r.resume.length > 3 ? [`Resuméet har ${r.resume.length} afsnit. Skriv højst 3.`] : []),
    ...(t.ord > 90 ? [`Resuméet har ${t.ord} ord. Skriv højst 80.`] : []),
    ...(t.forkortelser || []).map((f) => `Forkortelsen ${f} kender læseren ikke. Skriv navnet helt ud.`),
    ...(t.statusSaetninger > 2 ? [`Status har ${t.statusSaetninger} sætninger. Skriv højst to korte.`] : []),
    ...(t.meta ? ["Status skal kun sige, hvad der blev besluttet, ikke hvad referatet viser om mødet eller afstemningen."] : []),
    ...(t.fortid?.length ? [`"Næste" nævner ${t.fortid.join(", ")}, som ikke ligger efter mødet. Skriv kun, hvad der sker efter mødet, eller lad "næste" være tom.`] : []),
  ];
}

export async function skriv(client, model, s, messages = [{ role: "user", content: sagsTekst(s) }]) {
  const svar = await client.messages.create({
    model,
    max_tokens: 8000, // 4000 blev en enkelt gang for lidt (prøven 14/12)
    output_config: { effort: "medium", format: { type: "json_schema", schema: SKEMA } },
    system: SYSTEM,
    messages,
  });
  if (svar.stop_reason === "refusal") throw new Error("afvist");
  if (svar.stop_reason === "max_tokens") throw new Error("svaret blev afkortet");
  const j = JSON.parse(svar.content.find((b) => b.type === "text")?.text || "{}");
  if (!j.overskrift || !Array.isArray(j.resume)) throw new Error("ugyldigt svar");
  const ind = svar.usage?.input_tokens || 0, ud = svar.usage?.output_tokens || 0;
  return { ...j, tokens: { ind, ud }, pris: prisFor(model, ind, ud), raa: svar.content.find((b) => b.type === "text")?.text };
}

// Skriver resuméet, tjekker det og beder én gang om en rettelse, hvis tjekket finder noget. Den bedste udgave bruges.
export async function skrivMedTjek(client, model, s) {
  const kilde = sagsTekst(s);
  const foerste = await skriv(client, model, s);
  const t1 = tjek(foerste, kilde), p1 = problemer(foerste, t1);
  let valgt = { ...foerste, tjek: t1, problemer: p1, forsoeg: 1, pris: foerste.pris };
  if (p1.length) {
    const anden = await skriv(client, model, s, [
      { role: "user", content: kilde },
      { role: "assistant", content: foerste.raa },
      { role: "user", content: `Ret resuméet, og følg stadig alle reglerne:\n- ${p1.join("\n- ")}` },
    ]);
    const t2 = tjek(anden, kilde), p2 = problemer(anden, t2);
    const pris = foerste.pris + anden.pris;
    valgt = p2.length <= p1.length ? { ...anden, tjek: t2, problemer: p2, forsoeg: 2, pris } : { ...valgt, forsoeg: 2, pris };
  }
  delete valgt.raa;
  return valgt;
}

// Kun til test uden AI: første svar har et opdigtet tal og et fagord, rettelsen har ingen
export function falskKlient() {
  const daarlig = JSON.stringify({ overskrift: "Prøve", resume: ["Kommunen vil bruge 999 kr. på en screening.", "Det er en kort sætning."], status: "Referatet viser ikke, hvad der blev besluttet.", naeste: "" });
  const god = JSON.stringify({ overskrift: "Prøve, rettet", resume: ["Kommunen vil undersøge sagen.", "Det er en kort sætning."], status: "Referatet viser ikke, hvad der blev besluttet.", naeste: "" });
  return { messages: { create: async ({ messages }) => ({ stop_reason: "end_turn", content: [{ type: "text", text: messages.length > 1 ? god : daarlig }], usage: { input_tokens: 1000, output_tokens: 200 } }) } };
}

