// Faste adresser og skolereferatet (avis/adresser.mjs og avis/skole.mjs, skoleplanen trin 2 og 3, 15/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tidligereSider, gemForsvundne, skrivForsvundne, fraSide, findNy, FLYTTET } from "../../avis/adresser.mjs";
import { skoleSag, erSikker } from "../../avis/skole.mjs";
import { ordliste, ORDBOG_FORKLARING } from "../../avis/beriget.mjs";

const slug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa").normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const side = (titel, kilde) => `<html><body><h1 class="hl">${titel}</h1><p class="source"><a href="${kilde}" rel="nofollow">Punkt 3 hos kommunen</a></p></body></html>`;

test("en sag, der får nyt punktnummer i samme møde, sender den gamle adresse videre", async () => {
  const mappe = await mkdtemp(join(tmpdir(), "sag-"));
  await writeFile(join(mappe, "aeroe-2026-11-17-teknik-3.html"), side("Ærø Vand A/S &amp; takster", "https://dagsordener.aeroekommune.dk/vis?id=1"));
  await writeFile(join(mappe, "aeroe-2026-11-17-teknik-4.html"), side("Noget, der er væk", "https://dagsordener.aeroekommune.dk/vis?id=2"));
  const tidligere = await tidligereSider(mappe);
  const nye = [{ id: "aeroe-2026-11-17-teknik-5", titel: "Ærø Vand A/S & takster" }];
  const forsvundne = await gemForsvundne(mappe, tidligere, new Set(nye.map((s) => slug(s.id))));
  assert.equal(forsvundne.size, 2);
  const kort = await skrivForsvundne(mappe, forsvundne, nye, { slug });
  assert.deepEqual(kort, { "aeroe-2026-11-17-teknik-3": "aeroe-2026-11-17-teknik-5", "aeroe-2026-11-17-teknik-4": null });
  const flyttet = await readFile(join(mappe, "aeroe-2026-11-17-teknik-3.html"), "utf8");
  assert.match(flyttet, /http-equiv="refresh" content="0; url=\.\.\/sag\/aeroe-2026-11-17-teknik-5\.html"/);
  assert.match(flyttet, /noindex/);
  assert.match(flyttet, /rel="canonical" href="https:\/\/[^"]+\/sag\/aeroe-2026-11-17-teknik-5\.html"/, "canonical er absolut");
  const vaek = await readFile(join(mappe, "aeroe-2026-11-17-teknik-4.html"), "utf8");
  assert.doesNotMatch(vaek, /refresh/);
  assert.match(vaek, /Noget, der er væk/);
  assert.match(vaek, /href="https:\/\/dagsordener\.aeroekommune\.dk\/vis\?id=2"/, "linket til mødet hos kommunen");

  // Næste kørsel: siderne er nu "flyttet"-sider og skrives igen med samme mål, også når sagen stadig er væk
  const igen = await gemForsvundne(mappe, await tidligereSider(mappe), new Set(nye.map((s) => slug(s.id))));
  assert.deepEqual(await skrivForsvundne(mappe, igen, nye, { slug }), kort);
  assert.equal(fraSide(await readFile(join(mappe, "aeroe-2026-11-17-teknik-3.html"), "utf8")).til, "sag/aeroe-2026-11-17-teknik-5.html");
  assert.match(await readFile(join(mappe, "aeroe-2026-11-17-teknik-4.html"), "utf8"), new RegExp(FLYTTET));
});

test("kun samme møde og samme titel tæller som samme sag", () => {
  const nye = [{ id: "kk-2026-11-17-oekonomiudvalget-22", titel: "Frigivelse af anlægsmidler" }, { id: "kk-2026-11-18-oekonomiudvalget-21", titel: "Frigivelse af anlægsmidler" }];
  assert.equal(findNy("kk-2026-11-17-oekonomiudvalget-21", "frigivelse af anlægsmidler", nye, slug)?.id, "kk-2026-11-17-oekonomiudvalget-22");
  assert.equal(findNy("kk-2026-11-17-oekonomiudvalget-21", "en anden titel", nye, slug), null);
  assert.equal(findNy("kk-2026-11-17-oekonomiudvalget-21", "frigivelse af anlægsmidler", [nye[1]], slug), null, "et andet møde er en anden sag");
});

test("skolereferatet: beslutningen er kun sikker med et klart udfald og uden ændringsforslag", () => {
  assert.equal(erSikker({ status: "besluttet", udfald: "Indstillingen blev godkendt." }), true);
  assert.equal(erSikker({ status: "besluttet", kortBesl: "Godkendt.", beslutning: "Godkendt." }), true);
  assert.equal(erSikker({ status: "besluttet", kortBesl: "Ændringsforslag fra Rosa Lykke Yde om, at sagen godkendes.", beslutning: "Ændringsforslag fra Rosa Lykke Yde om, at sagen godkendes." }), false);
  assert.equal(erSikker({ status: "besluttet", kortBesl: "MED-temadagen var en god dag.", beslutning: "MED-temadagen var en god dag." }), false, "intet udfald");
  assert.equal(erSikker({ status: "behandlet" }), false, "beslutningen er ikke lagt ud");
  assert.equal(erSikker({ status: "kommer" }), true);
});

test("skolereferatet: felterne fra planen, med fast adresse og perspektiv kun for samme type", () => {
  const s = { id: "kk-2026-09-17-borgerrepraesentationen-17", url: "sag/kk-2026-09-17-borgerrepraesentationen-17.html", kommune: "København", udvalg: "Borgerrepræsentationen", dato: "2026-09-17", type: "referat",
    titel: "Grøn cykelgade i Vester Voldgade", resume: ["Ungerådet vil have en cykelgade."], status: "besluttet", udfald: "Indstillingen blev godkendt uden afstemning.",
    stemmer: { for: "A, F", imod: "V", undlod: "" }, naeste: "Forvaltningen går i gang.", emner: ["trafik", "unge"], kilde: "https://www.kk.dk/x", afsnit: [{ titel: "Indstilling", tekst: "Indstillingen om lokalplanen." }] };
  const perspektiv = { [s.id]: { type: "referat", hverdag: "Du kan cykle.", berorer: ["Cyklister"], for: [{ tekst: "Mere plads", grundlag: "sagen", daekning: "mere plads" }], imod: [] } };
  const x = skoleSag(s, { perspektiv });
  assert.equal(x.url, "sag/kk-2026-09-17-borgerrepraesentationen-17.html");
  assert.equal(x.besluttet, "Indstillingen blev godkendt uden afstemning.");
  assert.equal(x.sikker, true);
  assert.equal(x.niveau, "kommune");
  assert.deepEqual(x.for_imod.for[0], { tekst: "Mere plads", grundlag: "sagen", kilde: undefined, citat: "mere plads" });
  assert.equal(x.hverdag, "Du kan cykle.");
  assert.ok(x.ordliste.includes("indstilling") && x.ordliste.includes("lokalplan"), "ordene i grundform");
  assert.equal(x.tjekket, undefined, "ingen har tjekket sagen endnu");
  const dagsorden = skoleSag({ ...s, type: "dagsorden", status: "kommer", udfald: "" }, { perspektiv });
  assert.equal(dagsorden.hverdag, undefined, "perspektivet er skrevet til referatet");
  assert.equal(dagsorden.besluttet, "Ikke besluttet endnu.");
});

test("ordlisten: hvert ord én gang i grundform, og hvert ord har en forklaring i ordbogen", () => {
  const o = ordliste("Lokalplanen og lokalplan 12 sendes i offentlig høring.");
  assert.deepEqual(o.filter((x) => x === "lokalplan"), ["lokalplan"]);
  assert.ok(o.includes("offentlig høring"));
  for (const ord of o) assert.ok(ORDBOG_FORKLARING[ord], ord);
});
