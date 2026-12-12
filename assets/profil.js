// En læsers profil til mandagsmailen: fra Min avis-profilen, hvis den findes, ellers fra tilmeldingens fritekst.
// Bruges af redaktionens udsendelse (min/admin.html). Reglerne er de samme som i Min avis (min/index.html).

// Emner ud fra tilmeldingens fritekst ("Skoler, cykelstier og klima")
export const NOEGLEORD = { trafik: /trafik|cykl|parkering/, klima: /klima|grøn|miljø|solcelle/, affald: /affald|genbrug/, bolig: /bolig/,
  byggeri: /bygg|lokalplan|byplan/, skole: /skole|børn|dagtilbud|uddannelse/, aeldre: /ældre|sundhed|pleje/, social: /social|udsat|hjemløs/,
  budget: /budget|økonomi/, kultur: /kultur|fritid|idræt|bibliotek/, erhverv: /erhverv|job|arbejdsmarked/ };
export const emnerFraTekst = (tekst, EMNER) => {
  const t = (tekst || "").toLowerCase();
  return Object.keys(EMNER).filter((id) => t.includes(EMNER[id].navn.toLowerCase()) || NOEGLEORD[id]?.test(t));
};

// Søgeord ud fra tilmeldingens fritekst: de dele, der ikke er et emne. Fx gaden, som en stedside sender med
// (vagt.html?emne=Fuglevadsvej): siden lover "Få besked, når Fuglevadsvej er på dagsordenen", så gaden skal være et søgeord.
// Dele under 4 tegn springes over, så "vej" ikke finder alt. Højst 5. Samme regel som mm_ord_fra_tekst i api/_mandagsmail_lav.php.
export const ordFraTekst = (tekst, EMNER = {}) => {
  const ud = [];
  for (const del of (tekst || "").split(/,|\/|;|\n|\s+og\s+/i)) {
    const t = del.replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, ""), l = t.toLowerCase(), n = [...t].length;
    if (n < 4 || n > 60 || emnerFraTekst(t, EMNER).length || Object.values(NOEGLEORD).some((re) => re.test(l))) continue;
    if (!ud.some((o) => o.toLowerCase() === l)) ud.push(t);
    if (ud.length === 5) break;
  }
  return ud;
};

// Kommuner ud fra fritekst ("Lyngby, Aarhus", "Københavns Kommune og Herning"); kun de åbne (slugs fra kommune/aabne.json)
const slugAf = (t) => t.toLowerCase().replace(/\s+kommunes?$/, "").replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ALIAS = { kbh: "koebenhavn", koebenhavns: "koebenhavn", lyngby: "lyngby-taarbaek", taastrup: "hoeje-taastrup" };
export const kommunerFraTekst = (tekst, aabne) => [...new Set((tekst || "").split(/,|\/|\s+og\s+/i)
  .map((t) => ALIAS[slugAf(t)] || slugAf(t)).filter((s) => aabne.includes(s)))];

// Profilen til mailen. kommuner er tom, hvis læseren ikke følger en åben kommune; så får de ingen mail
// (vi sender aldrig Københavns sager til en, der har skrevet sig op til en anden kommune).
// Kommunerne kommer kun fra tilmeldingen (a.kommuner): gratis er det den ene, man skrev sig op med, og flere kommuner
// (Plus og Pro, se priser.html) sætter redaktionen på admin-siden. Ældre profiler med egne kommuner tæller ikke længere.
export function profilFor(a, EMNER, aabne) {
  let p = {};
  try { p = a.profil ? JSON.parse(a.profil) : {}; } catch { p = {}; }
  const emner = (p.emner || []).filter((id) => EMNER[id]);
  return {
    navn: (p.navn || "").trim(),
    emner: emner.length ? emner : emnerFraTekst(a.emner, EMNER),
    // Egne ord fra Min avis; har profilen ingen (en tilmelding fra før 9/12-2026), så ordene i tilmeldingens fritekst
    ord: Array.isArray(p.ord) ? p.ord : ordFraTekst(a.emner, EMNER),
    bydel: p.bydel || "",
    kommuner: kommunerFraTekst(a.kommuner, aabne),
    // Pakken (abonnenter.pakke, som pakke_af i api/_pakker.php): afgør, hvor mange regioner mailen har med (assets/niveauvalg.js)
    pakke: a.pakke === "plus" || a.pakke === "pro" ? a.pakke : "gratis",
  };
}
