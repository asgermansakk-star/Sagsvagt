/* Kontakten mellem lys og mørk (Asger 31/12-2026, efter en reel: "bygget dette ind i hjemmesiden og appen når man toggler lys og mørk
   tilstand … Måske med Sagsvagt touch"). Solen trækker strålerne ind og går ned over havnen mellem Rådhustårnet og Vor Frelsers, hele siden
   får solnedgangens farve, og månen stiger op i den anden side. Om natten er der ét vindue med lys i Rådhustårnet: nogen holder vagt.
   Alt er en funktion af p: 0 er dag, 0,5 er solnedgang, 1 er nat. Appen har den samme tegning i Sagsvagt/Design/Doegn.swift; ret begge.
   Tegner i <canvas> i hver .doegn. svDoegn(knap, tilNat, anvend) kaldes af TEMA_KNAP i avis/tema.mjs. */
(function () {
  "use strict";
  var d = document, r = d.documentElement, B = 240, H = 100, VAND = 75;
  var klem = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var blid = function (a, b, x) { var t = klem((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  var mel = function (a, b, t) { return a + (b - a) * t; };
  var rgb = function (h) { return [h >> 16, h >> 8 & 255, h & 255]; };
  var farve = function (c, a) { return "rgba(" + c.map(Math.round).join(",") + "," + (a == null ? 1 : a) + ")"; };
  /* Tre farver til dag, solnedgang og nat, blandet efter klokken */
  var tre = function (dag, ned, nat, p) { var u = blid(0.06, 0.36, p), v = blid(0.56, 0.84, p), a = rgb(dag), b = rgb(ned), c = rgb(nat); return a.map(function (x, i) { return mel(mel(x, b[i], u), c[i], v); }); };
  /* Byen fra venstre: huse, Christiansborg, Rådhustårnet, havnen, Vor Frelsers, Marmorkirken, huse */
  var BY = "M0 75V66h7l4-4 4 4h6v-3h9v3h5l4-5 4 5h4v-5h4v-3h1.6v-3l2-2.5 .5-3 .5 3 2 2.5v3h1.6v3h4v5h5v-3h7v3h4V47h.8v-2h1.2l3-7 .5-6 .5 6 3 7h1.2v2h.8v19h5l3-3 3 3h7v2h9v-3h6v3h8v-4h6v4h3v-6h1.2v-6h1v-3.4l1.2-1.2-.6-1.4 1.2-1.4-.5-1.4 1-1.4-.4-1.4.8-1.6-.2-1.4.5-3.4.5 3.4-.2 1.4.8 1.6-.4 1.4 1 1.4-.5 1.4 1.2 1.4-.6 1.4 1.2 1.2V54h1v6h1.2v5h6v-3h3v-3h1c0-5 3-8.5 7-9.5V46.5h1V49.5c4 1 7 4.5 7 9.5h1v3h3v3h5l4-4 4 4h6v-3h8v3h5l4-4 4 4h5v-3h6v3h4l3-3 3 3h12V75Z";
  var by = new Path2D(BY);
  var STJERNER = [[22, 18, .8], [38, 34, .6], [57, 12, .7], [74, 26, .9], [92, 14, .6], [108, 30, .7], [121, 11, .9], [136, 24, .6], [150, 15, .7], [164, 33, .6], [214, 14, .8], [226, 38, .6], [46, 48, .6], [120, 46, .6], [12, 44, .7]];
  var SKYER = [[84, 22, 34, 2.2], [104, 27, 26, 1.6], [150, 17, 38, 2.4], [176, 30, 30, 1.8], [40, 50, 30, 2], [206, 46, 34, 2]];

  function skive(x, cx, cy, ra, c, a) { var g = x.createRadialGradient(cx, cy, 0, cx, cy, ra); g.addColorStop(0, farve(c, a)); g.addColorStop(.35, farve(c, a * .45)); g.addColorStop(1, farve(c, 0)); x.fillStyle = g; x.fillRect(cx - ra, cy - ra, 2 * ra, 2 * ra); }

  /* lille: under 110 px er solen og månen større, så de kan ses */
  function tegn(x, b, h, p, lille) {
    var z = lille ? 1.55 : 1;
    x.setTransform(b / B, 0, 0, h / H, 0, 0); x.clearRect(0, 0, B, H);
    var ned = blid(0.06, 0.36, p) * (1 - blid(0.56, 0.84, p)), nat = blid(0.56, 0.84, p), dag = 1 - blid(0.06, 0.36, p);
    var g = x.createLinearGradient(0, 0, 0, VAND);
    g.addColorStop(0, farve(tre(0x7FA6D0, 0x35245A, 0x080A16, p))); g.addColorStop(.42, farve(tre(0xB4CDE2, 0x93293C, 0x0F1530, p)));
    g.addColorStop(.78, farve(tre(0xE4E6E2, 0xE2623A, 0x1A2350, p))); g.addColorStop(1, farve(tre(0xF9ECD4, 0xFFBE62, 0x2A2F63, p)));
    x.fillStyle = g; x.fillRect(0, 0, B, H);
    if (nat > 0) STJERNER.forEach(function (s) { x.fillStyle = farve([238, 232, 222], .85 * blid(.7, 1, p)); x.beginPath(); x.arc(s[0], s[1], s[2], 0, 7); x.fill(); });
    /* Skyer: driver en anelse med */
    var skyA = .75 * dag + .4 * ned;
    if (skyA > .01) SKYER.forEach(function (s, i) { x.save(); x.translate(s[0] + (p * (i % 2 ? 10 : 16)), s[1]); x.scale(s[2] / 2, s[3]); skive(x, 0, 0, 1, tre(0xFFFFFF, 0xF0805A, 0x1A2350, p), skyA); x.restore(); });
    /* Solen: ned mod midten og ned bag byen */
    var s = blid(.02, .6, p), sx = mel(lille ? 52 : 45, 120, Math.min(1, s * 1.35)), sy = mel(lille ? 36 : 30, 100, Math.pow(s, 1.7)), sr = z * mel(11.5, 15, blid(.05, .3, p)), sc = tre(0xFFFFFF, 0xFFE08A, 0xFFE08A, p * 1.2);
    if (p < .6) {
      skive(x, sx, sy, mel(34, 62, ned), tre(0xFFFFFF, 0xFFB057, 0xFFB057, p), .9);
      var st = 1 - blid(.02, .17, p);
      if (st > .02) { x.strokeStyle = farve(sc); x.lineWidth = 2.6 * z * Math.min(1, st * 2); x.lineCap = "round"; for (var i = 0; i < 8; i++) { var v = i * Math.PI / 4 + p * 2.4, a = sr + 3.4 * z, e = a + 5.2 * z * st; x.beginPath(); x.moveTo(sx + Math.cos(v) * a, sy + Math.sin(v) * a); x.lineTo(sx + Math.cos(v) * e, sy + Math.sin(v) * e); x.stroke(); } }
      x.fillStyle = farve(sc); x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill();
    }
    /* Månen: op bag byen til højre */
    var m = 1 - Math.pow(1 - klem((p - .5) / .5), 2.6), mx = mel(140, lille ? 184 : 191, m), my = mel(98, lille ? 38 : 32, m), mc = tre(0xFFC98A, 0xFFC98A, 0xFFFBF2, p);
    if (p > .5) {
      skive(x, mx, my, 40, mc, .34 * m);
      x.save(); x.translate(mx, my); x.rotate(mel(.5, -.35, m)); x.fillStyle = farve(mc); x.beginPath(); x.scale(z, z); x.arc(0, 0, 14, 1.03, -1.03 + 2 * Math.PI); x.arc(7, 0, 12, -1.553, 1.553, true); x.closePath(); x.fill(); x.restore();
    }
    /* Byen */
    x.fillStyle = farve(tre(0x5F7492, 0x3E1626, 0x05060D, p)); x.fill(by);
    /* Havnen */
    g = x.createLinearGradient(0, VAND, 0, H); g.addColorStop(0, farve(tre(0xC3D3DC, 0xB23A34, 0x141A38, p))); g.addColorStop(1, farve(tre(0x86A4BF, 0x4A1D38, 0x07080F, p)));
    x.fillStyle = g; x.fillRect(0, VAND, B, H - VAND);
    x.save(); x.beginPath(); x.rect(0, VAND, B, H - VAND); x.clip();
    x.translate(0, VAND * 1.42); x.scale(1, -.42); x.globalAlpha = .3; x.fillStyle = farve(tre(0x5F7492, 0x3E1626, 0x05060D, p)); x.fill(by); x.restore(); x.globalAlpha = 1;
    /* Lyset på vandet under solen eller månen */
    var lx = p < .58 ? sx : mx, la = p < .58 ? mel(.8, 1, ned) * (1 - blid(.48, .57, p)) : .85 * blid(.62, .95, p), lc = p < .58 ? sc : mc;
    if (la > .01) for (i = 0; i < 5; i++) { x.fillStyle = farve(lc, la * (1 - i * .15)); var l = [15, 10, 13, 7, 9][i] * (.9 + .1 * Math.sin(p * 20 + i)); x.beginPath(); x.ellipse(lx + [0, 2, -2, 1, -1][i], VAND + 3 + i * 4.4, l, .85, 0, 0, 7); x.fill(); }
    /* Vagten: ét vindue med lys i Rådhustårnet og dets spejling */
    var va = blid(.78, .94, p);
    if (va > 0) { skive(x, 87.7, 53, 9, [255, 196, 107], .6 * va); x.fillStyle = farve([255, 214, 140], va); x.fillRect(86.3, 50.8, 2.8, 4.2); x.fillStyle = farve([255, 196, 107], .5 * va); x.fillRect(86.5, 82, 2.4, 1.2); x.fillRect(86.1, 85, 3.2, 1); }
  }

  var p = r.dataset.tema === "nat" ? 1 : 0, maal = p, koerer = 0, sidst = 0, anvend = null, slor = null, knap = null, naeste = 0;
  function flader() { return [].slice.call(d.querySelectorAll(".doegn")); }
  function mal() {
    flader().forEach(function (f) {
      var b = f.clientWidth, h = f.clientHeight, t = Math.min(3, window.devicePixelRatio || 1), c = f.firstElementChild; if (!b) return;
      if (!c) { c = d.createElement("canvas"); c.setAttribute("aria-hidden", "true"); f.appendChild(c); }
      if (c.width !== Math.round(b * t) || c.height !== Math.round(h * t)) { c.width = Math.round(b * t); c.height = Math.round(h * t); }
      tegn(c.getContext("2d"), c.width, c.height, p, b < 110);
    });
  }

  /* Solnedgangen over hele siden. Den lyse side ganges med farven, og den mørke lægges til den: begge bliver solnedgangen selv, så siden kan
     skifte midt i den, uden at man ser det. Kontakten holdes fri, så man ser den hele vejen */
  function slorIn() { slor = [0, 1].map(function () { var e = d.createElement("div"); e.className = "doegn-slor"; e.setAttribute("aria-hidden", "true"); r.appendChild(e); return e; }); }
  function hul() {
    var f = knap && knap.querySelector(".doegn"), k = f && f.getBoundingClientRect(), W = innerWidth, V = innerHeight;
    if (!k || !k.width) return "";
    var q = k.height / 2, h = k.height, l = k.width - h;
    return 'path(evenodd,"M0 0H' + W + "V" + V + "H0Z M" + (k.left + q) + " " + k.top + "h" + l + "a" + q + " " + q + " 0 0 1 0 " + h + "h" + -l + "a" + q + " " + q + " 0 0 1 0 " + -h + 'Z")';
  }
  function slorTil() {
    var e = Math.abs(p - .5), h = hul();
    slor[0].style.mixBlendMode = r.dataset.tema === "nat" ? "screen" : "multiply";
    slor[0].style.opacity = blid(0, 1, 1 - e / .44); slor[1].style.opacity = .82 * blid(0, 1, 1 - e / .15);
    slor.forEach(function (x) { x.style.clipPath = h; });
  }
  function trin(nu) {
    /* Et langt hak, fx når siden skifter farve, springes ikke over: uret går højst 50 ms pr. billede */
    var dt = Math.min(50, sidst ? nu - sidst : 16), foer = p; sidst = nu;
    p = maal > p ? Math.min(maal, p + dt / 2100) : Math.max(maal, p - dt / 2100);
    if ((foer < .5) !== (p < .5) || (p === .5)) anvend(p >= .5);
    mal(); slorTil();
    if (p !== maal) { koerer = requestAnimationFrame(trin); return; }
    anvend(maal === 1); slor.forEach(function (x) { x.remove(); }); slor = null; koerer = 0;
  }
  window.svDoegn = function (n, tilNat, saet) {
    anvend = saet; knap = n; maal = tilNat ? 1 : 0;
    d.querySelectorAll("[data-nat]").forEach(function (k) { k.setAttribute("aria-pressed", !!tilNat); });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { saet(tilNat); p = maal; mal(); return; }
    if (!koerer) { sidst = 0; slorIn(); koerer = requestAnimationFrame(trin); }
  };
  window.svDoegn.tegn = tegn; /* til tests og prøvebilleder */
  /* Arket er skjult, til man åbner det, og bjælken skifter form ved login: mål igen, når de får plads */
  var se = "ResizeObserver" in window ? new ResizeObserver(function () { cancelAnimationFrame(naeste); naeste = requestAnimationFrame(mal); }) : null;
  function start() { p = maal = r.dataset.tema === "nat" ? 1 : 0; mal(); if (se) flader().forEach(function (f) { se.observe(f); }); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start); else start();
  addEventListener("pageshow", function (e) { if (e.persisted) start(); });
})();
