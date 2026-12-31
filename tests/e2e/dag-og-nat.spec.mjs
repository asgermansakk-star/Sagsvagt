// Himlen er kontakten mellem lys og mørk (assets/doegn.js), og avisen skifter efter klokken (avis/udgaver.mjs). Asger 31/12-2026
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const UDG = JSON.parse(readFileSync(new URL("../../assets/avis.json", import.meta.url), "utf8")), tema = (page) => page.evaluate(() => document.documentElement.dataset.tema || "dag");
const roligt = (page) => page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

test("solen går ned: siden skifter midt i det, og valget huskes med det samme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" }); await page.clock.install(); await page.goto("/index.html"); await page.clock.runFor(500);
  const k = page.locator("[data-nat]:visible"); await expect(k).toHaveCount(1); await expect(k).toHaveAccessibleName("Nattilstand"); await expect(k.locator("canvas")).toBeVisible();
  const b = await k.boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44);
  await k.click(); await page.clock.runFor(500); expect(await tema(page)).toBe("dag"); await expect(page.locator(".doegn-slor")).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem("sv-tema"))).toBe("nat"); await expect(k).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(2500); expect(await tema(page)).toBe("nat"); await expect(page.locator(".doegn-slor")).toHaveCount(0);
  // Fortryder man midt i det, vender solen om
  await k.click(); await page.clock.runFor(400); await k.click(); await page.clock.runFor(2500); expect(await tema(page)).toBe("nat"); expect(await page.evaluate(() => localStorage.getItem("sv-tema"))).toBe("nat");
  await k.click(); await page.clock.runFor(2600); expect(await tema(page)).toBe("dag"); await expect(page.locator(".doegn-slor")).toHaveCount(0);
});
test("vil man have mindre bevægelse, skifter siden med det samme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/index.html"); expect(await roligt(page)).toBe(true);
  await page.locator("[data-nat]:visible").click(); expect(await tema(page)).toBe("nat"); await expect(page.locator(".doegn-slor")).toHaveCount(0);
});
for (const w of [320, 375, 390, 402, 412, 440, 479, 480, 768, 1000]) test(`kontakten fylder ikke siden ud over kanten på ${w} px (uden login)`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  for (const s of ["/index.html", "/moeder.html"]) { await page.goto(s); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), s).toBeLessThanOrEqual(0); if (s === "/index.html") await expect(page.locator("[data-nat]:visible")).toHaveCount(1); }
  // Heller ikke med en bredere skrift end Mac'ens (Android, Linux): fejlen 31/12 sås kun på GitHub
  for (const s of ["/index.html", "/moeder.html"]) { await page.goto(s); await page.evaluate(() => document.documentElement.style.setProperty("--tm-skrift", "Verdana, 'DejaVu Sans', sans-serif")); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${s} med bred skrift`).toBeLessThanOrEqual(0); }
  // Datoen og udgavens navn går ikke ind over kontakten, heller ikke den længste dag
  await page.goto("/index.html"); await page.locator("#av-linje").evaluate((e) => { e.textContent = "Onsdag 30. september · Eftermiddagsudgaven"; });
  const k = await page.locator("[data-nat]:visible .doegn").boundingBox(), l = await page.locator("#av-linje").evaluate((e) => { const o = document.createRange(); o.selectNodeContents(e); const b = o.getBoundingClientRect(); return { x: b.right, y: b.top }; }); expect(l.x <= k.x || l.y >= k.y + k.height).toBe(true);
});

test("avisen skifter efter klokken, og ingen sag står to gange", async ({ page }) => {
  test.skip(UDG.udgaver.length < 3, "der er ikke lagt udgaver frem");
  const titel = new Map(UDG.sager.map((s) => [s.i, s.w]));
  for (const u of UDG.udgaver) {
    await page.goto(`/index.html?udgave=${u.fra}`); await expect(page.locator("#av-top .a-top-sag"), u.fra).toHaveAttribute("href", titel.get(u.top)); await expect(page.locator("#av-linje"), u.fra).toContainText(u.navn);
    const h = await page.locator("#av-top a, #av-rest li:not([hidden]) > a").evaluateAll((l) => l.map((a) => a.getAttribute("href"))); expect(new Set(h).size, u.fra).toBe(h.length); expect(await page.locator("#av-top a").count(), u.fra).toBe(4);
  }
  // "Alt" efter et emne giver den samme udgave igen
  const u = UDG.udgaver[1]; await page.goto(`/index.html?udgave=${u.fra}`); await page.locator('[data-e="trafik"]').click(); await expect(page.locator('[data-e="trafik"]')).toHaveAttribute("aria-current", "true"); await page.locator('[data-e="alt"]').click();
  await expect(page.locator("#av-top .a-top-sag")).toHaveAttribute("href", titel.get(u.top));
});
test("står siden åben, skifter den, når man kommer tilbage til den", async ({ page }) => {
  test.skip(UDG.udgaver.length < 3, "der er ikke lagt udgaver frem");
  const [a, b] = UDG.udgaver.slice(1), url = new Map(UDG.sager.map((s) => [s.i, s.w])); await page.goto(`/index.html?udgave=${a.fra}`); await expect(page.locator("#av-top .a-top-sag")).toHaveAttribute("href", url.get(a.top));
  await page.evaluate((f) => { history.replaceState(null, "", `?udgave=${f}`); document.dispatchEvent(new Event("visibilitychange")); }, b.fra);
  await expect(page.locator("#av-top .a-top-sag")).toHaveAttribute("href", url.get(b.top)); await expect(page.locator("#av-linje")).toContainText(b.navn);
});
