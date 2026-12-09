// Performancetest med Lighthouse CI (npm run test:perf). Hver side måles tre gange som mobil med langsom forbindelse
// (Lighthouses standard), og medianen skal klare grænserne nedenfor. Rapporterne gemmes i test-resultater/lighthouse/.
// Grænserne ligger lidt under, hvad siderne fik ved første måling (9/11-2026), så de fanger en forværring, ikke støj.
// LCP svinger omkring 4 s på GitHubs maskiner (simuleret langsom mobil), derfor 5 s.
const { readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const PORT = 4400;
const { sager } = JSON.parse(readFileSync(join(__dirname, "assets", "sager.json"), "utf8"));
const sag = sager[0].url;
// Den nyeste sag med luftfoto: den tungeste slags sagsside (luftfotoet er det store billede øverst)
const luft = sager.find((s) => /plankort\//.test(s.b || "") && existsSync(join(__dirname, s.b.replace("plankort", "luftfoto"))))?.url;
// "opvarmning" (forsiden med ?opvarmning) måles først og kun for at varme testmaskinen op: den allerførste måling i en kørsel
// er langsom (TBT 1.095–1.535 ms 2/12 og 3/12-2026), og ingen grænser gælder for den (se assertMatrix).
const sider = ["?opvarmning", "", "index.html", sag, ...(luft && luft !== sag ? [luft] : []), "kommune/aarhus.html", "soeg.html"];
// Testserveren henter alle siderne og deres filer én gang, før den melder klar (tests/lighthouse-server.mjs), så ingen
// måling rammer en kold server. Den får listen herfra.
process.env.LH_SIDER = JSON.stringify(sider);

// Lokalt bruges Playwrights Chromium; i GitHub Actions den Chrome, der følger med maskinen
let chromePath = process.env.CHROME_PATH;
if (!chromePath && !process.env.CI) {
  try { const p = require("@playwright/test").chromium.executablePath(); if (existsSync(p)) chromePath = p; } catch {}
}

// Medianen af de tre målinger for hvert tal for sig. "median-run" vælger én hel måling ud fra FCP og TTI, og når de er
// ens i alle tre (som på forsiden 21/11-2026), kan den vælge den første, kolde måling (ydeevne 0,73 mod 0,95 og 0,95).
const grænser = (cls) => ({
  "categories:performance": ["error", { minScore: 0.8, aggregationMethod: "median" }],
  "categories:accessibility": ["error", { minScore: 0.9, aggregationMethod: "median" }],
  "categories:best-practices": ["error", { minScore: 0.9, aggregationMethod: "median" }],
  "categories:seo": ["error", { minScore: 0.9, aggregationMethod: "median" }],
  "largest-contentful-paint": ["error", { maxNumericValue: 5000, aggregationMethod: "median" }],
  "cumulative-layout-shift": ["error", { maxNumericValue: cls, aggregationMethod: "median" }],
});

module.exports = {
  ci: {
    collect: {
      startServerCommand: `node tests/lighthouse-server.mjs`,
      startServerReadyPattern: "Testserveren er varm",
      // Opvarmningen tager få sekunder; standarden er 10 s
      startServerReadyTimeout: 120000,
      url: sider.map((s) => `http://127.0.0.1:${PORT}/${s}`),
      numberOfRuns: 3,
      chromePath,
      settings: { chromeFlags: "--headless=new --no-sandbox" },
    },
    assert: {
      assertMatrix: [
        { matchingUrlPattern: "^(?!.*(soeg\\.html|opvarmning))", assertions: grænser(0.1) },
        // Søgesiden flytter sig lidt, når resultaterne kommer (0,12 på GitHub 9/11-2026). Googles grænse for "dårlig" er 0,25.
        { matchingUrlPattern: "soeg\\.html", assertions: grænser(0.25) },
      ],
    },
    upload: { target: "filesystem", outputDir: "test-resultater/lighthouse" },
  },
};
