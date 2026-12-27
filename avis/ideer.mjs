// Rene funktioner til forsidens og sektorsidens fem greb (Asger 22/12-2026): Kort fortalt, sag til sektor, sektorerne som ét
// overblik, fem ting i dag og næste møde. Bruges af avis/samlet.mjs; naesteMoede sendes også til browseren (toString, ES5).

// Kort fortalt: første sætning i hvert af resuméets afsnit (avis/resume.json), højst tre punkter. Forkortelser som "mio. kr."
// og datoer ("17. december") må ikke dele sætningen: der skæres kun ved punktum, når næste ord begynder med stort.
export function kortFortalt(resume, maks = 3) {
  return (resume || []).map((a) => {
    const t = String(a || "").replace(/\s+/g, " ").trim(), m = t.match(/^.*?[.!?](?=\s+[A-ZÆØÅ])/);
    return (m ? m[0] : t).trim();
  }).filter((x) => x.length >= 20).slice(0, maks);
}

// Sag til sektor: sektorerne et kort rører, i emnernes rækkefølge og uden gentagelser. findes er de sektorer, der har en side.
export function sektorerFor(emner, kort, findes, maks = 3) {
  const ud = [];
  for (const e of emner || []) for (const s of kort[e] || []) if (findes.has(s) && !ud.includes(s)) ud.push(s);
  return ud.slice(0, maks);
}

// Sektorerne som ét billede: felter i et rektangel (squarified treemap, Bruls m.fl.), størst først. Tallene er procent af
// fladen, så billedet følger bredden. vaegt er feltets andel; forhold er fladens bredde/højde.
export function trae(felter, forhold = 16 / 9) {
  const sum = felter.reduce((a, f) => a + f.vaegt, 0), l = [...felter].sort((a, b) => b.vaegt - a.vaegt).map((f) => ({ ...f, a: (f.vaegt / sum) * 100 * 100 }));
  const ud = [], W = 100 * forhold, H = 100; // regn i en flade på forhold × 1, så felterne bliver kvadratiske på skærmen
  let x = 0, y = 0, w = W, h = H;
  const areal = (r) => r.reduce((a, f) => a + f.a * forhold, 0);
  const vaerst = (r, side) => { const s = areal(r), mx = Math.max(...r.map((f) => f.a * forhold)), mn = Math.min(...r.map((f) => f.a * forhold)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  const laeg = (r) => {
    const s = areal(r), vandret = w >= h, side = vandret ? h : w, tyk = s / side;
    let p = vandret ? y : x;
    for (const f of r) {
      const lang = (f.a * forhold) / tyk;
      ud.push({ ...f, x: (vandret ? x : p) / W * 100, y: (vandret ? p : y), w: (vandret ? tyk : lang) / W * 100, h: (vandret ? lang : tyk) });
      p += lang;
    }
    if (vandret) { x += tyk; w -= tyk; } else { y += tyk; h -= tyk; }
  };
  let r = [];
  for (const f of l) {
    const side = Math.min(w, h);
    if (r.length && vaerst([...r, f], side) > vaerst(r, side)) { laeg(r); r = []; }
    r.push(f);
  }
  if (r.length) laeg(r);
  return ud.map(({ a, ...f }) => ({ ...f, x: +f.x.toFixed(3), y: +f.y.toFixed(3), w: +f.w.toFixed(3), h: +f.h.toFixed(3) }));
}

// Næste møde: det første møde i dag eller senere. Køres i browseren, så et møde, der er holdt, aldrig står som det næste.
// moeder er [dato, organ] sorteret efter dato; idag er "åååå-mm-dd". Giver null, når der ikke er flere.
export function naesteMoede(moeder, idag) {
  var md = ["jan.", "feb.", "marts", "april", "maj", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "dec."];
  for (var i = 0; i < moeder.length; i++) {
    var d = moeder[i][0];
    if (d < idag) continue;
    var p = d.split("-"), dage = Math.round((Date.UTC(+p[0], p[1] - 1, +p[2]) - Date.UTC(+idag.slice(0, 4), idag.slice(5, 7) - 1, +idag.slice(8, 10))) / 864e5);
    return { hvornaar: dage === 0 ? "i dag" : dage === 1 ? "i morgen" : (+p[2]) + ". " + md[p[1] - 1], organ: moeder[i][1], dage: dage };
  }
  return null;
}
