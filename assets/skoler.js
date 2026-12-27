// Byrådsmødet på skoler.html: sagen, klassens afstemning og facit. Intet gemmes, og intet sendes
(() => {
  const $ = (id) => document.getElementById(id), tavle = $("tavle"), sager = [...tavle.querySelectorAll(".sag")], piller = [...tavle.querySelectorAll(".valg button")];
  const stemmer = { ja: 0, nej: 0 }; let sag = 0, trin = 1;
  const KNAP = ["Lad klassen stemme", "Se, hvad København gjorde", "Næste sag"];
  const tegn = () => { for (const v of ["ja", "nej"]) { $(`n-${v}`).textContent = stemmer[v]; const p = $(`p-${v}`); while (p.children.length > stemmer[v]) p.lastChild.remove(); while (p.children.length < stemmer[v]) p.append(Object.assign(document.createElement("i"), { className: v })); } $("naeste").disabled = trin === 2 && !(stemmer.ja + stemmer.nej); };
  const dom = () => { const f = sager[sag].querySelector(".facit").dataset, { ja, nej } = stemmer; if (ja === nej) return `I stod lige: ${ja} mod ${nej}. Nu skal nogen skifte mening.`;
    return (ja > nej) === (+f.ja > +f.nej) ? `I er enige med byrådet: ${ja} ja og ${nej} nej.` : `I ville gøre det modsatte: ${ja} ja og ${nej} nej.`; };
  const vis = (fokus = true) => {
    const skift = () => {
      tavle.dataset.trin = trin; sager.forEach((s, i) => (s.hidden = i !== sag)); piller.forEach((p, i) => p.setAttribute("aria-pressed", i === sag));
      $("afstemning").hidden = trin !== 2; $("klassen").hidden = trin !== 3; if (trin === 3) $("klassen").textContent = dom();
      $("tilbage").hidden = trin === 1; $("naeste").textContent = KNAP[trin - 1]; tavle.querySelectorAll(".spor li").forEach((l, i) => l.classList.toggle("her", i < trin)); tegn();
      $("status").textContent = trin === 3 ? `${sager[sag].querySelector(".dom").textContent}. ${dom()}` : ""; if (fokus) sager[sag].querySelector("h2").focus({ preventScroll: true });
    };
    if (fokus && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(skift); else skift();
    if (fokus && tavle.getBoundingClientRect().top < 0) tavle.scrollIntoView({ block: "start" });
  };
  piller.forEach((p, i) => p.addEventListener("click", () => { sag = i; trin = 1; stemmer.ja = stemmer.nej = 0; vis(); }));
  $("naeste").addEventListener("click", () => { if (trin < 3) trin++; else { sag = (sag + 1) % sager.length; trin = 1; stemmer.ja = stemmer.nej = 0; } vis(); });
  $("tilbage").addEventListener("click", () => { trin--; vis(); });
  tavle.addEventListener("click", (e) => { const a = e.target.closest("[data-v],[data-m]"); if (!a) return; const v = a.dataset.v || a.dataset.m; stemmer[v] = Math.max(0, Math.min(60, stemmer[v] + (a.dataset.v ? 1 : -1))); tegn(); });
  if (document.fullscreenEnabled) { const f = $("fuld"); f.hidden = false; f.addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : tavle.requestFullscreen()));
    document.addEventListener("fullscreenchange", () => (f.textContent = document.fullscreenElement ? "Luk tavlen" : "Vis på tavlen")); }
  tavle.classList.add("klar"); $("videre").hidden = false; vis(false);
})();
