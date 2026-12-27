// Aktualitetsscore 1–5 for hver sag (Asger 21/12-2026): "en score fra 1-5 som Sagsvagt bruger for at rangere nyhederne i
// vigtighed. En nyhed kommer på den øverste, hvis den har en score fra 4-5. … En nyhed får automatisk 1 plus point, hvis det
// er tæt på brugerens bosted."
// Regelbaseret og uden AI. Bygger på de signaler, avisen allerede har, i den korte form fra assets/sager.json og
// assets/niveauer.json: v (udvalgets vægt 0–3, kun København), n og ty (niveau og type), dato, st (status), e (emner),
// tal (afstemningen), r (rutine) og t (overskriften).
// byg.mjs og niveauer.mjs skriver scoren som "a" på hver sag; forsiden (avis/samlet.mjs) lægger nærhed til i browseren.

const RUTINE = /^(deltagere|godkendelse af dagsorden|eventuelt|meddelelser|orientering fra|fra mødet|underskriftsark)/i;
const dageMellem = (fra, til) => (Date.parse(til) - Date.parse(fra)) / 864e5;

// Hvor tungt organet vejer: byrådet og Folketingets lovforslag mest, lokaludvalg og råd mindst
export function vaegt(s) {
  if (s.n === "ft") return s.ty === "Lovforslag" ? 3 : 2;
  if (s.n === "region") return /regionsrådet$/i.test(s.u || "") ? 3 : 2;
  return s.v ?? 2;
}

// Hvor nyt: en sag, der er besluttet de sidste dage eller skal besluttes de næste to uger, er aktuel; en gammel er ikke.
// Kommende sager tæller afstanden til mødet, så en sag om en måned endnu ikke er nyhed.
export function friskhed(s, idag) {
  const d = Math.abs(dageMellem(idag, s.dato));
  return d <= 3 ? 2 : d <= 7 ? 1.5 : d <= 14 ? 1 : d <= 30 ? 0 : d <= 90 ? -1 : -2;
}

// Kommunens arbejde med sig selv: planen for udvalgets år, den løbende budgetopfølgning og hvem der sidder hvor. Det er rigtige
// sager og står på siden, men ikke øverst: hos Samsø og Greve fyldte de de første tre pladser (23/12-2026)
const INTERNT = /^(?:godkendelse af |orientering om |status på |drøftelse af )?(?:årshjul|mødedatoer|mødetidspunkt|studietur|delegationsplan|kompetence(?:plan|fordeling)|(?:\p{L}+ )?(?:budgetopfølgning|totalopfølgning|budgetkontrol|bevillingskontrol)|forventet regnskab|suppleringsvalg|sagkyndigt? medlem|nøgletal|ledelsesinformation|it.?arbejdspladser|udskiftning af it)|\bmøder(?:ne)? (?:i )?20\d\d\b|\bhandleplansdrøftelse\b|\bstrategiske? fokus/iu;

// Point før omsætning til 1–5. Højst 3 + 2 + 1 + 0,5 + 1 = 7,5.
export function point(s, idag) {
  return vaegt(s) + friskhed(s, idag) - (INTERNT.test(s.t || "") ? 1.5 : 0)
    + ((s.e || []).length ? 1 : -1) // et emne (trafik, byggeri …) frem for en ren formalitet
    + (s.st === "besluttet" ? 0.5 : 0)
    + (s.tal && s.tal.imod > 0 ? 1 : 0); // en splittet afstemning er en nyhed
}

// 1–5. Rutinepunkter og organer med vægt 0 (musikudvalg, legater) er altid 1.
export function aktualitet(s, idag) {
  if (s.r || RUTINE.test(s.t || "") || vaegt(s) <= 0) return 1;
  const p = point(s, idag);
  return p >= 6.5 ? 5 : p >= 5 ? 4 : p >= 3.5 ? 3 : p >= 2 ? 2 : 1;
}

// Nærhed i browseren: +1, når sagen hører til der, hvor læseren bor (højst 5). Skrevet i ES5 og uden import, så samme
// funktion kan sættes ind på forsiden med toString().
//   sag: { a, k (kommunens slug), rg (regionens slug), b (bydelens lokaludvalg) }
//   hjem: { kommuner: [slug], regioner: [slug], bydel: "Brønshøj-Husum Lokaludvalg" }
// København: har læseren valgt en bydel, er kun bydelens egne sager (lokaludvalget) tæt på. Ellers ville alle byens sager få
// +1 og stå over bydelens, så bydelen aldrig kom frem.
export function medNaerhed(sag, hjem) {
  var a = sag.a || 1, naer = false;
  if (hjem && sag.k && hjem.kommuner && hjem.kommuner.indexOf(sag.k) >= 0) naer = hjem.bydel ? sag.b === hjem.bydel : true;
  else if (hjem && sag.rg && hjem.regioner && hjem.regioner.indexOf(sag.rg) >= 0) naer = true;
  return Math.min(5, a + (naer ? 1 : 0));
}

// Rækkefølgen på forsiden: Stor Nyhed er den bedste sag med 4–5 (ellers den højeste), resten efter score og ved lige score
// efter dato (nyeste først). Redaktionens tophistorie vinder stadig. `score` giver sagens score (med eller uden nærhed).
// Højst 2 fra samme møde (Asger 21/12-2026: "Ja, højst 2"): `moede` giver mødets nøgle (organ og dato). Den tredje og de
// næste fra et møde rykker ned efter alle de øvrige sager, i samme indbyrdes rækkefølge; tophistorien tæller med i de 2.
export function ranger(liste, score, top, moede) {
  var l = liste.slice().sort(function (x, y) { return score(y) - score(x) || (y.dato > x.dato ? 1 : y.dato < x.dato ? -1 : 0); });
  if (top) { var i = l.indexOf(top); if (i > 0) { l.splice(i, 1); l.unshift(top); } }
  if (!moede) return l;
  var antal = {}, foer = [], efter = [];
  l.forEach(function (s) { var k = moede(s); antal[k] = (antal[k] || 0) + 1; (antal[k] <= 2 ? foer : efter).push(s); });
  return foer.concat(efter);
}

// Dubletter (Asger 21/12-2026: "Ja"): samme sag behandlet i flere organer, fx Klima-, Miljø- og Teknikudvalget, så
// Økonomiudvalget og til sidst Borgerrepræsentationen. Der er intet sagsnummer i dataene, så kendetegnet er kommunens egen
// titel (kt, ellers t), som er den samme hele vejen (som sagensVej i avis/ekstra.mjs). For ikke at slå to forskellige sager
// sammen kræves også: højst 30 dage mellem behandlingerne, en titel på mindst 25 tegn, forskellige organer og højst ét
// fagudvalg (ellers er det fx hvert udvalgs egen budgetopfølgning med samme titel). Den nyeste behandling bliver stående
// med den højeste score i gruppen. Giver { sager, fjernet } med sagerne i samme rækkefølge som før.
const OEVERST = /^(Økonomiudvalget|Borgerrepræsentationen|Regionsrådet|Forretningsudvalget)$/i;
const norm = (t) => String(t || "").toLowerCase().replace(/[^a-zæøå0-9 ]/g, " ").replace(/\s+/g, " ").trim();
export function slaaSammen(sager, score = (s) => s.a || 1) {
  const grupper = new Map();
  for (const s of sager) {
    const k = norm(s.kt || s.t);
    if (k.length < 25) continue;
    const n = `${s.n || "kk"}|${s.n === "region" ? s.id.split("-").slice(0, 2).join("-") : ""}|${k}`;
    if (!grupper.has(n)) grupper.set(n, []);
    grupper.get(n).push(s);
  }
  const erstat = new Map(), fjern = new Set();
  for (const g of grupper.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.dato.localeCompare(b.dato));
    // Kæder, hvor der højst er 30 dage mellem to behandlinger
    const kaeder = [[g[0]]];
    for (let i = 1; i < g.length; i++) (dageMellem(g[i - 1].dato, g[i].dato) <= 30 ? kaeder.at(-1) : kaeder[kaeder.push([]) - 1]).push(g[i]);
    for (const l of kaeder) {
      if (l.length < 2 || new Set(l.map((s) => s.u)).size < l.length || l.filter((s) => !OEVERST.test(s.u || "")).length > 1) continue;
      const nyeste = l.at(-1);
      erstat.set(nyeste, { ...nyeste, a: Math.max(...l.map(score)), behandlinger: l.length });
      l.slice(0, -1).forEach((s) => fjern.add(s));
    }
  }
  return { sager: sager.filter((s) => !fjern.has(s)).map((s) => erstat.get(s) || s), fjernet: [...fjern], erstat };
}
