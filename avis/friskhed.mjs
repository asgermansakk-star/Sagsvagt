// Hvornår har robotten sidst hentet dagsordener hos kommunen? (23/12-2026)
//
// Kilden til 88 kommuner og regionerne (FirstAgenda) lukkede den 14. december 2026. Siderne skrev stadig, at "referatet er ikke
// offentliggjort endnu", og at der "ingen offentliggjorte dagsordener" var, men det vidste vi ikke: vi havde bare ikke hentet dem.
// Er der gået mere end to dage siden sidste hentning, siger siden det nu og viser vej til kommunen. Linjen forsvinder af sig
// selv, når robotten henter igen (samme grænse som aktiveKommuner i avis/forside.mjs).
const MDR = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
export const dagsdato = (iso) => `${+iso.slice(8, 10)}. ${MDR[+iso.slice(5, 7) - 1]}`;
// "2026-12-14", når der ikke er hentet i mere end to dage, ellers ""
export const sidstHentet = (opdateret, idag, dage = 2) => {
  const hentet = String(opdateret || "").slice(0, 10);
  return /^\d{4}-\d\d-\d\d$/.test(hentet) && hentet < new Date(Date.parse(idag) - dage * 864e5).toISOString().slice(0, 10) ? hentet : "";
};
// hvem: "Aarhus Kommune" eller "Region Midtjylland". web: kommunens egen side
export const hentetLinje = ({ hentet, hvem, web, esc }) => (hentet
  ? `<p class="hentet">Senest hentet ${dagsdato(hentet)}. ${web ? `<a href="${esc(web)}" rel="nofollow noopener">Se nyere dagsordener hos ${esc(hvem)}</a>` : `Nyere dagsordener ligger hos ${esc(hvem)}.`}</p>` : "");
