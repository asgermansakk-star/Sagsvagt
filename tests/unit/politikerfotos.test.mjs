import { test } from "node:test";
import assert from "node:assert/strict";
import { findFoto, pressefoto, oestNoegle, KREDIT, EGNE } from "../../avis/hent-politikerfotos.mjs";
import { foto, FOTOS, mini, listeKredit, VIS_FOTOS } from "../../avis/politikere.mjs";

const H = { esc: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;") };

test("fotos: regionens filnavn findes trods anden stavemåde, men kun entydigt", () => {
  const f = new Map([["soren-norlander", "a"], ["joachim-hofmann", "b"], ["sara-darling", "c"], ["michael-hansen", "d"], ["mikael-hansen", "e"], ["jacob-klaerke", "f"], ["mette-hansen", "g"], ["mette-jensen", "h"]]);
  assert.equal(findFoto("soeren-norlander", f), "a");
  assert.equal(findFoto("joachim-hoffmann", f), "b");
  assert.equal(findFoto("sara-darling-joergensen", f), "c");
  assert.equal(findFoto("michael-hansen", f), "d");
  assert.equal(findFoto("mikael-hansen", f), "e");
  assert.equal(findFoto("jakob-klaerke", f), "f");
  assert.equal(findFoto("anja-lund", f), null);
  // "mette" alene er ikke nok til at vælge et foto
  assert.equal(findFoto("mette", f), null);
});

test("fotos: kreditlinje følger altid fotoet, og uden foto står partimærket", () => {
  const [id, f] = Object.entries(FOTOS)[0];
  const med = foto({ id, navn: "Test Person", parti: "Venstre, Danmarks Liberale Parti" }, "../../../", H, true);
  assert.match(med.billede, new RegExp(`assets/politikere/foto/${f.fil}`));
  assert.match(med.billede, /alt="Test Person"/);
  assert.match(med.kredit, /^<p class="pl-kredit">Foto: /);
  const uden = foto({ id: "findes-ikke", navn: "Test Person", parti: "Venstre, Danmarks Liberale Parti" }, "../../../", H, true);
  assert.equal(uden.kredit, "");
  assert.match(uden.billede, /class="pl-parti"/);
  for (const v of Object.values(FOTOS)) assert.match(v.kredit, /^Foto: \S/);
});

test("fotos: Borgerrepræsentationens pressefoto tages fra afsnittet Pressefoto, ikke fra sidens andre billeder", () => {
  const side = `<img src="/sites/default/files/styles/4_3_696px/public/2026-01/A_B_0553.jpg?itok=x">
<section class="paragraph--type--download-files"><h2 class="field" id="paragraph-download-files-title">
  Pressefoto
</h2><div><a href="/sites/default/files/2026-02/A_B.jpg" type="image/jpeg">A_B.jpg</a></div></section>
<section><a href="/sites/default/files/andet.jpg">andet</a></section>`;
  assert.equal(pressefoto(side), "/sites/default/files/2026-02/A_B.jpg");
  assert.equal(pressefoto(`<img src="/sites/default/files/x.jpg"><h2>Udvalg</h2>`), null);
});

test("fotos: Region Østdanmarks filnavne giver navnet, også med stavefejl og accenter", () => {
  assert.equal(oestNoegle("lars-gaardhoej-region-oestdanmark"), "lars-gaardhoej");
  assert.equal(oestNoegle("laila-kildesgaard-region-oestdanmarl"), "laila-kildesgaard");
  assert.equal(oestNoegle("bruno-jerup-region-oestdamark"), "bruno-jerup");
  assert.equal(oestNoegle("julie-hoff-soerensen-julie-hoff-soerensen"), "julie-hoff-soerensen");
  assert.equal(oestNoegle("ren%C3%A9-danielsson-region-oestdanmark"), "rene-danielsson");
  const f = new Map([["guel-oezcan", "a"], ["rene-danielsson", "b"]]);
  assert.equal(findFoto("gul-oezcan", f), "a");
  assert.equal(findFoto("rene-danielsson", f), "b");
});

test("fotos: alle kreditlinjer, også de tilsendte, begynder med Foto:", () => {
  for (const k of [...Object.values(KREDIT), ...EGNE.map((e) => e.kredit)]) assert.match(k, /^Foto: \S/);
  assert.equal(KREDIT.kbh, "Foto: Claudia Dons");
});

test("fotos i listerne: foto i partiets ring, ellers partimærket, og kreditten samlet under listen", () => {
  const kbh = Object.keys(FOTOS).filter((id) => id.startsWith("kbh-")).slice(0, 2);
  const ft = Object.keys(FOTOS).filter((id) => id.startsWith("ft-"));
  const a = { id: kbh[0], navn: "A Test", parti: "Venstre, Danmarks Liberale Parti" };
  const b = { id: kbh[1], navn: "B Test", parti: "Venstre, Danmarks Liberale Parti" };
  const u = { id: "findes-ikke", navn: "C Test", parti: "Venstre, Danmarks Liberale Parti" };
  assert.match(mini(a, "../", H, true), /class="pl-mini pl-mini-foto"[^>]*--p:/);
  assert.match(mini(a, "../", H, true), new RegExp(`src="\\.\\./assets/politikere/foto/${FOTOS[a.id].fil}"`));
  assert.match(mini(u, "../", H, true), /class="pl-mini"/);
  assert.doesNotMatch(mini(u, "../", H, true), /<img/);
  assert.equal(listeKredit([a, b, u], H, true), `<p class="pl-kredit pl-kredit-liste">Fotos: ${FOTOS[a.id].kredit.replace(/^Foto: /, "")}</p>`);
  assert.equal(listeKredit([u], H, true), "");
  // Forskellige fotografer: hver kreditlinje med navnene på dem, den gælder
  if (ft.length >= 1) {
    const f = { id: ft[0], navn: "F Test", parti: "Moderaterne" };
    const k = listeKredit([a, f], H, true);
    assert.match(k, /Foto af A Test: /);
    assert.match(k, /Foto af F Test: /);
  }
});

test("fotos: hvert tilsendt foto eller ministeriefoto har én kilde, og et udsnit ligger inden for billedets bredde", () => {
  for (const e of EGNE) {
    assert.ok(!!e.fil !== !!e.url, `${e.navn}: enten fil eller url`);
    if (e.url) assert.match(e.url, /^https:\/\//);
    if (e.udsnit) {
      const [x, y, s] = e.udsnit;
      assert.ok(x >= 0 && y >= 0 && s > 0 && x + s <= 1, `${e.navn}: udsnittet går uden for bredden`);
    }
  }
  // Hvert medlem kun én gang
  assert.equal(new Set(EGNE.map((e) => e.navn)).size, EGNE.length);
});

// Asger 22/12-2026: ingen portrætter på sitet, før Sagsvagt er anmeldt til Pressenævnet
test("fotos: så længe VIS_FOTOS er slået fra, viser ingen side et portræt eller en fotokredit", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  assert.equal(VIS_FOTOS, false);
  const [id] = Object.keys(FOTOS);
  const m = { id, navn: "Test Person", parti: "Venstre, Danmarks Liberale Parti" };
  const f = foto(m, "../", H);
  assert.doesNotMatch(f.billede, /<img/);
  assert.equal(f.kredit, "");
  assert.doesNotMatch(mini(m, "../", H), /<img/);
  assert.equal(listeKredit([m], H), "");
  const rod = join(import.meta.dirname, "..", "..");
  const fund = [];
  const gaa = (d) => { for (const n of readdirSync(d)) { if (n === "node_modules" || n.startsWith(".")) continue; const p = join(d, n); if (statSync(p).isDirectory()) gaa(p); else if (n.endsWith(".html") && readFileSync(p, "utf8").includes("assets/politikere/foto/")) fund.push(p.slice(rod.length + 1)); } };
  for (const d of ["folketinget", "kommune", "region", "sag", "politikere", "kommune-samlet", "sektor", "shop", "min", "erhverv"]) { try { gaa(join(rod, d)); } catch {} }
  // De nye flader: forsiden til loggede ind tegner "Politikere du følger" i browseren og må hverken hente fotos eller fotolisten
  for (const f of readdirSync(rod)) if (f.endsWith(".html") && /assets\/politikere\/(foto\/|fotos\.json)/.test(readFileSync(join(rod, f), "utf8"))) fund.push(f);
  assert.deepEqual(fund.slice(0, 5), [], `${fund.length} sider viser stadig portrætter`);
  assert.match(readFileSync(join(rod, ".htaccess"), "utf8"), /RedirectMatch 410 \^\/assets\/politikere\/foto\//);
});
