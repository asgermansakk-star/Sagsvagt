// Koden fra et opslag (?fra=stregen1) skal stå ved tilmeldingen, også når læseren først er gået videre til andre sider (assets/konto.js,
// vagt.html). Intet må gemmes i browseren undervejs. Kampagnen 12.-24. januar 2027 måles på de syv koder.
import { test, expect } from "@playwright/test";
import { LANDING, LIVE } from "../kontakt.mjs";
import { readFileSync } from "node:fs";

const KODER = ["stregen1", "laes1", "stemt1", "stregen2", "laes2", "stemt2", "hotelfilm"];
const { sager } = JSON.parse(readFileSync(new URL("../../assets/sager.json", import.meta.url), "utf8"));
const SAG = "/" + sager.find((s) => s.st === "besluttet").url; // den nyeste, så prøven også virker, når gamle sager ryddes

test.beforeEach(async ({ page }, info) => {
  info.fejl = []; page.on("pageerror", (e) => info.fejl.push(e.message));
  await page.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (r) => r.abort());
});
test.afterEach(async ({ page }, info) => {
  expect(info.fejl, "JavaScript-fejl på siden").toEqual([]);
  const gemt = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  for (const k of KODER) expect(gemt, "koden er ikke gemt i browseren").not.toContain(k);
});
// Svarer som serveren og giver kilden, siden sendte
const fangKilde = (page) => new Promise((ok) => page.route("**/api/tilmeld.php", (r) => { ok(r.request().postDataJSON().kilde); return r.fulfill({ json: { ok: true } }); }));

for (const kode of KODER) test(`${kode}: fra opslaget til en sag, videre til en anden side og så tilmeldingen`, async ({ page }) => {
  await page.goto(`${SAG}?fra=${kode}`);
  await page.evaluate(() => { const a = document.createElement("a"); a.href = "/hoeringer.html"; a.id = "videre"; a.textContent = "Høringer"; document.querySelector("main").prepend(a); });
  await page.locator("#videre").click(); await expect(page).toHaveURL(new RegExp(`hoeringer\\.html\\?via=${kode}$`));
  await page.waitForLoadState(); // adressen skifter, før siden er læst ind
  await page.evaluate(() => { const a = document.createElement("a"); a.href = "/vagt.html?fra=hoeringer#tilmeld"; a.id = "op"; a.textContent = "Skriv dig op"; document.querySelector("main").prepend(a); });
  await page.locator("#op").click(); await expect(page).toHaveURL(/vagt\.html/);
  await expect(page.locator("#kilde")).toHaveValue(`hoeringer|fra=${kode}`);
});
test("tilmeldingen på den side, opslaget peger på, har koden", async ({ page }) => {
  await page.goto("/vagt.html?fra=stemt1#tilmeld"); await expect(page.locator("#kilde")).toHaveValue("stemt1");
});
test("Følg på en sag, man er gået videre til, sender koden med", async ({ page }) => {
  const med = sager.filter((s) => s.st === "besluttet").slice(0, 60); let fundet = false;
  for (const s of med) { await page.goto(`/${s.url}?via=laes2`); if (await page.locator(".foelg-knap").count()) { fundet = true; break; } }
  expect(fundet, "en sag med Følg").toBe(true);
  const kilde = fangKilde(page); await page.locator(".foelg-knap").click();
  await page.locator(".foelg-form input[type=email]").fill("test@example.test"); await page.locator(".foelg-form input[name=samtykke]").check(); await page.locator(".foelg-form button").click();
  expect(await kilde).toMatch(/^sag \/sag\/.*\|fra=laes2$/);
});
(LIVE ? test.skip : test)("login-væggen på avisens forside sender koden med", async ({ page }) => { // live kan avisen læses uden login, så væggen findes ikke
  await page.goto("/index.html?via=hotelfilm"); const kilde = fangKilde(page), f = page.locator("#login-lag .ll-mail");
  await f.locator("input[type=email]").fill("test@example.test"); await f.locator("input[name=samtykke]").check(); await f.locator("button[type=submit], button").first().click();
  expect(await kilde).toBe("login-væg /index.html|fra=hotelfilm");
});
// Filmens link er sagsvagt.dk/vagt?fra=stregen1. Siden er nu kun tilmeldingen, så man lander på forsiden og har stadig koden med
(LANDING ? test : test.skip)("filmens link går til forsiden, og koden er med hele vejen til tilmeldingen", async ({ page }) => {
  await page.goto("/vagt.html?fra=stregen1"); await expect(page).toHaveURL(/\/\?fra=stregen1$/); await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Hvad beslutter de\s*i København\?$/);
  await page.getByRole("link", { name: "Få mandagsmailen" }).click(); await expect(page.locator("#kilde")).toHaveValue("landing-mail|fra=stregen1");
  await page.goto("/?fra=stregen1"); await page.getByRole("link", { name: "Læs avisen" }).click(); await expect(page).toHaveURL(/\/index\.html\?via=stregen1$/); await expect(page.locator("#av-top .a-top-sag")).toBeVisible();
  await page.locator("#av-top .a-top-sag").click(); await expect(page).toHaveURL(/\/sag\/.*\?via=stregen1$/);
});
test("uden kode er alt som før, og en mærkelig kode renses", async ({ page }) => {
  await page.goto(SAG); const a = page.locator('main a[href*=".html"]').first(), foer = await a.evaluate((x) => x.href);
  await a.evaluate((x) => { x.addEventListener("click", (e) => e.preventDefault()); x.click(); }); expect(await a.evaluate((x) => x.href)).toBe(foer);
  await page.goto("/vagt.html#tilmeld"); await expect(page.locator("#kilde")).toHaveValue("direkte");
  await page.goto(`/vagt.html?fra=mig&via=${encodeURIComponent('laes1"><script>|pakke=pro')}#tilmeld`); await expect(page.locator("#kilde")).toHaveValue("mig|fra=laes1scriptpakkepro");
  await page.goto(`/vagt.html?fra=${"a".repeat(60)}&via=${"b".repeat(40)}&pakke=pro`); const v = await page.locator("#kilde").inputValue(); expect(v.length).toBeLessThanOrEqual(100); expect(v).toMatch(/\|fra=b{40}\|pakke=pro$/);
});
