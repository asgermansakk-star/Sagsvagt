// Kontoen på alle sider (Asger 2/12-2026):
//   1. Avisen kræver login. På de lukkede sider står et login-lag med Log ind og Skriv dig op i HTML'en (avis/byg.mjs,
//      loginLag), og det lille script i <head> viser det, når browseren ikke har været logget ind. Siden bliver liggende
//      under laget, så Google kan finde den (3/12-2026). Her gøres resten af siden utilgængelig, mens laget står der, og
//      laget vises også, hvis sessionen er udløbet. Efter login på Min avis kommer man tilbage.
//   2. Er man logget ind ved tilmeldingen uden at have bekræftet sin e-mail, står der en linje øverst på alle sider med
//      fristen og en knap, der sender bekræftelsesmailen igen (api/send-bekraeftelse.php), indtil mailen er bekræftet.
// Serveren spørges kun, når browseren har været logget ind ("sv-inde" i localStorage, sat af tilmeldingen og Min avis),
// så almindelige besøg ikke koster et kald. Selve sessionen tjekkes af api/mig.php.
(() => {
  // De lukkede sider er dem, byggeriet har givet et login-lag: avisens forside i København og i de kommuner, der har
  // sager (Asger 2/12-2026). Sager, emner og høringer er åbne, så links fra mandagsmailen, delinger og Google virker.
  const lag = document.getElementById("login-lag");
  const lukket = !!lag;
  const hent = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const glem = () => { try { localStorage.removeItem("sv-inde"); sessionStorage.removeItem("sv-konto"); } catch {} };
  const H = document.documentElement;
  // Koden fra det opslag eller den mail, læseren kom fra (?fra=stregen1), følger med til tilmeldingen, også når den sker flere sider
  // senere. Den står i adressen som ?via= og sættes først på linket, når man trykker. Intet gemmes i browseren (cookiebekendtgørelsen),
  // og på serveren står den kun ved tilmeldingen, som privatliv.html siger ("Hvor du fandt siden").
  const Q = new URLSearchParams(location.search), via = (Q.get("via") || Q.get("fra") || "").replace(/[^a-z0-9._-]/gi, "").slice(0, 40);
  const medVia = (kilde) => (via ? `${kilde.slice(0, 95 - via.length)}|fra=${via}` : kilde);
  if (via) for (const h of ["click", "auxclick"]) document.addEventListener(h, (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || a.origin !== location.origin || a.hasAttribute("download") || /^\/(?:api|assets)\//.test(a.pathname)) return;
    if (a.pathname === location.pathname && a.search === location.search && a.hash) return; // et anker på samme side
    const u = new URL(a.href); if (!u.searchParams.has("via") && u.searchParams.get("fra") !== via) { u.searchParams.set("via", via); a.href = u; }
  }, true);
  // Smagsprøven (Asger 7/12-2026): krydset eller Escape lukker væggen. Kortet flyttes ned under avisens første del, der toner
  // ud, og det, der er skåret væk, kan ikke nås med tastaturet. Huskes i fanen, så næste side starter sådan.
  const visSmag = () => {
    H.classList.remove("laast"); H.classList.add("smag");
    try { sessionStorage.setItem("sv-smag", "1"); } catch {}
    for (const el of document.body.children) el.inert = false;
    const main = document.querySelector("main");
    if (!main) return;
    main.after(lag); lag.classList.add("flyttet");
    lag.removeAttribute("role"); lag.removeAttribute("aria-modal");
    const graense = main.getBoundingClientRect().top + main.clientHeight - 60;
    for (const el of main.querySelectorAll("a, button, input, [tabindex]")) if (el.getBoundingClientRect().top > graense) el.tabIndex = -1;
  };
  const visLoginLag = () => {
    if (H.classList.contains("smag")) { visSmag(); return; }
    H.classList.add("laast");
    // Log ind fører tilbage til præcis denne adresse, også med ?… og #…
    lag.querySelector("a").href = "/min/?til=" + encodeURIComponent(location.pathname + location.search + location.hash);
    // Resten af siden kan hverken nås med tastaturet eller skærmlæseren, mens laget står der
    for (const el of document.body.children) if (el !== lag && el.tagName !== "SCRIPT" && el.tagName !== "STYLE") el.inert = true;
    lag.querySelector("a").focus({ preventScroll: true });
  };
  if (lag) {
    lag.querySelector(".ll-luk")?.addEventListener("click", () => { visSmag(); scrollTo(0, 0); document.querySelector("main h1")?.setAttribute("tabindex", "-1"); document.querySelector("main h1")?.focus({ preventScroll: true }); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && H.classList.contains("laast")) lag.querySelector(".ll-luk")?.click(); });
    // Mandagsmailen med kun e-mail (api/tilmeld.php, kun: "mail"): kommunen er den, siden hører til, og fluebenet skal være sat
    const form = lag.querySelector(".ll-mail");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const svar = form.querySelector(".ll-svar"), knap = form.querySelector("button"), mail = form.email;
      const sig = (tekst, fejl) => { svar.textContent = tekst; svar.classList.toggle("fejl", !!fejl); };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.value.trim()) || !mail.checkValidity()) { sig("Skriv en gyldig e-mailadresse.", true); mail.focus(); return; }
      if (!form.samtykke.checked) { sig("Sæt flueben, så vi må sende dig mandagsmailen.", true); form.samtykke.focus(); return; }
      knap.disabled = true; sig("Sender …");
      fetch("/api/tilmeld.php", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" },
        body: JSON.stringify({ email: mail.value.trim(), kommuner: form.dataset.kommune || "", kilde: medVia("login-væg " + location.pathname), kun: "mail", samtykke: true, _honey: form._honey.value }) })
        .then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          knap.disabled = false;
          if (!ok) { sig(j.fejl || "Det gik ikke. Prøv igen om lidt.", true); return; }
          form.replaceChildren(Object.assign(document.createElement("p"), { className: "ll-svar", textContent: "Tjek din mail, og tryk på linket. Så får du mandagsmailen fra næste mandag." }));
          form.firstChild.setAttribute("role", "status");
        })
        .catch(() => { knap.disabled = false; sig("Det gik ikke. Prøv igen om lidt.", true); });
    });
  }
  // "Følg" øverst på sagen (avis/byg.mjs, foelgKnap): pillen folder ud til e-mail og flueben. Stedet sendes som emne og bliver
  // søgeord i profilen (api/tilmeld.php), kommunen er sagens. Samme regler og svar som formularen på login-væggen.
  const foelg = document.querySelector(".foelg");
  if (foelg) {
    const knap = foelg.querySelector(".foelg-knap"), form = foelg.querySelector(".foelg-form");
    knap.addEventListener("click", () => {
      knap.setAttribute("aria-expanded", "true"); foelg.classList.add("aaben"); form.hidden = false; form.email.focus();
      window.svTragt?.tael?.("tilmeld-start");
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const svar = form.querySelector(".foelg-svar"), send = form.querySelector("button"), mail = form.email;
      const sig = (tekst, fejl) => { svar.textContent = tekst; svar.classList.toggle("fejl", !!fejl); };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.value.trim()) || !mail.checkValidity()) { sig("Skriv en gyldig e-mailadresse.", true); mail.focus(); return; }
      if (!form.samtykke.checked) { sig("Sæt flueben, så vi må sende dig mails.", true); form.samtykke.focus(); return; }
      send.disabled = true; sig("Sender …");
      fetch("/api/tilmeld.php", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" },
        body: JSON.stringify({ email: mail.value.trim(), kommuner: form.dataset.kommune || "", emner: form.dataset.sted || "", kilde: medVia("sag " + location.pathname), kun: "mail", samtykke: true, _honey: form._honey.value }) })
        .then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          send.disabled = false;
          if (!ok) { sig(j.fejl || "Det gik ikke. Prøv igen om lidt.", true); return; }
          window.svTragt?.tael?.("tilmeld-ok");
          form.replaceChildren(Object.assign(document.createElement("p"), { className: "foelg-svar", textContent: "Tjek din mail, og tryk på linket. Så får du besked fra næste mandag." }));
          form.firstChild.setAttribute("role", "status");
        })
        .catch(() => { send.disabled = false; sig("Det gik ikke. Prøv igen om lidt.", true); });
    });
  }
  // Min avis spørger selv serveren og sætter flaget; linjen om bekræftelsen vises også der
  if (!hent("sv-inde")) { if (lukket) visLoginLag(); return; }

  // En bekræftet konto huskes i ti minutter i fanen, så ikke hver side spørger serveren. De lukkede sider spørger altid,
  // så en udløbet session får login-laget.
  let gemt = null;
  try { gemt = JSON.parse(sessionStorage.getItem("sv-konto") || "null"); } catch {}
  // Læserens første kommune fra tilmeldingen ("Aalborg, Aarhus" → "Aalborg"); forsidens store ord bruger den (vagt.html)
  const meld = (kommune) => { if (kommune) document.dispatchEvent(new CustomEvent("sv-kommune", { detail: kommune })); };
  if (!lukket && gemt && gemt.bekraeftet && Date.now() - gemt.t < 10 * 60 * 1000) { meld(gemt.kommune); return; }

  fetch("/api/mig.php", { credentials: "same-origin", cache: "no-store" })
    .then((r) => {
      if (r.status === 401) { glem(); if (lukket) visLoginLag(); return null; }
      return r.ok ? r.json() : null;
    })
    .then((mig) => {
      if (!mig) return;
      const kommune = String(mig.tilmelding?.kommuner || "").split(",")[0].trim().slice(0, 40);
      try { sessionStorage.setItem("sv-konto", JSON.stringify({ t: Date.now(), bekraeftet: mig.bekraeftet !== false, kommune })); } catch {}
      meld(kommune);
      if (mig.bekraeftet === false) linje(mig);
    })
    .catch(() => {});

  // "9. december" fra en ISO-dato
  const dato = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("da-DK", { day: "numeric", month: "long" }); };

  function linje(mig) {
    if (document.getElementById("bekraeft-linje")) return;
    const css = document.createElement("style");
    css.textContent = `
.bekraeft-linje{background:#8A2430;color:#EEE8DE;font:500 .9375rem/1.45 var(--sans,"Montserrat",system-ui,sans-serif);position:relative;z-index:60}
.bekraeft-linje .bl-wrap{max-width:1180px;margin:0 auto;padding:10px 20px;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.bekraeft-linje p{margin:0;flex:1 1 320px}
.bekraeft-linje b{font-weight:700}
.bekraeft-linje button{font:700 .875rem/1 inherit;font-family:inherit;color:#8A2430;background:#EEE8DE;border:0;border-radius:8px;padding:11px 16px;min-height:44px;cursor:pointer;white-space:nowrap}
.bekraeft-linje button:hover{background:#E6DFD3}
.bekraeft-linje button:focus-visible{outline:2px solid #EEE8DE;outline-offset:3px}
.bekraeft-linje button[disabled]{opacity:.7;cursor:default}
@media print{.bekraeft-linje{display:none}}`;
    document.head.appendChild(css);
    const el = document.createElement("div");
    el.className = "bekraeft-linje"; el.id = "bekraeft-linje"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "Bekræft din e-mail");
    const frist = mig.bekraeft_senest ? ` senest <b>${dato(mig.bekraeft_senest)}</b>, ellers sletter vi din konto` : "";
    el.innerHTML = `<div class="bl-wrap"><p><b>Bekræft din e-mail.</b> Tryk på linket i mailen, vi har sendt til <b class="bl-mail"></b>${frist}.</p><button type="button">Send mailen igen</button></div>`;
    el.querySelector(".bl-mail").textContent = mig.email || "dig";
    const p = el.querySelector("p"), knap = el.querySelector("button");
    knap.addEventListener("click", () => {
      knap.disabled = true; knap.textContent = "Sender …";
      fetch("/api/send-bekraeftelse.php", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: "{}" })
        .then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          if (j.bekraeftet) { el.remove(); return; }
          p.textContent = ok ? `Sendt igen til ${mig.email}. Kan du ikke finde den om et par minutter, så kig i uønsket mail.` : (j.fejl || "Mailen kunne ikke sendes. Prøv igen om lidt.");
          p.setAttribute("role", "status");
          knap.textContent = "Send mailen igen"; knap.disabled = !ok ? false : true;
          if (ok) setTimeout(() => { knap.disabled = false; }, 60000);
        })
        .catch(() => { p.textContent = "Mailen kunne ikke sendes. Prøv igen om lidt."; knap.textContent = "Send mailen igen"; knap.disabled = false; });
    });
    const saet = () => document.body.insertBefore(el, document.body.firstChild);
    if (document.body) saet(); else document.addEventListener("DOMContentLoaded", saet);
  }
})();
