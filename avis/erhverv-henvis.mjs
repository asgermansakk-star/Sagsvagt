// Én kort linje om Sagsvagt Erhverv på sager om byggeri, lokalplaner, boliger og energi (loop #6, Asger 28/12-2026).
// Linket går til prøven med kommunen udfyldt (erhverv.html?kommune=<slug>#proeve). Linjen kommer kun med, når Erhverv
// tager nye kunder (avis/erhverv-aaben.json), og aldrig på regionernes sager.
import { ERHVERV_AABEN, naarAaben } from "./erhverv-kontakt.mjs";

const EMNER = new Set(["byggeri", "bolig"]);
const ENERGI = /(?<![a-zæøå])(solcelle|solpark|vindmølle|vindturbine|biogas|fjernvarme|varmepumpe|varmeplan|energiplan|energianlæg|ptx)/i;

/** Handler sagen om noget, en virksomhed i bygge- eller energibranchen kan få forretning ud af? */
export const erhvervRelevant = (s) => (s.emner || []).some((e) => EMNER.has(e)) || ENERGI.test(s.titel || "");

/** Linjen til sagssiden, eller "" */
export function erhvervHenvis(s, { rod = "../", kommune, navn, esc, aaben = ERHVERV_AABEN }) {
  if (!kommune || /^Region /.test(s.kommune || "") || !erhvervRelevant(s)) return "";
  return naarAaben(`<p class="erhverv-henvis">Arbejder du med byggeri eller energi i ${esc(navn)}? <a href="${rod}erhverv.html?kommune=${encodeURIComponent(kommune)}#proeve">Prøv Sagsvagt Erhverv gratis i 30 dage</a></p>`, aaben);
}
