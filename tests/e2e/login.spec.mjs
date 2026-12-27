// Login siger, hvad der er galt, og beskeden kan ses med tastaturet fremme (Asger 27/12-2026: "siger den ikke, hvis man har skrevet en kode eller mail forkert")
import { test, expect } from "@playwright/test";

const aaben = async (page, svar) => {
  await page.route("**/api/mig.php", (r) => r.fulfill({ status: 401, json: { fejl: "Log ind" } }));
  await page.route("**/api/login.php", svar);
  await page.goto("/min/index.html"); await expect(page.locator("#login-mail")).toBeVisible();
};
const forkert = (r) => r.fulfill({ status: 401, json: { fejl: "E-mail eller adgangskode er forkert." } });

test("forkert kode: beskeden står over knappen, felterne er markeret, og den forsvinder, når man retter", async ({ page }) => {
  await aaben(page, forkert);
  const b = await page.viewportSize(); await page.setViewportSize({ width: b.width, height: Math.min(b.height, 480) }); // som med tastaturet fremme
  await page.fill("#login-mail", "laeser@example.test"); await page.fill("#login-kode", "forkert"); await page.press("#login-kode", "Enter");
  const fejl = page.locator("#login-fejl");
  await expect(fejl).toHaveText("E-mail eller adgangskode er forkert."); await expect(fejl).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#login-kode")).toBeFocused();
  for (const f of ["#login-mail", "#login-kode"]) await expect(page.locator(f)).toHaveAttribute("aria-invalid", "true");
  const knap = page.locator('#login button[type="submit"]'); await expect(knap).toBeEnabled(); await expect(knap).toHaveText("Log ind");
  await expect.poll(async () => (await knap.boundingBox()).y - (await fejl.boundingBox()).y).toBeGreaterThan(0);
  expect(parseFloat(await fejl.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  await page.fill("#login-kode", "ny"); await expect(fejl).toBeHidden(); await expect(page.locator("#login-kode")).not.toHaveAttribute("aria-invalid", "true");
});

test("tomme felter og en mail med slåfejl siges med det samme, uden at spørge serveren", async ({ page }) => {
  let kald = 0; await aaben(page, (r) => { kald++; return forkert(r); });
  const fejl = page.locator("#login-fejl"), knap = page.locator('#login button[type="submit"]');
  await knap.click(); await expect(fejl).toHaveText("Skriv din e-mail og adgangskode.");
  await page.fill("#login-mail", "laeser@example"); await page.fill("#login-kode", "x"); await knap.click();
  await expect(fejl).toHaveText("E-mailen er ikke skrevet rigtigt. Tjek den for slåfejl."); await expect(page.locator("#login-mail")).toBeFocused();
  await page.fill("#login-mail", "laeser@example.test"); await page.fill("#login-kode", ""); await knap.click(); await expect(fejl).toHaveText("Skriv din adgangskode.");
  expect(kald).toBe(0);
});

test("uden net står der ikke en engelsk fejl", async ({ page }) => {
  await aaben(page, (r) => r.abort());
  await page.fill("#login-mail", "laeser@example.test"); await page.fill("#login-kode", "kode"); await page.press("#login-kode", "Enter");
  await expect(page.locator("#login-fejl")).toHaveText("Ingen forbindelse. Tjek nettet, og prøv igen.");
});
