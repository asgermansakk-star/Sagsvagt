// Læserens vej gennem avisen: forside, sag, kommune, søgning og en adresse, der ikke findes.
// Kun testserveren må kaldes; alt udefra (kort, statistik) afvises, så testen ikke afhænger af nettet.
import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

// Er avisen lukket for en tid uden for København (avis/aabning.json, Asger 24/12-2026)?
const laes = (sti) => JSON.parse(readFileSync(new URL(`../../${sti}`, import.meta.url), "utf8"));
const PAUSE = laes("avis/aabning.json").aabne !== "alle", LUKKET = PAUSE && !laes("avis/aabning.json").aabne.includes("aarhus");
// En kommunes forside med login-lag: Aarhus, når den er åben, ellers Københavns
const FORSIDE = LUKKET ? "/index.html" : "/kommune/aarhus.html";
// Min avis med flere kommuner skal stadig virke, når de åbner igen, så de tests får listen med alle kommuner
// (i fetch og ikke med page.route: efter en genindlæsning henter service workeren filen uden om page.route). Kun dem, vi har sager fra.
const alleAabne = (page) => PAUSE && page.addInitScript((liste) => {
  const foer = window.fetch;
  window.fetch = (u, o) => (String(u?.url || u).endsWith("kommune/aabne.json") ? Promise.resolve(new Response(JSON.stringify(liste), { headers: { "Content-Type": "application/json" } })) : foer(u, o));
}, [...laes("kommune/aabne.json"), ...laes("kommune/lukkede.json").filter((k) => existsSync(new URL(`../../kommune/${k.slug}/sager.json`, import.meta.url)))]);

// Forsiden, som den er, når alle kommuner er åbne: så er del/aabne.html tom, og SV_AABNE bliver aldrig sat (avis/aabning.mjs)
const udenPause = (page) => page.addInitScript(() => Object.defineProperty(window, "SV_AABNE", { get() {}, set() {} }));

test.beforeEach(async ({ page }, info) => {
  const fejl = [];
  await page.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (r) => r.abort());
  page.on("pageerror", (e) => fejl.push(e.message));
  info.fejl = fejl;
  // Avisen kræver login (assets/konto.js, 2/12-2026). Testserveren har ingen PHP, så "logget ind" er flaget i browseren.
  // try: init-scriptet kører også i sandboxede rammer (mailen i Min avis), hvor localStorage kaster en fejl
  if (!info.title.includes("uden login")) await page.addInitScript(() => { try { localStorage.setItem("sv-inde", "1"); } catch {} });
});
test.afterEach(async ({}, info) => {
  expect(info.fejl, "JavaScript-fejl på siden").toEqual([]);
});

test("forsiden er tilmeldingen til Sagsvagt (uden login)", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Sagsvagt/);
  await expect(page.locator("h1").first()).toBeVisible();
});

test("forsiden har Dagens sag og seks sager, og flyder ikke ud over skærmen (uden login)", async ({ page }) => {
  await page.goto("/");
  // Delene sættes ind af serveren (del/forside-*.html, avis/forside.mjs)
  await expect(page.locator(".collage .foto")).toBeVisible();
  await expect(page.locator("#dagens-h a")).toHaveAttribute("href", /^\/sag\//);
  await expect(page.locator(".sagkort")).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.locator("#fk").fill("Aarhus");
  await page.locator("#find-kommune button").click();
  await expect(page).toHaveURL(/kommune\/aarhus\.html$/);
});

test("logget ind er forsiden selve avisen, og glaspanelet står også på avisens andre sider", async ({ page }, info) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/index\.html$/);
  await page.goto("/vagt.html?fra=avis#tilmeld"); // med ?… bliver man på den åbne forside (fx Skriv dig op)
  await expect(page).toHaveURL(/vagt\.html/);
  await page.goto("/emne/");
  if (info.project.name === "computer") {
    await expect(page.locator("aside.gm")).toBeVisible();
    await expect(page.locator("aside.gm a[aria-current]")).toHaveText("Find"); // Emner hører under Find (én menu, 7/12-2026)
    await expect(page.locator("header.masthead")).toBeHidden();
  } else await expect(page.locator("aside.gm")).toBeHidden();
});

test("avisen viser sager, og en sag kan åbnes", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("h1").first()).toBeVisible();
  // Avisforsiden i Apple-stil (avis/nyforside.mjs): rubrikken står i <b> under råbet
  const link = page.locator('main a.nyt[href^="sag/"]').first();
  const titel = (await link.locator("b").innerText()).trim();
  await link.click();
  await expect(page).toHaveURL(/\/sag\/.+\.html$/);
  await expect(page.locator("h1").first()).toContainText(titel.slice(0, 20));
  // Sidefoden sættes ind af serveren (server-side include)
  await expect(page.locator("footer")).toContainText("Sagsvagt bygger på kommunernes offentlige dagsordener");
});

test("sagssiden på papir: overskrift, billede, datomærkat og flere sager, uden at flyde ud over skærmen", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator('main a[href^="sag/"]').first().click();
  const hoved = page.locator("main > .wrap > .article > article > header");
  await expect(hoved.locator("h1")).toBeVisible();
  await expect(hoved.locator("figure img").first()).toBeVisible();
  await expect(hoved.locator(".status")).toBeVisible();
  await expect(page.locator(".side .mini").first()).toBeVisible();
  // Pilen ved "Læs hele sagen" bliver på linjen og inden for kanten, også på små telefoner
  await page.setViewportSize({ width: 375, height: 800 });
  expect((await page.locator(".hel-sag summary").boundingBox()).height).toBeLessThanOrEqual(80);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("en anden kommunes side har sine egne sager", async ({ page }) => {
  await page.goto("/kommune/aarhus.html");
  await expect(page).toHaveTitle(/Aarhus/);
  if (LUKKET) {
    await expect(page.locator("h1")).toHaveText("Sagsvagt er lukket i Aarhus for en tid");
    await expect(page.locator("main")).toContainText("Undskyld.");
    await expect(page.locator('a[href*="sag/aarhus-"], #login-lag')).toHaveCount(0);
    await page.getByRole("link", { name: "Få besked, når Aarhus åbner" }).click();
    await expect(page.locator("#tilmeld-h")).toHaveText("Få besked, når Sagsvagt åbner i Aarhus");
    await expect(page.locator("#kommuner")).toHaveValue("Aarhus");
    return;
  }
  await expect(page.locator('a[href*="sag/aarhus-"]').first()).toBeVisible();
});

test("søgning i sagerne giver resultater", async ({ page }) => {
  await page.goto("/soeg.html");
  await page.locator("#q").fill("skole");
  await expect(page.locator("#resultater a").first()).toBeVisible();
  await expect(page.locator("#antal")).toContainText(/\d/);
});

test("en ukendt adresse giver Sagsvagts egen 404-side", async ({ page }) => {
  const svar = await page.goto("/findes-ikke.html");
  expect(svar.status()).toBe(404);
  await expect(page).toHaveTitle(/Siden findes ikke/);
});

test("uden login dækker et login-lag avisens forsider, men siden bliver liggende, og sagerne er åbne", async ({ page }) => {
  // Laget i stedet for at sende videre til login, så Google stadig kan finde forsiderne (3/12-2026)
  await page.goto("/index.html");
  await expect(page).toHaveURL(/\/index\.html$/);
  await expect(page.locator("#login-lag")).toBeVisible();
  await expect(page.locator("#login-lag a", { hasText: "Log ind" })).toHaveAttribute("href", "/min/?til=%2Findex.html");
  await page.goto(FORSIDE);
  await expect(page).toHaveURL(new RegExp(FORSIDE.replace(/[.]/g, "\\.") + "$"));
  await expect(page.locator("#login-lag a", { hasText: "Log ind" })).toHaveAttribute("href", `/min/?til=${encodeURIComponent(FORSIDE)}`);
  await page.goto("/kommune/");
  await expect(page.locator("#login-lag")).toHaveCount(0);
  await page.goto("/hoeringer.html");
  await expect(page.locator("#login-lag")).toHaveCount(0);
  // Dagens sag fra forsiden åbner uden login
  await page.goto("/");
  const sag = await page.locator("#dagens-h a").getAttribute("href");
  await page.goto(sag);
  await expect(page).toHaveURL(new RegExp(sag.replace(/[.]/g, "\\.") + "$"));
});

test("login-væggen kan lukkes: så vises en smagsprøve, og mandagsmailen kan fås med kun e-mail (uden login)", async ({ page }) => {
  let sendt = null;
  await page.route("**/api/tilmeld.php", (r) => { sendt = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, bekraeft: true }) }); });
  await page.goto(FORSIDE);
  await expect(page.locator("#login-lag h2")).toHaveText(/Log ind for at læse avisen/);
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveClass(/smag/);
  await expect(page.locator("html")).not.toHaveClass(/laast/);
  // Avisens første del kan læses og bruges; kortet står under den
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main h1")).toBeFocused();
  await expect(page.locator("main")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#login-lag h2")).toHaveText(/Læs resten af avisen/);
  expect(await page.evaluate(() => document.querySelector("main").nextElementSibling.id)).toBe("login-lag");
  // En adresse uden punktum efter @ afvises, før fluebenet tjekkes (Testpipeline 7/12-2026)
  await page.fill("#ll-email", "test@eksempel");
  await page.click(".ll-rad button");
  await expect(page.locator(".ll-svar")).toHaveText(/gyldig e-mail/);
  // Fluebenet skal være sat
  await page.fill("#ll-email", "test@example.test");
  await page.click(".ll-rad button");
  await expect(page.locator(".ll-svar")).toHaveText(/flueben/);
  expect(sendt).toBeNull();
  await page.check(".ll-ja input");
  await page.click(".ll-rad button");
  await expect(page.locator(".ll-mail")).toContainText("Tjek din mail");
  expect(sendt).toMatchObject({ email: "test@example.test", kommuner: LUKKET ? "København" : "Aarhus", kun: "mail", samtykke: true });
  // Næste side i samme fane starter med smagsprøven
  await page.goto("/index.html");
  await expect(page.locator("html")).toHaveClass(/smag/);
  await expect(page.locator(".ll-luk")).toBeHidden();
});

test("forsidens menu har de samme faner som avisen, og på telefonen står de kun i glasbjælken (uden login)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator("header nav[aria-label=Hovedmenu] a")).toHaveText(["I dag", "Møder", "Find"]);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.locator("header nav[aria-label=Hovedmenu]")).toBeHidden();
  await expect(page.locator(".gm-faner")).toBeVisible();
});

// Én menu (Asger 7/12-2026): de samme fire faner logget ind og ud; Mig åbner et ark med det, der er ens eget
test("sagsvagt.dk's forside har de fire faner på telefonen, og Mig har Log ind og Skriv dig op (uden login)", async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "glasbjælken står kun på telefonen");
  await page.goto("/");
  await expect(page.locator(".gm-faner > *")).toHaveText(["I dag", "Møder", "Find", "Mig"]);
  await expect(page.locator('.gm-faner a[aria-current="page"]')).toHaveText("I dag");
  await page.locator(".gm-faner [data-mig]").click();
  await expect(page.locator("#mig")).toBeVisible();
  await expect(page.locator("#mig a", { hasText: "Log ind" })).toBeVisible();
  await expect(page.locator("#mig a", { hasText: "Skriv dig op" })).toBeVisible();
  await expect(page.locator("#mig a", { hasText: "Mine sager" })).toBeHidden();
  // Fokus flytter ind i arket (første synlige link), og forsiden har ingen nattilstand, så knappen er der ikke
  await expect(page.locator("#mig a", { hasText: "Log ind" })).toBeFocused();
  await expect(page.locator("#mig #nat")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#mig")).toBeHidden();
});

for (const inde of [false, true]) test(`avisens sider har én menu med I dag, Møder, Find og Mig (${inde ? "logget ind" : "uden login"})`, async ({ page }, info) => {
  await page.goto("/moeder.html");
  if (inde) { await page.evaluate(() => localStorage.setItem("sv-inde", "1")); await page.reload(); }
  await expect(page.locator(".tabbar, .bundmenu, .mh-nav")).toHaveCount(0);
  const faner = info.project.name === "computer" ? page.locator("aside.gm > .gm-p:not(.gm-fold)") : page.locator(".gm-faner > *");
  await expect(faner).toHaveText(["I dag", "Møder", "Find", "Mig"]);
  await expect(faner.nth(1)).toHaveAttribute("aria-current", "page");
  await expect(info.project.name === "computer" ? page.locator(".gm-bund") : page.locator("aside.gm")).toBeHidden();
  // Udvalg, politikerne og høringer ligger under Møder
  for (const n of ["Udvalg", "Politikerne", "Høringer"]) await expect(page.locator(".mo-vaelg a", { hasText: n }).first()).toBeVisible();
  // Mig: logget ind står ens egne sider, logget ud Log ind
  await faner.nth(3).click();
  await expect(page.locator("#mig")).toBeVisible();
  await expect(faner.nth(3)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#mig a", { hasText: inde ? "Mine sager" : "Log ind" })).toBeVisible();
  await expect(page.locator("#mig a", { hasText: inde ? "Min avis" : "Log ind" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#mig")).toBeHidden();
  // Find har emner, kort og steder som piller
  await page.goto("/soeg.html");
  for (const n of ["Emner", "Kort", "Steder", "Bydele"]) await expect(page.locator(".find-veje a", { hasText: n })).toBeVisible();
});

test("glaspanelet står fast midt på venstre kant og kan foldes sammen til ikoner, og valget huskes", async ({ page }, info) => {
  test.skip(info.project.name !== "computer", "panelet findes kun på computeren");
  await page.goto("/moeder.html");
  const panel = page.locator("aside.gm"), fold = page.locator("aside.gm [data-fold]");
  const boks = async () => panel.boundingBox();
  const midt = async () => { const b = await boks(); return Math.round(b.y + b.height / 2); };
  const vh = page.viewportSize().height;
  expect(Math.abs((await midt()) - vh / 2)).toBeLessThan(3); // midt på kanten
  await page.mouse.wheel(0, 1500); await page.waitForTimeout(200);
  expect(Math.abs((await midt()) - vh / 2)).toBeLessThan(3); // og bliver der, når man scroller
  await page.mouse.wheel(0, -1500);
  const bred = (await boks()).width;
  await expect(fold).toHaveAttribute("aria-label", "Fold menuen sammen");
  await fold.click();
  await expect(page.locator("html")).toHaveClass(/gm-smal/);
  await expect.poll(async () => (await boks()).width).toBeLessThan(bred / 2);
  await expect(page.locator("aside.gm .gm-p").first()).toHaveAttribute("title", "I dag"); // navnet som værktøjstip
  // Avisen vokser med den plads, panelet giver fra sig, også når den ellers står i sin største bredde
  await page.setViewportSize({ width: 1920, height: 1000 });
  await expect.poll(() => page.locator(".wrap:visible").first().evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(1120 + 100);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/gm-smal/);
  await page.locator("aside.gm [data-fold]").click();
  await expect(page.locator("html")).not.toHaveClass(/gm-smal/);
  await expect.poll(async () => (await boks()).width).toBe(bred);
});

test("login-siden er kun login-boksen med et link til tilmelding", async ({ page }) => {
  await page.goto("/min/");
  await expect(page.locator("#login-mail")).toBeVisible();
  await expect(page.locator("#lukket h1")).toHaveCount(0);
  await expect(page.locator("#login a", { hasText: "Skriv dig op" })).toHaveAttribute("href", /vagt\.html/);
});

test("avisforsiden: \"Vis flere\" under Kort nyt viser flere", async ({ page }) => {
  await page.goto("/index.html");
  await page.evaluate(() => localStorage.setItem("sv-inde", "1"));
  await page.reload();
  const skjulte = await page.locator("#kortnyt .nyt[hidden]").count();
  if (skjulte) { await page.locator(".vis-flere").click(); expect(await page.locator("#kortnyt .nyt[hidden]").count()).toBeLessThan(skjulte); }
});

test("forsidens store ord viser hele kommunens navn, også på en telefon (uden login)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await udenPause(page);
  await page.goto("/");
  await expect(page.locator("#hero-ord")).toHaveText("DIN KOMMUNE");
  await page.evaluate(() => localStorage.setItem("svKommune", JSON.stringify({ s: "ringkoebing-skjern", n: "Ringkøbing-Skjern" })));
  await page.reload();
  await expect(page.locator("#hero-ord")).toHaveText("RINGKØBING-SKJERN");
  const hoejre = await page.locator("#hero-ord").evaluate((o) => o.getBoundingClientRect().right);
  expect(hoejre).toBeLessThanOrEqual(375);
});

// Under en pause (25/12-2026: "ODSHERRED" stod stort på forsiden, selv om Odsherred var lukket)
test("en lukket kommune, man har valgt, vises ikke på forsiden, men huskes, til den åbner igen (uden login)", async ({ page }) => {
  const ord = page.locator("#hero-ord"), hoved = page.locator("#top-kommune-navn"), valgt = JSON.stringify({ s: "aarhus", n: "Aarhus" });
  // Alt, der har stået som det store ord, også kun et øjeblik
  await page.addInitScript(() => { window.staaet = new Set(); new MutationObserver(() => { const o = document.getElementById("hero-ord"); if (o) window.staaet.add(o.textContent); }).observe(document, { childList: true, characterData: true, subtree: true }); });
  await page.goto("/");
  await page.evaluate((v) => localStorage.setItem("svKommune", v), valgt);
  await page.reload();
  await expect(ord).toHaveText(LUKKET ? "DIN KOMMUNE" : "AARHUS");
  if (LUKKET) expect(await page.evaluate(() => [...window.staaet])).toEqual(["DIN KOMMUNE"]);
  await expect(hoved).toHaveText(LUKKET ? "København" : "Aarhus");
  // Kommunen fra tilmeldingen, når man er logget ind (assets/konto.js), følger samme regel
  const meld = (navn) => page.evaluate((detail) => document.dispatchEvent(new CustomEvent("sv-kommune", { detail })), navn);
  if (LUKKET) { await meld("Aarhus"); await expect(ord).toHaveText("DIN KOMMUNE"); await meld("København"); await expect(ord).toHaveText("KØBENHAVN"); }
  // Københavns avisforside viser kun vejen til en åben kommune
  await page.goto("/index.html");
  await expect(page.locator(".din-kommune a")).toHaveText(LUKKET ? [] : ["Gå til din kommune: Aarhus"]);
  // Valget er der endnu, og når kommunen åbner, står navnet på forsiden igen
  expect(await page.evaluate(() => localStorage.getItem("svKommune"))).toBe(valgt);
  await udenPause(page);
  await page.goto("/");
  await expect(ord).toHaveText("AARHUS");
  await expect(hoved).toHaveText("Aarhus");
});

test("logget ind med en lukket kommune sendes man stadig til undskyldningen", async ({ page }) => {
  await page.goto("/kommune/");
  await page.evaluate(() => localStorage.setItem("svKommune", JSON.stringify({ s: "aarhus", n: "Aarhus" })));
  await page.goto("/");
  await expect(page).toHaveURL(/\/kommune\/aarhus\.html$/);
  if (LUKKET) await expect(page.locator("h1")).toHaveText("Sagsvagt er lukket i Aarhus for en tid");
});

// Udsnittet på erhverv.html: natkortet er eksemplets eget (erhverv/overblik-eksempel.json), og nålene står på det
test("Erhverv viser eksemplets natkort, på telefonen den lette udgave, og kortet følger filen (uden login)", async ({ page }, info) => {
  const d = laes("erhverv/overblik-eksempel.json"), kort = () => page.locator("#u-lag").evaluate((e) => getComputedStyle(e, "::before").backgroundImage);
  const fil = (f) => f.replace("../", "/").replace(".jpg", info.project.name === "mobil" ? "-1200.webp" : ".jpg");
  await page.goto("/erhverv.html");
  await expect(page.locator("#u-kom")).toHaveText(d.kunde.kommuner.map((k) => k.navn).join(" · "));
  expect(await kort()).toContain(fil(d.kort.fil));
  await expect(page.locator("#u-lag i")).toHaveCount(d.signaler.filter((s) => s.geo).length);
  // Alle nåle er på kortet, og kortet dækker rammen
  const udenfor = await page.locator("#u-lag").evaluate((lag) => { const r = lag.getBoundingClientRect(), k = lag.parentElement.getBoundingClientRect();
    return [r.left > k.left + 1 || r.top > k.top + 1 || r.right < k.right - 1 || r.bottom < k.bottom - 1, ...[...lag.children].map((i) => { const n = i.getBoundingClientRect(); return n.left < r.left || n.right > r.right || n.top < r.top || n.bottom > r.bottom; })].filter(Boolean).length; });
  expect(udenfor).toBe(0);
  // Er filen nyere end siden, retter scriptet kortet, så nålene stadig passer
  const andet = `../assets/erhverv/kort-${d.kort.fil.includes("koebenhavn") ? "trekant" : "koebenhavn"}.jpg`;
  for (const f of [d.kort.fil, andet]) expect((await page.request.get(fil(f))).ok(), fil(f)).toBe(true);
  await page.route("**/erhverv/overblik-eksempel.json", (r) => r.fulfill({ json: { ...d, kort: { ...d.kort, fil: andet } } }));
  await page.reload();
  await expect.poll(kort).toContain(fil(andet));
});

test("lange lister viser 20 sager ad gangen, men alle står i HTML'en, og et anker viser sin sag", async ({ page }) => {
  // Emnet med flest sager; listen gemmer kun noget, når den er længere end 25
  await page.goto("/emne/");
  const emner = await page.locator(".ek-h a").evaluateAll((l) => [...new Set(l.map((a) => a.getAttribute("href")))]);
  let sti = null, flest = 0;
  for (const e of emner) { const s = await page.request.get(`/emne/${e}`).then((r) => r.text()); const n = s.split("<article").length - 1; if (n > flest) { flest = n; sti = e; } }
  test.skip(flest <= 25, "ingen lange emnelister i dette byg");
  await page.goto(`/emne/${sti}`);
  const synlige = () => page.locator(".flere-liste > article:visible").count();
  expect(await page.locator(".flere-liste > article").count()).toBe(flest);
  expect(await synlige()).toBe(20);
  const knap = page.locator(".flere-knap");
  await expect(knap).toHaveText(flest - 20 > 20 ? `Vis 20 mere af ${flest - 20}` : /Vis de?n? sidste/);
  expect((await knap.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await knap.click();
  expect(await synlige()).toBe(Math.min(40, flest));
  // Et #anker til en sag i den skjulte del viser listen frem til sagen
  await page.evaluate(() => { const l = document.querySelectorAll(".flere-liste > article"); l[l.length - 1].id = "sidste-sag"; location.hash = "sidste-sag"; });
  await expect(page.locator("#sidste-sag")).toBeVisible();
  await expect(knap).toHaveCount(0);
});

test("avisen flyder ikke ud over skærmen", async ({ page }) => {
  await page.goto("/index.html");
  const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(bred).toBeLessThanOrEqual(1);
});

test("tilmeldingen åbner som dialog fra forsidens knap (uden login)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#tilmeld #form")).toBeHidden();
  await page.locator('a[href$="#tilmeld"]').first().click();
  await expect(page.locator("#tilmeld #form")).toBeVisible();
  // Første trin er fornavnet
  await expect(page.locator("#tilmeld #fornavn")).toBeVisible();
});

// Radaren lå 22/11-2026 oven på bundmenuen på telefonen. Testbrugeren er opdigtet, og kortet svarer ikke.
test("radaren i Min avis ligger under bundmenuen på telefonen", async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "bundmenuen findes kun på telefonen");
  const profil = { navn: "Test", emner: ["trafik", "klima"], ord: [], bydel: "", gemte: [], velkommen: true, adresse: { tekst: "Testvej 1", lat: 55.63, lon: 12.579, bydel: "", radius: 2000 } };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "test@example.com", profil, admin: false }) }));
  await page.goto("/min/#sager");
  const skaerm = page.locator(".radar-skaerm");
  await expect(skaerm).toBeVisible();
  // Rul, så midten af radaren er bag bundmenuen
  await skaerm.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY + e.clientHeight / 2 - innerHeight + 40));
  const daekket = await page.evaluate(() => {
    // Bundmenuen er den fælles glasbjælke fra glaspanelet (assets/glasbund.css)
    const n = document.querySelector(".gm-faner").getBoundingClientRect(), ramt = [];
    for (let x = n.left + 16; x < n.right - 16; x += 12) for (let y = n.top + 8; y < Math.min(n.bottom, innerHeight) - 8; y += 12) {
      const e = document.elementFromPoint(x, y);
      if (!e?.closest(".gm-faner")) ramt.push(e?.className?.baseVal ?? e?.className ?? "intet");
    }
    return ramt;
  });
  expect(daekket).toEqual([]);
});

// Samtykket til mails (22/11-2026): ét valgfrit flueben, der aldrig er sat på forhånd, og ingen kobling til Sæt Dagsordenen
for (const ja of [true, false]) test(`tilmeldingen sender samtykket, når fluebenet ${ja ? "er sat" : "ikke er sat"}`, async ({ page }) => {
  let sendt;
  await page.route("**/api/tilmeld.php", (r) => { sendt = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, bekraeft: true }) }); });
  await page.goto("/#tilmeld");
  const form = page.locator("#tilmeld #form"), knap = form.locator(".send"), naeste = () => knap.click();
  await form.locator("#fornavn").fill("Test"); await form.locator("#efternavn").fill("Testesen"); await naeste();
  await expect(form.locator("#email")).toBeFocused(); await form.locator("#email").fill("test@example.test"); await naeste();
  await expect(form.locator("#kommuner")).toBeFocused(); await form.locator("#kommuner").fill("København"); await naeste();
  await expect(form.locator("#emner")).toBeFocused(); await naeste();
  await expect(form.locator("#rolle")).toBeFocused(); await naeste();
  await expect(form.locator("#adgangskode")).toBeFocused(); await form.locator("#adgangskode").fill("en-lang-testkode"); await naeste();
  const felt = form.locator("#samtykke");
  await expect(felt).toBeFocused(); await expect(felt).not.toBeChecked();
  await expect(form).not.toContainText("Sæt Dagsordenen");
  expect(await form.locator(".flueben").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  if (ja) await felt.check();
  await expect(knap).toHaveText("Skriv mig op"); await knap.click();
  await expect(page.locator(".done h3")).toHaveText("Tjek din mail.");
  expect(sendt.samtykke).toBe(ja); expect(sendt.medlem).toBeUndefined();
  await expect(page.locator(".done-tekst")).toContainText(ja ? "hver mandag" : "ikke sagt ja til mandagsmailen");
});

// Folketinget og regionerne i Min avis (12/12-2026): ét afsnit pr. niveau med én overskrift efter kommunens sager, højst
// fem sager, links til Sagsvagts egne sider. Gratis får regionen for den første kommune, Plus regionerne for alle.
for (const pakke of ["gratis", "plus"]) test(`Min avis viser Folketinget og ${pakke === "plus" ? "regionerne for alle kommuner (Plus)" : "én region (Gratis)"}`, async ({ page }) => {
  const profil = { navn: "Test", emner: ["aeldre", "social", "skole"], ord: [], bydel: "", gemte: [], velkommen: true };
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "test@example.test", profil, admin: false, pakke, tilmelding: { kommuner: "Aarhus, Odense", emner: "" },
    pakker: { aaben: true, liste: { gratis: { navn: "Gratis", pris: 0, kommuner: 1 }, plus: { navn: "Plus", pris: 29, kommuner: 3 }, pro: { navn: "Pro", pris: 99, kommuner: 10 } } } }) }));
  await page.goto("/min/");
  const afsnit = page.locator("#niveauer section");
  await expect(afsnit.first().locator("h2")).toHaveText("Folketinget");
  await expect(afsnit.locator("h2")).toHaveText(pakke === "plus" ? ["Folketinget", "Region Midtjylland", "Region Syddanmark"] : ["Folketinget", "Region Midtjylland"]);
  for (const a of await afsnit.all()) {
    expect(await a.locator("article").count()).toBeLessThanOrEqual(5);
    await expect(a.locator("p.dek, .undertekst")).toHaveCount(0);
  }
  const links = await page.locator("#niveauer a").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
  expect(links.length).toBeGreaterThan(0);
  for (const href of links) expect(href).toMatch(/^\.\.\/(folketinget|region)\/[^/].*\.html$/);
});

// Flere kommuner med Plus (13/12-2026): første besøg efter skiftet åbner kommunevalget af sig selv én gang,
// knappen "Tilføj kommune" står i toppen, så længe der er plads til flere, og min/#kommuner (fx fra kvitteringen) åbner det.
const PAKKER_TEST = { gratis: { navn: "Gratis", pris: 0, kommuner: 1 }, plus: { navn: "Plus", pris: 29, kommuner: 3 }, pro: { navn: "Pro", pris: 99, kommuner: 10, region: true } };
const REGIONER_TEST = { "region-midtjylland": { navn: "Region Midtjylland", kommuner: ["aarhus", "favrskov", "horsens"] }, "region-nordjylland": { navn: "Region Nordjylland", kommuner: ["aalborg"] } };
test("Plus kan let tilføje flere kommuner", async ({ page }) => {
  const profil = { navn: "Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true };
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "plus@example.test", profil, admin: false, pakke: "plus", tilmelding: { kommuner: "Aarhus", emner: "" },
    pakker: { aaben: true, liste: PAKKER_TEST, regioner: REGIONER_TEST } }) }));
  await page.goto("/min/");
  const panel = page.locator("#panel"), knap = page.locator("#tilfoej-k");
  await expect(panel).toBeVisible();
  await expect(page.locator("#p-kommune-titel")).toHaveText("Du har Plus. Vælg op til 3 kommuner");
  await expect(page.locator(".pv-soeg input")).toBeVisible();
  await expect(knap).toHaveText(/Tilføj kommune\s*1 af 3/);
  // Kun første gang
  await page.reload();
  await expect(page.locator("#ed-h")).not.toBeEmpty();
  await expect(panel).toBeHidden();
  await knap.click();
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/\/min\/$/);
  // Direkte link
  await page.goto("/min/#kommuner");
  await expect(panel).toBeVisible();
  await expect(page.locator("#p-kommune-titel")).toHaveText("Du har Plus. Vælg op til 3 kommuner");
});

// Vælg kommune (Asger 14/12-2026: "Gør det lettere at vælge kommune man vil se, også selvom man har plus eller pro"):
// følger man flere, kan man se én ad gangen fra pillen i toppen, og valget huskes. "Andre kommuner" fører til oversigten.
test("Plus kan se én kommune ad gangen og skifte tilbage til alle", async ({ page }) => {
  const profil = { navn: "Test", emner: ["trafik", "byggeri", "klima", "skole"], ord: [], bydel: "", gemte: [], velkommen: true };
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "vk@example.test", profil, admin: false, pakke: "plus", tilmelding: { kommuner: "Aarhus, Odense", emner: "" },
    pakker: { aaben: true, liste: PAKKER_TEST, regioner: REGIONER_TEST } }) }));
  await page.addInitScript(() => { try { localStorage.setItem("sv-pakke-vist:vk@example.test", "plus"); } catch {} });
  await page.goto("/min/");
  const pille = page.locator("#vis-k"), valg = page.locator("#vis-k-valg");
  const sager = () => page.locator("#avis [data-laes]").evaluateAll((l) => [...new Set(l.map((a) => a.dataset.laes.split("-")[0]))].sort());
  await expect(pille).toBeVisible();
  await expect(pille).toContainText("Begge kommuner");
  await expect(valg.locator("option")).toHaveText(["Begge kommuner", "Odense", "Aarhus", "Andre kommuner …"]); // dansk orden: Aa som Å
  await expect.poll(sager).toEqual(["aarhus", "odense"]);
  await valg.selectOption("odense");
  await expect(pille).toContainText("Odense");
  await expect.poll(sager).toEqual(["odense"]);
  await expect(page.locator("#ed-kicker")).not.toContainText("Aarhus");
  await page.reload();
  await expect(pille).toContainText("Odense");
  await expect(valg).toHaveValue("odense");
  await expect.poll(sager).toEqual(["odense"]);
  await valg.selectOption("");
  await expect(pille).toContainText("Begge kommuner");
  await expect.poll(sager).toEqual(["aarhus", "odense"]);
  await valg.selectOption("@andre");
  await expect(page).toHaveURL(/\/kommune\/$/);
  await expect(page.locator("#dine-k .chips a")).toHaveText(["Aarhus", "Odense"]);
});

// Gratis med én kommune: pillen viser kommunen og fører til de andre kommuners aviser; menuen sender ikke længere til en mail
test("Gratis kan let komme til en anden kommunes avis", async ({ page }) => {
  const profil = { navn: "Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true };
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "g@example.test", profil, admin: false, pakke: "gratis", tilmelding: { kommuner: "København", emner: "" }, pakker: { aaben: false } }) }));
  await page.goto("/min/");
  await expect(page.locator("#vis-k")).toContainText("København");
  await expect(page.locator("#vis-k-valg option")).toHaveText(["København", "Andre kommuner …"]);
  await page.goto("/index.html");
  await expect(page.locator('#mig a[href$="kommune/"]')).toHaveCount(1);
  await expect(page.locator('#mig a[href^="mailto:"]')).toHaveCount(0);
});

// Pro med en region (Asger 13/12-2026): man vælger en region og får alle dens kommuner. En Pro med kommuner fra før
// (eller en gave med én kommune) bliver bedt om at vælge en region; valget gemmes med det samme.
test("Pro vælger en region og får alle dens kommuner", async ({ page }) => {
  const profil = { navn: "Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true };
  let kommuner = "Aarhus", sendt = null;
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "pro@example.test", profil, admin: false, pakke: "pro", tilmelding: { kommuner, emner: "" },
    pakker: { aaben: true, liste: PAKKER_TEST, regioner: REGIONER_TEST } }) }));
  await page.route("**/api/pakke.php", (r) => { sendt = r.request().postDataJSON(); kommuner = "Aarhus, Favrskov, Horsens";
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, pakke: "pro", kommuner, fortrudt: false, fortryd_til: null, pakke_slut: null }) }); });
  await page.goto("/min/");
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#p-kommune-titel")).toHaveText("Du har Pro. Vælg din region");
  await expect(page.locator("#tilfoej-k")).toHaveText(/^\s*Vælg din region\s*$/);
  await expect(page.locator("#p-kommune-hint")).toContainText("Du følger nu Aarhus. Pro giver alle kommuner i en region.");
  await expect(page.locator("#p-navn")).not.toBeFocused();
  await expect(page.locator('#p-kommuner input[name="p-region"]')).toHaveCount(2);
  await expect(page.locator('#p-kommuner input[name="p-region"]:checked')).toHaveCount(0);
  await page.locator("#p-kommuner label", { hasText: "Region Midtjylland" }).click();
  await expect.poll(() => sendt?.region).toBe("region-midtjylland");
  expect(sendt.pakke).toBe("pro");
  await expect(page.locator("#p-kommune-titel")).toHaveText("Region Midtjylland (Pro)");
  await expect(page.locator("#p-region-liste")).toHaveText("Aarhus, Favrskov, Horsens");
  await expect(page.locator("#tilfoej-k")).toBeHidden();
  await expect(page.locator("#p-pakke-svar")).toHaveText("Gemt.");
});

// Følg en politiker (Asger 13/12-2026): en side pr. folketingsmedlem, medlem af Borgerrepræsentationen og regionsrådene.
// Følg gemmes i profilen (api/profil.php, "foelger"), og Min avis viser det nyeste fra dem under "Du følger".
test("man kan følge et folketingsmedlem og et udvalg, og Min avis viser dem", async ({ page }) => {
  const profil = { navn: "Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true, foelger: [] };
  let gemt = null;
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "f@example.test", profil, admin: false, pakke: "gratis", tilmelding: { kommuner: "København", emner: "" }, pakker: { aaben: false } }) }));
  await page.route("**/api/profil.php", (r) => { gemt = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); });
  await page.goto("/folketinget/politikere/rosa-lund.html");
  await expect(page.locator("h1")).toHaveText("Rosa Lund");
  await expect(page.locator(".pl-meta")).toContainText("Enhedslisten (Ø)");
  await expect(page.locator(".pl-parti")).toHaveText("Ø");
  const foelg = page.locator(".pl-foelg");
  await expect(foelg).toHaveAttribute("aria-pressed", "false");
  await foelg.click();
  await expect(foelg).toHaveText("Du følger");
  await expect.poll(() => gemt?.foelger).toEqual(["ft-110"]);
  expect(gemt.emner).toEqual(["trafik"], "resten af profilen sendes med, så intet går tabt");
  const udv = page.locator(".pl-udv", { hasText: "Retsudvalget" });
  await udv.click();
  await expect(udv).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => gemt?.foelger).toEqual(["udv:ft:Retsudvalget", "ft-110"]);
  // Min avis
  profil.foelger = ["ft-110"];
  await page.goto("/min/");
  await expect(page.locator("#foelger")).toBeVisible();
  await expect(page.locator("#foelger")).toContainText("Rosa Lund");
});

test("oversigten over Borgerrepræsentationen kan søges, og Følg uden login fører til Min avis (uden login)", async ({ page }) => {
  await page.goto("/kommune/koebenhavn/politikere/");
  const raekker = page.locator(".pl-liste li:not([hidden])");
  expect(await raekker.count()).toBeGreaterThan(50);
  await page.locator(".pl-soeg input").fill("barfod");
  await expect(raekker).toHaveCount(1);
  await raekker.first().locator("a").click();
  await expect(page.locator("h1")).toHaveText("Line Barfod");
  await page.locator(".pl-foelg").click();
  await expect(page).toHaveURL(/\/min\//);
  expect(await page.evaluate(() => localStorage.getItem("sv-foelg-senere"))).toBe("kbh-line-barfod");
});

test("mails slås til og fra under Tilpas i Min avis", async ({ page }) => {
  const kald = [];
  const profil = { navn: "Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true };
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "test@example.test", profil, admin: false, mails: { mandag: true, andre: false } }) }));
  await page.route("**/api/samtykke.php", (r) => { const d = r.request().postDataJSON(); kald.push(d); return kald.length > 1 ? r.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : r.fulfill({ contentType: "application/json", body: JSON.stringify({ mails: d }) }); });
  await page.goto("/min/");
  await page.locator("#tilpas").click();
  const mandag = page.locator("#p-mandag"), andre = page.locator("#p-andre"), svar = page.locator("#p-mails-svar");
  await expect(mandag).toBeChecked(); await expect(andre).not.toBeChecked();
  await andre.check(); await expect(svar).toHaveText("Gemt.");
  expect(kald[0]).toEqual({ mandag: true, andre: true });
  // Svarer serveren ikke, står valget, som det var
  await mandag.click(); await expect(svar).toContainText("ikke gemt"); await expect(mandag).toBeChecked();
});

test("Hub: overblik med et kort pr. område, og hver tilmeldt har ét næste skridt og resten i en menu", async ({ page }) => {
  const abonnenter = [
    { id: 1, email: "a@example.test", status: "tilmeldt", kommuner: "København", emner: "Skoler", rolle: "Borger", oprettet: "2026-12-01T09:00:00Z" },
    { id: 2, email: "b@example.test", status: "aktiv", kommuner: "København", emner: "", rolle: "Borger", oprettet: "2026-11-01T09:00:00Z" },
  ];
  const svar = { "admin/abonnenter.php": { abonnenter, antal: { tilmeldt: 1, aktiv: 1 } }, "admin/fotos.php": { fotos: [] }, "admin/feedback.php": { feedback: [] } };
  await page.route("**/api/**", (r) => { const n = new URL(r.request().url()).pathname.replace(/^\/api\//, ""); return svar[n] ? r.fulfill({ json: svar[n] }) : r.fulfill({ status: 500, json: { fejl: "Ikke i testen" } }); });
  await page.goto("/min/admin.html");
  await expect(page.locator("#panel h1")).toHaveText("Hub");
  await expect(page).toHaveTitle(/^Hub/);
  await expect(page.locator(".ov")).toHaveCount(8);
  await expect(page.locator("#ov-tilmeldte .ov-tal")).toHaveText("2");
  await expect(page.locator("#ov-tilmeldte .ov-naeste")).toHaveText("Invitér 1 uden konto");
  await expect(page.locator(".gruppe h2")).toHaveText(["Læsere", "Udsendelser", "Salg"]);
  await page.locator("#kun-nye").uncheck();
  await expect(page.locator("#raekker tr")).toHaveCount(2);
  await expect(page.locator("#raekker [data-inviter]")).toHaveCount(1); // kun den uden konto har et næste skridt
  await page.locator("#raekker .hub-mere summary").first().click();
  await expect(page.locator("details.hub-mere[open] [data-slet]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("details.hub-mere[open]")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

// Tilmeldingsrejsen (9/12-2026): kilden (?fra=) og valget af Plus eller Pro følger med fra sagen og Min avis' login helt
// til tilmeldingen, og "åbner i" står kun ved en kommune, der ikke er åben.
test("boksen på en sag sender kilden og kommunen med til Min avis, og login sender dem videre til tilmeldingen (uden login)", async ({ page }) => {
  await page.goto("/index.html");
  const sag = await page.locator('main a.nyt[href^="sag/"]').first().getAttribute("href");
  await page.goto("/" + sag);
  const boks = page.locator(".paa-mail a").first();
  await expect(boks).toHaveAttribute("href", /^\.\.\/min\/\?fra=sag&kommune=[^#]+#mandagsmail$/);
  await page.goto("/min/?fra=sag&kommune=Aarhus#pakke=pro");
  const op = page.locator("#login a", { hasText: "Skriv dig op" });
  await expect(op).toHaveAttribute("href", "../vagt.html?fra=sag&kommune=Aarhus&pakke=pro#tilmeld");
  await op.click();
  await expect(page).toHaveURL(/\/vagt\.html\?fra=sag&kommune=Aarhus&pakke=pro#tilmeld$/);
  await expect(page.locator("#kilde")).toHaveValue("sag|pakke=pro");
  await expect(page.locator("#kommuner")).toHaveValue("Aarhus");
  // Uden ?fra= er kilden Min avis
  await page.goto("/min/");
  await expect(page.locator("#login a", { hasText: "Skriv dig op" })).toHaveAttribute("href", "../vagt.html?fra=min-avis#tilmeld");
});

for (const [kommune, lukket] of [["Lyngby-Taarbæk", false], ["København", false], ["Billund", true]]) test(`tilmeldingen fra ${kommune} siger ${lukket ? "" : "ikke "}"åbner i" (uden login)`, async ({ page }) => {
  await alleAabne(page);
  await page.goto(`/vagt.html?fra=kommune-x&kommune=${encodeURIComponent(kommune)}#tilmeld`);
  await expect(page.locator("#kommuner")).toHaveValue(kommune);
  const h = page.locator("#tilmeld-h");
  if (lukket) await expect(h).toHaveText(`Få besked, når Sagsvagt åbner i ${kommune}`);
  else { await page.waitForLoadState("networkidle"); await expect(h).not.toContainText("åbner i"); }
  // Tragten (assets/tragt.js) er indlæst, men tæller ikke på testserveren (127.0.0.1)
  expect(await page.evaluate(() => window.svTragt?.tael("tilmeld-vist"))).toBe(false);
});

// Emnevalget første gang (Asger 20/12-2026: "mere visuelt"): store kort med billede, der slås til og fra med tastaturet
test("velkomsten viser emnekort, der kan vælges med tastaturet", async ({ page }) => {
  await alleAabne(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "test@example.test", profil: null, admin: false, tilmelding: { emner: "Trafik og cykler" } }) }));
  await page.goto("/min/?ny=1");
  const gruppe = page.getByRole("group", { name: "Hvad går du op i?" });
  await expect(gruppe).toBeVisible();
  const trafik = gruppe.locator('[data-emne="trafik"]'), bolig = gruppe.locator('[data-emne="bolig"]');
  await expect(trafik).toHaveAttribute("aria-pressed", "true");
  await expect(bolig).toHaveAttribute("aria-pressed", "false");
  await bolig.focus(); await page.keyboard.press("Space");
  await expect(bolig).toHaveAttribute("aria-pressed", "true");
  await expect(bolig).toBeFocused();
  await expect(page.locator('#mine [data-emne="bolig"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#velkommen-forud")).toHaveText("Du følger 2 emner.");
  expect(await gruppe.locator("img").evaluateAll((l) => l.every((i) => /assets\/emner\/kort\/[a-z]+\.webp$/.test(i.src)))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#velkommen-faerdig").click();
  await expect(page.locator("#velkommen")).toBeHidden();
});
