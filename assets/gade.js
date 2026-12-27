/* gade.html: sagerne om én gade (avis/gader.mjs). ?k= er kommunen og ?g= gaden. Sagerne kommer fra assets/gader/<kommune>.json. */
(function () {
  "use strict";
  var u = new URLSearchParams(location.search), k = (u.get("k") || "").replace(/[^a-z0-9-]/g, ""), g = (u.get("g") || "").trim().slice(0, 80);
  var $ = function (id) { return document.getElementById(id); }, ren = window.svGade.ren, VIS = 20;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var json = function (f) { return fetch(f).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
  var iAar = new Date().getFullYear();
  var dato = function (iso) { var d = new Date(iso + "T12:00:00Z"); return d.toLocaleDateString("da-DK", { timeZone: "UTC", day: "numeric", month: "long", year: d.getUTCFullYear() === iAar ? undefined : "numeric" }); };
  var status = function (s) { return s[3] === "besluttet" ? '<span class="status besluttet">Besluttet ' + dato(s[2]) + "</span>" : s[3] === "kommer" ? '<span class="status kommer">På dagsordenen ' + dato(s[2]) + "</span>" : '<span class="status">Behandlet ' + dato(s[2]) + "</span>"; };
  var link = function (slug, navn) { return "gade.html?k=" + encodeURIComponent(slug) + "&g=" + encodeURIComponent(navn); };

  function flest(d, slug, uden) {
    var l = Object.keys(d.g).map(function (n) { return d.g[n]; }).filter(function (x) { return ren(x[0]) !== uden; }).sort(function (a, b) { return b[1].length - a[1].length; }).slice(0, 12);
    if (!l.length) return;
    $("gade-flere-h").textContent = (uden ? "Andre gader i " : "Gader med flest sager i ") + d.navn;
    $("gade-flere-l").innerHTML = l.map(function (x) { return '<li><a href="' + esc(link(slug, x[0])) + '">' + esc(x[0]) + ' <span class="antal">' + x[1].length + "</span></a></li>"; }).join("");
    $("gade-flere").hidden = false;
  }
  // Følg: logget ud samme formular som på sagen (assets/konto.js sender den). Logget ind bliver gaden et af ens egne ord.
  function foelg(navn, kommune) {
    var boks = $("gade-foelg"), form = boks.querySelector(".foelg-form"), ude = boks.querySelector(".foelg .foelg-knap");
    form.dataset.kommune = kommune; form.dataset.sted = navn;
    ude.lastChild.textContent = "Følg"; ude.setAttribute("aria-label", "Følg " + navn); boks.querySelector(".foelg-h").textContent = "Få besked, når " + navn + " er på dagsordenen";
    boks.hidden = false;
    var inde = false; try { inde = !!localStorage.getItem("sv-inde"); } catch (e) {}
    if (!inde) return;
    var b = $("gade-foelg-inde"), profil = null;
    var har = function () { return ((profil && profil.ord) || []).findIndex(function (o) { return ren(o) === ren(navn); }); };
    var vis = function () { var p = har() >= 0; b.setAttribute("aria-pressed", p ? "true" : "false"); b.querySelector("span").textContent = p ? "Du følger" : "Følg"; b.setAttribute("aria-label", (p ? "Du følger " : "Følg ") + navn); b.hidden = false; };
    fetch("api/mig.php", { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (m) { profil = m.profil || {}; vis(); }).catch(function () {});
    b.addEventListener("click", function () {
      var foer = (profil.ord || []).slice(), i = har(), ny = foer.slice(); if (i >= 0) ny.splice(i, 1); else ny.unshift(navn);
      // Profilen har plads til 12 egne ord (api/profil.php): sig det i stedet for at skubbe det sidste ud
      if (ny.length > 12) { $("gade-antal").textContent = "Du følger allerede 12 ord. Fjern et i Min avis først."; return; }
      profil.ord = ny; vis();
      fetch("api/profil.php", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(profil) })
        .then(function (r) { if (!r.ok) throw 0; }).catch(function () { profil.ord = foer; vis(); $("gade-antal").textContent = "Det blev ikke gemt. Prøv igen om lidt."; });
    });
  }
  // Én sag: den nyeste behandling, og de andre møder, sagen har været på, som links under
  var artikel = function (l) {
    var s = l[0];
    return '<article><p class="kicker">' + status(s) + ", " + esc(s[4]) + '</p><h2 class="hl"><a href="' + esc(s[1]) + '">' + esc(s[0]) + "</a></h2>"
      + (l.length > 1 ? '<p class="gade-ogsaa">Også ' + l.slice(1, 4).map(function (x) { return '<a href="' + esc(x[1]) + '">' + esc(x[4]) + " " + dato(x[2]) + "</a>"; }).join(", ") + "</p>" : "") + "</article>";
  };
  function vis(d) {
    var n = ren(g), t = Object.keys(d.g).map(function (x) { return d.g[x]; }).find(function (x) { return ren(x[0]) === n; });
    var navn = t ? t[0] : g; document.title = navn + ", " + d.navn + " – Sagsvagt"; $("gade-h").textContent = navn;
    var sager = t ? t[1].map(function (i) { return [].concat(i).map(function (n) { return d.s[n]; }); }) : [];
    $("gade-antal").textContent = sager.length ? sager.length + (sager.length === 1 ? " sag i " : " sager i ") + d.navn : "Ingen sager om " + navn + " i " + d.navn + " endnu.";
    foelg(navn, d.navn);
    var boks = $("gade-sager"), rest = sager.length - VIS;
    boks.innerHTML = "";
    if (sager.length) boks.innerHTML = '<div class="celler">' + sager.slice(0, VIS).map(artikel).join("") + "</div>" + (rest > 0 ? '<button type="button" class="flere-knap">Vis de sidste ' + rest + "</button>" : "");
    var b = boks.querySelector(".flere-knap");
    if (b) b.onclick = function () { var c = boks.firstChild; c.insertAdjacentHTML("beforeend", sager.slice(VIS).map(artikel).join("")); b.remove(); c.children[VIS].querySelector("a").focus({ preventScroll: true }); };
    flest(d, k, n);
  }
  // Plads til sagerne, mens de hentes, så siden ikke hopper: gadens navn med det samme, og fire sager i skeletform
  if (g && k) {
    $("gade-h").textContent = g; $("gade-antal").textContent = "Henter sagerne …";
    $("gade-sager").innerHTML = '<div class="celler" aria-hidden="true">' + Array(4).fill('<article><span class="skelet skelet-linje" style="width:40%"></span><span class="skelet" style="height:24px;margin:8px 0"></span></article>').join("") + "</div>";
    json("assets/gader/" + k + ".json").then(vis).catch(function () { $("gade-h").textContent = g; $("gade-antal").textContent = "Sagerne kunne ikke hentes lige nu. Prøv igen om lidt."; $("gade-sager").innerHTML = ""; }); return; }
  // Uden kommune: findes gaden kun ét sted, går vi dertil; ellers vælger man kommunen
  if (g) {
    $("gade-h").textContent = g;
    json("assets/gader.json").then(function (d) {
      var l = d.g.filter(function (x) { return ren(x[0]) === ren(g); }).sort(function (a, b) { return b[2] - a[2]; });
      if (l.length === 1) { location.replace(link(d.k[l[0][1]][0], l[0][0])); return; }
      $("gade-antal").textContent = l.length ? g + " findes i " + (l.length === 1 ? "én kommune" : l.length + " kommuner") : "Ingen sager om " + g + " endnu.";
      if (l.length) { $("gade-flere-h").textContent = "Vælg din kommune"; $("gade-flere-l").innerHTML = l.map(function (x) { return '<li><a href="' + esc(link(d.k[x[1]][0], x[0])) + '">' + esc(d.k[x[1]][1]) + ' <span class="antal">' + x[2] + "</span></a></li>"; }).join(""); $("gade-flere").hidden = false; }
      else foelg(g, "");
    }).catch(function () { $("gade-antal").textContent = "Sagerne kunne ikke hentes lige nu. Prøv igen om lidt."; });
    return;
  }
  var egen = "koebenhavn"; try { egen = (JSON.parse(localStorage.getItem("svKommune") || "null") || {}).s || egen; } catch (e) {}
  json("assets/gader/" + (k || egen) + ".json").catch(function () { egen = k = "koebenhavn"; return json("assets/gader/koebenhavn.json"); }).then(function (d) { flest(d, k || egen, ""); }).catch(function () {});
})();
