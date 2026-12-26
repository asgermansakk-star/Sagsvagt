/* Tragten uden cookies (api/besoeg.php og api/_tragt.php): siden melder en anonym hændelse, fx at tilmeldingen blev åbnet.
   Ingen cookies, intet gemt i browseren og intet id. Serveren lægger kun 1 til en optælling pr. dag, sidetype, hændelse,
   variant og kilde. Som besøgstælleren tælles intet med Do Not Track eller på localhost.

     svTragt.tael("tilmeld-vist")       → melder hændelsen (kun dem i HAENDELSER; ?v= i adressen følger med)
     svTragt.variant("navn")            → "a", "b" eller "" (intet forsøg)
     svTragt.medVariant(href, "b")      → href med ?v=b (før #), så klikket og tilmeldingens kilde hører til varianten

   A/B-forsøg: varianten vælges for hver visning. Står ?v= i adressen (båret med fra et link), bruges den; ellers trækkes den
   tilfældigt. Den gemmes ikke, så den samme læser kan se begge varianter ved to besøg. Det er prisen for ingen cookies.
   Intet forsøg er slået til: FORSOEG er tom, og så er varianten altid "". */
(function (g) {
  var HAENDELSER = ["tilmeld-vist", "tilmeld-start", "tilmeld-ok", "bestil-klik"]; // samme liste som TRAGT_KLIENT i api/_tragt.php
  var VARIANTER = ["a", "b"];
  // Forsøg, der kører: navn → varianter, fx { "tilmeld-overskrift": ["a", "b"] }. Tom: intet er slået til.
  var FORSOEG = {};
  var adresse = function () { try { return new URLSearchParams(g.location.search); } catch (e) { return new URLSearchParams(""); } };
  function variant(navn) {
    var l = FORSOEG[navn];
    if (!l || !l.length) return "";
    var v = adresse().get("v");
    if (l.indexOf(v) >= 0) return v;
    return l[Math.floor(Math.random() * l.length)];
  }
  function medVariant(href, v) {
    if (VARIANTER.indexOf(v) < 0) return href;
    var i = href.indexOf("#"), sti = i < 0 ? href : href.slice(0, i), anker = i < 0 ? "" : href.slice(i);
    sti = sti.replace(/([?&])v=[^&]*(&|$)/, "$1").replace(/[?&]$/, "");
    return sti + (sti.indexOf("?") < 0 ? "?" : "&") + "v=" + v + anker;
  }
  // Kilden som besøgstælleren: ?fra= eller domænet, man kom fra. Er man gået videre fra et opslag, står koden i ?via= (assets/konto.js)
  function kilde() {
    var f = adresse().get("fra") || adresse().get("via");
    if (f) return f.slice(0, 60);
    try { var r = g.document.referrer && new URL(g.document.referrer).hostname; return r && r !== g.location.hostname ? r : ""; } catch (e) { return ""; }
  }
  function tael(h, v) {
    if (HAENDELSER.indexOf(h) < 0) return false;
    try {
      if (/^(localhost|127[.])/.test(g.location.hostname) || g.navigator.doNotTrack === "1") return false;
      if (v === undefined) v = adresse().get("v") || "";
      var p = g.fetch("/api/besoeg.php", { method: "POST", keepalive: true, headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ s: g.location.pathname, k: kilde(), h: h, v: VARIANTER.indexOf(v) >= 0 ? v : "" }) });
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  g.svTragt = { HAENDELSER: HAENDELSER, VARIANTER: VARIANTER, FORSOEG: FORSOEG, variant: variant, medVariant: medVariant, tael: tael };
})(typeof window !== "undefined" ? window : globalThis);
