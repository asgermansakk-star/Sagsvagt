// Erhverv: flere sager om det samme projekt bliver til ét (samlProjekter), det, der er overstået, vises ikke (overstaaet i
// avis/signaler.mjs), og et tal i overskriften skal stå i kommunens tekst (udenGaet i avis/erhverv-fakta.mjs). Ingen AI-kald.
import { test } from "node:test";
import assert from "node:assert/strict";
import { samlProjekter, overstaaet, stadiet, stadieForJer, samletBeloeb, medUdbud } from "../../avis/signaler.mjs";
import { udenGaet, forkort } from "../../avis/erhverv-fakta.mjs";

const sag = (id, u, dato, f, mere = {}) => ({ id, k: "koebenhavn", kn: "København", t: `Titel ${id}`, u, dato, url: `sag/${id}.html`, n: `koebenhavn|titel ${id}`, ty: { signaler: "plan" }, vej: [], ...(f && { f }), ...mere });

test("ét projekt: den nyeste sag i et udvalg, der beslutter, og de andre som dets vej", () => {
  const [p, ...andre] = samlProjekter([
    sag("lokal", "Amager Vest Lokaludvalg", "2026-12-10", { projekt: "Metro M5", se_efter: "Høringen slutter 5. februar 2027", muligheder: ["rådgiver"] }, { rv: 1, geo: [55.6, 12.6] }),
    sag("gammel", "Teknik- og Miljøudvalget", "2026-10-05", { projekt: "metro  M5", bygherre: "Metroselskabet", muligheder: ["entreprenør"] }, { rv: 3 }),
    sag("ny", "Borgerrepræsentationen", "2026-11-26", { projekt: "Metro M5", overskrift: "Ny metrolinje fra Østerport til Hovedbanegården", bygherre: null, muligheder: ["entreprenør", "arkitekt"] }, { ty: { energi: "varme" }, rv: 2 }),
  ]);
  assert.equal(andre.length, 0);
  assert.equal(p.id, "ny"); assert.equal(p.n, "koebenhavn|projekt:metro m5");
  assert.deepEqual(p.gn.toSorted(), ["koebenhavn|titel gammel", "koebenhavn|titel lokal", "koebenhavn|titel ny"]);
  assert.deepEqual(p.vej.map((b) => b[1]), ["2026-10-05", "2026-11-26", "2026-12-10"], "ældst først");
  assert.equal(p.f.bygherre, "Metroselskabet", "det, sagen selv ikke siger, kommer fra de andre");
  assert.equal(p.f.se_efter, "Høringen slutter 5. februar 2027");
  assert.deepEqual(p.f.muligheder.toSorted(), ["arkitekt", "entreprenør", "rådgiver"]);
  assert.deepEqual(p.ty, { signaler: "plan", energi: "varme" }); assert.equal(p.rv, 3); assert.deepEqual(p.geo, [55.6, 12.6]);
});

test("har kun lokaludvalget haft projektet, står den nyeste der, og Byrådet tæller som et udvalg, der beslutter", () => {
  const f = { projekt: "Skolegården" };
  assert.equal(samlProjekter([sag("a", "Valby Lokaludvalg", "2026-11-01", f), sag("b", "Ældrerådet", "2026-12-01", f)])[0].id, "b");
  assert.equal(samlProjekter([sag("a", "Byrådet", "2026-11-01", f), sag("b", "Handicaprådet", "2026-12-01", f)])[0].id, "a");
});

test("samme navn i to kommuner, sager uden projektnavn og sager, der ikke er et projekt, samles ikke", () => {
  const l = [sag("a", "Byrådet", "2026-12-01", { projekt: "Havnen" }), sag("b", "Byrådet", "2026-12-01", { projekt: "Havnen" }, { k: "vejle" }),
    sag("c", "Byrådet", "2026-12-01", {}), sag("d", "Byrådet", "2026-12-01"), sag("e", "Byrådet", "2026-12-01", { projekt: "Havnen", er_projekt: false })];
  const ud = samlProjekter(l);
  assert.deepEqual(ud.map((x) => x.id), ["a", "b", "c", "d", "e"]);
  assert.equal(ud[0].n, "koebenhavn|projekt:havnen"); assert.deepEqual(ud[0].vej, [], "én behandling er ingen vej");
  for (const i of [2, 3, 4]) assert.equal(ud[i], l[i], "røres ikke");
});

test("det, man skulle holde øje med, forsvinder, når det er overstået", () => {
  const paa = (tekst, dag) => overstaaet(tekst, "2026-12-01", dag);
  for (const [tekst, sidste, efter] of [
    ["Høringen slutter 5. februar 2027", "2027-02-05", "2027-02-06"], ["Høringen slutter 5. februar", "2027-02-05", "2027-02-06"],
    ["Konkurrencen udskrives i februar 2027", "2027-02-28", "2027-03-01"], ["Byggeriet begynder i efteråret 2027", "2027-11-30", "2027-12-01"],
    ["Udbuddet kommer i 1. kvartal 2027", "2027-03-31", "2027-04-01"], ["Indstillingen kommer i 2. kvartal af 2027", "2027-06-30", "2027-07-01"],
    ["Byggeriet begynder i starten af 2027", "2027-04-30", "2027-05-01"], ["Planen vedtages i midten af 2027", "2027-08-31", "2027-09-01"], ["Arbejdet begynder i andet halvår af 2027", "2027-12-31", "2028-01-01"],
    ["Første del i foråret 2027, resten i 2028", "2028-12-31", "2029-01-01"]]) {
    assert.ok(!paa(tekst, sidste), `${tekst} gælder stadig ${sidste}`); assert.ok(paa(tekst, efter), `${tekst} er overstået ${efter}`);
  }
  assert.ok(!paa("Projektet kommer i udbud", "2030-01-01"), "uden en tid ved vi det ikke"); assert.ok(!paa(null, "2030-01-01"));
});

test("et tal i overskriften eller i 'se efter', som ikke står i kommunens tekst, vises ikke", () => {
  const s = { titel: "Skema A, Bryggernes Plads", afsnit: [{ titel: "Indstilling", tekst: "Der opføres 134 almene boliger for 1.250 mio. kr. Udbuddet ventes i foråret 2027." }] };
  const k = { overskrift: "134 boliger på Bryggernes Plads", se_efter: "Udbuddet kommer i foråret 2027", hvad: "Boliger" };
  assert.deepEqual(udenGaet(k, s), k);
  assert.equal(udenGaet({ ...k, overskrift: "150 boliger på Bryggernes Plads" }, s).overskrift, null);
  assert.equal(udenGaet({ ...k, se_efter: "Udbuddet kommer i foråret 2028" }, s).se_efter, null);
  assert.equal(udenGaet({ ...k, overskrift: "Boliger for 1.250 mio. kr. på Bryggernes Plads" }, s).overskrift, "Boliger for 1.250 mio. kr. på Bryggernes Plads");
  const gammelt = { hvad: "Et kort fra før", beloeb_kr: 1 }; assert.equal(udenGaet(gammelt, s), gammelt);
});

test("en lang sag forkortes i midten, så det, der sker som det næste, bliver", () => {
  const a = (titel, tekst) => ({ titel, tekst });
  assert.equal(forkort([a("Løsning", "Kort."), a("Videre proces", "Udbud i maj.")]), "## Løsning\nKort.\n\n## Videre proces\nUdbud i maj.");
  const lang = forkort([a("Indstilling", "Vi beder om penge."), a("Løsning", "Meget. ".repeat(3000)), a("Videre proces", "Konkurrencen udskrives i februar 2027."), a("Beslutning", "Godkendt.")]);
  assert.ok(lang.length < 9200, String(lang.length)); assert.match(lang, /^## Indstilling\nVi beder om penge\./); assert.match(lang, / …\n\n## Videre proces\nKonkurrencen udskrives i februar 2027\.\n\n## Beslutning\nGodkendt\.$/);
});

test("et lokaludvalg vedtager ikke projektet, og en endelig vedtagelse, der er godkendt, er vedtaget", () => {
  const paa = (u, id, ud = "", st = "besluttet", t = "") => stadiet({ u, ud, st, t }, id);
  assert.equal(paa("Amager Øst Lokaludvalg", "vedtaget", "Indstillingen blev vedtaget."), "behandlet"); assert.equal(paa("Ældrerådet", "igang"), "behandlet");
  assert.equal(paa("Amager Øst Lokaludvalg", "hoering"), "hoering"); assert.equal(paa("Byrådet", "igang"), "igang");
  assert.equal(paa("Borgerrepræsentationen", "endelig", "Indstillingen blev godkendt med 51 stemmer mod 2."), "vedtaget");
  assert.equal(paa("Teknisk Udvalg", "endelig", "Indstillingen blev anbefalet over for Byrådet."), "endelig", "Byrådet mangler");
  assert.equal(paa("Byrådet", "endelig", "Indstillingen blev ikke godkendt."), "endelig"); assert.equal(paa("Byrådet", "endelig", "", "kommer"), "endelig");
  assert.equal(paa("Byrådet", "igang", "", "kommer", "Anlægsbevilling til Bygade"), "endelig", "der er ikke stemt endnu"); assert.equal(paa("Byrådet", "igang", "", "kommer", "Orientering om status på byggeri"), "igang");
  const ja = "Indstillingen blev godkendt uden afstemning.";
  assert.equal(paa("Byrådet", "forslag", ja, "besluttet", "Forslag til lokalplan Levantkaj I med kommuneplantillæg"), "hoering", "planforslaget sendes ud");
  assert.equal(paa("Teknisk Udvalg", "forslag", ja, "besluttet", "Projektforslag for seks bylivsgader"), "vedtaget");
  assert.equal(paa("Østerbro Lokaludvalg", "forslag", ja, "besluttet", "Projektforslag for seks bylivsgader"), "forslag"); assert.equal(paa("Byrådet", "forslag", "", "kommer", "Projektforslag for en plads"), "forslag");
});

test("stadiet er arbejdets og ikke kun politikernes (ny agent 29/12-2026)", () => {
  const ved = (sd, tidsplan, se_efter, idag = "2026-12-29") => stadieForJer(sd, { tidsplan, se_efter }, "2026-12-17", idag);
  for (const t of ["Det endelige projekt blev godkendt 15. april 2024; byggeriet er i gang", "renovering og nybyggeri var i gang i oktober 2026", "huset er ved at blive opført"]) assert.equal(ved("vedtaget", t), "igang", t);
  assert.equal(ved("behandlet", "renovering og nybyggeri er i gang"), "igang");
  // Pengene er givet, men arbejdet begynder senere: det er en mulighed
  for (const [t, e] of [["Anlægsstart ventes i april 2027, i brug i juli 2027"], ["14,5 mio. kr. i 2027", "Arbejdet udføres i 2027 for 14,5 mio. kr. og fortsætter til 2029"], ["Arbejdet sættes i gang 2027-2029"]]) assert.equal(ved("igang", t, e), "vedtaget", t);
  assert.equal(ved("igang", "Anlægsstart ventes i april 2027", null, "2027-05-02"), "igang", "nu er den begyndt");
  assert.equal(ved("igang", "Miljøundersøgelsen løber til 2032", "anlæg besluttes senere"), "igang"); assert.equal(ved("igang"), "igang");
  assert.equal(ved("hoering", "Arbejdet med planen er i gang"), "hoering", "en plan er ikke et byggeri"); assert.equal(stadieForJer("ide", undefined, "2026-12-17", "2026-12-29"), "ide");
});

test("beløb til hver sin del af projektet lægges sammen, andre gør ikke", () => {
  for (const [t, kr] of [["lån på 318,1 mio. kr. til renoveringen og 125,2 mio. kr. til de nye boliger", 443300000], ["lån på 790,7 og 172 mio. kr. til renoveringen og 157,6 mio. kr. til de nye boliger", 1120300000],
    ["5,1 mio. kr. til cykelgaden og 3,6 mio. kr. til broens landing, afsat i Budget 2025", 8700000]]) assert.equal(samletBeloeb(t), kr, t);
  for (const t of ["anlægsbevilling på 119,9 mio. kr., heraf 53,0 mio. kr. til Vigerslev Allé", "400 til 417 mio. kr., hvis broen fortsat kan åbnes, ellers 150 til 200 mio. kr.", "samlet pris 34,5 mio. kr. inkl. 5 % regulering", "29,2 mio. kr. til ni indsatser i 2027-2029",
    "26 mio. kr. fra Realdania til På Bjerget og ca. 55 mio. kr. til Bispebjerg Torv", "46.000 kr. til en rådgiver", null]) assert.equal(samletBeloeb(t), null, String(t));
});

test("vinderen af udbuddet står på projektet, når sagen venter på en entreprenør", () => {
  const x = { k: "koebenhavn", sd: "vedtaget", dato: "2026-11-05", f: { projekt: "Lersøparken", se_efter: "Kommunen forhandler med en entreprenør om arbejdet", naeste: "Kontrakt" } };
  const u = (id, art, dato, mere = {}) => ({ id, art, dato, k: ["koebenhavn"], titel: "Skybrudsprojekt i Lersøparken", g: ["bygge"], vinder: art === "vundet" ? ["Gravefirma A/S"] : [], ...mere });
  const y = medUdbud(x, [u("1", "aaben", "2026-08-06"), u("2", "vundet", "2026-12-17")]);
  assert.deepEqual(y.ub, ["2", "1"]); assert.equal(y.sd, "igang"); assert.equal(y.f.se_efter, "Gravefirma A/S har fået opgaven");
  assert.equal(medUdbud(x, [u("2", "vundet", "2026-10-01")]).sd, "vedtaget", "en ældre tildeling er noget andet");
  assert.equal(medUdbud(x, [u("2", "vundet", "2026-12-17", { g: ["raadgivning"] })]).sd, "vedtaget", "en rådgiver bygger ikke");
  assert.equal(medUdbud({ ...x, f: { ...x.f, se_efter: "Planen kommer i høring", naeste: null } }, [u("2", "vundet", "2026-12-17")]).sd, "vedtaget");
  assert.equal(medUdbud(x, [u("2", "vundet", "2026-12-17", { k: ["vejle"] })]), x); assert.equal(medUdbud(x, [u("2", "vundet", "2026-12-17", { titel: "Lersøparkens Allé" })]), x, "hele ordet");
  assert.equal(medUdbud({ ...x, f: undefined }, [u("2", "vundet", "2026-12-17")]).ub, undefined);
});
