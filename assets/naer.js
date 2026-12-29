/* gade.html, "Nær dig": logget ind med en adresse i Indstillinger (profil.adresse) ses det nærmeste først: sager, byggesager, høringer og nyheder.
   Afløste 29/12-2026 radaren under Mine sager (Asger: "Det her ligger ikke under nær dig … kortet har det gamle look").
   Data: assets/naerhed.json (avis/naerhed.mjs) og assets/kort-sager.json. Adressen bliver i browseren; den sendes ingen steder hen herfra. */
(function () {
  "use strict";
  var boks = document.getElementById("naer"), inde = false; try { inde = !!localStorage.getItem("sv-inde"); } catch (e) {}
  if (!boks || !inde || new URLSearchParams(location.search).get("g")) return;
  var VIS = 8, IDAG = new Date().toISOString().slice(0, 10), iAar = IDAG.slice(0, 4);
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var dato = function (iso) { return new Date(iso + "T12:00:00Z").toLocaleDateString("da-DK", { timeZone: "UTC", day: "numeric", month: "long", year: iso.slice(0, 4) === iAar ? undefined : "numeric" }); };
  var hent = function (f) { return fetch(f, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
  var meter = function (m) { return m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; };
  var afstand = function (a, b) { var r = Math.PI / 180, x = Math.pow(Math.sin((b.lat - a.lat) * r / 2), 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin((b.lon - a.lon) * r / 2), 2); return 12742000 * Math.asin(Math.sqrt(x)); };

  function punkter(n, sager) {
    var l = []; n = n || {};
    (sager || []).forEach(function (s) { l.push({ slags: "Sag", lat: s.lat, lon: s.lon, titel: s.titel, url: s.url, meta: [(s.status === "kommer" ? "På dagsordenen " : s.status === "besluttet" ? "Besluttet " : "Behandlet ") + dato(s.dato), s.sted] }); });
    (n.byggesager || []).forEach(function (b) { var aaben = b.status === "I naboorientering" && b.frist >= IDAG; l.push({ slags: "Byggesag", lat: b.lat, lon: b.lon, titel: b.adresse, tekst: b.indhold, url: b.kilde, ude: 1, meta: [aaben ? "Frist " + dato(b.frist) : b.status + (b.dato ? " " + dato(b.dato) : ""), "Kommunens oversigt (PDF)"] }); });
    // En høring, der er slut, er ikke til at gøre noget ved, så kun de åbne er med
    (n.hoeringer || []).forEach(function (h) { if (h.aaben && h.lat != null) l.push({ slags: "Høring", lat: h.lat, lon: h.lon, titel: h.titel, tekst: h.resume, url: h.url, ude: 1, meta: [h.frist ? "Frist " + dato(h.frist) : "", "Bliv Hørt"] }); });
    (n.nyheder || []).forEach(function (a) { l.push({ slags: "Nyhed", lat: a.lat, lon: a.lon, titel: a.titel, url: a.url, ude: 1, meta: [dato(a.dato), a.medie] }); });
    return l;
  }
  var raekke = function (p) {
    return '<article><p class="kicker">' + esc(p.slags) + ", " + meter(p.m) + '</p><h3 class="hl"><a href="' + esc(p.url) + '"' + (p.ude ? ' target="_blank" rel="noopener nofollow"' : "") + ">" + esc(p.titel) + "</a></h3>"
      + (p.tekst ? '<p class="naer-tekst">' + esc(p.tekst) + "</p>" : "") + '<p class="gade-ogsaa">' + p.meta.filter(Boolean).map(esc).join(" · ") + "</p></article>";
  };
  function vis(a) {
    if (!a) { boks.innerHTML = '<a class="naer-tilfoej" href="min/#indstillinger">Tilføj din adresse, og se det nærmeste først</a>'; boks.hidden = false; return; }
    Promise.all([hent("assets/naerhed.json"), hent("assets/kort-sager.json")]).then(function (d) {
      var R = a.radius || 1000, l = punkter(d[0], d[1]).filter(function (p) { return isFinite(p.lat) && isFinite(p.lon); }).map(function (p) { p.m = afstand(a, p); return p; })
        .filter(function (p) { return p.m <= R; }).sort(function (x, y) { return x.m - y.m; });
      var hvor = String(a.tekst || "").split(",")[0], rest = l.length - VIS;
      boks.innerHTML = '<h2 class="rubrik" id="naer-h">Nær ' + esc(hvor) + '</h2>' + (l.length ? '<div class="celler">' + l.slice(0, VIS).map(raekke).join("") + "</div>" + (rest > 0 ? '<button type="button" class="flere-knap">Vis ' + rest + " mere</button>" : "")
        : '<p class="gade-ogsaa">Ingen sager inden for ' + meter(R) + " lige nu.</p>");
      boks.hidden = false;
      var b = boks.querySelector(".flere-knap");
      if (b) b.onclick = function () { var c = boks.querySelector(".celler"); c.insertAdjacentHTML("beforeend", l.slice(VIS).map(raekke).join("")); b.remove(); c.children[VIS].querySelector("a").focus({ preventScroll: true }); };
    });
  }
  // Profilen ligger på kontoen; den er også den, appen bruger
  fetch("api/mig.php", { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (m) { vis((m.profil || {}).adresse || null); }).catch(function () {});
})();
