/* Sagssiden som i Nordnet (avis/sagsside.mjs). Én fil til alle sagssider og til sagsvinduet i Min avis (min/index.html),
   derfor lytter alt på document, så det også virker på en sag, der er hentet ind bagefter.
   - AI-ikonet viser og skjuler forklaringen; musen over ikonet og tastaturfokus viser den som en boble (CSS)
   - et nøgletal folder mere ud under sin række; kun ét ad gangen, Esc lukker
   - "Hele sagen" og links til et afsnit i den sammenfoldede tekst (#beslutning) folder den ud
   - fanerne følger med, når man ruller, og referatets dato står som "I dag", "I går" eller "3 dage siden" */
(function () {
  var reducer = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function felt(b) { return document.getElementById(b.getAttribute("aria-controls")); }
  function saet(b, v) { var f = felt(b); if (!f) return; b.setAttribute("aria-expanded", v ? "true" : "false"); f.hidden = !v; }
  function aabn(id) {
    var e = id && document.getElementById(id), d = e && (e.tagName === "DETAILS" ? e : e.closest("details"));
    if (d && !d.open) d.open = true;
    return e;
  }
  document.addEventListener("click", function (e) {
    var aab = document.querySelector(".ai-maerke[aria-expanded='true']");
    if (aab && !e.target.closest(".ai-maerke, .ai-forkl")) saet(aab, false); // et tryk ved siden af lukker boblen
    var t = e.target.closest && e.target.closest(".ai-maerke, .ss-gitter button[aria-controls], a[href^='#']");
    if (!t) return;
    if (t.classList.contains("ai-maerke")) { var f = felt(t), vis = !!(f && f.hidden); saet(t, vis); if (!vis) skjul(t); return; }
    if (t.tagName === "BUTTON") {
      var vis = felt(t) && felt(t).hidden;
      t.closest(".ss-gitter").querySelectorAll("button[aria-expanded='true']").forEach(function (x) { if (x !== t) saet(x, false); });
      saet(t, vis);
      if (vis) felt(t).scrollIntoView({ block: "nearest", behavior: reducer ? "auto" : "smooth" });
      return;
    }
    aabn(decodeURIComponent(t.getAttribute("href").slice(1)));
  });
  // Boblen vises også ved mus og fokus (avis/stil/sagsside.css). Lukkes den med et klik eller Esc, holdes den skjult,
  // til musen har forladt referatet, eller ikonet mister fokus.
  function skjul(b) {
    var k = b.closest(".ss-ai"); if (!k) return;
    k.classList.add("tip-skjult");
    function vis() { k.classList.remove("tip-skjult"); k.removeEventListener("mouseleave", vis); b.removeEventListener("blur", vis); }
    k.addEventListener("mouseleave", vis); b.addEventListener("blur", vis);
  }
  document.addEventListener("keydown", function (e) {
    // Tab fra ikonet går ind i boblen til linket. Boblen åbnes fast først, for ellers er den skjult, før fokus når frem.
    var a0 = document.activeElement;
    if (e.key === "Tab" && !e.shiftKey && a0 && a0.classList && a0.classList.contains("ai-maerke")) {
      var fl = felt(a0), lk = fl && fl.querySelector("a");
      if (lk) { e.preventDefault(); saet(a0, true); lk.focus(); }
      return;
    }
    if (e.key !== "Escape") return;
    var b = document.querySelector(".ss-gitter button[aria-expanded='true'], .ai-maerke[aria-expanded='true']");
    if (b) { saet(b, false); b.focus(); if (b.classList.contains("ai-maerke")) skjul(b); return; }
    var a = document.activeElement, m = a && a.closest && a.closest(".ss-ai");
    m = m ? m.querySelector(".ai-maerke") : document.querySelector(".ss-ai:hover .ai-maerke");
    if (m) skjul(m);
  });
  // Forlader fokus boblen (fx med Tab videre), lukker den
  document.addEventListener("focusout", function (e) {
    var k = e.target.closest && e.target.closest(".ai-maerke, .ai-forkl"), n = e.relatedTarget;
    if (!k || !n || n.closest(".ai-maerke, .ai-forkl")) return;
    var b = document.querySelector(".ai-maerke[aria-expanded='true']"); if (b) saet(b, false);
  });
  function anker() { var e = location.hash && aabn(decodeURIComponent(location.hash.slice(1))); if (e && e.tagName !== "SECTION") e.scrollIntoView(); }
  addEventListener("hashchange", anker); anker();
  document.querySelectorAll("time[data-siden]").forEach(function (t) {
    var d = Math.floor((Date.now() - new Date(t.dateTime + "T12:00:00")) / 864e5);
    if (d >= 0 && d < 30) t.textContent = d === 0 ? "I dag" : d === 1 ? "I går" : d + " dage siden";
  });
  var faner = [].slice.call(document.querySelectorAll(".ss-faner a"));
  if (faner.length && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (l) {
      l.forEach(function (x) { if (x.isIntersecting) faner.forEach(function (a) { a.toggleAttribute("aria-current", a.hash === "#" + x.target.id); }); });
    }, { rootMargin: "-40% 0px -55% 0px" });
    document.querySelectorAll(".ss-sek[id]").forEach(function (x) { io.observe(x); });
  }
})();
