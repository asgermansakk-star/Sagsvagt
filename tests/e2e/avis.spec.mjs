// Avisen på hjemmesiden, som den er i appen (avis/avisen.mjs og assets/avisen.js, Asger 27/12-2026).
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { APPAVIS } from "../kontakt.mjs";

test.skip(!APPAVIS, "avisen som i appen er slået fra i avis/samlet.json");
const laes = (f) => JSON.parse(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")), D = APPAVIS ? laes("assets/avis.json") : null;
test.beforeEach(async ({ page }, info) => { info.fejl = []; page.on("pageerror", (e) => info.fejl.push(e.message)); await page.route((u) => !["127.0.0.1", "localhost"].includes(u.hostname), (r) => r.abort()); });
test.afterEach(async ({ page }, info) => { expect(info.fejl, "JavaScript-fejl").toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "kan trækkes sidelæns").toBeLessThanOrEqual(0); });
const inde = async (page, profil) => { await page.addInitScript(() => localStorage.setItem("sv-inde", "1")); await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "test@example.test", profil } })); };

test("rækkefølgen er appens, hver sag står højst ét sted, og alle links virker", async ({ page, request }) => {
  await page.goto("/index.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("København");
  expect((await page.locator("main h2").allTextContents()).map((t) => t.trim())).toEqual(["Sig din mening", "Bjarvik: pengene bag byen", "På vej", "Her var de uenige", "Besluttet"].filter((t) => t !== "På vej" || D.sager.some((s) => s.s === "kommer" && s.d >= D.idag)));
  await expect(page.locator("#av-top .a-sager li")).toHaveCount(3); await expect(page.locator(".av-slut")).toHaveText("Det var avisen.");
  const sager = await page.locator("#av-top a, #av-rest .av-uenige a, #av-rest .a-sager a").evaluateAll((l) => l.map((a) => a.getAttribute("href"))); expect(new Set(sager).size).toBe(sager.length);
  for (const u of await page.locator("main a[href]:not([href^='http'])").evaluateAll((l) => [...new Set(l.map((a) => a.href.split("#")[0]))])) expect((await request.get(u)).status(), u).toBe(200);
});
test("prikkerne er stemmerne, og tallene står i sagen", async ({ page }) => {
  await page.goto("/index.html"); const l = page.locator(".av-uenige li"); expect(await l.count()).toBeGreaterThan(0);
  for (const x of await l.all()) { const [ja, nej] = (await x.locator(".av-stemmer>span>span>b").allTextContents()).map(Number); await expect(x.locator("i.ja b")).toHaveCount(ja); await expect(x.locator("i.nej b")).toHaveCount(nej); }
});
test("et emne viser kun det emne, Alt viser det hele igen, og uden JavaScript er pillerne links til emnesiderne", async ({ page, browser }) => {
  await page.goto("/index.html"); const foer = await page.locator("#av-top").innerText();
  await page.locator('#av-emner a[data-e="bolig"]').click(); await expect(page.locator('#av-emner a[data-e="bolig"]')).toHaveAttribute("aria-current", "true"); await expect(page.locator("#av-fast")).toBeHidden();
  const paa = new Map(D.sager.map((s) => [s.w, s])); for (const h of await page.locator("#av-top a").evaluateAll((l) => l.map((a) => a.getAttribute("href")))) expect(paa.get(h).E).toContain("bolig");
  await page.locator('#av-emner a[data-e="alt"]').click(); await expect(page.locator("#av-fast")).toBeVisible(); expect(await page.locator("#av-top").innerText()).toBe(foer);
  const c = await browser.newContext({ javaScriptEnabled: false }), p = await c.newPage(); await p.goto("/index.html"); await expect(p.locator("#av-top .a-top-sag")).toBeVisible(); await expect(p.locator('#av-emner a[data-e="bolig"]')).toHaveAttribute("href", "emne/bolig.html"); await c.close();
});
test("logget ind: hilsen med fornavn, Til dig med egne emner først og Nyt i dine sager", async ({ page }) => {
  // En sag, man har gemt, som senere er behandlet igen
  const alle = laes("assets/avis-sager.json"), senere = alle.find((s) => D.sager.some((x) => x.i === s.i) && alle.some((g) => g.n === s.n && g.d < s.d)), gemt = alle.find((g) => g.n === senere.n && g.d < senere.d);
  await inde(page, { navn: "Karla Test", emner: ["klima"], ord: [], foelger: [], gemte: [gemt.i] }); await page.clock.setFixedTime(new Date("2026-12-27T19:00:00")); await page.goto("/index.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Godaften, Karla"); await expect(page.locator("#av-linje")).toContainText("København");
  expect((await page.locator("#av-emner a").allTextContents()).slice(0, 3)).toEqual(["Til dig", "Alt", "Klima og grønt"]); await expect(page.locator('#av-emner a[data-e="mit"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#av-dine h2")).toHaveText("Nyt i dine sager"); await expect(page.locator("#av-dine a.a-sag")).toHaveCount(1);
  await expect(page.locator(".tm-log")).toBeHidden(); await expect(page.locator('.tm a[href*="tilmeld"]')).toBeHidden();
});
test("telefonen har appens faner, og Profil åbner arket", async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "fanerne står kun på telefonen"); await page.addInitScript(() => localStorage.setItem("sv-inde", "1")); await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "karla@example.test", profil: { navn: "Karla", emner: [] } } })); await page.goto("/index.html");
  await expect(page.locator(".gm-faner .mig-av")).toHaveText("K"); await page.evaluate(() => document.querySelectorAll(".mig-av").forEach((e) => e.remove()));
  await expect(page.locator(".gm-faner > :visible")).toHaveText(["Avisen", "Nær dig", "Følger", "Profil", "Søg"]); await expect(page.locator('.gm-faner [aria-current="page"]')).toHaveText("Avisen");
  const h = await page.locator(".gm-faner > :visible").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().height))); expect(new Set(h).size).toBe(1); expect(h[0]).toBeGreaterThanOrEqual(44);
  await page.locator(".gm-faner [data-mig]").click(); await expect(page.locator("#mig a", { hasText: "Møder" })).toBeVisible();
});
