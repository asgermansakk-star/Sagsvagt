// Kommunens regnskab til Kommunekassen (25/12-2026). Køres med hånden én gang om året, når Danmarks Statistik har lagt det nye regnskab ud
// (sidst i april): node avis/hent-regnskab.mjs 2026. Skriver avis/regnskab.json, som avis/kommunekassen.mjs bygger siden af.
// Tabellerne er REGK31 (alle konti) og REGK100 (skat og tilskud delt op). Ingen AI og ingen nøgle; intet hentes, når siden bygges.
//
// "Går til" er nettotal: det, borgerne selv betaler (fx for vuggestue), husleje, p-penge og statens refusion er trukket fra dér, hvor pengene
// bruges. Så passer de to sider af kassen sammen på kronen. Navnene er vores korte navne for de officielle konti, der står i [ ].
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const andet = "Andet";
/** Kassens rum. dele: navn og de konti, der hører til. rest: alle andre konti, der begynder sådan, lægges i "Andet" */
export const UD = [
  { id: "boern", navn: "Børn og skole", rest: ["3.22", "3.30", "5.25"], dele: [
    ["Folkeskoler", "3.22.01"], ["Vuggestuer og børnehaver", "5.25.10 5.25.13 5.25.14"], ["Fritidshjem og klubber", "3.22.05 5.25.15 5.25.16"], ["Specialskoler", "3.22.07 3.22.08"],
    ["Elever på privatskoler", "3.22.10"], ["Private institutioner", "5.25.19"], ["Unge efter 9. klasse", "3.22.15 3.30.42 3.30.43 3.30.45 3.30.46 3.30.47"], ["Kørsel til skole", "3.22.06"],
    ["Ungdomsskoler", "3.38.76"], ["Efterskoler", "3.22.12"], ["Dagpleje", "5.25.11"]] },
  { id: "job", navn: "Job og ydelser", rest: ["5.46", "5.48", "5.57", "5.58", "5.68"], dele: [
    ["Førtidspension", "5.48.66 5.48.68"], ["Dagpenge", "5.57.78"], ["Sygedagpenge", "5.57.71"], ["Kontanthjælp", "5.57.73"], ["Jobcentre", "6.45.53"], ["Fleksjob", "5.58.81 5.58.83"],
    ["Kurser og hjælp til job", "5.68.90 5.68.94 5.68.95 5.68.97 5.68.98"], ["Boligstøtte", "5.57.76 5.57.77"], ["Afklaring og revalidering", "5.58.80 5.58.82"], ["Hjælp til enkelte udgifter", "5.57.72"],
    ["Seniorpension", "5.48.65"], ["Integration", "5.46.60 5.46.61"], ["Tillæg til pensionister", "5.48.67"]] },
  { id: "social", navn: "Socialt og handicap", rest: ["5.28", "5.38", "5.72", "5.22"], dele: [
    ["Botilbud", "5.38.50 5.38.51 5.38.52"], ["Støtte til børn og familier", "5.28.21 5.28.26"], ["Anbragte børn og unge", "5.28.20 5.28.22 5.28.23 5.28.24"], ["Hjælp i hverdagen ved handicap", "5.38.38 5.38.39 5.38.53"],
    ["Dagtilbud og værksteder til voksne", "5.38.58 5.38.59"], ["Særlige dagtilbud til børn", "5.28.25"], ["Herberger og krisecentre", "5.38.42"], ["Behandling for alkohol og stoffer", "5.38.44 5.38.45"],
    ["Hjælpemidler", "5.38.41"], ["Rådgivning", "5.38.40"], ["Frivilligt socialt arbejde", "5.72.99"], ["Staten dækker de dyreste sager", "5.22.07 5.22.08"]] },
  { id: "adm", navn: "Administration og pensioner", rest: ["6"], dele: [
    ["Forvaltningerne", "6.45.51"], ["Pension til tidligere tjenestemænd", "6.52.72"], ["Kontorbygninger", "6.45.50"], ["It og telefoner", "6.45.52"], ["Sagsbehandlere på social- og ældreområdet", "6.45.57 6.45.58"],
    ["Forsikringer", "6.52.74"], ["Byggesager", "6.45.56"], ["Udbetaling Danmark", "6.45.59"], ["Turisme og erhverv", "6.48.62 6.48.67"], ["Politikere, råd og nævn", "6.42.41 6.42.42"], ["Valg", "6.42.43"]] },
  { id: "aeldre", navn: "Ældre", rest: ["5.30"], dele: [
    ["Plejehjem", "5.30.27"], ["Hjemmehjælp", "5.30.26"], ["Aktiviteter og aflastning", "5.30.29"], ["Hjemmesygepleje", "5.30.28"], ["Hjælpemidler", "5.30.31"], ["Ældreboliger", "0.25.19"], ["Pasning af døende", "5.30.36"]] },
  { id: "sundhed", navn: "Sundhed", rest: ["4"], dele: [
    ["Kommunens del af sygehusregningen", "4.62.81"], ["Forebyggelse", "4.62.88"], ["Genoptræning", "4.62.82"], ["Tandpleje", "4.62.85"], ["Sundhedspleje til børn", "4.62.89"], ["Fysioterapi", "4.62.84"]] },
  { id: "kultur", navn: "Kultur og fritid", rest: ["0.32", "3.32", "3.35", "3.38"], dele: [
    ["Stadioner og idrætshaller", "0.32.31"], ["Huse til både kultur og idræt", "3.45.83"], ["Kulturhuse, spillesteder og udstillinger", "3.35.64"], ["Biblioteker", "3.32.50"], ["Teatre", "3.35.62"],
    ["Lokaler til foreninger", "3.38.74"], ["Museer", "3.35.60"], ["Musik", "3.35.63"], ["Aftenskoler", "3.38.72"], ["Foreninger", "3.38.73"], ["Daghøjskoler", "3.38.77"]] },
  { id: "gader", navn: "Veje, parker og klima", rest: ["0.28", "0.35", "0.48", "0.52", "1", "2"], dele: [
    ["Bedre cykelstier, gader og pladser", "2.28.23"], ["Busser", "2.32.30 2.32.31"], ["Vedligehold af veje", "2.28.11 2.28.12"], ["Parker og natur", "0.28.20"], ["Vejenes fælles udgifter", "2.22.01"],
    ["Miljø og klimatilpasning", "0.48.70 0.48.71 0.52.80 0.52.81 0.52.85 0.52.87 0.52.89 1.35.46"], ["Nye veje", "2.28.22"], ["Sne og salt", "2.28.14"], ["Kirkegårde", "0.35.40"],
    ["Affald", "1.38.60 1.38.61 1.38.62 1.38.63 1.38.64 1.38.65 1.38.66 1.38.67"], ["Parkering", "2.22.07"]] },
  { id: "gaeld", navn: "Afdrag og opsparing", rest: ["8"], dele: [["Afdrag på lån", "8:6"], ["Opsparing og mellemregninger", "8:5"]] },
  { id: "by", navn: "Byen og boliger", rest: ["0.22", "0.25", "0.55", "0.58"], dele: [
    ["Brandvæsen", "0.58.95"], ["Byfornyelse", "0.25.15"], ["Kommunens boliger", "0.25.11"], ["Støtte til almene boliger", "0.25.18"], ["Udlejning til erhverv", "0.25.12"]] },
];
/** Kommer fra: konto og evt. gruppering (REGK100) */
export const IND = [
  { id: "indkomst", navn: "Skat af indkomst", dele: [["Kommuneskat", "7.68.90"], ["Udenlandske forskere og eksperter", "7.68.93/002"], ["Skat af dødsboer", "7.68.93/004"]] },
  { id: "grundskyld", navn: "Grundskyld", dele: [["Grundskyld", "7.68.94"]] },
  { id: "staten", navn: "Staten og andre kommuner", dele: [
    ["Tilskud fra staten", "7.62.80/002 7.62.80/003 7.62.81 7.62.86"], ["Skat af offentlige bygninger", "7.68.95/001 7.68.95/002"], ["Udligning til andre kommuner", "7.62.80/001"], ["Andre kommuners del af selskabsskatten", "7.62.80/010"],
    ["Regulering af tidligere år", "7.62.80/007"], ["Til regionen", "7.62.82"], [andet, "7.62.80/011 7.65.87"]] },
  { id: "virksomheder", navn: "Virksomhederne", dele: [["Selskabsskat", "7.68.92"], ["Skat af kontorer og butikker", "7.68.95/003"]] },
  { id: "renter", navn: "Renter og lån", dele: [["Renter og afkast", "7:4"], ["Nye lån", "8:7"]] },
];

const mio = (t) => Math.round(t / 100) / 10; // 1.000 kr. → mio. med én decimal
const sum = (l) => l.reduce((a, b) => a + b, 0);
/** r: rækker fra REGK31 og REGK100 [{ konto: "3.22.01", gr: "" | "002", dranst: "1", tal: i 1.000 kr. }]. Indtægter er negative */
export function saml(r, aar) {
  const brugt = new Set(), noegle = (x) => `${x.konto}|${x.gr}|${x.dranst}`;
  const tag = (kode, side) => { // "8:6" er hele hovedkonto 8 på dranst 6; "7.68.95/003" er en gruppering
    const [k, gr] = kode.split("/"), [h, d] = k.split(":");
    const l = r.filter((x) => (d ? x.konto.startsWith(h) && x.dranst === d && !x.gr : x.konto === k && (gr ? x.gr === gr : !x.gr) && (side === "ind" || "123".includes(x.dranst))));
    l.forEach((x) => brugt.add(noegle(x))); return sum(l.map((x) => x.tal));
  };
  const rum = (defs, side) => defs.map((c) => {
    const dele = c.dele.map(([navn, koder]) => ({ navn, t: sum(koder.split(" ").map((k) => tag(k, side))) * (side === "ind" ? -1 : 1) }));
    if (side === "ud" && c.id !== "gaeld") {
      const rest = r.filter((x) => !x.gr && "123".includes(x.dranst) && c.rest.some((p) => x.konto === p || x.konto.startsWith(`${p}.`)) && !brugt.has(noegle(x)) && !UD.some((u) => u.dele.some(([, k]) => k.split(" ").includes(x.konto))));
      rest.forEach((x) => brugt.add(noegle(x))); const t = sum(rest.map((x) => x.tal)); if (Math.abs(t) >= 50) dele.push({ navn: andet, t });
      c = { ...c, i: sum(dele.map((d) => d.t)) + (Math.abs(t) < 50 ? t : 0) };
    }
    const ialt = c.i ?? sum(dele.map((d) => d.t));
    const sidst = (d) => (d.navn === andet ? 1 : 0);
    return { id: c.id, navn: c.navn, mio: mio(ialt), dele: dele.filter((d) => Math.abs(d.t) >= 50).sort((a, b) => sidst(a) - sidst(b) || b.t - a.t).map((d) => ({ navn: d.navn, mio: mio(d.t) })) };
  }).sort((a, b) => b.mio - a.mio);
  const ud = rum(UD, "ud"), ind = rum(IND, "ind");
  const glemt = r.filter((x) => !x.gr && "0123456".includes(x.konto[0]) && "123".includes(x.dranst) && x.tal && !brugt.has(noegle(x)));
  if (glemt.length) throw new Error(`Konti uden et rum: ${glemt.map((x) => x.konto).join(", ")}`);
  return { aar, ud, ind, ialt: mio(sum(ud.map((c) => c.mio)) * 1000) };
}

async function hent(tabel, valg) {
  const variables = Object.entries({ PRISENHED: "LOBM", ART: "TOT", ...valg }).map(([code, v]) => ({ code, values: [].concat(v) }));
  const s = await fetch("https://api.statbank.dk/v1/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table: tabel, lang: "da", format: "BULK", valuePresentation: "CodeAndValue", delimiter: "Semicolon", variables }) });
  if (!s.ok) throw new Error(`${tabel}: ${s.status} ${(await s.text()).slice(0, 200)}`);
  const [hoved, ...l] = (await s.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((x) => x.split(";").map((y) => y.replace(/^"|"$/g, "")));
  return l.map((x) => Object.fromEntries(hoved.map((h, i) => [h.toUpperCase(), x[i]])));
}

if (process.argv[1] === import.meta.filename) {
  const aar = process.argv[2] || String(new Date().getFullYear() - 1), omraade = "101";
  const konto = (x) => x.FUNKTION.split(" ")[1], tal = (x) => Number(x.INDHOLD) || 0;
  const alle = await hent("REGK31", { OMRÅDE: omraade, FUNKTION: "*", DRANST: "*", Tid: aar });
  const delt = await hent("REGK100", { OMRÅDE: omraade, FUNKTION: ["76280", "76893", "76895"], DRANST: "7", EJER: "*", GRUPPERING: "*", Tid: aar });
  const r = [...alle.map((x) => ({ konto: konto(x), gr: "", dranst: x.DRANST[0], tal: tal(x) })), ...delt.map((x) => ({ konto: konto(x), gr: x.GRUPPERING.slice(0, 3), dranst: "7", tal: tal(x) }))];
  const ud = saml(r, Number(aar)), forskel = sum(ud.ud.map((c) => c.mio)) - sum(ud.ind.map((c) => c.mio));
  if (Math.abs(forskel) > 1.5) throw new Error(`Kassen går ikke op: ${forskel.toFixed(1)} mio. kr.`);
  // Det, virksomhederne har betalt i de seneste ti år: selskabsskat og skat af kontorer og butikker, i årets egne priser
  const Tid = Array.from({ length: 10 }, (_, i) => String(aar - 9 + i));
  const serie = [...await hent("REGK31", { OMRÅDE: omraade, FUNKTION: "76892", DRANST: "7", Tid }), ...(await hent("REGK100", { OMRÅDE: omraade, FUNKTION: "76895", DRANST: "7", EJER: "*", GRUPPERING: "*", Tid })).filter((x) => x.GRUPPERING.startsWith("003"))];
  ud.virksomheder = Tid.map((t) => ({ aar: Number(t), mio: mio(-sum(serie.filter((x) => x.TID.startsWith(t)).map(tal))) }));
  const nu = ud.ind.find((c) => c.id === "virksomheder").mio;
  if (Math.abs(ud.virksomheder.at(-1).mio - nu) > 0.2) throw new Error(`Virksomhedernes tal er ikke ens: ${ud.virksomheder.at(-1).mio} og ${nu}`);
  await writeFile(join(import.meta.dirname, "regnskab.json"), JSON.stringify({ om: "Københavns Kommunes regnskab fra Danmarks Statistik (REGK31 og REGK100), i mio. kr. Skrevet af avis/hent-regnskab.mjs; ret ikke i hånden.", ...ud }, null, 1) + "\n");
  console.log(`avis/regnskab.json: ${aar}, ${ud.ialt} mio. kr. (forskel mellem de to sider: ${forskel.toFixed(1)})`);
  for (const s of ["ud", "ind"]) for (const c of ud[s]) console.log(`${s} ${c.navn}: ${c.mio}  (${c.dele.map((d) => `${d.navn} ${d.mio}`).join(", ")})`);
}
