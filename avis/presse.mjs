// Pressesiden, presse.html (Asger 26/12-2026): tal, andre medier kan bruge, regnet ud af Københavns egne referater ved hver bygning.
// Partineutral: hvilke partier der nævnes, afgøres af en fast regel (flest og færrest ens stemmer), aldrig af et valg. Tallene er de samme
// som på partier.html (opgoer i avis/ekstra.mjs). Et tal uden nok bag sig kommer ikke med. Ingen portrætter.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appIkon, esc, overskrift } from "./appdele.mjs";
import { PARTIER } from "./beriget.mjs";
import { opgoer, partiafstemninger } from "./ekstra.mjs";
import { bund, holdt, hovedet, langDag } from "./soegesider.mjs";

const ROD = join(import.meta.dirname, ".."), SITE = "https://sagsvagt.dk/", BR = "Borgerrepræsentationen";
export const MINDST = 50; // så mange afstemninger skal to partier have været med i sammen

/** De to partier, der stemmer mest ens, og de to, der gør det mindst. Står det lige, vinder det par med flest afstemninger */
export function yderpar(afst, mindst = MINDST) {
  const l = Object.entries(opgoer(afst).par).map(([k, q]) => ({ p: k.split("|"), ...q })).filter(({ p: [a, b], n }) => a.localeCompare(b, "da") < 0 && n >= mindst);
  if (l.length < 2) return null;
  const andel = (x) => x.enige / x.n, navn = (x) => x.p.join("");
  const efter = (tegn) => [...l].sort((a, b) => tegn * (andel(a) - andel(b)) || b.n - a.n || navn(a).localeCompare(navn(b), "da"))[0];
  return { mest: efter(-1), mindst: efter(1) };
}
/** Den tætteste afgørelse i Borgerrepræsentationen. s.tal er sagens egen afgørelse: et ændringsforslag kan være tættere (28–27 den 25/6-2026),
 * så teksten siger, at de ikke er talt med. Står det lige, den nyeste */
export const taetteste = (sager) => sager.filter((s) => s.udvalg === BR && s.status === "besluttet" && s.tal?.for && s.tal.imod)
  .sort((a, b) => Math.abs(a.tal.for - a.tal.imod) - Math.abs(b.tal.for - b.tal.imod) || b.dato.localeCompare(a.dato) || a.url.localeCompare(b.url))[0] || null;
export const aabneHoeringer = (l, idag) => l.filter((h) => h.start <= idag && h.frist >= idag).sort((a, b) => a.frist.localeCompare(b.frist));

/** Tallene på siden: { tal, tekst, kilde, href } */
export function pressetal({ sager, hoeringer, hentet, idag, erLokaludvalg }) {
  const afst = partiafstemninger(sager, erLokaludvalg), ud = [], par = yderpar(afst), navn = (b) => PARTIER[b] || b;
  if (par) {
    const siden = langDag(afst.map((a) => a.sag.dato).sort()[0]), kilde = `${BR} og udvalgene siden ${siden}`;
    for (const [x, ord] of [[par.mest, "oftest"], [par.mindst, "sjældnest"]]) ud.push({ tal: `${Math.round(x.enige / x.n * 100)} %`, tekst: `${navn(x.p[0])} og ${navn(x.p[1])} er de to partier, der ${ord} stemmer ens: ${x.enige} af ${x.n} afstemninger.`, kilde, href: "partier.html", link: "Alle partier" });
  }
  const t = taetteste(sager), br = sager.filter((s) => s.udvalg === BR && s.status === "besluttet").map((s) => s.dato).sort()[0];
  if (t) ud.push({ tal: `${t.tal.for}–${t.tal.imod}`, tekst: `${t.titel.replace(/\.$/, "")}. Det er den tætteste afgørelse, når ændringsforslag ikke er talt med.`, kilde: `${BR} ${langDag(t.dato)}. Tættest siden ${langDag(br)}`, href: t.url, link: "Læs sagen" });
  const h = aabneHoeringer(hoeringer, idag);
  if (h.length) ud.push({ tal: String(h.length), tekst: `${h.length === 1 ? "høring er åben" : "høringer er åbne"} i Københavns Kommune. Den næste frist er ${langDag(h[0].frist)}.`, kilde: `Kommunens høringsportal, hentet ${langDag(hentet || idag)}`, href: "hoeringer.html", link: "Alle høringer" });
  return ud;
}

export const KREDIT = "Kilde: Sagsvagt, ud fra oplysninger fra Københavns Kommune";
const LOGOER = [["Til lys baggrund", "sagsvagt-lys", "lys"], ["Til mørk baggrund", "sagsvagt-moerk", "moerk"], ["Mærket", "sagsvagt-maerke", "lys"]];
const STIL = `
.pr-tal{display:grid;grid-template-columns:minmax(0,1fr);padding-top:20px}.pr-tal>li{padding:24px 0 14px}.pr-tal>li+li{border-top:1px solid var(--streg)}
.pr-tal b{display:block;margin-left:-.03em;font:700 clamp(56px,9vw,88px)/1 var(--a-serif);letter-spacing:-.025em;font-variant-numeric:lining-nums}.pr-tal p{max-width:44ch;margin-top:12px;text-wrap:pretty}.pr-tal .a-meta{display:block;margin-top:8px;text-wrap:balance}
.pr-tal a{display:inline-flex;align-items:center;gap:4px;min-height:44px;font-size:15px;font-weight:600}.pr-tal a .a-ikon{width:16px;height:16px;stroke-width:2.4}
.pr-del{padding-top:40px}.pr-kredit{max-width:44ch;text-wrap:pretty}
.pr-logo{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;padding-top:4px}.pr-logo .flise{display:flex;align-items:center;justify-content:center;height:150px;border-radius:22px 22px 22px 5px;border:1px solid var(--streg)}
.pr-logo .lys{background:#F4F0E9}.pr-logo .moerk{background:#0E0F14}.pr-logo img{height:52px;width:auto}.pr-logo .hoej img{height:92px}
.pr-logo p{display:flex;align-items:center;gap:0 16px;font-size:15px;font-weight:600}.pr-logo p span{margin-right:auto}.pr-logo p a{display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-decoration-color:var(--streg);text-underline-offset:.25em}
@media(hover:hover){.pr-tal a:hover{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:.18em}}
@media(min-width:760px){.pr-tal{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:72px}.pr-tal>li+li{border-top:0}.pr-tal>li:nth-child(n+3){border-top:1px solid var(--streg)}.pr-logo{grid-template-columns:repeat(3,minmax(0,1fr))}}`;

export function presseside(tal) {
  const e = { titel: "Presse: tal om politik i København – Sagsvagt", beskrivelse: "Tal om politik i København, som medier kan bruge: hvilke partier der stemmer ens, den tætteste afstemning og åbne høringer. Logoer og kontakt.", sti: "presse.html" };
  const jsonld = { "@context": "https://schema.org", "@type": "WebPage", url: SITE + e.sti, name: e.titel, description: e.beskrivelse, inLanguage: "da", about: { "@id": `${SITE}#organisation` } };
  return `${hovedet({ ...e, jsonld, rod: "", stil: STIL })}<div class="a-w em"><h1 class="a-titel">Presse</h1>
${tal.length ? `<ul class="pr-tal">${tal.map((x) => `<li><b>${esc(x.tal)}</b><p>${esc(holdt(x.tekst))}</p><span class="a-meta">${esc(holdt(x.kilde))}</span><a href="${esc(x.href)}">${esc(x.link)}${appIkon("videre")}</a></li>`).join("")}</ul>` : ""}
<section class="pr-del">${overskrift("Skriv kilden sådan")}<p class="pr-kredit">${KREDIT}</p></section>
<section class="pr-del">${overskrift("Logo")}<ul class="pr-logo">${LOGOER.map(([t, f, flade]) => `<li><div class="flise ${flade}${f.endsWith("maerke") ? " hoej" : ""}"><img src="assets/presse/${f}.svg" alt="" loading="lazy"></div><p><span>${t}</span><a href="assets/presse/${f}.svg" download aria-label="${t} som SVG">SVG</a><a href="assets/presse/${f}.png" download aria-label="${t} som PNG">PNG</a></p></li>`).join("")}</ul></section>
<section class="pr-del">${overskrift("Kontakt")}<a class="a-knap" href="mailto:mansa@sagsvagt.dk">mansa@sagsvagt.dk</a></section></div>${bund("", "")}`;
}
export async function bygPresse(data) { const tal = pressetal(data); await writeFile(join(ROD, "presse.html"), presseside(tal)); return tal; }
