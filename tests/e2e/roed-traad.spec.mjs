// Én rød tråd gennem hele avisen (Asger 27/12-2026: "Det skal være en rød tråd imellem hele avisen, så man altid kan komme frem og tilbage.
// Trykker man på sagsvagt logoet, skal man helt tilbage på landingpage")
import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { LANDING } from "../kontakt.mjs";

const SAG = "/sag/kk-2026-12-17-borgerrepraesentationen-25.html";
const FANER = ["/index.html", "/gade.html", "/soeg.html", "/moeder.html", "/min/index.html"];
const UNDER = [SAG, "/hoeringer.html", "/partier.html", "/kort.html", "/bjarvik.html", "/kommunekassen.html", "/presse.html", "/oversigt.html", "/om.html", "/priser.html", "/privatliv.html", "/emne/index.html", "/emne/trafik.html", "/emne/metro-m4.html",
  "/udvalg/index.html", "/udvalg/borgerrepraesentationen.html", "/bydel/christianshavn.html", "/sted/langebro.html", "/politikere/index.html", "/kommune/index.html", "/folketinget/index.html", "/region/index.html"].filter((s) => existsSync(new URL(`../..${s}`, import.meta.url)));
const computer = (info) => info.project.name === "computer";

test("alle avisens sider har den samme menu på det samme sted, og logoet fører til landingssiden", async ({ page }, info) => {
  test.setTimeout(90000);
  let foerste = null;
  for (const s of [...FANER, ...UNDER]) {
    await page.goto(s); await expect(page.locator("header.tm"), s).toHaveCount(1); await expect(page.locator(".tm-logo"), s).toBeVisible();
    const m = await page.evaluate(() => { const r = (q) => { const b = document.querySelector(q)?.getBoundingClientRect(); return b && b.width ? [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] : null; };
      return { logo: r(".tm-logo img.tm-l"), menu: [...document.querySelectorAll(".tm nav a")].map((a) => a.textContent), foerst: r(".tm nav a"), profil: r(".tm-profil"), faner: r(".gm-faner"), til: new URL(document.querySelector(".tm-logo").href).pathname, bredt: document.documentElement.scrollWidth - innerWidth, gamle: document.querySelectorAll("aside.gm, .masthead, .sh, .a-top").length }; });
    expect(m.til, s).toBe("/"); expect(m.menu, s).toEqual(["Avisen", "Nær dig", "Møder", "Søg", "Følger"]); expect(m.bredt, s).toBeLessThanOrEqual(1); expect(m.gamle, s).toBe(0);
    if (computer(info)) { expect(m.foerst, s).not.toBeNull(); expect(m.faner, s).toBeNull(); } else { expect(m.foerst, s).toBeNull(); expect(m.faner, s).not.toBeNull(); }
    foerste ||= m; for (const k of ["logo", "foerst", "profil"]) expect(m[k], `${s}: ${k} står et andet sted`).toEqual(foerste[k]);
    if (UNDER.includes(s)) await expect(page.locator(".tm-tilbage"), s).toBeVisible(); else await expect(page.locator(".tm-tilbage"), s).toBeHidden();
  }
});

// Telefonen: Asger 30/12-2026, "København gemmer sig". Dér dækkede bjælken overskriften, så snart man rullede lidt
test("bjælken bliver stående på computeren og ruller med op på telefonen, og indholdet flugter med logoet", async ({ page }, info) => {
  for (const s of ["/index.html", SAG, "/moeder.html", "/emne/trafik.html", "/udvalg/borgerrepraesentationen.html", "/bjarvik.html"]) {
    await page.goto(s); const kant = await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector(".tm-ind")).paddingLeft) + document.querySelector(".tm-ind").getBoundingClientRect().left, Math.min(...[...document.querySelectorAll("main h1, main .em-kort")].map((e) => e.getBoundingClientRect().left))]);
    expect(Math.abs(kant[0] - kant[1]), s).toBeLessThanOrEqual(3);
    await page.evaluate(() => scrollTo(0, 900)); await expect.poll(() => page.locator(".tm").evaluate((e) => Math.round(e.getBoundingClientRect().top)), s).toBe(info.project.name === "mobil" ? -900 : 0);
  }
});

test("Tilbage går til den side, man kom fra, dér hvor man slap, også efter fanerne inde på sagen", async ({ page }) => {
  await page.goto("/index.html"); const sag = page.locator('main a[href^="sag/"]').nth(6); await sag.scrollIntoViewIfNeeded(); const y = await page.evaluate(() => scrollY);
  await sag.click(); await expect(page).toHaveURL(/\/sag\//); await expect(page.locator(".tm-tilbage")).toBeVisible();
  await page.locator(".tm-tilbage").click(); await expect(page).toHaveURL(/\/index\.html$/); await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBeGreaterThanOrEqual(Math.max(0, Math.round(y) - 120));
  await page.goto("/emne/trafik.html"); await page.locator('main a[href*="/sag/"]').first().click(); await expect(page).toHaveURL(/\/sag\//);
  for (const f of ["#partier", "#noegletal"]) { await page.locator(`.ss-faner a[href="${f}"]`).click(); await expect(page).toHaveURL(new RegExp(`${f}$`)); }
  await page.evaluate(() => scrollTo(0, 0)); await page.locator(".tm-tilbage").click(); await expect(page).toHaveURL(/\/emne\/trafik\.html$/);
});

test("kommer man udefra, fører Tilbage til den liste, siden hører til", async ({ page }) => {
  for (const [s, til] of [[SAG, "/index.html"], ["/emne/trafik.html", "/emne/"], ["/udvalg/borgerrepraesentationen.html", "/udvalg/"], ["/hoeringer.html", "/moeder.html"], ["/sted/langebro.html", "/sted/"], ["/kort.html", "/soeg.html"]]) {
    await page.goto(s); expect(await page.locator(".tm-tilbage").evaluate((a) => new URL(a.href).pathname), s).toBe(til);
  }
  await page.goto(SAG); await page.locator(".tm-tilbage").click(); await expect(page).toHaveURL(/\/index\.html$/);
});

test("logget ind: logoet fører til landingssiden, men skriver man adressen, kommer man til avisen", async ({ page }) => {
  test.skip(!LANDING, "landingssiden er slået fra i avis/samlet.json");
  await page.route("**/api/mig.php", (r) => r.fulfill({ json: { email: "laeser@example.test", kommuner: [], profil: { navn: "Karla", emner: [], ord: [], foelger: [], gemte: [] } } }));
  await page.addInitScript(() => localStorage.setItem("sv-inde", "1"));
  await page.goto("/"); await expect(page).toHaveURL(/\/index\.html$/);
  await page.goto(SAG); await page.locator(".tm-logo").click(); await expect(page).toHaveURL(/\/$/); await expect(page.locator("h1")).toHaveText(/Hvad beslutter de i København/);
  await expect(page.locator(".a-top nav a").last()).toHaveText("Min avis");
  await page.getByRole("link", { name: "Læs avisen" }).first().click(); await expect(page).toHaveURL(/\/index\.html/);
});
