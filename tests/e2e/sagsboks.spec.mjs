// Boksene under Nøgletal (Asger 30/12-2026): udråbstegnet forklarer tallet, toplinjen dækker ikke overskriften på telefonen,
// og "Radikale Venstre" deles aldrig over to linjer
import { test, expect } from "@playwright/test";
const SAG = "/sag/kk-2026-12-17-borgerrepraesentationen-56.html";

test("udråbstegnet viser forklaringen, og kun én ting er åben ad gangen", async ({ page }) => {
  await page.goto(SAG); await page.locator('.ss-faner a[href="#noegletal"]').click();
  const hvad = page.getByRole("button", { name: "Hvad betyder Forslag om ændringer?" }), forklaring = page.getByRole("region", { name: "Forklaring: Forslag om ændringer" });
  await expect(forklaring).toBeHidden(); await hvad.click();
  await expect(forklaring).toContainText("7 blev vedtaget, og 5 blev stemt ned."); await expect(page.locator(".ss-mere:visible")).toHaveCount(1);
  await page.locator(".ss-tal", { hasText: "Forslag om ændringer" }).click(); await expect(forklaring).toBeHidden(); await expect(page.locator(".ss-mere:visible")).toHaveCount(1);
  await page.keyboard.press("Escape"); await expect(page.locator(".ss-mere:visible")).toHaveCount(0);
});

test("Radikale Venstre og tallene står på hele linjer, også på 320 px", async ({ page }) => {
  for (const width of [320, 375, 402]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto(SAG); await page.locator(".ss-tal", { hasText: "Forslag om ændringer" }).click();
    expect(await page.evaluate(() => [...document.querySelectorAll(".rv")].filter((e) => e.getClientRects().length > 1).length), String(width)).toBe(0);
    // Intet ord i etiketterne er bredere end boksen (så ville det blive delt midt i)
    expect(await page.evaluate(() => [...document.querySelectorAll(".ss-tal .ss-e, .ss-tal strong")].flatMap((e) => { e.style.overflowWrap = "normal"; return e.scrollWidth > e.clientWidth + 1 && !e.querySelector("svg") ? [e.textContent] : []; })), String(width)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("på telefonen dækker toplinjen ikke overskriften, når man ruller lidt", async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "på computeren bliver linjen stående");
  await page.goto("/index.html"); await page.evaluate(() => scrollTo(0, 30));
  const [bar, h1] = await page.evaluate(() => [".tm", "h1"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top, r.bottom]; }));
  expect(h1[0]).toBeGreaterThanOrEqual(bar[1] - 1);
});
