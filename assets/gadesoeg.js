/* "Søg din gade" (Asger 22/12-2026): feltet på forsiden, på gadesiden og i det nye design. Forslagene kommer fra
   assets/gader.json (avis/gader.mjs), som hentes, første gang man går i feltet. Det, man skriver, bliver i browseren.
   Skriver man et emne ("cykelsti", "vindmøller") i stedet for et sted, er det sidste forslag at søge efter det i kommunens
   sager (23/12-2026; før stod der "Ingen sager om cykelsti endnu", og det passede ikke).
   Opmærkning: <form data-gadesoeg data-rod=""> med ét felt og en knap. data-kommune-side er kommunesidens adresse med
   {slug}; data-kbh er Københavns. Bruger tastaturet som en combobox: pil op og ned, Enter og Escape. */
(function () {
  "use strict";
  var K = "svKommune";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  // Samme navn skrevet på flere måder: Gl. = Gammel, Skt. = Sankt, Allé = Alle, aa = å
  function ren(t) {
    return String(t || "").toLowerCase().normalize("NFC").replace(/\bgl\.?\s+/g, "gammel ").replace(/\bs[ck]t\.?\s+/g, "sankt ").replace(/\bkgs\.?\s+/g, "kongens ")
      .replace(/é/g, "e").replace(/aa/g, "å").replace(/[.,;:]/g, " ").replace(/\s+/g, " ").trim();
  }
  // Husnummer, etage og postnummer er ikke en del af gaden: "Vestergade 12, 2. tv, 8000 Aarhus C"
  function ordI(q) {
    var alle = ren(q).split(" ").filter(Boolean), uden = alle.filter(function (o) { return !/^\d/.test(o) && !/^(?:st|th|tv|mf|sal|kommune|[a-zæøå])$/.test(o); });
    return uden.length ? uden : alle;
  }
  function soeg(d, q, egen, maks) {
    var ord = ordI(q); if (!ord.length || ord[0].length < 2) return [];
    var ud = [], hel = ord.join(" ");
    d.k.forEach(function (k, i) {
      var n = d.kr[i]; if (ord.length <= 2 && (n.indexOf(hel) === 0 || n.split(/[ -]/).some(function (x) { return x.indexOf(hel) === 0; }))) ud.push({ type: "kommune", navn: k[1], slug: k[0], ny: k[2] === 0, p: n === hel ? 900 : 260 - n.length });
    });
    for (var i = 0; i < d.g.length; i++) {
      var g = d.g[i], n = d.gr[i], alt = " " + n + " " + d.kr[g[1]].replace(/-/g, " "), ok = true;
      for (var j = 0; j < ord.length; j++) if (alt.indexOf(" " + ord[j]) < 0) { ok = false; break; }
      if (!ok) continue;
      ud.push({ type: "gade", navn: g[0], slug: d.k[g[1]][0], kommune: d.k[g[1]][1], n: g[2],
        p: (hel.indexOf(n) === 0 ? 500 : 0) + (n.indexOf(ord[0]) === 0 ? 200 : 0) + (d.k[g[1]][0] === egen ? 150 : 0) + Math.min(g[2], 60) });
    }
    return ud.sort(function (a, b) { return b.p - a.p || a.navn.localeCompare(b.navn, "da"); }).slice(0, maks || 7);
  }
  // Den del af navnet, man har skrevet, står i fed; resten i normal vægt (som i en telefonbog, ikke omvendt)
  function markeret(navn, q) {
    var o = ordI(q)[0] || "", i = ren(navn).indexOf(o);
    return i >= 0 && ren(navn).length === navn.length && o ? esc(navn.slice(0, i)) + "<b>" + esc(navn.slice(i, i + o.length)) + "</b>" + esc(navn.slice(i + o.length)) : esc(navn);
  }
  // Et ord, der ligner en gade ("Findesikkevej"), er ikke et emne
  var GADE = /(?:vej|vejen|gade|gaden|all[eé]|alleen|alléen|str[æa]de|str[æa]det|plads|pladsen|torv|torvet|boulevard|v[æa]nge|v[æa]nget|kaj|kajen|parken|bakken)$/;
  var EMNEORD = /^(?:skoler?|sfo|dagtilbud|børnehaver?|vuggestuer?|daginstitution(?:er)?|børn|unge|ældre|plejehjem|budget|skat|affald|klima|energi|trafik|cykler|cykelsti(?:er)?|parkering|veje|busser|bus|letbane|metro|støj|bolig(?:er)?|byggeri|lokalplan(?:er)?|kultur|idræt|svømmehal(?:ler)?|sundhed|natur|solceller|vindmøller|biogas|datacent(?:er|re))$/;
  function erEmne(q) { var o = ordI(q); return o.join("").length >= 3 && !/\d/.test(q) && !GADE.test(o[o.length - 1]); }
  window.svGade = { ren: ren, ordI: ordI, soeg: soeg, forbered: forbered, erEmne: erEmne };
  function forbered(d) { d.kr = d.k.map(function (k) { return ren(k[1]); }); d.gr = d.g.map(function (g) { return ren(g[0]); }); return d; }

  var data = null, venter = null;
  function hent(rod) {
    return venter || (venter = fetch(rod + "assets/gader.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { return (data = forbered(d)); }).catch(function (e) { venter = null; throw e; }));
  }
  var egenKommune = function () { try { return (JSON.parse(localStorage.getItem(K) || "null") || {}).s || ""; } catch (e) { return ""; } };
  var husk = function (slug, navn) { try { localStorage.setItem(K, JSON.stringify({ s: slug, n: navn })); } catch (e) {} };

  document.querySelectorAll("form[data-gadesoeg]").forEach(function (form, nr) {
    var felt = form.querySelector("input"), rod = form.dataset.rod || "", id = "gs-" + nr, aktiv = -1, liste = [];
    var ul = document.createElement("ul"); ul.className = "gs-liste"; ul.id = id; ul.setAttribute("role", "listbox"); ul.setAttribute("aria-label", "Forslag"); ul.hidden = true;
    var svar = document.createElement("p"); svar.className = "gs-svar"; svar.setAttribute("role", "status");
    felt.parentNode.after(ul); ul.after(svar);
    felt.setAttribute("role", "combobox"); felt.setAttribute("aria-expanded", "false"); felt.setAttribute("aria-controls", id); felt.setAttribute("aria-autocomplete", "list");
    felt.setAttribute("autocomplete", "off"); felt.setAttribute("spellcheck", "false"); felt.removeAttribute("list");
    // Kommunen, man søger emner i: siden, man står på (også gade.html?k=…), ellers ens egen, ellers København
    var her = function () { var s = form.dataset.her || (/\/gade(\.html)?$/.test(location.pathname) && new URLSearchParams(location.search).get("k")) || egenKommune(), k = data && data.k.filter(function (x) { return x[0] === s && x[2] !== 0; })[0]; return k || ["koebenhavn", "København"]; };
    var adresse = function (v) {
      if (v.type === "emne") return rod + (v.slug === "koebenhavn" ? "" : "kommune/" + v.slug + "/") + "soeg.html?q=" + encodeURIComponent(v.navn);
      return v.type === "kommune" ? (v.slug === "koebenhavn" && form.dataset.kbh ? form.dataset.kbh : ((!v.ny && form.dataset.kommuneSide) || rod + "kommune/{slug}.html").replace("{slug}", v.slug))
        : rod + "gade.html?k=" + encodeURIComponent(v.slug) + "&g=" + encodeURIComponent(v.navn);
    };
    function luk() { ul.hidden = true; aktiv = -1; felt.setAttribute("aria-expanded", "false"); felt.removeAttribute("aria-activedescendant"); }
    function saet(i) {
      aktiv = i; [].forEach.call(ul.children, function (li, n) { li.setAttribute("aria-selected", n === i ? "true" : "false"); });
      if (i >= 0) { felt.setAttribute("aria-activedescendant", id + "-" + i); ul.children[i].scrollIntoView({ block: "nearest" }); } else felt.removeAttribute("aria-activedescendant");
    }
    // Kommunen huskes, så forsiden og forslagene viser den næste gang. En gade ændrer den kun, når ingen er valgt.
    function vaelg(v) { if (v.type === "kommune") husk(v.slug, v.navn); else if (v.type === "gade" && !egenKommune()) husk(v.slug, v.kommune); location.href = adresse(v); }
    function tegn() {
      var q = felt.value.trim(); svar.textContent = "";
      if (!data || !q) { liste = []; ul.innerHTML = ""; luk(); return; }
      liste = soeg(data, q, egenKommune());
      if (erEmne(q)) {
        var h = her(), e = { type: "emne", navn: q.slice(0, 60), slug: h[0], kommune: h[1] };
        // "skole" er næppe Skolegade i Silkeborg: er ordet selv et emne, står søgningen først
        liste = EMNEORD.test(ren(q)) ? [e].concat(liste.slice(0, 6)) : liste.slice(0, 6).concat(e);
      }
      if (!liste.length) {
        luk();
        // Først når der er skrevet nok til, at det kan være en gade. Tilmeldingen får gaden med (vagt.html?emne=…)
        if (ordI(q).join(" ").length >= 5) svar.innerHTML = "Vi har ingen sager om " + esc(q.slice(0, 60)) + " endnu. <a href=\"" + rod + "vagt.html?fra=gade&amp;emne=" + encodeURIComponent(q.slice(0, 60)) + "#tilmeld\">Få besked, når der kommer en</a>";
        return;
      }
      ul.innerHTML = liste.map(function (v, i) {
        return '<li role="option" id="' + id + "-" + i + '" aria-selected="false" data-i="' + i + '"' + (v.type === "emne" ? ' class="gs-emne"' : "") + '><span class="gs-t"><span class="gs-n">' + (v.type === "emne" ? "Søg efter <b>" + esc(v.navn) + "</b> i sagerne" : markeret(v.navn, q)) + "</span><small>" + (v.type === "kommune" ? "Kommune" : esc(v.kommune)) + "</small></span>"
          + (v.type === "gade" ? '<span class="gs-a">' + v.n + (v.n === 1 ? " sag" : " sager") + "</span>" : "") + "</li>";
      }).join("");
      ul.style.top = felt.parentNode.offsetTop + felt.parentNode.offsetHeight + 8 + "px";
      ul.hidden = false; felt.setAttribute("aria-expanded", "true"); saet(-1);
    }
    felt.addEventListener("focus", function () {
      // På telefonen fylder tastaturet den nederste halvdel: ryk feltet op, så forslagene kan ses
      if (innerWidth < 700) setTimeout(function () { var y = felt.getBoundingClientRect().top; if (document.activeElement === felt && y > 150) scrollBy({ top: y - 110, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, 250);
      hent(rod).then(function () { if (document.activeElement === felt && felt.value.trim()) tegn(); }).catch(function () {}); });
    felt.addEventListener("input", function () { if (data) tegn(); else hent(rod).then(tegn).catch(function () {}); });
    felt.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (ul.hidden) { tegn(); if (ul.hidden) return; }
        e.preventDefault(); var n = liste.length; saet(e.key === "ArrowDown" ? (aktiv + 1) % n : (aktiv <= 0 ? n : aktiv) - 1);
      } else if (e.key === "Escape" && !ul.hidden) { e.preventDefault(); e.stopPropagation(); luk(); }
    });
    ul.addEventListener("pointerdown", function (e) { e.preventDefault(); }); // feltet beholder fokus, så listen ikke lukker før trykket
    ul.addEventListener("click", function (e) { var li = e.target.closest("li[data-i]"); if (li) vaelg(liste[+li.dataset.i]); });
    form.addEventListener("focusout", function (e) { if (!form.contains(e.relatedTarget)) luk(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!felt.value.trim()) { svar.textContent = "Skriv din gade eller kommune."; felt.focus(); return; }
      hent(rod).then(function () { if (!liste.length || ul.hidden) tegn(); if (liste.length) vaelg(liste[Math.max(aktiv, 0)]); else if (!svar.textContent) svar.textContent = "Skriv lidt mere af navnet."; })
        .catch(function () { svar.textContent = "Søgningen kunne ikke hentes lige nu. Prøv igen om lidt."; });
    });
  });
})();
