/* Følg en politiker eller et udvalg (avis/politikere.mjs). Valget gemmes i Min avis-profilen (api/profil.php, feltet
   "foelger"), så Min avis kan vise det nyeste fra dem. Er man ikke logget ind, fører knappen til Min avis, hvor man logger
   ind eller skriver sig op, og valget huskes til bagefter. */
(function () {
  var knapper = document.querySelectorAll("[data-foelg]");
  if (!knapper.length) return;
  var rod = (document.querySelector('link[href$="assets/politiker.css"]') || {}).getAttribute ? document.querySelector('link[href$="assets/politiker.css"]').getAttribute("href").replace(/assets\/politiker\.css$/, "") : "/";
  var inde = false; try { inde = !!localStorage.getItem("sv-inde"); } catch (e) {}
  var profil = null;
  function vis() {
    var f = (profil && profil.foelger) || [];
    knapper.forEach(function (b) {
      var p = f.indexOf(b.dataset.foelg) >= 0;
      b.setAttribute("aria-pressed", p ? "true" : "false");
      var t = b.querySelector(".t"); if (t) t.textContent = p ? "Du følger" : "Følg";
    });
  }
  function api(fil, data) {
    return fetch(rod + "api/" + fil, data ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data) } : { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  if (inde) api("mig.php").then(function (m) { profil = m.profil || {}; vis(); }).catch(function () { inde = false; });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-foelg]"); if (!b) return;
    var id = b.dataset.foelg;
    if (!inde || !profil) { try { localStorage.setItem("sv-foelg-senere", id); } catch (x) {} location.href = rod + "min/"; return; }
    var f = (profil.foelger || []).slice(), i = f.indexOf(id);
    if (i >= 0) f.splice(i, 1); else f.unshift(id);
    profil.foelger = f.slice(0, 60); vis();
    api("profil.php", profil).catch(function () { b.setAttribute("aria-pressed", i >= 0 ? "true" : "false"); });
  });
})();
