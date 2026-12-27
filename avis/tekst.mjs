// Resuméet i lister og søgning (sager.json, feltet d) uden punkttegn fra kommunens opstilling: "Det foreslås, • at …" bliver til
// "Det foreslås, at …". Sagens egen side viser stadig teksten, som kommunen skrev den (22/12-2026).
export const listeDek = (t) => String(t || "")
  .replace(/[,:]?\s*(?:at\s*[,:]?\s*)?•\s*at\s+/, ", at ")
  .replace(/\b(indstill?es|indstiller|foreslås|foreslår|anbefaler|anbefales|beslutter)\s*(?:at\s*)?[,:]?\s*\d{1,2}\.\s*at\s+/i, "$1, at ")
  .replace(/\s*•\s*/g, " ").replace(/\s{2,}/g, " ").replace(/^,\s*at\s+(.)/, (_, c) => c.toUpperCase()).trim();

// AI'en skriver en gang imellem det første bogstav to gange ("ssagde", "mmange"). Ingen danske ord begynder sådan med småt, så det
// rettes, hver gang siden bygges (27/12-2026: 20 steder, 8 af dem i overskrifter)
export const retDobbelt = (t) => (typeof t === "string" ? t.replace(/(?<![\p{L}\p{N}.@/_-])([bdfghjkmnprstv])\1+(?=\p{Ll}{2})/gu, "$1") : t);
