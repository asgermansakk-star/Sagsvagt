// Kontoen på alle sider (Asger 2/12-2026):
//   1. Avisen kræver login. På de lukkede sider (LUKKET) sendes man til login på Min avis og derefter tilbage.
//   2. Er man logget ind ved tilmeldingen uden at have bekræftet sin e-mail, står der en linje øverst på alle sider med
//      fristen og en knap, der sender bekræftelsesmailen igen (api/send-bekraeftelse.php), indtil mailen er bekræftet.
// Serveren spørges kun, når browseren har været logget ind ("sv-inde" i localStorage, sat af tilmeldingen og Min avis),
// så almindelige besøg ikke koster et kald. Selve sessionen tjekkes af api/mig.php.
(() => {
  // De sider, der kræver login: avisens forside i København og i de andre kommuner (Asger 2/12-2026). Sager, emner og
  // høringer er åbne, så links fra mandagsmailen, delinger og Google virker.
  const LUKKET = [/^\/index\.html$/, /^\/kommune\/(?!index\.html$)[a-z0-9-]+\.html$/];
  const lukket = LUKKET.some((r) => r.test(location.pathname));
  const MIN = "/min/";
  const hent = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const glem = () => { try { localStorage.removeItem("sv-inde"); sessionStorage.removeItem("sv-konto"); } catch {} };
  const tilLogin = () => location.replace(`${MIN}?til=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
  // Min avis spørger selv serveren og sætter flaget; linjen om bekræftelsen vises også der
  if (!hent("sv-inde")) { if (lukket) tilLogin(); return; }

  // En bekræftet konto huskes i ti minutter i fanen, så ikke hver side spørger serveren. De lukkede sider spørger altid,
  // så en udløbet session sendes til login.
  let gemt = null;
  try { gemt = JSON.parse(sessionStorage.getItem("sv-konto") || "null"); } catch {}
  // Læserens første kommune fra tilmeldingen ("Aalborg, Aarhus" → "Aalborg"); forsidens store ord bruger den (vagt.html)
  const meld = (kommune) => { if (kommune) document.dispatchEvent(new CustomEvent("sv-kommune", { detail: kommune })); };
  if (!lukket && gemt && gemt.bekraeftet && Date.now() - gemt.t < 10 * 60 * 1000) { meld(gemt.kommune); return; }

  fetch("/api/mig.php", { credentials: "same-origin", cache: "no-store" })
    .then((r) => {
      if (r.status === 401) { glem(); if (lukket) tilLogin(); return null; }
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
