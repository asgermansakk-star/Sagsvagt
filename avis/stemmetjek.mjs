// Passer partierne med stemmetallet? (Asger 28/12-2026 om sagen om søndagsparkering: "43 for" stod over C og Q og "11 imod" over otte partier:
// "Hvordan giver dette mening?") Kommunens referat havde gentaget partierne fra en tidligere afstemning. Et parti kan ikke give flere stemmer,
// end det har mandater. Passer det ikke, viser vi tallet, men ikke partierne, og afstemningen tæller ikke med i partiernes statistik.
//
// Borgerrepræsentationen 2026-2029, 55 medlemmer. Kilde: referatet 5/11-2026, punkt 12, som skriver mandaterne: "Ø (13), F (10), A (8) …".
// Skal rettes efter et valg, og hvis et medlem skifter parti.
export const MANDATER = { Ø: 13, F: 10, A: 8, C: 7, B: 6, V: 3, I: 3, Å: 2, O: 2, Q: 1 };
const LUFT = 2; // enkelte medlemmer kan stemme anderledes end deres parti

/** @param a { for, imod } som i afstemninger() (avis/beriget.mjs)  @param tal { for, imod } */
export function passerPartier(a, tal, udvalg = "") {
  if (!tal) return true;
  const br = /^Borgerrepræsentationen$/i.test(udvalg);
  return ["for", "imod"].every((k) => {
    const l = a[k] || [], n = tal[k];
    if (l.length > n) return false; // hvert parti på listen har mindst én stemme
    // Er en side slet ikke nævnt, mangler der noget i referatet, men det nævnte er ikke forkert
    return !br || !l.length || n <= l.reduce((s, p) => s + (MANDATER[p.b] ?? 1), 0) + LUFT;
  });
}

/** Afstemningerne, hvor partierne er taget ud (tvivl: true), når de ikke passer med tallet */
export const tjekkede = (afst, stemmetal, udvalg) => afst.map((a) => (passerPartier(a, a.om ? stemmetal(a.om) : null, udvalg) ? a : { ...a, for: [], imod: [], undlod: [], tvivl: true }));
