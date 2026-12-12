// Folketinget og regionsrådene i Min avis og mandagsmailen: hvilke sager fra assets/niveauer.json (avis/niveauer.mjs) en
// læser får at se. Bruges af min/index.html og assets/mandagsmail.js. api/_mandagsmail_lav.php har de samme regler
// (mm_vaelg_niveauer); avis/tjek-mandagsmail.mjs sammenligner mailene tegn for tegn.
//
//   vaelgNiveauer({ niveauer, emner, ord, kommuner, pakke, max, idag, fra, til })
//   niveauer: indholdet af assets/niveauer.json ({ regioner, kommuner: { slug → regionens slug }, sager })
//   emner:    læserens emner (samme id'er som kommunernes: avis/beriget.mjs)
//   ord:      læserens egne søgeord; søges i overskrift og resumé
//   kommuner: læserens kommuner (slugs) i rækkefølge
//   pakke:    "gratis", "plus" eller "pro" (abonnenter.pakke). Gratis får regionen for den første kommune, Plus og Pro
//             regionerne for alle de kommuner, de følger (Asger 12/12-2026)
//   max:      højst så mange sager pr. niveau (Min avis 5, mailen 3)
//   fra, til: (valgfri) kun sager fra fra dage før idag til til dage efter
// Giver [{ slug, navn, url, sager }], Folketinget først og derefter regionerne. Et niveau uden sager er ikke med.
// Sagerne linker altid til Sagsvagts egen side (url), aldrig til Folketingets eller regionens (k).

const plus = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Regionerne for læseren: én for Gratis, ellers én for hver kommune (uden dubletter), i kommunernes rækkefølge
export function regionerFor({ niveauer, kommuner = [], pakke = "gratis" }) {
  const k = pakke === "plus" || pakke === "pro" ? kommuner : kommuner.slice(0, 1);
  const slugs = [...new Set(k.map((s) => niveauer?.kommuner?.[s]).filter(Boolean))];
  return slugs.map((s) => (niveauer.regioner || []).find((r) => r.slug === s)).filter(Boolean);
}

export function vaelgNiveauer({ niveauer, emner = [], ord = [], kommuner = [], pakke = "gratis", max = 5, idag = "", fra = null, til = null }) {
  if (!niveauer?.sager?.length) return [];
  const o = ord.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const efter = fra === null ? "" : plus(idag, -fra), foer = til === null ? "" : plus(idag, til);
  const vurder = (s) => {
    const tekst = `${s.t || ""} ${s.d || ""}`.toLowerCase();
    return { ...s, mE: emner.filter((id) => (s.e || []).includes(id)), mO: o.filter((x) => tekst.includes(x)) };
  };
  const mine = (n, rg) => niveauer.sager
    .filter((s) => s.n === n && (rg === undefined || s.rg === rg) && !s.r && (!efter || s.dato >= efter) && (!foer || s.dato <= foer))
    .map(vurder).filter((s) => s.mE.length || s.mO.length)
    .sort((a, b) => b.dato.localeCompare(a.dato)) // nyeste først
    .slice(0, max);
  return [
    { slug: "ft", navn: "Folketinget", url: "folketinget/", sager: mine("ft") },
    ...regionerFor({ niveauer, kommuner, pakke }).map((r) => ({ slug: r.slug, navn: r.navn, url: r.url, sager: mine("region", r.slug) })),
  ].filter((x) => x.sager.length);
}
