// Pæne adresser uden .html (avis/rene-adresser.mjs, Asger 16/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BEHOLD, renAdresse, renHtml, renTekst, renCss } from "../../avis/rene-adresser.mjs";

test("Relative, rod- og fulde adresser mister .html; ?forespørgsel og #anker bliver", () => {
  assert.equal(renAdresse("../sag/x.html", "sag/y.html"), "../sag/x");
  assert.equal(renAdresse("/priser.html?fra=mail#top", "sag/y.html"), "/priser?fra=mail#top");
  assert.equal(renAdresse("https://sagsvagt.dk/sag/x.html"), "https://sagsvagt.dk/sag/x");
  assert.equal(renAdresse("x.html#a", "kommune/vejle/y.html"), "x#a");
});

test("Forsiden, offline- og fejlsiden, andre sider og api/ røres ikke", () => {
  for (const [u, fil] of [["index.html", "priser.html"], ["../index.html", "sag/x.html"], ["/vagt.html", "x.html"], ["/offline.html", "x.html"],
    ["404.html", "x.html"], ...(BEHOLD.has("kommune/koebenhavn.html") ? [["../kommune/koebenhavn.html", "sag/x.html"]] : []), ["https://andre.dk/x.html", "x.html"], ["mailto:a@b.dk?body=x.html", "x.html"],
    ["/api/x.html", "x.html"], ["../assets/avis.css", "sag/x.html"], ["#indhold", "x.html"], ["../../x.html", "sag/x.html"]]) {
    assert.equal(renAdresse(u, fil), u, u);
  }
});

test("En undermappes forside bliver til mappen; sider med samme navn som en mappe får også den pæne adresse", () => {
  assert.equal(renAdresse("udvalg/index.html", "priser.html"), "udvalg/");
  assert.equal(renAdresse("index.html", "udvalg/x.html"), "./");
  // .htaccess slår DirectorySlash fra for dem (prøve 3 virkede hos Simply 16/12-2026)
  assert.equal(renAdresse("../kommune/vejle.html", "sag/x.html"), "../kommune/vejle");
  assert.equal(renAdresse("/erhverv.html", "x.html"), "/erhverv");
  assert.equal(renAdresse("../kommune/vejle/byraadet.html", "sag/x.html"), "../kommune/vejle/byraadet");
});

test("Adresser med æ, ø, å eller %-koder beholder .html (som i .htaccess)", () => {
  assert.equal(renAdresse("../sag/kk-2026-10-29-amager-øst-lokaludvalg-6.html", "sag/x.html"), "../sag/kk-2026-10-29-amager-øst-lokaludvalg-6.html");
  assert.equal(renAdresse("../sag/amager-%C3%B8st.html", "sag/x.html"), "../sag/amager-%C3%B8st.html");
});

test("HTML: href, kanonisk adresse, og:url og delelinks skrives om, men scripts med relative adresser røres ikke", () => {
  const ind = `<link rel="canonical" href="https://sagsvagt.dk/sag/x.html"><meta property="og:url" content="https://sagsvagt.dk/sag/x.html">
<a href='../priser.html'>p</a><a href="https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fsagsvagt.dk%2Fsag%2Fx.html%3Ffra%3Dfb">d</a>
<script>x.href=rod+"kommune/"+s+".html"</script>`;
  const ud = renHtml(ind, "sag/x.html");
  assert.match(ud, /canonical" href="https:\/\/sagsvagt\.dk\/sag\/x"/);
  assert.match(ud, /og:url" content="https:\/\/sagsvagt\.dk\/sag\/x"/);
  assert.match(ud, /href='\.\.\/priser'/);
  assert.match(ud, /u=https%3A%2F%2Fsagsvagt\.dk%2Fsag%2Fx%3Ffra%3Dfb/);
  assert.match(ud, /"kommune\/"\+s\+"\.html"/);
});

test("Sitemaps: fulde adresser mister .html, men ikke forsiden", () => {
  assert.equal(renTekst("<loc>https://sagsvagt.dk/sag/x.html</loc><loc>https://sagsvagt.dk/index.html</loc>"),
    "<loc>https://sagsvagt.dk/sag/x</loc><loc>https://sagsvagt.dk/index.html</loc>");
});

test("stilarkene mister kun kommentarer og indrykning; tekst i anførselstegn og url() er urørt", () => {
  const css = `/* Noter: { } "x" */
.a { color: red; } /* mere */
  .b::before { content: "/* ikke en kommentar */"; background: url(data:image/svg+xml,%3Csvg/*x*/%3E); }

@media (max-width: 640px) {
  .c > .d { margin: 0 auto; }
}
`;
  assert.equal(renCss(css), `.a { color: red; }
.b::before { content: "/* ikke en kommentar */"; background: url(data:image/svg+xml,%3Csvg/*x*/%3E); }
@media (max-width: 640px) {
.c > .d { margin: 0 auto; }
}
`);
});

test("alle vores stilark har de samme regler efter rensningen", () => {
  const regler = (t) => t.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\))|\/\*[\s\S]*?\*\//g, (_, b) => b || "").replace(/\s+/g, " ").trim();
  for (const f of ["avis.css", "avisforside.css", "glasbund.css", "politiker.css", "gadesoeg.css"]) {
    const css = readFileSync(join(import.meta.dirname, "..", "..", "assets", f), "utf8"), ren = renCss(css);
    assert.equal(regler(ren), regler(css), f);
    assert.equal((ren.match(/\{/g) || []).length, (ren.match(/\}/g) || []).length, `${f}: lige mange { og }`);
    assert.ok(ren.length < css.length, f);
  }
});
