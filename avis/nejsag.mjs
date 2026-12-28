// Er kommunens indstilling at sige nej til noget? Så er "43 for" 43 for at afvise det, og ikke 43 for det, overskriften handler om
// (Asger 28/12-2026 om søndagsparkeringen: indstillingen var, at gratis parkering "ikke genindføres"). Gælder kun, når indstillingen har
// ét punkt: med flere punkter kan det ene være et ja og det andet et nej.
const NEJ = /(?<!\p{L})(?:afslag|afvis(?:es|er|e)|afslå(?:s|r)?|ikke\s+(?:(?:gen)?indføres?|imødekomme[rs]?|godkende[rs]?|gennemføre[rs]?|igangsættes?|iværksættes?|oprettes?|etableres?|støttes?|bevilges?|tillades?|vedtages?))(?!\p{L})/iu;

// Et punkt, der også siger ja ("godkender uddeling til 10 og meddeler afslag til 38") eller kun orienterer, er ikke et nej
const JA = /til\s+efterretning|(?<!ikke\s)(?<!\p{L})(?:godkende[rs]?|bevilge[rs]?|imødekomme[rs]?|støtte[rs]?)(?!\p{L})/iu;

/** Punkterne i indstillingen ("• at …") */
export function punkter(s) {
  const t = (s.afsnit || []).find((a) => /^indstilling/i.test(a.titel || ""))?.tekst || "";
  return t.split(/\n/).map((l) => l.trim()).filter((l) => /^(?:[•·*–-]|\d+[.)])?\s*at\s/i.test(l));
}
/** Betyder en stemme for indstillingen et nej? */
export const erNej = (s) => { const p = punkter(s); return p.length === 1 && NEJ.test(p[0]) && !JA.test(p[0]); };
