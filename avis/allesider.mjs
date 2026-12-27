// Alle sider ét sted, oversigt.html (Asger 26/12-2026): så både læsere, Google og AI kan finde dem uden at søge. I appens design.
// Kun sider, der findes og må ses: en side, der mangler eller har noindex, kommer ikke med. Erhverv følger avis/erhverv-aaben.json.
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { esc, overskrift, raekker } from "./appdele.mjs";
import { bund, hovedet } from "./soegesider.mjs";

const ROD = join(import.meta.dirname, ".."), SITE = "https://sagsvagt.dk/", STEDER_VIST = 12;
const ERHVERV = JSON.parse(readFileSync(join(import.meta.dirname, "erhverv-aaben.json"), "utf8")).aaben === true;
const FASTE = {
  avisen: ["Avisen", [["Forsiden", "index.html"], ["Søg i sagerne", "soeg.html"], ["Søg din gade", "gade.html"], ["Kort", "kort.html"], ["Møder", "moeder.html"], ["Høringer", "hoeringer.html"], ["Kommunekassen", "kommunekassen.html"], ["Bjarvik: pengene bag byen", "bjarvik.html"]]],
  politikere: ["Partier og politikere", [["Sådan stemmer partierne", "partier.html"], ["Politikere", "politikere/"]]],
  niveauer: ["Region og Folketing", [["Regionerne", "region/"], ["Folketinget", "folketinget/"]]],
  om: ["Om Sagsvagt", [["Skriv dig op", "vagt.html#tilmeld"], ["Om Sagsvagt", "om.html"], ["Presse", "presse.html"], ["Kommuner", "kommune/"], ["Priser", "priser.html"], ["Sagsvagt Erhverv", "erhverv.html"], ["Til skoler", "skoler.html"], ["Sager på din egen hjemmeside", "boks.html"], ["Privatliv", "privatliv.html"], ["Salgsbetingelser", "salgsbetingelser.html"]]],
};
/** Må siden stå på listen? html er siden, eller null, når den ikke findes */
export const maaVises = (sti, html, erhverv = ERHVERV) => html !== null && !/<meta name="robots" content="[^"]*noindex/.test(html) && (erhverv || !sti.startsWith("erhverv.html"));

/** grupper: [[overskrift, [[navn, sti], …]], …]. steder: de mest omtalte først */
export function oversigten(grupper, steder = []) {
  const e = { titel: "Alle sider – Sagsvagt", beskrivelse: "Alle Sagsvagts sider samlet: emner, udvalg, bydele, steder, partier, høringer og møder i København.", sti: "oversigt.html" };
  const jsonld = { "@context": "https://schema.org", "@type": "CollectionPage", url: SITE + e.sti, name: e.titel, description: e.beskrivelse, inLanguage: "da", publisher: { "@id": `${SITE}#organisation` } };
  const piller = (l) => `<div class="em-piller">${l.map(([t, href]) => `<a class="a-pille" href="${href}">${esc(t)}</a>`).join("")}</div>`;
  const flere = steder.slice(STEDER_VIST).sort(([a], [b]) => a.localeCompare(b, "da"));
  return `${hovedet({ ...e, jsonld, rod: "" })}<div class="a-w em"><h1 class="a-titel">Alle sider</h1>
${grupper.filter(([, l]) => l.length).map(([t, l]) => `<section class="em-gruppe em-raekker">${overskrift(t)}${raekker(l)}</section>`).join("\n")}
${steder.length ? `<section class="em-gruppe">${overskrift("Steder", "sted/")}${piller(steder.slice(0, STEDER_VIST))}${flere.length ? `<details class="em-flere"><summary class="a-knap stille">Vis ${flere.length} til</summary>${piller(flere)}</details>` : ""}</section>` : ""}</div>${bund("", "")}`;
}
/** emner, udvalg, bydele og steder: [[navn, sti], …] fra avis/byg.mjs */
export async function bygAlleSider({ emner, udvalg, bydele, steder }) {
  const synlige = async (l) => (await Promise.all(l.map(async ([t, sti]) => {
    const fil = sti.replace(/#.*$/, "").replace(/\/$/, "/index.html"), html = await readFile(join(ROD, fil), "utf8").catch(() => null);
    return maaVises(sti, html) ? [t, sti] : null;
  }))).filter(Boolean);
  const f = async (k) => [FASTE[k][0], await synlige(FASTE[k][1])];
  const grupper = [await f("avisen"), ["Emner", await synlige(emner)], await f("politikere"), ["Udvalg", await synlige(udvalg)], ["Bydele", await synlige(bydele)], await f("niveauer"), await f("om")];
  const s = await synlige(steder);
  await writeFile(join(ROD, "oversigt.html"), oversigten(grupper, s));
  return grupper.reduce((n, [, l]) => n + l.length, s.length);
}
