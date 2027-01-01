// Læserens vej gennem avisen: forside, sag, kommune, søgning og en adresse, der ikke findes.
// Kun testserveren må kaldes; alt udefra (kort, statistik) afvises, så testen ikke afhænger af nettet.
import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { LIVE, AKTIER, APPAVIS, LANDING, PRESSE, SHOP, TRIN1 } from "../kontakt.mjs";

// Det nye design ligger på prøvesiderne, til det er slået til i avis/samlet.json. De samme test gælder begge
// steder: NY er den nye forside, KDIR kommunesidernes mappe, og TILMELD er siden med Skriv dig op. Aktier og shop kan være slået fra.
const NY = LIVE ? "/index.html" : "/forside-samlet.html", NY_RE = LIVE ? /\/(index\.html)?$/ : /\/forside-samlet\.html$/;
const KDIR = LIVE ? "kommune" : "kommune-samlet", TILMELD = LANDING ? "/vagt.html?v=a" : LIVE ? "/vagt.html" : "/", ERHVERV = JSON.parse(readFileSync(new URL("../../avis/erhverv-aaben.json", import.meta.url), "utf8")).aaben === true, DELE = ["sd", ...(ERHVERV ? ["erhverv"] : []), ...(SHOP ? ["shop"] : [])];
const FRA = { aktier: "aktierne er slået fra i avis/samlet.json", shop: "shoppen er slået fra i avis/samlet.json", erhverv: "Erhverv er lukket, til alle kommuner er åbne igen (avis/erhverv-aaben.json)", lukket: "de andre kommuner er lukket for en tid (avis/aabning.json)", gammel: "den gamle forside med login er afløst af det nye design" };
// Uden #tilmeld fører /vagt.html til landingssiden; med ?v= bliver man på siden, så dens indhold stadig kan prøves
const EN_KOMMUNE = () => (LUKKET ? "koebenhavn" : "taarnby");
// Forsiden med Kommunal, Regional og Stat er afløst af appens avis, men bygges stadig (avis/forside-samlet.html), så dens test bliver ved med at køre
const samletForside = async (page) => { if (APPAVIS) await page.route((u) => u.pathname === "/index.html", (x) => x.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync(new URL("../../avis/forside-samlet.html", import.meta.url), "utf8") })); };
// Salgssiden til Erhverv, som den er, når Erhverv er åben (avis/erhverv-kontakt.mjs)
const aabenErhverv = (page) => page.route("**/erhverv.html*", (x) => x.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync(new URL("../../avis/erhverv-salg.html", import.meta.url), "utf8") }));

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
  await page.goto(TILMELD);
  await expect(page).toHaveTitle(/Sagsvagt/);
  await expect(page.locator("h1").first()).toBeVisible();
});

test("forsiden har Dagens sag og seks sager, og flyder ikke ud over skærmen (uden login)", async ({ page }) => {
  await page.goto(TILMELD);
  // Delene sættes ind af serveren (del/forside-*.html, avis/forside.mjs)
  await expect(page.locator(".collage .foto")).toBeVisible();
  await expect(page.locator("#dagens-h a")).toHaveAttribute("href", /^\/sag\//);
  await expect(page.locator(".sagkort")).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.locator("#fk").fill("Aarhus");
  await page.locator("#find-kommune button").click();
  await expect(page).toHaveURL(/kommune\/aarhus\.html$/);
});

test("logget ind er forsiden selve avisen, og den samme menu står også på avisens andre sider", async ({ page }, info) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/index\.html$/);
  await page.goto("/vagt.html?fra=avis#tilmeld"); // med ?… bliver man på den åbne forside (fx Skriv dig op)
  await expect(page).toHaveURL(/vagt\.html/);
  await page.goto("/soeg.html"); // emnesiderne er i appens design fra 26/12-2026 og har deres egen test nedenfor
  if (info.project.name === "computer") {
    await expect(page.locator(".tm nav")).toBeVisible();
    await expect(page.locator(".tm nav a[aria-current]")).toHaveText("Søg");
    await expect(page.locator(".tm-profil")).toBeVisible();
  } else await expect(page.locator(".tm nav")).toBeHidden();
  await expect(page.locator("header.masthead, aside.gm")).toHaveCount(0);
});

test("emnesiderne i appens design: logget ind er Log ind væk fra hovedet, og en sag kan åbnes", async ({ page }) => {
  await page.goto("/emne/");
  await expect(page.locator(".tm-logo")).toBeVisible(); await expect(page.locator(".tm-log")).toBeHidden();
  await page.locator('main a[href="parkering.html"]').click();
  await expect(page.locator("h1")).toHaveText("Parkering i København");
  await expect(page.locator(".em-mail")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const flere = page.locator(".em-flere summary"), skjult = page.locator(".em-flere a.a-sag").first();
  await expect(skjult).toBeHidden(); await flere.click(); await expect(skjult).toBeVisible();
  await page.locator(".em-kilde a").first().click();
  await expect(page).toHaveURL(/\/sag\/kk-2026-12-17-borgerrepraesentationen-25\.html$/);
});

test("emnesiderne har en vej til tilmeldingen, og den husker siden (uden login)", async ({ page }) => {
  await page.goto("/emne/metro-m4.html");
  await expect(page.locator(".tm-log")).toBeVisible(); await expect(page.locator(".tm-log")).toHaveText("Log ind");
  await page.locator(".em-mail").click();
  await expect(page).toHaveURL(/vagt\.html\?fra=emne-metro-m4/);
});

test("avisen viser sager, og en sag kan åbnes", async ({ page }) => {
  await samletForside(page);
  test.skip(LIVE, FRA.gammel);
  await page.goto("/index.html");
  await expect(page.locator("h1").first()).toBeVisible();
  // Avisforsiden i Apple-stil (avis/nyforside.mjs): rubrikken står i <b> under råbet
  const link = page.locator(LIVE ? 'main a.kort[href^="sag/"]' : 'main a.nyt[href^="sag/"]').first();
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
  await samletForside(page);
  test.skip(LIVE, FRA.gammel);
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
  await page.goto(TILMELD);
  const sag = await page.locator("#dagens-h a").getAttribute("href");
  await page.goto(sag);
  await expect(page).toHaveURL(new RegExp(sag.replace(/[.]/g, "\\.") + "$"));
});

test("login-væggen kan lukkes: så vises en smagsprøve, og mandagsmailen kan fås med kun e-mail (uden login)", async ({ page }) => {
  await samletForside(page);
  test.skip(LIVE, FRA.gammel);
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
  await page.goto(TILMELD);
  await expect(page.locator("header nav[aria-label=Hovedmenu] a")).toHaveText(["Avisen", "Nær dig", "Søg"]);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.locator("header nav[aria-label=Hovedmenu]")).toBeHidden();
  await expect(page.locator(".gm-faner > :visible")).toHaveText(["Avisen", "Nær dig", "Møder", "Søg"]);
});

// Man skal kunne se, om man er logget ind (Asger 29/12-2026: "De er ikke ens, og for lang når man er logget ind. Det er for svært at se
// forskel på om man er logget ind eller ej."). Logget ud: Log ind og en mørk Skriv dig op, intet ark. Logget ind: ens forbogstav og et kort ark
const KARLA = { email: "karla@example.test", bekraeftet: true, admin: false, pakke: "gratis", mails: { mandag: true, andre: false }, tilmelding: { kommuner: "København", emner: "" }, profil: { navn: "Karla Test", emner: ["trafik"], ord: [], bydel: "", gemte: [], velkommen: true } };
test("logget ud har menuen Log ind og Skriv dig op, men hverken Følger, Profil eller ark (uden login)", async ({ page }, info) => {
  const pc = info.project.name === "computer";
  for (const s of ["/moeder.html", "/index.html", "/emne/trafik.html", "/kommunekassen.html"]) {
    await page.goto(s);
    await expect(page.locator(pc ? ".tm nav a:visible" : ".gm-faner > :visible"), s).toHaveText(["Avisen", "Nær dig", "Møder", "Søg"]);
    await expect(page.locator(".tm-log"), s).toBeVisible(); await expect(page.locator(".tm-op"), s).toBeVisible();
    await expect(page.locator("[data-mig]:visible"), s).toHaveCount(0); await expect(page.locator("#mig"), s).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), s).toBeLessThanOrEqual(0);
  }
  // På Møder lyser kun Møder, også på telefonen
  await page.goto("/moeder.html");
  await expect(page.locator((pc ? ".tm nav" : ".gm-faner") + ' [aria-current="page"]:visible')).toHaveText("Møder");
  // Nattilstand kan vælges uden konto og huskes
  if (!pc) await page.setViewportSize({ width: 412, height: 839 });
  await page.locator(".tm-nat").click(); await expect(page.locator("html")).toHaveAttribute("data-tema", "nat"); await expect(page.locator(".tm-nat")).toHaveAttribute("aria-pressed", "true");
  await page.reload(); await expect(page.locator("html")).toHaveAttribute("data-tema", "nat");
  // De to knapper kan være der på den smalleste telefon
  await page.setViewportSize({ width: 320, height: 640 }); await expect(page.locator(".tm-log")).toBeVisible(); await expect(page.locator(".tm-op")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("logget ind er arket kort og ens på alle sider, og det viser, hvem man er", async ({ page }, info) => {
  const pc = info.project.name === "computer"; let foerste = null;
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: KARLA }));
  for (const s of ["/min/", "/index.html", "/moeder.html", "/emne/trafik.html", "/kommunekassen.html", "/min/#sager"]) {
    await page.goto(s); const profil = page.locator("[data-mig]:visible");
    await expect(profil, s).toHaveCount(1); await expect(profil.locator(".mig-av"), s).toHaveText("K"); if (pc) await expect(profil.locator("[data-hvem-navn]"), s).toHaveText("Karla");
    await expect(page.locator(".tm-log"), s).toBeHidden(); await expect(page.locator(".tm-op"), s).toBeHidden();
    await expect(page.locator(pc ? ".tm nav a:visible" : ".gm-faner > a:visible"), s).toHaveText(pc ? ["Avisen", "Nær dig", "Møder", "Søg", "Følger"] : ["Avisen", "Nær dig", "Følger", "Søg"]);
    await profil.click(); await expect(profil, s).toHaveAttribute("aria-expanded", "true"); await expect(page.locator(".mig-hvem"), s).toBeFocused();
    const ark = await page.locator("#mig .mig-hvem b, #mig .mig-hvem small, #mig .gm-p:visible, #mig .mig-fod a").allTextContents();
    expect(ark, s).toEqual(["Karla", "karla@example.test", ...(pc ? [] : ["Møder"]), "Indstillinger", "Nattilstand", "Log ud", "Om Sagsvagt", "Priser", ...(ERHVERV ? ["Erhverv"] : []), "Privatliv"]);
    expect(await page.locator("#mig").evaluate((e) => e.scrollHeight - e.clientHeight), `${s}: hele arket kan ses uden at rulle`).toBeLessThanOrEqual(1);
    const b = await page.locator("#mig").boundingBox(); foerste ||= b; expect(Math.abs(b.height - foerste.height), s).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape"); await expect(page.locator("#mig"), s).toBeHidden();
  }
  // Log ud virker fra alle sider, og menuen skifter
  await page.goto("/moeder.html"); let kald = 0; await page.route("**/api/logud.php", (r) => { kald++; return r.fulfill({ json: { ok: true } }); });
  await page.locator("[data-mig]:visible").click(); const inde = await page.evaluate(() => localStorage.getItem("sv-inde")); expect(inde).toBe("1");
  await page.locator("#logud").click(); await expect(page).toHaveURL(/\/index\.html$/); expect(kald).toBe(1);
});

test("Høringer, udvalg og politikere står på Møder, og Søg har emner, kort og steder (uden login)", async ({ page }) => {
  await page.goto("/moeder.html");
  for (const n of ["Udvalg", "Politikerne", "Høringer"]) await expect(page.locator(".mo-vaelg a", { hasText: n }).first()).toBeVisible();
  await page.goto("/soeg.html");
  for (const n of ["Emner", "Kort", "Steder", "Bydele"]) await expect(page.locator(".find-veje a", { hasText: n })).toBeVisible();
});

test("Indstillinger samler profilen, mandagsmailen, beskeder, lyde og feedback", async ({ page }) => {
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: KARLA }));
  await page.goto("/min/"); await page.locator("[data-mig]:visible").click(); await page.locator("#mig a", { hasText: "Indstillinger" }).click();
  await expect(page).toHaveURL(/\/min\/#indstillinger$/); await expect(page.locator("h1:visible")).toHaveText("Indstillinger");
  for (const n of ["Din mandagsmail", "Få besked om nye sager", "Slå lyde fra", "Giv feedback"]) await expect(page.locator(".indst-l > *", { hasText: n })).toBeVisible();
  await expect(page.locator("#p-navn")).toHaveValue("Karla Test"); await expect(page.locator("#adr-panel")).toBeVisible();
  await page.goto("/min/"); await page.locator("#tilpas").click(); await expect(page).toHaveURL(/#indstillinger$/); await expect(page.locator("#panel")).toBeVisible();
});

test("Nær dig viser det nærmeste først ud fra adressen, og radaren under Mine sager er væk", async ({ page }) => {
  const med = (adresse) => page.route("**/api/mig.php*", (r) => r.fulfill({ json: { ...KARLA, profil: { ...KARLA.profil, adresse } } }));
  await med({ tekst: "Islands Brygge 20, 2300 København S", lat: 55.6655, lon: 12.5745, radius: 1000 });
  await page.goto("/gade.html"); await expect(page.locator("#naer-h")).toHaveText("Nær Islands Brygge 20");
  await expect(page.locator('header nav a[aria-current="page"]')).toHaveText("Nær dig");
  const m = (await page.locator("#naer .kicker").allTextContents()).map((t) => { const [, tal, e] = t.match(/, ([\d,]+)\s(m|km)$/); return parseFloat(tal.replace(",", ".")) * (e === "km" ? 1000 : 1); });
  expect(m.length).toBeGreaterThan(0); expect(m).toEqual([...m].sort((a, b) => a - b)); expect(Math.max(...m)).toBeLessThanOrEqual(1000);
  await page.goto("/min/#sager"); await expect(page.locator("h1:visible")).toHaveText("Mine sager"); await expect(page.locator("#radar, .radar")).toHaveCount(0);
  await page.unroute("**/api/mig.php*"); await med(null); await page.goto("/gade.html"); await expect(page.locator(".naer-tilfoej")).toHaveAttribute("href", "min/#indstillinger");
});

test("sager fra Folketinget og regionen uden billede viser intet knækket billede", async ({ page }) => {
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { ...KARLA, profil: { ...KARLA.profil, emner: ["trafik", "klima", "byggeri", "budget"] } } }));
  await page.goto("/min/"); await expect(page.locator("#niveauer article").first()).toBeVisible();
  await expect(page.locator('#niveauer img[src=""], #avis img[src=""]')).toHaveCount(0);
});

test("menuen øverst bliver stående, når man ruller, og Profil åbner arket lige under den", async ({ page }, info) => {
  test.skip(info.project.name !== "computer", "på telefonen står fanerne nederst");
  await page.goto("/moeder.html");
  const bar = page.locator(".tm"), top = async () => Math.round((await bar.boundingBox()).y);
  expect(await top()).toBe(0);
  await page.mouse.wheel(0, 1500); await page.waitForTimeout(200);
  expect(await top()).toBe(0); // og bliver der, når man ruller
  await page.locator(".tm-profil").click();
  const ark = await page.locator("#mig").boundingBox(), b = await bar.boundingBox(), ind = await page.locator(".tm-profil").boundingBox();
  expect(ark.y).toBeGreaterThanOrEqual(b.y + b.height - 1); expect(Math.abs(ark.x + ark.width - (ind.x + ind.width))).toBeLessThanOrEqual(2);
  await expect(page.locator(".tm-profil")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape"); await expect(page.locator("#mig")).toBeHidden(); await expect(page.locator(".tm-profil")).toBeFocused();
  // Bjælken og siden har samme bredde, også på en stor skærm
  await page.setViewportSize({ width: 1920, height: 1000 });
  const kant = await page.evaluate(() => [".tm-ind", "main .wrap"].map((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), p = parseFloat(getComputedStyle(e).paddingLeft); return [Math.round(r.left + p), Math.round(r.width - 2 * p)]; }));
  expect(kant[0]).toEqual(kant[1]);
});

test("login-siden er kun login-boksen med et link til tilmelding", async ({ page }) => {
  await page.goto("/min/");
  await expect(page.locator("#login-mail")).toBeVisible();
  await expect(page.locator("#lukket h1:not(.login-h)")).toHaveCount(0); // ingen overskrift ud over boksens egen
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log ind"); // siden skal have én h1 for skærmlæsere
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
  await page.goto(TILMELD);
  await expect(page.locator("#hero-ord")).toHaveText("DIN KOMMUNE");
  await page.evaluate(() => localStorage.setItem("svKommune", JSON.stringify({ s: "ringkoebing-skjern", n: "Ringkøbing-Skjern" })));
  await page.reload();
  await expect(page.locator("#hero-ord")).toHaveText("RINGKØBING-SKJERN");
  const hoejre = await page.locator("#hero-ord").evaluate((o) => o.getBoundingClientRect().right);
  expect(hoejre).toBeLessThanOrEqual(375);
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
  await knap.click({ force: true }); // aria-disabled: Playwright venter ellers på, at knappen bliver aktiv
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
  await page.goto(TILMELD);
  await expect(page.locator("#tilmeld #form")).toBeHidden();
  await page.locator('a[href$="#tilmeld"]').first().click();
  await expect(page.locator("#tilmeld #form")).toBeVisible();
  // Første trin er fornavnet
  await expect(page.locator("#tilmeld #fornavn")).toBeVisible();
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
  await page.goto("/min/"); // kommunevalget står på Indstillinger og åbner ikke af sig selv igen
  await expect(page.locator("#ed-h")).toBeVisible(); await expect(panel).toBeHidden();
  await knap.click({ force: true }); // aria-disabled: Playwright venter ellers på, at knappen bliver aktiv
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/\/min\/#indstillinger$/);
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
  await expect(page.locator('#mig a[href$="kommune/"]')).toHaveCount(LUKKET ? 0 : 1); // er kun København åben, er der intet at skifte til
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

// Redaktionen (Asger 27/12-2026: "Det skal være lettere at være admin"): I dag viser kun det, der venter; resten åbner i et ark
const REDAKTION = () => {
  const abonnenter = [
    { id: 1, email: "a@example.test", status: "tilmeldt", kommuner: "Kbh", emner: "Skoler", rolle: "Borger", oprettet: "2026-12-01T09:00:00Z" },
    { id: 2, email: "b@example.test", status: "aktiv", kommuner: "Aarhus", emner: "", rolle: "Borger", oprettet: "2026-11-01T09:00:00Z" },
    { id: 3, email: "c@example.test.test", status: "aktiv", kommuner: "København", emner: "", rolle: "Borger", oprettet: "2026-11-01T09:00:00Z", mail_fejl: "2026-12-02T09:00:00Z" },
    { id: 4, email: "red@example.test", status: "aktiv", kommuner: "København", emner: "", rolle: "", oprettet: "2026-10-01T09:00:00Z" },
  ];
  const mandag = new Date(); mandag.setUTCDate(mandag.getUTCDate() + 3); const uge = mandag.toISOString().slice(0, 10), i14 = [...Array(14)].map((_, i) => ({ d: new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10), n: i % 3 }));
  const overblik = { mig: "red@example.test", laesere: { ialt: 3, konto: 2, uden: 1, retur: 1, i_dag: 1, uge: 7, ugen_foer: 2, pr_dag: i14, kilder: [{ navn: "google", n: 4 }] }, besoeg: { i_dag: 12, uge: 80 },
    mail: { uge, kl7: `${uge}T06:00:00Z`, lagt_klar: false, stoppet: null, i_koe: 0, sendt: 0 }, feedback: { ialt: 2, nye: 0 }, fotos: { nye: 0 }, avis: new Date().toISOString() };
  return { "admin/overblik.php": overblik, "admin/abonnenter.php": { abonnenter, antal: {} } };
};
const redaktion = async (page, svar, kald = []) => {
  await page.route("**/api/**", (r) => { const n = new URL(r.request().url()).pathname.replace(/^\/api\//, ""), d = r.request().postDataJSON() || {}; kald.push([n, d]); return svar[n] ? r.fulfill({ json: svar[n] }) : r.fulfill({ status: 409, json: { fejl: "Ikke i testen" } }); });
  await page.goto("/min/admin.html"); await expect(page.locator("#v-idag h1")).toHaveText("I dag"); return kald;
};
test("Redaktionen: I dag viser det, der venter, og fører direkte derhen", async ({ page }) => {
  await redaktion(page, REDAKTION());
  await expect(page).toHaveTitle(/^Redaktionen/);
  await expect(page.locator("#venter b")).toHaveText(["Ret en e-mail, der kom retur", "Invitér en læser uden konto"]);
  await expect(page.locator("#tael")).toContainText("2");
  await expect(page.locator(".r-soejler i")).toHaveCount(14);
  await page.locator("#venter button").first().click();
  await expect(page.locator("#v-laesere h1")).toBeVisible(); await expect(page.locator("#liste b")).toHaveText(["c@example.test.test"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});
test("Redaktionen: intet venter, når der intet er at gøre", async ({ page }) => {
  const svar = REDAKTION(); svar["admin/abonnenter.php"].abonnenter = svar["admin/abonnenter.php"].abonnenter.filter((a) => a.id === 2 || a.id === 4);
  await redaktion(page, svar); await expect(page.locator("#venter")).toHaveText("Intet venter på dig"); await expect(page.locator("#tael")).toBeHidden();
});
test("Redaktionen: læserne kan søges, og sletning og afmelding sker først efter et ja", async ({ page }) => {
  const kald = await redaktion(page, { ...REDAKTION(), "admin/status.php": { ok: true } });
  await page.locator('#faner a[href="#laesere"]').click();
  await expect(page.locator("#liste li")).toHaveCount(3); // redaktionens egen konto er ikke med
  await page.fill("#soeg", "københavn"); await expect(page.locator("#liste b")).toHaveText(["a@example.test", "c@example.test.test"]); // også "Kbh"
  await page.locator("#liste button").first().click();
  await expect(page.locator("#ark-t")).toHaveText("a@example.test"); await expect(page.locator("#f-gem")).toBeHidden();
  await page.locator('[data-g="slet"]').click(); await expect(page.locator("#sporg-t")).toHaveText("Slet a@example.test helt?"); await expect(page.locator("#sporg button").last()).toBeFocused();
  await page.locator("#sporg button", { hasText: "Fortryd" }).click(); expect(kald.filter(([n]) => n === "admin/status.php")).toHaveLength(0);
  await page.locator('[data-g="slet"]').click(); await page.locator("#sporg button", { hasText: "Slet helt" }).click();
  await expect(page.locator("#ark")).toBeHidden(); expect(kald.filter(([n]) => n === "admin/status.php").map(([, d]) => d)).toEqual([{ id: 1, handling: "slet" }]);
});
test("Redaktionen: mandagsmailen kan ses og stoppes, og intet sendes ved at se den", async ({ page }) => {
  const svar = REDAKTION(), m = (id, email, spring = "") => ({ a: { id, email, kommuner: "København", sendt: null, planlagt: null }, type: "Sager", kommuner: ["København"], spring, mail: { emne: `Ugen til ${id}`, html: `<p>Hej ${id}</p>`, tekst: "Hej" } });
  svar["admin/mandagsmail.php"] = { mails: [m(1, "a@example.test"), m(2, "b@example.test"), m(3, "c@example.test.test", "ingen sager i ugen")], uge: null, ok: true, fjernet: 0 };
  const kald = await redaktion(page, svar), mail = () => kald.filter(([n]) => n === "admin/mandagsmail.php").map(([, d]) => d.handling);
  await page.locator('#faner a[href="#mails"]').click(); await expect(page.locator("#mandag p")).toContainText("Sendes af sig selv");
  await page.locator('#mandag [data-g="mandag"]').click(); await expect(page.locator("#ark-i")).toContainText("2 læsere får den"); await expect(page.locator("#m-emne")).toHaveText("Ugen til 1");
  await page.selectOption("#m-hvem", "2"); await expect(page.locator("#m-emne")).toHaveText("Ugen til 2"); await expect(page.frameLocator("#m-ramme").locator("p")).toHaveText("Hej 2");
  await page.locator("summary", { hasText: "Send den selv" }).click(); await page.locator('[data-g="send-nu"]').click(); await expect(page.locator("#sporg-t")).toHaveText("Send mandagsmailen til 2 læsere nu?");
  await page.locator("#sporg button", { hasText: "Fortryd" }).click(); expect(mail()).toEqual(["forhaand"]);
  await page.locator("#ark .r-luk").click(); await page.locator('[data-g="stop"]').click(); await page.locator("#sporg button", { hasText: "Stop den" }).click(); await expect(page.locator("#besked")).toHaveText("Mandagsmailen er stoppet"); expect(mail()).toEqual(["forhaand", "fortryd"]);
});
// Forsiden (1/1-2027): de næste udgaver kan byttes, og avisen viser byttet med det samme
const UDG = () => {
  const s = (i, m = {}) => ({ i: `s${i}`, w: `sag/s${i}.html`, t: `Sag nummer ${i} på forsiden`, u: "Økonomiudvalget", d: "2027-03-01", s: "besluttet", o: "Vedtaget", E: ["trafik"], T: [], v: 3, n: `n${i}`, x: "", b: "favicon-32.png", B: "favicon-32.png", ...m });
  const u = (fra, navn, top, ny, forrige) => ({ fra, navn, top, ny, ...(forrige ? { forrige } : {}) });
  return { sager: [s(1), s(2, { b: "" }), s(3), s(4, { b: "" }), s(5), s(6, { b: "" }), s(7), s(8, { b: "" })], udgaver: [u("2027-03-02T06:00", "Morgenudgaven", "s1", "s2"), u("2027-03-02T11:00", "Middagsudgaven", "s3", "s4", "s1"), u("2027-03-03T06:00", "Morgenudgaven", "s5", "s6", "s3")] };
};
test("Redaktionen: Forsiden viser de næste udgaver, og en sag kan byttes og sættes tilbage", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-02T08:00:00Z"));
  const { sager, udgaver } = UDG(), svar = { ...REDAKTION(), "admin/udgaver.php": { byt: {}, version: "a", valg: ["s7", "s3", "s5", "s1", "s8"], nu: "2027-03-02T09:00" } };
  await page.route("**/assets/udgaver.json", (r) => r.fulfill({ json: { udgaver } })); await page.route("**/assets/avis.json", (r) => r.fulfill({ json: { idag: "2027-03-02", sager } }));
  const kald = await redaktion(page, svar), gemt = () => kald.filter(([n, d]) => n === "admin/udgaver.php" && d.handling === "gem").map(([, d]) => d), svarMed = () => { const s = svar["admin/udgaver.php"], d = gemt().at(-1); if (d) s.byt = d.byt; };
  await page.unroute("**/api/**"); await page.route("**/api/**", (r) => { const n = new URL(r.request().url()).pathname.replace(/^\/api\//, ""), d = r.request().postDataJSON() || {}; kald.push([n, d]); svarMed(); return svar[n] ? r.fulfill({ json: svar[n] }) : r.fulfill({ status: 409, json: { fejl: "Ikke i testen" } }); });
  await page.locator('#faner a[href="#forsiden"]').click();
  await expect(page.locator("#v-forsiden h1")).toHaveText("Næste udgaver"); await expect(page.locator("#udgaver h2")).toHaveText(["På forsiden nu", "I dag", "I morgen"]); await expect(page.locator("#udgaver .r-udg")).toHaveCount(3);
  await expect(page.locator(".r-udg").first().locator("button.r-sag")).toHaveCount(0); // den, der er begyndt, ligger fast
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  const top = page.locator('[data-fra="2027-03-02T11:00"][data-f="top"]'), titler = page.locator("#byt-liste b");
  await top.click(); await expect(page.locator("#ark-t")).toHaveText("Byt tophistorien"); await expect(titler).toHaveText(["Sag nummer 7 på forsiden", "Sag nummer 5 på forsiden"].map((t) => t.replace(/ (?=\S+$)/, " "))); await expect(page.locator("#byt-liste li").last()).toContainText("Bytter plads med i morgen kl. 6");
  await page.fill("#byt-soeg", "nummer 1"); await expect(page.locator("#byt-liste button")).toBeDisabled(); await expect(page.locator("#byt-liste")).toContainText("Har været på forsiden");
  await page.fill("#byt-soeg", "nummer 8"); await expect(page.locator("#byt-liste")).toContainText("Har intet billede");
  // To sager bytter plads
  await page.fill("#byt-soeg", ""); await titler.last().click(); await expect(page.locator("#besked")).toHaveText("Byttet. Den gamle sag står nu i morgen kl. 6"); await expect(page.locator("#ark")).toBeHidden();
  expect(gemt()).toEqual([{ handling: "gem", version: "a", byt: { "2027-03-02T11:00": { top: "s5", foer: { top: "s3" } }, "2027-03-03T06:00": { top: "s3", foer: { top: "s5" } } } }]);
  await expect(top).toContainText("Sag nummer 5"); await expect(top).toContainText("Byttet af dig");
  // Og tilbage igen
  await top.click(); await expect(page.locator("#ark-i h3")).toHaveText("Robottens valg"); await page.locator("#ark-i h3 + ul button").click(); await expect(top).toContainText("Sag nummer 3"); await expect(page.locator("#udgaver")).not.toContainText("Byttet af dig"); expect(gemt().at(-1).byt).toEqual({});
  await page.locator('[data-g="forside"][data-fra="2027-03-02T11:00"]').click(); await expect(page.locator("#ark iframe")).toHaveAttribute("src", "../index.html?udgave=2027-03-02T11:00");
});
test("Avisen viser den forside, der er byttet ind, også før robotten har kørt", async ({ page }) => {
  const d = await (await page.request.get("/assets/avis.json")).json(), u = d.udgaver[1], ny = d.sager.find((s) => s.b && s.s === "besluttet" && !d.udgaver.some((x) => [x.top, x.ny].includes(s.i)));
  await page.route("**/api/byttet.php", (r) => r.fulfill({ json: { [u.fra]: { top: ny.i } } }));
  await page.goto(`/index.html?udgave=${u.fra}`); await expect(page.locator("#av-top .a-top-sag")).toHaveAttribute("href", ny.w);
  await page.goto(`/index.html?udgave=${d.udgaver[2].fra}`); await expect(page.locator(`#av-top .a-sager a[href="${ny.w}"]`)).toHaveCount(1); // rykker ned i den næste
  const h = await page.locator("#av-top a, #av-rest li:not([hidden]) > a").evaluateAll((l) => l.map((a) => a.getAttribute("href"))); expect(new Set(h).size).toBe(h.length);
  await page.unroute("**/api/byttet.php"); await page.route("**/api/byttet.php", (r) => r.abort()); await page.goto(`/index.html?udgave=${u.fra}`); await expect(page.locator("#av-top .a-top-sag")).toHaveAttribute("href", d.sager.find((s) => s.i === u.top).w);
});
test("Redaktionen: uden login vises kun login", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 403, json: { fejl: "Kun for redaktionen" } }));
  await page.goto("/min/admin.html"); await expect(page.locator("#login h1")).toBeVisible(); await expect(page.locator("#faner")).toBeHidden(); await expect(page.locator("#v-idag")).toBeHidden();
});

// Tilmeldingsrejsen (9/12-2026): kilden (?fra=) og valget af Plus eller Pro følger med fra sagen og Min avis' login helt
// til tilmeldingen, og "åbner i" står kun ved en kommune, der ikke er åben.
test("boksen på en sag sender kilden og kommunen med til Min avis, og login sender dem videre til tilmeldingen (uden login)", async ({ page }) => {
  await page.goto("/index.html");
  const sag = await page.locator(APPAVIS ? "#av-top a" : LIVE ? 'main a.kort[href^="sag/"]' : 'main a.nyt[href^="sag/"]').first().getAttribute("href");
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
  expect(await gruppe.locator("img").evaluateAll((l) => l.every((i) => /assets\/emner\/tegning\/[a-z]+(-\d+)?-640\.webp$/.test(i.src) && i.complete && i.naturalWidth > 0))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#velkommen-faerdig").click();
  await expect(page.locator("#velkommen")).toBeHidden();
});

// Det samlede Sagsvagt (avis/samlet.mjs, Asgers skitser 21/12-2026): faner, Vis flere og vejene ind
test("den samlede forside skifter mellem Kommunal, Regional og Stat (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await expect(page.locator("#p-kommunal")).toBeVisible();
  await expect(page.locator(".veje [data-del]")).toHaveCount(DELE.length);
  await page.getByRole("tab", { name: "Stat" }).click();
  await expect(page.getByRole("tab", { name: "Stat" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#p-stat")).toBeVisible();
  await expect(page.locator("#p-kommunal")).toBeHidden();
  await page.getByRole("tab", { name: "Regional" }).click();
  await page.locator("#region").selectOption("region-syddanmark");
  await expect(page.locator("#p-region-syddanmark")).toBeVisible();
  const skjulte = await page.locator('.flere[data-for="p-region-syddanmark"] .kort[hidden]').count();
  await page.getByRole("button", { name: "Læs mere" }).click();
  await expect(page.locator('.flere[data-for="p-region-syddanmark"] .kort[hidden]')).toHaveCount(Math.max(0, skjulte - 6));
});

test("logget ind uden valgte dele viser den samlede forside ikke vejene til SD, Erhverv og shop", async ({ page }) => {
  await samletForside(page);
  await page.route("**/api/mig.php", (r) => r.fulfill({ json: { email: "test@example.com", profil: { navn: "Test", emner: [] }, admin: false } }));
  await page.goto(NY);
  await expect(page.locator(".veje")).toBeHidden();
  await page.locator("[data-mig]:visible").click();
  await expect(page.locator("#mig [data-del]").first()).toBeHidden();
});

test("logget ind med Erhverv valgt viser kun den vej", async ({ page }) => {
  test.skip(!ERHVERV, FRA.erhverv);
  await samletForside(page);
  await page.route("**/api/mig.php", (r) => r.fulfill({ json: { email: "test@example.com", profil: { navn: "Test", dele: ["erhverv"] }, admin: false } }));
  await page.goto(NY);
  await expect(page.locator(".veje [data-del]:visible")).toHaveCount(1);
  await expect(page.locator('.veje [data-del="erhverv"]')).toBeVisible();
});

test("shoppen sælger kommuneplakaten: valg af kommune og udgave, pris, attrap til betaling og mørkt design (uden login)", async ({ page }) => {
  test.skip(!SHOP, FRA.shop);
  await page.goto("/shop/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop");
  await expect(page.locator("h1, h2, h3")).toHaveCount(1);
  await expect(page.locator(".produkt, [src*='plakat-hvem']")).toHaveCount(0);
  const img = page.locator("#plakat");
  await expect(img).toHaveJSProperty("complete", true);
  await expect(img).toHaveAttribute("src", /kommuneplakat-koebenhavn-lys\.webp$/);
  await expect(page.locator("[data-kommune] option")).toHaveCount(98);
  await expect(page.locator(".vare-pris")).toHaveText("299 kr. inkl. moms + fragt");
  await expect(page.locator(".vare")).toContainText("© OpenStreetMap/ODbL");
  await expect(page.locator(".vare")).toContainText("50×70 cm");
  // Ingen forklarende tekst (Asger 22/12-2026: "Fjern al tekst der forklare")
  await expect(page.locator(".vare-valg p:visible")).toHaveCount(1);
  await page.locator("[data-kommune]").selectOption("albertslund");
  await page.getByText("Mørk", { exact: true }).click();
  await expect(img).toHaveAttribute("src", /kommuneplakat-albertslund-moerk\.webp$/);
  await expect(img).toHaveJSProperty("complete", true);
  await expect(page.locator("[data-status]")).toBeHidden();
  // Asger 22/12-2026 fra iPhone: "Shoppen virker ikke når man skifter kommune" (Tårnby viste Frederiksbergs plakat og navne).
  // Hver kommune viser sin egen plakat. Findes billedet ikke, står kommunens eget navn på en tom plakat. Aldrig en andens.
  const tom = page.locator("[data-tom]");
  for (const [slug, navn] of [["taarnby", "Tårnby"], ["aarhus", "Aarhus"], ["vejle", "Vejle"], ["laesoe", "Læsø"], ["frederiksberg", "Frederiksberg"]]) {
    await page.locator("[data-kommune]").selectOption(slug);
    await expect(img.or(tom).filter({ visible: true })).toHaveCount(1);
    if (await img.isVisible()) {
      await expect(img).toHaveAttribute("src", new RegExp(`kommuneplakat-${slug}-moerk\\.webp$`));
      await expect(img).toHaveAttribute("alt", `Kommuneplakaten til ${navn}, mørk udgave`);
      await expect.poll(() => img.evaluate((e) => e.complete && e.naturalWidth)).toBe(800);
      await expect(page.locator("[data-status]")).toBeHidden();
    } else {
      await expect(tom.locator("[data-tom-navn]")).toHaveText(navn);
      await expect(page.locator("[data-status]")).toHaveText("Laves ved bestilling");
      await expect(img).not.toHaveAttribute("src", /.+/);
    }
  }
  await expect(img).toHaveAttribute("src", /kommuneplakat-taarnby|kommuneplakat-frederiksberg/); // Tårnby er lavet, så mindst den er et billede
  await page.locator("[data-kommune]").selectOption("taarnby");
  await expect(img).toBeVisible();
  // Kan billedet ikke hentes, falder shoppen tilbage til den tomme plakat med kommunens navn
  await page.route(/kommuneplakat-gentofte-/, (r) => r.abort()); // Gentofte har et billede, men det er ikke hentet før i testen
  await page.locator("[data-kommune]").selectOption("gentofte");
  await expect(tom).toBeVisible();
  await expect(tom.locator("[data-tom-navn]")).toHaveText("Gentofte");
  await expect(img).toBeHidden();
  await expect(page.locator("[data-status]")).toHaveText("Laves ved bestilling");
  await page.locator("[data-kommune]").selectOption("taarnby");
  const knap = page.getByRole("button", { name: "Bestil" });
  await expect(knap).toHaveAttribute("aria-disabled", "true");
  await knap.click({ force: true }); // aria-disabled: Playwright venter ellers på, at knappen bliver aktiv
  await expect(page).toHaveURL(/\/shop\/$/);
  await expect(page.locator("[data-status]")).toHaveText("Ikke åben endnu");
  // Altid mørk, også når brugeren har valgt dag, og teksten har mindst 4,5:1 mod siden
  await page.evaluate(() => { document.documentElement.dataset.tema = "dag"; });
  const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const farver = await page.evaluate(() => ({ bund: getComputedStyle(document.documentElement).backgroundColor, tekst: [".vare-kredit", ".vare-status", ".vare-felt legend", ".vare-pris", "h1"].map((q) => getComputedStyle(document.querySelector(q)).color), logo: getComputedStyle(document.querySelector(".logo-moerk")).display }));
  expect(lum(farver.bund)).toBeLessThan(0.02);
  expect(farver.logo).toBe("block");
  // Panelets glas er 6 % lyst oven på bunden: bland i RGB som skærmen og regn med den lidt lysere flade
  const b = farver.bund.match(/\d+/g).map(Number), L = lum(`rgb(${b.map((v, i) => Math.round(v * 0.94 + [238, 232, 222][i] * 0.06)).join(",")})`);
  for (const c of farver.tekst) expect((lum(c) + 0.05) / (L + 0.05)).toBeGreaterThanOrEqual(4.5);
});

// Asger 22/12-2026: aktiens tekst foldes ud på sektorsiden i stedet for et link til bjarvik.com.
test("sektorkortene viser Bjarviks snit og fører til en sektorside, hvor aktiens tekst foldes ud (uden login)", async ({ page }) => {
  await samletForside(page);
  test.skip(!AKTIER, FRA.aktier);
  await page.goto(NY);
  const kort = page.locator(".analyser .ak");
  expect(await kort.count()).toBeGreaterThan(5);
  await expect(kort.first().locator(".ak-tal.snit")).toBeVisible();
  await expect(kort.first().locator(".ak-maerke")).toContainText("Bjarviks snit");
  await expect(page.locator('a[href*="bjarvik.com"]')).toHaveCount(0);
  await expect(kort.first().locator(".ak-tv")).toBeHidden();
  await expect(kort.first().locator(".ak-dag")).toBeHidden();
  await kort.first().getByText("Se aktierne").click();
  await expect(page).toHaveURL(/\/sektor\/[a-z-]+\.html$/);
  const raekker = page.locator(".aktier li");
  expect(await raekker.count()).toBeGreaterThan(5);
  await expect(page.locator('a[href*="bjarvik.com"]')).toHaveCount(0);
  await expect(page.locator(".s-tal")).toContainText("Bjarviks snit");
  const aktie = page.locator(".aktier details").first(), mere = aktie.locator(".ar-mere");
  await expect(mere).toBeHidden();
  await aktie.locator("summary").click();
  await expect(mere).toBeVisible();
  // Teksten under rækken står på samme kant som aktiens navn
  const kant = (l) => l.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getClientRects()[0].left); });
  expect(await kant(mere)).toBe(await kant(aktie.locator(".ar-tekst b")));
  // Et link med aktiens id åbner aktien, også når den står under "Vis alle"
  const sidste = await page.locator(".aktier details").last().getAttribute("id");
  await page.goto(page.url().split("#")[0] + "#" + sidste);
  await page.reload();
  await expect(page.locator(`[id="${sidste}"] .ar-mere`)).toBeVisible();
  await expect(page.locator(".s-tv-graf")).toBeHidden();
});

test("intet hentes fra TradingView, før læseren trykker, og valget kan slås fra igen (uden login)", async ({ page }) => {
  await samletForside(page);
  test.skip(!AKTIER, FRA.aktier);
  const tv = [];
  await page.route(/tradingview\.com/, (route) => { tv.push(route.request().url()); return route.abort(); });
  await page.goto(NY);
  await expect(page.locator(".baand-rul")).toBeVisible();
  await expect(page.locator(".baand .point").first()).toContainText("point");
  expect(tv).toHaveLength(0);
  await page.locator(".baand [data-tv]").click();
  await expect(page.locator(".baand-rul")).toBeHidden();
  await expect(page.locator(".baand-kilde, .analyser .ak-note").first()).toContainText("TradingView");
  await expect.poll(() => tv.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem("sv-tv"))).toBe("ja");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\btv\b/);
  // Asger 22/12-2026: "Gratis fra trading view for nu". Grafen er en måned; widgettens tal er dagens og er mærket sådan
  const k1 = page.locator(".ak").first();
  await expect(k1.locator(".ak-dag")).toHaveText("I dag");
  await expect(k1.locator(".ak-dag")).toBeVisible();
  await expect(k1.locator(".ak-idx")).toContainText("En måned");
  const [dag, graf, idx] = await Promise.all([".ak-dag", ".ak-tv", ".ak-idx"].map((v) => k1.locator(v).boundingBox()));
  expect(dag.y + dag.height).toBeLessThanOrEqual(graf.y + 1);
  expect(graf.height).toBeGreaterThanOrEqual(140);
  expect(idx.y).toBeGreaterThanOrEqual(graf.y + graf.height - 1);
  await expect(page.locator(".ak-tal.maaned")).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("sv-tv"));
  await page.reload();
  await expect(page.locator(".baand [data-tv]")).toBeVisible();
});

test("vejene og menuen følger profil.dele: alle uden login, ingen uden valg, kun Erhverv med ['erhverv']", async ({ browser }) => {
  const vis = async (svar) => {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); await samletForside(page);
    // Siden ved, at man er logget ind, fra sv-inde i browseren; mig.php giver profilen
    if (svar) { await ctx.addInitScript(() => localStorage.setItem("sv-inde", "1")); await page.route("**/api/mig.php*", (r) => r.fulfill({ json: svar })); }
    await page.goto(NY);
    await page.waitForLoadState("networkidle");
    const veje = await page.locator(".veje [data-del]:visible").evaluateAll((l) => l.map((a) => a.dataset.del));
    if (svar) await page.locator("[data-mig]:visible").click(); // logget ud er der intet ark
    const menu = await page.locator("#mig [data-del]:visible").evaluateAll((l) => l.map((a) => a.dataset.del));
    await ctx.close(); return { veje, menu };
  };
  expect(await vis(null)).toEqual({ veje: DELE, menu: [] });
  expect(await vis({ email: "a@example.test", profil: { navn: "A" }, admin: false })).toEqual({ veje: [], menu: [] });
  if (ERHVERV) expect(await vis({ email: "b@example.test", profil: { navn: "B", dele: ["erhverv"] }, admin: false })).toEqual({ veje: ["erhverv"], menu: ["erhverv"] });
});

test("en sektorside viser de 25 højeste først, og Vis alle viser resten (uden login)", async ({ page }) => {
  test.skip(!AKTIER, FRA.aktier);
  await page.goto("/sektor/maskiner.html");
  await expect(page.locator(".aktier li:visible")).toHaveCount(25);
  await page.getByRole("button", { name: /^Vis alle \d+$/ }).click();
  expect(await page.locator(".aktier li:visible").count()).toBeGreaterThan(25);
  await expect(page.locator("[data-vis-alle]")).toHaveCount(0);
});

test("alle sektorkort er lige store og har hver sin farve med billedet ganget ind, på forsiden, sektoroversigten og sektorsiderne (uden login)", async ({ page }) => {
  await samletForside(page);
  test.skip(!AKTIER, FRA.aktier);
  for (const side of [NY, "/sektor/"]) {
    await page.goto(side);
    const kort = await page.locator(".ak a").evaluateAll((l) => l.map((a) => ({ str: a.offsetWidth + "x" + a.offsetHeight, g: getComputedStyle(a, "::before").backgroundImage, farve: getComputedStyle(a).backgroundColor, foto: getComputedStyle(a.querySelector(".ak-foto")).filter })));
    expect(kort.length).toBe(17);
    expect(new Set(kort.map((k) => k.str)).size).toBe(1);
    for (const k of kort) { expect(k.g).toContain("linear-gradient"); expect(k.foto).toContain("grayscale"); }
    // Hver sektor har sin egen farve (A3: kortet har én farve); sløret, der løber ned i sort, er det samme på alle kort
    expect(new Set(kort.map((k) => k.farve)).size).toBe(17);
    expect(new Set(kort.map((k) => k.g)).size).toBe(1);
    // Teksten står i kortets øverste 78 %, hvor kortet giver 4,5:1 (tests/unit/sektor-farver.test.mjs); knappen står i den sorte bund
    const bund = await page.locator(".ak a").evaluateAll((l) => l.map((a) => { const r = a.getBoundingClientRect(); return Math.max(...[".ak-top", ".ak-maerke", ".ak-tal", ".ak-titel"].map((q) => a.querySelector(q).getBoundingClientRect().bottom)) - r.top < 0.78 * r.height; }));
    expect(bund.every(Boolean)).toBe(true);
  }
  await page.goto("/sektor/medicin.html");
  const top = await page.locator(".s-foto").evaluate((x) => getComputedStyle(x, "::after").backgroundImage);
  await page.goto("/sektor/finans.html");
  const top2 = await page.locator(".s-foto").evaluate((x) => getComputedStyle(x, "::after").backgroundImage);
  expect(top).toContain("linear-gradient"); expect(top).not.toBe(top2);
});

// Aktualitetsscoren (avis/aktualitet.mjs, Asger 21/12-2026): Stor Nyhed er den bedste sag med 4–5, resten efter score.
// Scoren vises ikke; den står kun som data-s på kortet, så testen kan læse rækkefølgen. Højst 2 fra samme møde (organ og
// dato, som i meta-linjen) blandt de øverste; resten rykker ned efter de øvrige.
const raekke = (page, id) => page.evaluate((id) => {
  const p = document.getElementById(id), g = document.querySelector(`.flere[data-for="${id}"]`);
  return [...p.querySelectorAll(".stor, .kort"), ...(g ? g.querySelectorAll(".kort") : [])].map((x) => ({ s: +x.dataset.s, m: x.querySelector(".stor-meta, .meta").textContent }));
}, id);
const scorer = async (page, id) => (await raekke(page, id)).map((x) => x.s);
// Først de sager, hvis møde højst har 2 over sig, med faldende score; derefter kun dem, der er rykket ned. Giver antallet rykket ned.
function tjekRaekke(l) {
  const set = {}; let forrige = 9, nede = 0;
  for (const x of l) {
    set[x.m] = (set[x.m] || 0) + 1;
    if (set[x.m] > 2) { nede++; continue; }
    expect(nede, `${x.m} står efter en sag, der er rykket ned`).toBe(0);
    expect(x.s).toBeLessThanOrEqual(forrige); forrige = x.s;
  }
  return nede;
}
test("Stor Nyhed er en sag med aktualitet 4–5, og ingen sag under den har højere score (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await expect(page.locator("[data-blok]")).toBeHidden();
  for (const id of ["p-kommunal", "p-stat"]) {
    const s = await scorer(page, id);
    expect(s.length).toBeGreaterThan(6);
    s.forEach((x) => { expect(x).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(5); });
    // Uden redaktionens tophistorie: faldende score, højst 2 fra samme møde
    tjekRaekke(await raekke(page, id));
    if (Math.max(...s) >= 4) expect(s[0]).toBeGreaterThanOrEqual(4);
  }
  // København har mange møder, så ingen af de 23 behøver at være rykket ned: højst 2 fra hvert møde, også fra
  // Borgerrepræsentationens store møde med mange sager med 4–5
  const kk = await raekke(page, "p-kommunal");
  expect(kk).toHaveLength(23);
  expect(tjekRaekke(kk)).toBe(0);
  const pr = {}; kk.forEach((x) => { pr[x.m] = (pr[x.m] || 0) + 1; });
  expect(Math.max(...Object.values(pr))).toBeLessThanOrEqual(2);
  // Samme sag i flere organer står kun én gang (Økonomiudvalget og Borgerrepræsentationen om tudsen ved Metro M5 og Marmormolen)
  const titler = await page.evaluate(() => [...document.querySelectorAll("#p-kommunal .stor h2, #p-kommunal .kort b, .flere[data-for=p-kommunal] .kort b")].map((x) => x.textContent));
  expect(titler).toHaveLength(23);
  for (const q of [/grønbroget tudse/i, /Marmormolen/i]) expect(titler.filter((t) => q.test(t)).length, String(q)).toBeLessThanOrEqual(1);
  // Kortene viser ikke scoren
  await expect(page.locator("#p-kommunal .stor")).not.toContainText(/\b[1-5] ?\/ ?5\b|aktualitet/i);
});

test("logget ind: blokken Siden dit sidste besøg og Du følger står under aktiebåndet, og med nærhed er rækkefølgen faldende med højst 2 pr. møde", async ({ page }) => {
  await samletForside(page);
  await page.addInitScript(() => localStorage.setItem("sv-sidst", "2026-12-15"));
  const profil = { navn: "Test", emner: ["trafik"], bydel: "Amager Vest Lokaludvalg", kommuner: ["København"] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.goto(NY);
  const blok = page.locator("[data-blok]");
  await expect(blok).toBeVisible();
  await expect(blok.getByRole("heading", { name: "Siden dit sidste besøg 15. december" })).toBeVisible();
  await expect(blok.locator("[data-siden-sum]")).toHaveText(/^\d+ sager? har skiftet status$/);
  const kort = blok.locator(".blok-kort");
  expect(await kort.count()).toBeGreaterThan(0);
  await expect(kort.first().locator(".blok-mrk")).toHaveText(/^(Nu besluttet|Mødet er holdt)$/);
  // Under aktiebåndet og over kommunefeltet og Stor Nyhed; de gamle knapper er væk
  const [yBaand, yBlok, yFelt, yStor] = await Promise.all([AKTIER ? page.locator(".baand").boundingBox() : { y: 0 }, blok.boundingBox(), page.locator("form.felt-form").boundingBox(), page.locator("#p-kommunal .stor").boundingBox()]);
  expect(yBaand.y).toBeLessThan(yBlok.y); expect(yBlok.y).toBeLessThan(yFelt.y); expect(yFelt.y).toBeLessThan(yStor.y);
  await expect(page.locator("[data-valg]")).toHaveCount(0);
  const l = await raekke(page, "p-kommunal");
  expect(tjekRaekke(l)).toBe(0);
  expect(Math.max(...l.map((x) => x.s))).toBeLessThanOrEqual(5);
  // Du følger: emnet er et filter på forsiden, højst 23 sager
  const emne = blok.getByRole("button", { name: /^Trafik og cykler \d+$/ });
  await expect(emne).toBeVisible();
  const n = +(await emne.locator(".n").textContent());
  if (n > 0) {
    await emne.click();
    await expect(blok.locator("[data-emne=trafik]")).toHaveAttribute("aria-pressed", "true");
    expect((await scorer(page, "p-kommunal")).length).toBe(Math.min(n, 23));
    await blok.locator("[data-emne=trafik]").click();
    await expect(blok.locator("[data-emne=trafik]")).toHaveAttribute("aria-pressed", "false");
  }
});

// Asger 21/12-2026: "1 stor nyhed, 2 mellem nyheder, 3 mindre nyheder, Sektorer, læs mere" og politikere, man følger, under nyhederne
const top = async (l) => (await l.boundingBox()).y;
test("forsiden står i rækkefølgen 1 stor, 2 mellem, 3 mindre, sektorer og Læs mere i alle faner, og kortene har runde hjørner (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  for (const [fane, id] of [["Kommunal", "p-kommunal"], ["Stat", "p-stat"], ["Regional", "p-region-oestdanmark"]]) {
    await page.getByRole("tab", { name: fane }).click();
    const p = page.locator("#" + id);
    await expect(p).toBeVisible();
    await expect(p.locator(".stor")).toHaveCount(1);
    await expect(p.locator(".gitter.to .kort")).toHaveCount(2);
    await expect(p.locator(".gitter.tre .kort")).toHaveCount(3);
    await expect(page.locator('.flere[data-for="' + id + '"]')).toBeHidden();
    const y = [await top(p.locator(".stor")), await top(p.locator(".gitter.to")), await top(p.locator(".gitter.tre")), ...(AKTIER ? [await top(page.locator(".analyser"))] : []), await top(page.getByRole("button", { name: "Læs mere" }))];
    expect(y).toEqual([...y].sort((a, b) => a - b));
  }
  await expect(page.locator("[data-pol]")).toBeHidden();
  // Hjørnerne: billedet og lyset klippes af et lag med clip-path, som iOS Safari også overholder
  const klip = await page.evaluate((q) => q.map((q) => getComputedStyle(document.querySelector(q)).clipPath), [".stor-lag", ".kort-b", ...(AKTIER ? [".ak a"] : [])]);
  for (const k of klip) expect(k).toMatch(/round/);
});

test("logget ind: Politikere du følger står under nyhederne og over sektorerne, kun når man følger en politiker", async ({ page }) => {
  await samletForside(page);
  let foelger = ["kbh-alexander-ryle", "ft-18", "udv:ft:Den Arktiske Delegation"];
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil: { navn: "Test", emner: [], foelger }, admin: false } }));
  const hentet = [];
  page.on("request", (q) => { if (/assets\/politikere\/(foto\/|fotos\.json)/.test(q.url())) hentet.push(q.url()); });
  await page.goto(NY);
  const pol = page.locator("[data-pol]");
  await expect(pol).toBeVisible();
  await expect(pol.getByRole("heading", { name: "Politikere du følger" })).toBeVisible();
  await expect(pol.locator(".pol-kort")).toHaveCount(2);
  // Asger 22/12-2026: ingen portrætter, før Sagsvagt er anmeldt til Pressenævnet. Partiets bogstav står i ringen, og hverken
  // fotos eller fotolisten hentes (VIS_FOTOS i avis/politikere.mjs)
  await expect(pol.locator("img")).toHaveCount(0);
  await expect(pol.locator(".pol-b").first()).toHaveText(/^\S{1,2}$/);
  await expect(pol.locator("[data-pol-kredit]")).toBeHidden();
  expect(hentet).toEqual([]);
  await expect(pol.locator(".pol-kort").first()).toHaveAttribute("href", "kommune/koebenhavn/politikere/alexander-ryle.html");
  expect(await top(page.locator("#p-kommunal .gitter.tre"))).toBeLessThan(await top(pol));
  expect(await top(pol)).toBeLessThan(await top(AKTIER ? page.locator(".analyser") : page.getByRole("button", { name: "Læs mere" })));
  foelger = ["udv:ft:Den Arktiske Delegation"];
  await page.reload();
  await expect(page.locator("[data-blok]")).toBeAttached();
  await page.waitForLoadState("networkidle");
  await expect(pol).toBeHidden();
});

test("logget ind: svarer api/mig.php, før forsidens script lytter på sv-profil, vises blokken og Politikere du følger alligevel", async ({ page }) => {
  await samletForside(page);
  await page.addInitScript(() => localStorage.setItem("sv-sidst", "2026-12-15"));
  // mig.php svarer med 0 ms forsinkelse, og et langsomt script lige før forsidens eget script holder det tilbage,
  // så sv-profil er sendt (og window.svProfil sat), før lytteren findes
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil: { navn: "Test", emner: ["trafik"], foelger: ["kbh-alexander-ryle"] }, admin: false } }));
  await page.route("**/__langsom.js", async (r) => { await new Promise((ok) => setTimeout(ok, 800)); await r.fulfill({ contentType: "text/javascript", body: "window.__langsom=1" }); });
  await page.route(`**${NY}`, async (r) => {
    const html = APPAVIS ? readFileSync(new URL("../../avis/forside-samlet.html", import.meta.url), "utf8") : await (await r.fetch()).text(), mrk = "<script>(function(){var r=document.documentElement,faner";
    expect(html).toContain(mrk);
    await r.fulfill({ contentType: "text/html; charset=utf-8", body: html.replace(mrk, '<script src="__langsom.js"></script>' + mrk) });
  });
  await page.goto(NY);
  expect(await page.evaluate(() => window.__langsom)).toBe(1);
  await expect(page.locator("[data-blok]")).toBeVisible();
  await expect(page.locator("[data-blok] [data-emne=trafik]")).toBeVisible();
  await expect(page.locator("[data-pol] .pol-kort")).toHaveCount(1);
});

test("sektorkortene har én farve med ring om tallet og løber ned i sort i lys og mørk tilstand, og fladen bag dem følger kortet (uden login)", async ({ page }) => {
  await samletForside(page);
  test.skip(!AKTIER, FRA.aktier);
  // Asger 22/12-2026: "sektorerne altid løber ned i sort istedet for at nattilstand er sort og lys er hvid" og
  // "Kombiner A3 og C3": fotoet ganget ind i sektorens farve, ring om Bjarviks snit, og fladen tager farve efter kortet
  const farver = (e, pseudo) => getComputedStyle(e, pseudo).backgroundImage.match(/rgba?\([^)]*\)/g).map((x) => x.match(/[\d.]+/g).slice(0, 3).map(Number));
  const tal = (t) => t.match(/[\d.]+/g).slice(0, 3).map(Number), hex = (x) => `rgb(${[1, 3, 5].map((i) => parseInt(x.trim().slice(i, i + 2), 16)).join(", ")})`;
  for (const tema of ["nat", "dag"]) {
    await page.addInitScript((t) => localStorage.setItem("sv-tema", t), tema);
    for (const side of ["/sektor/", NY]) {
      await page.goto(side);
      const bund = await page.locator(".ak a").evaluateAll((l, f) => l.map((a) => new Function("e", "p", `return (${f})(e,p)`)(a, "::before").pop()), farver.toString());
      expect(bund.length).toBe(17);
      for (const b of bund) expect(Math.max(...b)).toBeLessThan(20);
      const kort = await page.locator(".ak").evaluateAll((l) => l.map((li) => { const a = li.querySelector("a"), t = li.querySelector(".ak-tal.snit"); return { flade: getComputedStyle(a).backgroundColor, f: li.style.getPropertyValue("--ak-f"), foto: getComputedStyle(li.querySelector(".ak-foto")).mixBlendMode, ring: t ? getComputedStyle(t, "::before").backgroundImage : "", v: li.style.getPropertyValue("--v"), tal: t ? t.textContent.trim() : "" }; }));
      for (const k of kort) {
        expect(k.flade).toBe(hex(k.f));
        expect(k.foto).toBe("multiply");
        expect(k.ring).toContain("conic-gradient");
        expect(k.v).toBe(k.tal);
      }
    }
    // Forsiden: fladen har det første korts skær, og når man bladrer til enden, skifter den til det sidste korts
    const scener = await page.locator(".ak").evaluateAll((l) => l.map((li) => li.style.getPropertyValue("--ak-scene")));
    const flade = page.locator(".analyser");
    await expect(flade).toHaveCSS("background-color", hex(scener[0]));
    expect(Math.max(...tal(await flade.evaluate((e) => getComputedStyle(e).backgroundColor)))).toBeLessThan(48);
    await expect(page.locator(".ak-prik i")).toHaveCount(17);
    await expect(page.locator(".ak-prik i.on")).toHaveCount(1);
    await page.locator(".ak-rul").evaluate((r) => r.scrollTo({ left: r.scrollWidth, behavior: "instant" }));
    await expect(flade).toHaveCSS("background-color", hex(scener[16]));
    expect(await page.locator(".ak-prik i").evaluateAll((l) => l.findIndex((p) => p.classList.contains("on")))).toBe(16);
    await page.locator(".ak-rul").evaluate((r) => r.scrollTo({ left: 0, behavior: "instant" }));
    await expect(flade).toHaveCSS("background-color", hex(scener[0]));
  }
  await page.goto("/shop/");
  const shop = await page.locator(".vare-kort").evaluate((e) => getComputedStyle(e).backgroundImage.match(/rgba?\([^)]*\)/g).pop().match(/\d+/g).slice(0, 3).map(Number));
  expect(shop.reduce((x, y) => x + y, 0) / 3).toBeLessThan(40);
});

// De fem greb fra 22/12-2026 (Asger: ja til Kort fortalt, sag til sektor, sektorerne som ét billede, fem ting i dag og et
// diskret næste møde). Uret står på 22/12, så "Næste møde" er det samme, uanset hvornår testen kører.
test("den store nyhed har Kort fortalt og sektorer, og næste møde står som én stille linje under kommunefeltet (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.clock.setFixedTime(new Date("2026-12-22T09:00:00"));
  await page.goto(NY);
  const stor = page.locator("#p-kommunal .stor");
  const punkter = stor.locator(".stor-kf li");
  expect(await punkter.count()).toBeGreaterThanOrEqual(2);
  expect(await punkter.count()).toBeLessThanOrEqual(3);
  await expect(punkter.first()).toBeVisible();
  await expect(stor.locator(".stor-tekst")).toHaveCount(0);
  // Punkterne står ved siden af hinanden på skærm og under hinanden på telefon, og intet stikker ud over siden
  const [a, b] = await Promise.all([punkter.nth(0).boundingBox(), punkter.nth(1).boundingBox()]);
  if (page.viewportSize().width > 700) expect(Math.abs(a.y - b.y)).toBeLessThan(2); else expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Næste møde: dato og organ, ingen nedtælling, og linjen fylder højst én linje
  const moede = page.locator("[data-moede]");
  await expect(moede).toHaveText(/^København · Næste møde (i dag|i morgen|\d{1,2}\. [a-zæøå.]+) · .+/); // kommunen først, siden feltet blev et søgefelt
  await expect(moede).not.toContainText(/timer|minut|sekund|dage/);
  expect((await moede.boundingBox()).height).toBeLessThan(48);
  await page.getByRole("tab", { name: "Stat" }).click();
  await expect(moede).toBeHidden();
  await page.getByRole("tab", { name: "Kommunal" }).click();
  // Sektoren under den store nyhed fører til sektorens side
  const sek = stor.locator(".stor-sek a").first();
  if (await sek.count()) {
    const navn = (await sek.textContent()).trim();
    await sek.click();
    await expect(page.locator("main.sektor h1")).toHaveText(navn);
    // … og sektorens side viser de sager, der rører den
    const sager = page.locator(".s-sager li a");
    expect(await sager.count()).toBeGreaterThan(0);
    expect(await sager.count()).toBeLessThanOrEqual(3);
    const svar = await page.request.get(new URL(await sager.first().getAttribute("href"), page.url()).href);
    expect(svar.status()).toBe(200);
  }
});

test("næste møde er væk, når der ikke er flere møder i kalenderen (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.clock.setFixedTime(new Date("2031-01-01T09:00:00"));
  await page.goto(NY);
  await expect(page.locator("#p-kommunal .stor")).toBeVisible();
  await expect(page.locator("[data-moede]")).toHaveText("København"); // kun kommunen, intet møde
});

test("logget ind: fem ting i dag står øverst i blokken med to fra København, én fra regionen og to fra Folketinget", async ({ page }) => {
  await samletForside(page);
  const profil = { navn: "Test", emner: [], kommuner: ["København"] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.goto(NY);
  const blok = page.locator("[data-blok]");
  await expect(blok.getByRole("heading", { name: "Fem ting i dag" })).toBeVisible();
  const ting = blok.locator(".fem li");
  await expect(ting).toHaveCount(5);
  const niveauer = await ting.locator(".meta").allTextContents();
  expect(niveauer.map((t) => t.split(" · ")[0].replace(/^Region .+$/, "Region"))).toEqual(["København", "København", "Region", "Folketinget", "Folketinget"]);
  for (const t of niveauer) expect(t).toMatch(/ · \d{1,2}\. [a-zæøå.]+$/);
  // De to første er de samme sager, som står øverst i fanen Kommunal
  await expect(ting.nth(0).locator("b")).toHaveText((await page.locator("#p-kommunal .stor h2").textContent()).trim());
  // Blokken står over nyhederne, og hvert punkt er til at ramme
  expect((await blok.boundingBox()).y).toBeLessThan((await page.locator("#p-kommunal .stor").boundingBox()).y);
  for (const b of await ting.locator("a").all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const svar = await page.request.get(new URL(await ting.nth(0).locator("a").getAttribute("href"), page.url()).href);
  expect(svar.status()).toBe(200);
});

test("fem ting i dag vises ikke uden login", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await expect(page.locator("#p-kommunal .stor")).toBeVisible();
  await expect(page.locator("[data-fem]")).toBeHidden();
});

test("sektorerne står som ét billede øverst på oversigten, og et felt fører til sektorens side (uden login)", async ({ page }) => {
  test.skip(!AKTIER, FRA.aktier);
  await page.goto("/sektor/");
  const mobil = page.viewportSize().width <= 700;
  const trae = page.locator(mobil ? ".trae.hoej" : ".trae.bred");
  await expect(trae).toBeVisible();
  await expect(page.locator(mobil ? ".trae.bred" : ".trae.hoej")).toBeHidden();
  const felter = trae.locator("a");
  await expect(felter).toHaveCount(17);
  // Felterne ligger inde i billedet, og alle er store nok til at ramme
  const ramme = await trae.boundingBox();
  for (const f of await felter.all()) {
    const b = await f.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(ramme.x - 1); expect(b.x + b.width).toBeLessThanOrEqual(ramme.x + ramme.width + 1);
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
  }
  // Det største felt viser både navn og snit; teksten stikker ikke ud af feltet
  const stoerst = felter.first();
  await expect(stoerst.locator("b")).toBeVisible();
  await expect(stoerst.locator("i")).toHaveText(/^\d{1,3}$/);
  for (const f of await felter.all()) expect(await f.locator("span").evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1), await f.getAttribute("aria-label")).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Kortene med fotos står stadig under billedet
  expect((await page.locator(".ak-net").boundingBox()).y).toBeGreaterThan(ramme.y + ramme.height);
  const navn = await stoerst.locator("b").textContent();
  expect(await stoerst.getAttribute("aria-label")).toContain(navn); // navnet til skærmlæsere begynder som det, man ser
  await stoerst.click();
  await expect(page.locator("main.sektor h1")).toHaveText(navn);
});

// Asger 22/12-2026 fra iPhone: "Hvis man trykker vis, så kan man ikke se mere af siden." Vis førte til en viderestilling og
// en side i det gamle design. Nu fører den til kommunens side i det nye design, og hele siden kan ses.
test("en kommune i søgefeltet åbner kommunens side i det nye design, og man kan se hele siden (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await page.locator("#kommune").fill("København");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${KDIR}/koebenhavn\\.html$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("København");
  await expect(page.locator("h1, h2").filter({ visible: true })).toHaveCount(2); // kommunens navn og den store nyhed
  await expect(page.locator(".stor h2")).toBeVisible();
  await expect(page.locator(".panel .kort:visible")).toHaveCount(5);
  // Hele siden: man kan rulle til bunden, intet stikker ud til siden, og Læs mere viser flere sager
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(page.viewportSize().height * 1.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Læs mere" }).click();
  await expect(page.locator(".flere .kort:visible")).toHaveCount(6);
  for (const img of await page.locator(".panel img").all()) expect(await img.evaluate((e) => e.complete && e.naturalWidth > 0), await img.getAttribute("src")).toBe(true);
  if (LUKKET) return; // Tårnby er lukket for en tid
  // Skift kommune fra kommunens side
  await page.locator("#kommune").fill("Tårnby");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${KDIR}/taarnby\\.html$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tårnby");
  const kort = page.locator(".stor-kort");
  await expect(kort).toBeVisible();
  expect((await page.request.get(new URL(await kort.getAttribute("href"), page.url()).href)).status()).toBe(200);
  // Logoet fører tilbage til forsiden
  await page.locator(".tm-logo").click();
  await expect(page).toHaveURL(NY_RE);
});

test("en knap uden egen farve arver sidens farve og skrift på forsiden, sektorsiden, shoppen og kommunesiden (uden login)", async ({ page }) => {
  for (const sti of [NY, ...(AKTIER ? ["/sektor/byggeri.html"] : []), ...(SHOP ? ["/shop/"] : []), `/${KDIR}/${EN_KOMMUNE()}.html`]) {
    await page.goto(sti);
    const r = await page.evaluate(() => { const b = document.body.appendChild(document.createElement("button")); b.textContent = "x"; const c = getComputedStyle(b), k = getComputedStyle(document.body); const ud = { farve: c.color, krop: k.color, skrift: c.fontFamily, kropSkrift: k.fontFamily }; b.remove(); return ud; });
    expect(r.farve, sti).toBe(r.krop);
    expect(r.skrift, sti).toBe(r.kropSkrift);
    // Og ingen synlig knap er blå som en standardknap i Safari
    const blaa = await page.locator("button:visible").evaluateAll((l) => l.filter((e) => { const m = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); return m[2] > 200 && m[0] < 60 && m[1] < 160; }).map((e) => e.textContent.trim()));
    expect(blaa, sti).toEqual([]);
  }
});

// Asger 22/12-2026: "avisen når man er logget ind … tag også lidt inspiration fra de vi allerede har bygget fra appen".
// Hilsenen er appens natkort: kommune og dato, hilsen med fornavn og tre tal. Ingen forklarende tekst.
test("logget ind: hilsenen står øverst med kommune, dato, fornavn og tallene for ens emner", async ({ page }) => {
  // Faste tal: 17 dage efter byrådets sidste møde før jul er der ingen afgørelser at tælle i de rigtige data (fundet 1/1-2027)
  const TAL = [[0, ["trafik"]], [0, ["bolig", "klima"]], [0, ["kultur"]], [1, ["byggeri"]], [1, ["skole"]]];
  const side = readFileSync(new URL("../../avis/forside-samlet.html", import.meta.url), "utf8"), medTal = side.replace(/([ ,]HT=)\[.*?\](?=[,;]\w|;)/, (_, v) => v + JSON.stringify(TAL));
  expect(medTal).toContain("HT=" + JSON.stringify(TAL));
  await page.route((u) => u.pathname === (APPAVIS ? "/index.html" : NY), (x) => x.fulfill({ contentType: "text/html; charset=utf-8", body: medTal }));
  await page.clock.setFixedTime(new Date("2026-12-22T08:30:00"));
  const profil = { navn: "Asger Test", emner: ["trafik", "byggeri", "bolig"], kommuner: ["København"], gemte: ["a", "b", "c"] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.goto(NY);
  const h = page.locator("[data-hilsen]");
  await expect(h.locator("[data-hilsen-h]")).toHaveText("Godmorgen, Asger");
  await expect(h.locator("[data-hilsen-dato]")).toHaveText("tirsdag 22. december");
  await expect(h.locator("[data-hilsen-kommune]")).toHaveText("København");
  await expect(h.locator("[data-hilsen-kommune]")).toHaveAttribute("href", `${KDIR}/koebenhavn.html`);
  // Tallene: besluttet inden for 14 dage om de tre emner (færre end for alle emner), på vej, og de gemte sager
  await expect(h.locator('[data-tal="besluttet"]')).toHaveText("2");
  await expect(h.locator('[data-tal="paa-vej"]')).toHaveText("1");
  await expect(h.locator('[data-tal="gemte"]')).toHaveText("3");
  await expect(h.locator(".gemte a")).toHaveAttribute("href", "min/index.html#gemte");
  // Hilsenen står over Fem ting i dag, er mørk i begge tilstande, og intet stikker ud til siden
  expect((await h.boundingBox()).y).toBeLessThan((await page.locator("[data-fem]").boundingBox()).y);
  for (const tema of ["dag", "nat"]) {
    await page.evaluate((t) => { document.documentElement.dataset.tema = t; }, tema);
    const f = await h.evaluate((e) => ({ bund: getComputedStyle(e).backgroundColor, tekst: getComputedStyle(e).color }));
    expect(f).toEqual({ bund: "rgb(14, 15, 20)", tekst: "rgb(238, 232, 222)" });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(await h.locator("p, li:visible").count()).toBeLessThanOrEqual(5); // kun kommune/dato, hilsen og tal
  // Uden emner tæller tallet alle emner
  profil.emner = [];
  await page.reload();
  await expect(h.locator("[data-hilsen-h]")).toHaveText("Godmorgen, Asger");
  await expect(h.locator('[data-tal="besluttet"]')).toHaveText("3");
  await expect(h.locator('[data-tal="paa-vej"]')).toHaveText("2");
});

test("logget ind i en anden kommune: forsiden, hilsenen og tallene er ens egen kommunes, ikke Københavns", async ({ page }) => {
  test.skip(LUKKET, FRA.lukket);
  await samletForside(page);
  await page.clock.setFixedTime(new Date("2026-12-22T19:00:00"));
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil: { navn: "", emner: [], kommuner: ["Tårnby"] }, admin: false } }));
  await page.goto(NY);
  const h = page.locator("[data-hilsen]");
  await expect(h.locator("[data-hilsen-h]")).toHaveText("Godaften");
  await expect(h.locator("[data-hilsen-kommune]")).toHaveText("Tårnby");
  await expect(h.locator("[data-hilsen-kommune]")).toHaveAttribute("href", `${KDIR}/taarnby.html`);
  // Tallene er Tårnbys egne (assets/forside/taarnby.json); er de alle nul, vises de ikke
  const egen = await (await page.request.get("/assets/forside/taarnby.json")).json(), n = [0, 1].map((t) => egen.t.filter((x) => x[0] === t).length);
  if (n[0] || n[1]) for (const [navn, tal] of [["besluttet", n[0]], ["paa-vej", n[1]]]) { if (tal) await expect(h.locator(`[data-tal="${navn}"]`)).toHaveText(String(tal)); else await expect(h.locator(`.${navn}`)).toBeHidden(); }
  else await expect(h.locator("[data-hilsen-tal]")).toBeHidden();
  // Fanen Kommunal viser Tårnbys sager i samme rækkefølge som filen, og menuen fører til Tårnbys møder
  await expect(page.locator("#p-kommunal .stor h2")).toHaveText(egen.r[0].t);
  await expect(page.locator("[data-moede]")).toContainText("Tårnby");
  await expect(page.locator('#menu [data-k="moeder"]')).toHaveAttribute("href", "kommune/taarnby/moeder.html");
  await h.locator("[data-hilsen-kommune]").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tårnby");
});

test("hilsenen vises ikke uden login", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await expect(page.locator("#p-kommunal .stor")).toBeVisible();
  await expect(page.locator("[data-hilsen]")).toBeHidden();
});

// Resten af appens Din avis (Asger 22/12-2026: "Alt"): bydel, citater, afstemninger og bånd pr. emne under fanens nyheder
test("logget ind: Fra din bydel, Det blev besluttet, Afstemninger og et bånd pr. emne står under nyhederne", async ({ page }) => {
  await samletForside(page);
  const profil = { navn: "Asger Test", emner: ["trafik", "byggeri"], kommuner: ["København"], bydel: "Christianshavns Lokaludvalg", gemte: [] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.goto(NY);
  const inde = page.locator("[data-inde]");
  await expect(inde).toBeVisible();
  // Rækkefølgen som i appen, under fanens nyheder og over Sektorer
  await expect(inde.locator("h2")).toHaveText(["Fra din bydelChristianshavn", "Det blev besluttet", "Afstemninger", /^Trafik og cykler\d+$/, /^Byggeri og lokalplaner\d+$/]);
  expect((await inde.boundingBox()).y).toBeGreaterThan((await page.locator("#p-kommunal .gitter.tre").boundingBox()).y);
  expect((await inde.boundingBox()).y).toBeLessThan((await page.locator(AKTIER ? ".analyser" : ".vis-flere").boundingBox()).y);
  // Bydelen: lokaludvalgets egne sager med billede, og navnet linker til bydelens side
  const bydel = inde.locator("[data-inde-bydel]");
  await expect(bydel.locator("[data-inde-bydel-navn]")).toHaveAttribute("href", "bydel/christianshavn.html");
  expect(await bydel.locator(".inde-kort").count()).toBeGreaterThanOrEqual(2);
  for (const h of await bydel.locator(".inde-kort").evaluateAll((l) => l.map((a) => a.getAttribute("href")))) expect(h).toMatch(/christianshavns-lokaludvalg/);
  // En sag uden sit eget billede står uden; intet billede må være i stykker eller gå igen (Asger 28/12-2026)
  const billeder = await bydel.locator("img").evaluateAll((l) => Promise.all(l.map(async (i) => { i.loading = "eager"; await i.decode().catch(() => {}); return [i.getAttribute("src"), i.naturalWidth > 0]; })));
  expect(billeder.filter(([src, ok]) => !src || !ok)).toEqual([]);
  expect(new Set(billeder.map(([src]) => src)).size).toBe(billeder.length);
  // Citaterne: tre kort med udfaldet i anførselstegn og sagen nedenunder
  const citat = inde.locator("[data-inde-besluttet] .inde-kort");
  await expect(citat).toHaveCount(3);
  expect(await citat.first().locator("q").evaluate((q) => getComputedStyle(q, "::before").content + getComputedStyle(q).quotes + getComputedStyle(q).fontFamily)).toMatch(/open-quote.*“.*”.*serif/);
  await expect(citat.first().locator("b")).not.toBeEmpty();
  // Afstemningerne: bjælkens dele følger stemmetallene, for er fyldt og imod åben, og tallene står som tekst
  const st = inde.locator("[data-inde-stemmer] .inde-kort").first();
  const tal = await st.locator(".tal").innerText(), [, f, i] = tal.match(/(\d+) for\s+(\d+) imod/).map(Number);
  await expect(st.locator(".stemmer")).toHaveAttribute("aria-label", new RegExp(`^${f} stemte for, ${i} imod`));
  const b = await st.locator(".bjaelke i").evaluateAll((l) => l.map((x) => ({ k: x.className, w: x.getBoundingClientRect().width, f: getComputedStyle(x).backgroundColor })));
  const bf = b.find((x) => x.k === "for"), bi = b.find((x) => x.k === "imod");
  expect(bf.f).not.toBe(bi.f);
  if (f > i) expect(bf.w).toBeGreaterThan(bi.w); else expect(bi.w).toBeGreaterThan(bf.w);
  expect(Math.abs(bf.w / (bf.w + bi.w) - f / (f + i))).toBeLessThan(0.06);
  // Emnebåndene: sager om emnet, overskriften linker til emnets side, og en sag står kun ét sted på siden
  const baand = inde.locator("[data-inde-emner] .inde-afsnit");
  await expect(baand).toHaveCount(2);
  await expect(baand.first().locator("h2 a")).toHaveAttribute("href", "emne/trafik.html");
  expect(await baand.first().locator(".inde-kort").count()).toBeGreaterThanOrEqual(2);
  const links = await inde.locator(".inde-kort").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
  expect(new Set(links).size).toBe(links.length);
  const top = await page.locator("#p-kommunal a.stor-kort, #p-kommunal .gitter:not(.flere) a.kort").evaluateAll((l) => l.map((a) => a.getAttribute("href")));
  for (const u of top) expect(links).not.toContain(u);
  // Ingen forklarende tekst, intet stikker ud til siden, og et kort fører til sagen
  expect(await inde.locator("p").count()).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Afsnittene hører til Kommunal: på Stat er de væk og kommer igen
  await page.getByRole("tab", { name: "Stat" }).click();
  await expect(inde).toBeHidden();
  await page.getByRole("tab", { name: "Kommunal" }).click();
  await expect(inde).toBeVisible();
  await citat.first().click();
  await expect(page).toHaveURL(/\/sag\/kk-/);
});

test("logget ind uden bydel og emner: kun citater og afstemninger, og i en anden kommune ingen af delene", async ({ page }) => {
  await samletForside(page);
  const profil = { navn: "", emner: [], kommuner: ["København"], bydel: "" };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.goto(NY);
  const inde = page.locator("[data-inde]");
  await expect(inde.locator("h2:visible")).toHaveText(["Det blev besluttet", "Afstemninger"]);
  await expect(inde.locator("[data-inde-bydel]")).toBeHidden();
  profil.kommuner = ["Tårnby"];
  await page.reload();
  await expect(page.locator("[data-hilsen-kommune]")).toHaveText("Tårnby");
  await expect(inde).toBeHidden();
});

// Venstrekanter (Asger 22/12-2026, reel fra designmotionhq: "A gap of 1 to 4 px between two edges reads as a mistake. Align
// exactly, or offset by 16 px or more."): én hovedkant, kortenes indre kant og de store korts indre kant, og intet imellem.
test("logget ind: venstrekanterne flugter, og ingen kant står 1-4 px fra en anden", async ({ page }) => {
  await samletForside(page);
  const profil = { navn: "Asger Test", emner: ["trafik", "byggeri"], kommuner: ["København"], bydel: "Vesterbro Lokaludvalg", gemte: ["a"] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil, admin: false } }));
  await page.addInitScript(() => { try { localStorage.setItem("sv-sidst", "2026-12-10"); } catch {} });
  await page.goto(NY);
  await expect(page.locator("[data-inde] .citat")).toHaveCount(3);
  // x for tekstens første bogstav (ikke kassens kant), eller kassens kant for billeder og mærker
  const x = (sel, tekst) => page.locator(sel).first().evaluate((e, tekst) => {
    if (!tekst) return Math.round(e.getBoundingClientRect().left * 2) / 2;
    const n = [...e.childNodes].find((k) => k.nodeType === 3 && k.textContent.trim()), r = document.createRange(); r.selectNodeContents(n);
    return Math.round(r.getClientRects()[0].left * 2) / 2;
  }, tekst);
  const mobil = page.viewportSize().width < 600;
  // Teksten under et billede flugter med billedet, og mærket på den store nyhed med dens overskrift
  expect(await x("#p-kommunal .gitter .kort:has(.kort-b) b", true)).toBe(await x("#p-kommunal .gitter .kort-b"));
  // … og et kort uden billede med sin egen kant
  if (await page.locator("#p-kommunal .kort.uden").count()) expect(await x("#p-kommunal .kort.uden b", true)).toBe(await x("#p-kommunal .kort.uden"));
  // Også når overskriften er så kort, at den ikke fylder linjen (28/12-2026: den rykkede til højre på mobil)
  expect(await page.locator("#p-kommunal .gitter.tre:not(.flere) .kort").first().evaluate((e) => {
    const k = e.cloneNode(true); k.className = "kort uden"; k.querySelector(".kort-b")?.remove(); k.querySelector("b").textContent = "Kort titel"; e.after(k);
    const r = document.createRange(); r.selectNodeContents(k.querySelector("b")); const d = r.getClientRects()[0].left - k.getBoundingClientRect().left; k.remove(); return Math.round(d);
  })).toBe(0);
  expect(await x("#p-kommunal .stor-top .emne")).toBe(await x("#p-kommunal .stor h2", true));
  expect(await x("#p-kommunal .stor-kf li", true)).toBe(await x("#p-kommunal .stor-kort"));
  // De store korts indre kant er den samme i hilsenen og den store nyhed, og kommunefeltets tekst står på den på mobil
  const stor = await x("#p-kommunal .stor h2", true);
  expect(await x("[data-hilsen-h]", true)).toBe(stor);
  if (mobil) expect(Math.abs(await x(".felt svg circle") - stor)).toBeLessThanOrEqual(2); // luppen står, hvor teksten under begynder
  if (mobil) for (const s of [".fem b", "[data-siden-h]", ".felt-moede a"]) expect(await x(s, true), s).toBe(stor);
  // Kortenes indre kant: mærket på et billede, bydelskortets tekst, citatets første bogstav og sagens navn under det, bjælken
  const kort = await x("[data-inde-bydel] .inde-kort b", true);
  expect(kort - await x("[data-inde-bydel] .inde-kort")).toBe(16);
  for (const s of ["[data-inde-besluttet] .citat b", "[data-inde-stemmer] .inde-kort b", "[data-inde-emner] .inde-kort b"]) expect(await x(s, true), s).toBe(kort);
  expect(await x("[data-inde-stemmer] .bjaelke i")).toBe(kort);
  expect(await x("#p-kommunal .gitter.to .kort-e", true)).toBe(await x("#p-kommunal .gitter.to .kort")); // emnet står under billedet og flugter med det
  // Anførselstegnet hænger ude, så citatets første bogstav flugter med sagens navn (højst 1 px, skriften afgør resten)
  const q = await page.locator("[data-inde-besluttet] .citat q").first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e.firstChild); return r.getClientRects()[0].left; });
  expect(Math.abs(q - kort)).toBeLessThanOrEqual(1.5);
  // Ingen af sidens kanter i venstre side står 1-4 px fra en anden
  const kanter = [...new Set(await Promise.all(["#p-kommunal .stor-kort", "#p-kommunal .gitter.to .kort-b", "[data-inde] .inde-h", "[data-hilsen]", ".blok-h", ".felt"].map((s) => x(s)))
    .then(async (l) => [...l, stor, kort, await x("[data-inde-bydel] .inde-st", true)]))].sort((a, b) => a - b);
  for (let i = 1; i < kanter.length; i++) expect(kanter[i] - kanter[i - 1], `kanterne ${kanter.join(", ")}`).toBeGreaterThan(4);
});

test("uden login hentes Din avis-data ikke, og afsnittene er skjult", async ({ page }) => {
  await samletForside(page);
  const hentet = [];
  page.on("request", (r) => { if (/avis-inde\.json/.test(r.url())) hentet.push(r.url()); });
  await page.goto(NY);
  await expect(page.locator("#p-kommunal .stor")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-inde]")).toBeHidden();
  expect(hentet).toEqual([]);
});

// Asger 22/12-2026 (reel fra zanderwhitehurst om afstande i formularer): 8 px fra label til felt, 20 mellem felterne,
// 24 mellem grupperne og mere polstring lodret end vandret. Målt i browseren på shoppens bestilling.
for (const bredde of [375, 1280]) test(`shoppens formular følger afstandssystemet 8/20/24 (${bredde} px)`, async ({ page }) => {
  test.skip(!SHOP, FRA.shop);
  await page.setViewportSize({ width: bredde, height: 900 });
  await page.goto("/shop/");
  const m = await page.evaluate(() => {
    const f = document.querySelector(".vare-valg"), r = (s) => f.querySelector(s).getBoundingClientRect(), cs = getComputedStyle(f);
    const kredit = f.querySelector(".vare-kredit");
    return { titelFelt: r(".vare-felt>span:first-child").top - r(".vare-navn").bottom, labelFelt: r("select").top - r(".vare-felt>span:first-child").bottom,
      feltFelt: r("legend").top - r("select").bottom, legendValg: r(".vare-udgave").top - r("legend").bottom, feltPris: r(".vare-pris").top - r(".vare-udgave").bottom,
      prisKnap: r("[data-bestil]").top - r(".vare-pris").bottom, knapKredit: kredit.getBoundingClientRect().top + parseFloat(getComputedStyle(kredit).paddingTop) - r("[data-bestil]").bottom,
      lodret: parseFloat(cs.paddingTop), vandret: parseFloat(cs.paddingLeft) };
  });
  for (const [navn, px] of [["titelFelt", 24], ["labelFelt", 8], ["feltFelt", 20], ["legendValg", 8], ["feltPris", 24], ["prisKnap", 20]]) expect(Math.abs(m[navn] - px), `${navn}: ${m[navn]} px`).toBeLessThanOrEqual(1);
  expect(m.knapKredit).toBeGreaterThanOrEqual(23);
  expect(m.lodret).toBeGreaterThan(m.vandret);
});

// Samme system på de øvrige formularer (Asger 22/12-2026: "1." = alle formularer): fotoformularen og Erhverv-bestillingen
for (const [sti, form, felt] of [["/foto.html", "#foto-form", ".felt"], ["/erhverv/overblik.html", "#bestil-form", "label:has(input[type=text])"]]) test(`formularen på ${sti} har 8 px fra label til felt og 20 px mellem felterne`, async ({ page }) => {
  await page.goto(sti);
  const m = await page.evaluate(([form, felt]) => {
    const f = document.querySelector(form);
    for (let e = f; e && e !== document.body; e = e.parentElement) { e.removeAttribute("hidden"); if (e.tagName === "DIALOG" && !e.open) e.showModal(); }
    const felter = [...f.querySelectorAll(felt)].filter((e) => e.getBoundingClientRect().height > 0), a = felter[0], b = felter[1];
    const cs = getComputedStyle(f), kontrol = a.querySelector("input,textarea,select").getBoundingClientRect();
    const g = document.createRange(); g.selectNodeContents(a.querySelector("label") || a.firstChild); const tekst = g.getBoundingClientRect();
    return { gap: parseFloat(getComputedStyle(a).rowGap), labelFelt: kontrol.top - tekst.bottom, feltFelt: b.getBoundingClientRect().top - a.getBoundingClientRect().bottom, lodret: parseFloat(cs.paddingTop), vandret: parseFloat(cs.paddingLeft) };
  }, [form, felt]);
  expect(m.gap).toBe(8);
  expect(Math.abs(m.labelFelt - 8), `label til felt: ${m.labelFelt} px`).toBeLessThanOrEqual(3); // tekstens glyfboks er lidt lavere end linjen
  expect(Math.round(m.feltFelt)).toBe(20);
  // Polstring: 40 px vandret på brede skærme, 24/16 på mobil (venstrekanten står på 32), og altid mere lodret end vandret
  const bred = page.viewportSize().width > 600;
  expect(m.vandret).toBe(bred ? 40 : 16);
  expect(m.lodret).toBeGreaterThanOrEqual(bred ? 32 : 24);
});

// "Søg din gade" (22/12-2026): forsidens spørgsmål "Hvad besluttede politikerne om din gade?" får et svar med det samme.
test("søg din gade: forslag, tastatur og gadens sager (uden login)", async ({ page }) => {
  await page.goto(TILMELD);
  const felt = page.locator("#fk"), liste = page.getByRole("listbox", { name: "Forslag" });
  await felt.click();
  await felt.pressSequentially("Frederikssundsvej 12");
  const foerste = liste.getByRole("option").first();
  await expect(foerste).toContainText("Frederikssundsvej");
  await expect(foerste).toContainText("København");
  await expect(felt).toHaveAttribute("aria-expanded", "true");
  await felt.press("ArrowDown");
  await expect(foerste).toHaveAttribute("aria-selected", "true");
  await felt.press("Escape");
  await expect(liste).toBeHidden();
  await felt.press("ArrowDown"); await felt.press("Enter"); // pil ned åbner listen igen på det første forslag
  await expect(page).toHaveURL(/gade\.html\?k=koebenhavn&g=Frederikssundsvej$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Frederikssundsvej");
  await expect(page.locator("#gade-antal")).toHaveText(/^\d+ sager i København$/);
  await expect(page.locator("#gade-sager article h2 a").first()).toHaveAttribute("href", /^sag\//);
  // Følg folder ud til e-mail og flueben med gaden i teksten
  await page.getByRole("button", { name: "Følg Frederikssundsvej" }).click();
  await expect(page.getByText("Få besked, når Frederikssundsvej er på dagsordenen")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("søg din gade: en gade uden sager fører til Få besked (uden login)", async ({ page }) => {
  await page.goto(TILMELD);
  await page.locator("#fk").fill("Findesikkevej");
  await expect(page.locator("#find-kommune .gs-svar a")).toHaveAttribute("href", /vagt\.html\?fra=gade&emne=Findesikkevej#tilmeld$/);
  await page.goto("/gade.html?g=Vestergade");
  if (LUKKET) { await expect(page.locator("#gade-antal")).toHaveText(/^\d+ sager i København$/); return; }
  await expect(page.locator("#gade-antal")).toHaveText(/^Vestergade findes i \d+ kommuner$/);
  await page.locator("#gade-flere-l a").first().click();
  await expect(page.locator("#gade-sager article").first()).toBeVisible();
});

test("søg din gade: logget ind bliver gaden et af dine ord, og det tolvte ord ryger ikke ud", async ({ page }) => {
  let gemt = null; const profil = { ord: ["cykelsti"] };
  await page.route("**/api/mig.php*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ email: "g@example.test", profil, admin: false }) }));
  await page.route("**/api/profil.php", (r) => { gemt = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); });
  await page.goto("/gade.html?k=koebenhavn&g=Nørrebrogade");
  await page.getByRole("button", { name: "Følg Nørrebrogade" }).click();
  await expect(page.getByRole("button", { name: "Du følger Nørrebrogade" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => gemt?.ord).toEqual(["Nørrebrogade", "cykelsti"]);
  // Profilen har plads til 12 ord. Er den fuld, siger siden det og gemmer intet
  gemt = null; profil.ord = Array.from({ length: 12 }, (_, i) => `ord ${i + 1}`);
  await page.reload();
  await page.getByRole("button", { name: "Følg Nørrebrogade" }).click();
  await expect(page.locator("#gade-antal")).toHaveText("Du følger allerede 12 ord. Fjern et i Min avis først.");
  await expect(page.getByRole("button", { name: "Følg Nørrebrogade" })).toHaveAttribute("aria-pressed", "false");
  expect(gemt).toBeNull();
});

test("høringerne viser fristen først, og Svar fører til kommunens egen høring", async ({ page }) => {
  await page.goto("/hoeringer.html");
  const raekker = page.locator(".hr");
  if (await raekker.count()) {
    await expect(raekker.first().locator(".hr-dato")).toContainText(/\d{1,2}\./);
    await expect(raekker.first().locator(".hr-m")).toContainText(/dag/);
    await expect(raekker.first().getByRole("link", { name: /^Svar på høringen/ })).toHaveAttribute("href", /^https:\/\//);
  }
  await expect(page.getByText("Ingen lige nu.")).toHaveCount(0); // tomme afsnit vises ikke
});

test("en tastefejl i e-mailen får et forslag (uden login)", async ({ page }) => {
  await page.goto("/gade.html?k=koebenhavn&g=Nørrebrogade");
  await page.getByRole("button", { name: "Følg Nørrebrogade" }).click();
  const mail = page.getByRole("textbox", { name: /Få besked/ });
  await mail.fill("mette@gmail.com.com"); await mail.blur();
  await page.getByRole("button", { name: "Mente du mette@gmail.com?" }).click();
  await expect(mail).toHaveValue("mette@gmail.com");
});

// Forsiden følger læserens egen kommune (22/12-2026): også uden login, når man har valgt en kommune før
test("den kommune, man sidst valgte, er forsidens, og uden et valg er det København (uden login)", async ({ page }) => {
  test.skip(LUKKET, FRA.lukket);
  await samletForside(page);
  await page.goto(NY);
  const foer = await page.locator("#p-kommunal .stor h2").textContent();
  await expect(page.locator("[data-moede]")).toContainText("København");
  await page.locator("#kommune").fill("Vejle");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${KDIR}/vejle\\.html$`));
  if (TRIN1) await page.goto(NY); else await page.locator(".tm-logo").click(); // i trin 1 fører logoet stadig til tilmeldingen
  await expect(page.locator("[data-moede]")).toContainText("Vejle");
  await expect(page.locator("#p-kommunal .stor h2")).not.toHaveText(foer);
  await expect(page.locator("html")).not.toHaveClass(/skifter/);
  await expect(page.locator("#p-kommunal .stor")).toBeVisible();
});

test("søgefeltet på den nye forside finder en gade (uden login)", async ({ page }) => {
  await samletForside(page);
  await page.goto(NY);
  await page.locator("#kommune").pressSequentially("Frederikssundsvej");
  await page.getByRole("option").first().click();
  await expect(page).toHaveURL(/gade\.html\?k=koebenhavn&g=Frederikssundsvej$/);
});

test("de nye sider har Skriv dig op, sidefod med CVR og på telefonen samme bundbjælke som resten af siden (uden login)", async ({ page }, info) => {
  for (const sti of [...(APPAVIS ? [] : [NY]), `/${KDIR}/${LUKKET ? "koebenhavn" : "aarhus"}.html`, ...(AKTIER ? ["/sektor/"] : []), ...(SHOP ? ["/shop/"] : [])]) {
    await page.goto(sti);
    await expect(page.locator(info.project.name === "mobil" ? ".tm-log" : ".tm-op")).toBeVisible();
    await expect(page.locator("footer.fod")).toContainText("CVR 46841514");
    await expect(page.locator("header.tm")).toHaveCount(1); // samme menu som på de andre sider
    if (info.project.name === "mobil") await expect(page.locator(".gm-faner")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), sti).toBeLessThanOrEqual(0);
  }
});

test("logget ind er der ingen luft over sidehovedet, og Skriv dig op er væk", async ({ page }) => {
  await samletForside(page);
  await page.route("**/api/mig.php*", (r) => r.fulfill({ json: { email: "t@example.test", profil: { navn: "Test", emner: [], kommuner: ["København"] }, admin: false } }));
  await page.goto(NY);
  expect((await page.locator(".tm").boundingBox()).y).toBe(0);
  await expect(page.locator(".tm-op")).toBeHidden();
  await expect(page.locator(".op-baand")).toBeHidden();
});

// Emner og byer i søgefeltet (23/12-2026). Før svarede det "Ingen sager om cykelsti endnu", selv om der var mange
test("søgefeltet finder også byer og emner (uden login)", async ({ page }) => {
  await page.goto(APPAVIS ? "/gade.html" : NY);
  const felt = page.locator(APPAVIS ? "#gade-q" : "#kommune"), valg = page.getByRole("option");
  await felt.fill(LUKKET ? "Valby" : "Nakskov"); // kun de åbne kommuners byer og bydele
  await expect(valg.first()).toContainText(LUKKET ? "København" : "Lolland");
  await felt.fill("cykelsti");
  await expect(valg).toHaveText(/^Søg efter cykelsti i sagerne\s*København$/);
  await felt.press("Enter");
  await expect(page).toHaveURL(/\/soeg\.html\?q=cykelsti$/);
  await expect(page.locator("#antal")).toHaveText(/^\d+ sager/);
  if (LUKKET) return;
  // På en kommunes side er det kommunens egne sager, der søges i
  await page.goto(`/${KDIR}/aarhus.html`);
  await page.locator("#kommune").fill("vindmøller"); await page.locator("#kommune").press("Enter");
  await expect(page).toHaveURL(/\/kommune\/aarhus\/soeg\.html\?q=vindm/);
  await expect(page.locator("#antal")).toHaveText(/^\d+ sager/);
});

test("efter det sidste Læs mere er der en vej til alle sagerne (uden login)", async ({ page }) => {
  for (const [sti, maal] of [...(APPAVIS ? [] : [[NY, /^soeg\.html$/]]), LUKKET ? [`/${KDIR}/koebenhavn.html`, /^\.\.\/soeg\.html$/] : [`/${KDIR}/aarhus.html`, /kommune\/aarhus\/soeg\.html$|^aarhus\/soeg\.html$/]]) {
    await page.goto(sti);
    const mere = page.locator("[data-flere]"), alle = page.locator("[data-alle]");
    await expect(alle).toBeHidden();
    for (let i = 0; i < 12 && await mere.isVisible(); i++) await mere.click();
    await expect(alle).toBeVisible();
    await expect(alle).toHaveAttribute("href", maal);
    expect((await page.request.get(await alle.evaluate((a) => a.href))).status()).toBe(200);
  }
});

// Tilmeldingen med tastaturet (23/12-2026). Felterne er foldet sammen, til man når dem, og tabulatoren endte før i et felt, man ikke
// kunne se, og bagefter på siden bagved
test("tilmeldingen kan udfyldes med tabulatoren, og den kommune, man har valgt, står der (uden login)", async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem("svKommune", JSON.stringify({ s: "aarhus", n: "Aarhus" })); } catch {} });
  await page.goto("/vagt.html?fra=test&v=a");
  const knap = page.locator('a[href="#tilmeld"]').first(), streg = page.locator("#trinBar");
  await knap.focus(); await page.keyboard.press("Enter");
  await expect(page.locator("#fornavn")).toBeFocused();
  await expect(streg).toHaveAttribute("aria-valuetext", /^Trin 1 af \d$/);
  await page.keyboard.press("Tab"); await expect(page.locator("#efternavn")).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.locator("#email")).toBeFocused();
  await expect(page.locator(".felt.aktiv #email")).toBeVisible();
  await page.keyboard.press("Tab"); await expect(page.locator("#kommuner")).toBeFocused();
  await expect(page.locator(".felt.aktiv #kommuner")).toHaveValue("Aarhus");
  await expect(streg).toHaveAttribute("aria-valuetext", /^Trin 3 af \d$/);
  expect(await page.evaluate(() => [...document.body.children].filter((e) => !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName) && !e.inert).map((e) => e.id))).toEqual(["tilmeld"]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#tilmeld")).toBeHidden();
  await expect(knap).toBeFocused();
  expect(await page.evaluate(() => [...document.body.children].filter((e) => e.inert).length)).toBe(0);
});

// Formularerne siger, hvad der mangler (23/12-2026): før rystede feltet kun. I Erhvervs prøve skulle kommunen stå præcis som på listen
test("tilmeldingen og Erhvervs prøve siger, hvorfor man ikke kommer videre (uden login)", async ({ page }) => {
  await alleAabne(page);
  await page.goto("/vagt.html?fra=test#tilmeld");
  const op = page.locator("#form"), besked = op.locator(".form-msg");
  await op.locator(".send").click(); await expect(besked).toHaveText("Skriv dit fornavn og efternavn.");
  await op.locator("#fornavn").fill("Test"); await expect(besked).toHaveText(""); await op.locator("#efternavn").fill("Testesen"); await op.locator(".send").click();
  await op.locator("#email").fill("test@"); await op.locator(".send").click();
  await expect(besked).toContainText("gyldig e-mailadresse"); await expect(op.locator("#email")).toHaveAttribute("aria-invalid", "true");
  // Beskeden skal kunne læses på det lyse ark (vin og ikke lyserød)
  expect(await besked.evaluate((e) => getComputedStyle(e).color)).toBe("rgb(138, 36, 48)");

  let sendt = null;
  await page.route("**/api/erhverv-proeve.php", (r) => { sendt = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await aabenErhverv(page); await page.goto("/erhverv.html#proeve");
  const f = page.locator("#f-proeve"), naeste = () => f.locator(".send").click(), msg = f.locator(".form-msg");
  await naeste(); await expect(msg).toHaveText("Skriv navnet på virksomheden.");
  await f.locator("#p-firma").fill("Testfirma"); await naeste(); await expect(f.locator("#p-navn")).toBeFocused(); await naeste();
  await f.locator("#p-email").fill("test@example.test"); await naeste(); await expect(f.locator("#p-produkt")).toBeFocused(); await naeste();
  await f.locator("#p-kommune").fill("Atlantis"); await naeste(); await expect(msg).toContainText("Vi kan ikke finde Atlantis");
  await f.locator("#p-kommune").fill("lyngby, Vejle Kommune og Kolding"); await naeste(); // ét tryk lægger dem til og går videre
  await expect(f.locator("#p-ord")).toBeFocused(); await expect(f.locator("#p-valgte button")).toHaveCount(3);
  await expect(f.locator(".trin-bar")).toHaveAttribute("aria-valuetext", "Trin 6 af 7");
  await naeste(); await f.locator("#p-samtykke").check(); await expect(f.locator(".send")).toHaveText("Skriv mig op"); await f.locator(".send").click();
  await expect(page.locator('[data-form="proeve"] .done h3')).toBeVisible();
  expect(sendt.kommuner).toEqual(["lyngby-taarbaek", "vejle", "kolding"]);
});

// Asger 24/12-2026: "Bjarvik skal tilbage i avisen", også på hjemmesiden. Forsiden viser de tre nyeste selskaber, og bjarvik.html har alle.
test("Bjarvik: selskaberne på forsiden og på deres egen side fører til kommunens sag", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(APPAVIS ? ".av-bj a" : "#bjarvik .selskab")).toHaveCount(APPAVIS ? 5 : 3);
  await expect(page.locator(APPAVIS ? 'main a[href="bjarvik.html"]' : '#bjarvik a[href="bjarvik.html"]')).toHaveCount(1);
  await page.goto("/bjarvik.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bjarvik: pengene bag byen");
  expect(await page.locator(".bj li").count()).toBeGreaterThanOrEqual(5);
  await expect(page.locator(".bj-note")).toContainText("ikke råd om at købe eller sælge aktier");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator(".bj li a").first().click();
  await expect(page).toHaveURL(/\/sag\/kk-/);
});

// Asger 25/12-2026: "en side med den kommunale kommunekasse, hvor pengene bliver distribueret hen, og hvad pengene bruges på". Kassen er delt i rum efter pengene.
test("Kommunekassen: et rum åbnes, tilbage virker, og de store køb kan filtreres", async ({ page }) => {
  const passer = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto("/bjarvik.html");
  await page.locator(".bj-kasse").click();
  await expect(page).toHaveURL(/\/kommunekassen\.html#virksomheder$/);
  await expect(page.locator("#virksomheder .kk-top")).toBeVisible();
  await page.goto("/kommunekassen.html");
  const k = await page.evaluate(() => fetch("assets/kommunekassen.json").then((r) => r.json())), telefon = page.viewportSize().width < 900;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kommunekassen");
  await expect(page.locator(".kk-rum:visible")).toHaveCount(k.ud.length);
  await expect(page.locator(".kk-hoejre > section:visible")).toHaveCount(1); await passer();
  // Ind i et rum og ud igen, både med linket og med browserens tilbage-knap
  const kultur = page.locator('.kk-rum[href="#kultur"]'), rum = page.locator("#kultur");
  await kultur.click();
  await expect(rum.locator("h2")).toBeVisible(); await expect(page).toHaveURL(/#kultur$/); await expect(page).toHaveTitle(/^Kultur og fritid i Kommunekassen/);
  await expect(page.locator("#store-koeb")).toBeHidden();
  const dele = k.ud.find((c) => c.id === "kultur").dele.length;
  if (dele > 7) { await expect(rum.locator(".kk-del li:visible")).toHaveCount(6); await rum.getByRole("button", { name: `Vis alle ${dele}` }).click(); await expect(rum.locator(".kk-del li:visible")).toHaveCount(dele); }
  const liste = rum.locator("details").nth(1); await expect(liste.locator(".kk-post").first()).toBeHidden(); await liste.locator("summary").click(); await expect(liste.locator(".kk-post").first()).toBeVisible(); await passer();
  if (telefon) { await expect(kultur).toBeHidden(); await rum.locator(".kk-tilbage").click(); await expect(kultur).toBeFocused(); } else { await expect(kultur).toHaveAttribute("aria-current", "true"); await page.goBack(); }
  await expect(rum).toBeHidden(); await expect(kultur).toBeVisible(); await expect(page.locator("#store-koeb")).toBeVisible();
  // Kommer fra: virksomhederne er fremhævet og står foldet ud
  await page.getByRole("link", { name: "Kommer fra" }).click();
  await expect(page.locator(".kk-rum:visible")).toHaveCount(k.ind.length);
  await expect(page.locator('.kk-rum[href="#virksomheder"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#virksomheder .kk-tabel tbody tr")).toHaveCount(k.virksomheder.selskaber.length); await passer();
  await expect(page.locator('#virksomheder a[href="bjarvik.html"]')).toBeVisible();
  // De store køb
  await page.getByRole("link", { name: "Går til" }).click();
  const synlige = page.locator(".kk-alle li:visible"), valgt = k.koeb.filter((x) => x.rum === "kultur").length;
  await expect(synlige).toHaveCount(9); await page.getByRole("button", { name: `Vis alle ${k.koeb.length}` }).click(); await expect(synlige).toHaveCount(k.koeb.length);
  await page.getByRole("button", { name: "Kultur", exact: true }).click(); await expect(synlige).toHaveCount(Math.min(valgt, 9)); await passer();
  for (const li of await synlige.all()) await expect(li).toHaveAttribute("data-rum", "kultur");
  // En ødelagt adresse viser bare kassen
  await page.goto("/kommunekassen.html#%"); await page.reload();
  await expect(page.locator(".kk-rum:visible")).toHaveCount(k.ud.length); await expect(page.locator(".kk-hoejre > section:visible")).toHaveCount(1);
});

// Asger 25/12-2026: "hjemmesiden skal passe til disse apps". Erhvervs side viser appens projekter efter branche, og landingssiden er avisen fra appen.
test("Erhverv: branchen skifter projekterne og prikkerne på kortet", async ({ page }) => {
  await aabenErhverv(page); await page.goto("/erhverv.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projekterne, før de kommer i udbud");
  await expect(page.locator("#projekter .projekt")).toHaveCount(3); await expect(page.locator("#antal")).toContainText("til tegnestuer");
  const foer = await page.locator("#projekter .projekt b").allTextContents(), alle = await page.evaluate(() => fetch("assets/erhverv/projekter.json").then((r) => r.json()));
  await page.getByRole("button", { name: "Håndværker" }).click();
  await expect(page.locator("#antal")).toHaveText(`${alle.projekter.filter((p) => p.til.includes("håndværker")).length} projekter til håndværkere i København lige nu`);
  await expect(page.locator("#projekter .projekt")).toHaveCount(3); expect(await page.locator("#projekter .projekt b").allTextContents()).not.toEqual(foer);
  await expect(page.locator("#lag i:not(.svag)")).toHaveCount(alle.projekter.filter((p) => p.p && p.til.includes("håndværker")).length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
test("Landingssiden: dagens sager, App Store kun når linket findes, og intet kan trækkes sidelæns (uden login)", async ({ page }) => {
  await page.goto(LANDING ? "/" : "/landing/index.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Hvad beslutter de\s*i København\?$/);
  await expect(page.locator(".for-an .sk .a-top-sag")).toBeVisible(); await expect(page.locator(".for-an .a-sager li")).toHaveCount(3);
  // Avisen på computeren er toppen af avisen selv, og alt inde i telefonerne og computeren er billeder: intet at trykke på eller tabbe til
  await expect(page.locator(".pc .a-forside")).toHaveText((await (await page.request.get("/index.html")).text()).match(/class="a-forside">([^<]*)/)[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"'));
  await expect(page.locator(".tel")).toHaveCount(7); await expect(page.locator(":is(.tel,.pc) :is(a,button,input)")).toHaveCount(0); await expect(page.locator(":is(.tel,.pc):not([inert])")).toHaveCount(0);
  const link = await page.locator('a[href*="apps.apple.com"]').count(); if (!link) await expect(page.locator(".hent").first()).toContainText("Snart i App Store");
  for (const a of await page.locator("main a[href]:not([href^='http']):not([href^='#'])").evaluateAll((l) => [...new Set(l.map((x) => x.href.split(/[?#]/)[0]))])) expect((await page.request.get(a)).status(), a).toBe(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// Asger 25/12-2026: "Byg nu skole siden". Klassen læser en rigtig sag, stemmer på tavlen og ser, hvad København gjorde. Intet sendes.
test("Alle sider og Presse: hvert link virker, tallene er dem på partisiden, og intet kan trækkes sidelæns", async ({ page, request }) => {
  const passer = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto("/emne/parkering.html"); await page.locator(".a-fod").getByRole("link", { name: "Alle sider" }).click();
  await expect(page).toHaveURL(/\/oversigt\.html$/); await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alle sider"); await passer();
  await page.locator("details summary").click(); await passer();
  const links = await page.locator("main a").evaluateAll((l) => [...new Set(l.map((a) => a.href.replace(/#.*$/, "")))]);
  expect(links.length).toBeGreaterThan(100);
  for (const l of links) expect((await request.get(l)).status(), l).toBe(200);
  if (!PRESSE) { await expect(page.getByRole("link", { name: "Presse" })).toHaveCount(0); return; }
  await page.locator(".a-fod").getByRole("link", { name: "Presse" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Presse"); await passer();
  const tal = await page.locator(".pr-tal b").allTextContents(); expect(tal.length).toBeGreaterThan(0);
  for (const a of await page.locator("main a[href]:not([href^='mailto'])").evaluateAll((l) => l.map((x) => x.href))) expect((await request.get(a)).status(), a).toBe(200);
  const parti = await (await request.get("/partier.html")).text(), procent = tal.filter((t) => t.endsWith("%")).map((t) => parseInt(t, 10));
  for (const p of procent) expect(parti).toMatch(new RegExp(`>${p}<`));
  if (APPAVIS) { await page.goto("/index.html"); await page.locator(".a-fod").getByRole("link", { name: "Presse" }).click(); await expect(page).toHaveURL(/\/presse\.html$/); } // Asger 28/12-2026: også fra avisens bund
});

test("Skolesiden: klassen stemmer, og facit er byrådets egne tal", async ({ page }) => {
  const kald = []; page.on("request", (r) => r.method() !== "GET" && kald.push(r.url()));
  await page.goto("/skoler.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hold byrådsmøde i klassen");
  const sag = page.locator(".sag:visible"), naeste = page.locator("#naeste");
  await expect(sag).toHaveCount(1); await expect(page.locator(".dom:visible")).toHaveCount(0); // facit må ikke kunne ses før afstemningen
  await expect(sag.locator(".argumenter section").first().locator("li")).toHaveCount(2); await expect(sag.locator(".argumenter section").last().locator("li")).toHaveCount(2);
  await expect(page.locator("#tilbage")).toBeHidden(); await naeste.click(); await expect(naeste).toBeDisabled();
  for (let i = 0; i < 3; i++) await page.locator('[data-v="nej"]').click(); await page.locator('[data-v="ja"]').click(); await page.locator('[data-m="nej"]').click();
  await expect(page.locator("#n-nej")).toHaveText("2"); await expect(page.locator("#p-nej i")).toHaveCount(2); await naeste.click();
  await expect(page.locator(".dom:visible")).toHaveText("København sagde nej"); await expect(page.locator("#klassen")).toHaveText("I er enige med byrådet: 1 ja og 2 nej.");
  await expect(sag.locator(".raad i")).toHaveCount(54);
  expect((await page.request.get(await sag.locator(".om a").getAttribute("href"))).status()).toBe(200);
  await naeste.click(); await expect(sag.locator("h2")).toContainText("Levantkaj"); await expect(page.locator(".dom:visible")).toHaveCount(0);
  await naeste.click(); await expect(page.locator("#n-ja")).toHaveText("0"); expect(kald).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
