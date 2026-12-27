// Lys er det normale på hele hjemmesiden, uanset hvad telefonen eller computeren står på (Asger 27/12-2026: "Jeg vil gerne have at det normale
// på hjemmesiden er lys tilstand"). Mørk får kun den, der selv har valgt Nattilstand; valget ligger i localStorage "sv-tema" ("nat" eller "dag")
// og sættes som html[data-tema], før siden tegnes. Stilarkene må derfor ikke bruge prefers-color-scheme (tests/integration/tema.test.mjs).
// Undtaget: mandagsmailen og favicon.svg, som vises af mailprogrammet og browseren og ikke af siden.
/** Browserens bjælke og læserens eget valg. Skal stå i <head> før stilarket */
export const TEMA = `<meta name="theme-color" content="#F4F0E9"><script>try{if(localStorage.getItem("sv-tema")==="nat"){document.documentElement.dataset.tema="nat";document.querySelector("meta[name=theme-color]").content="#0E0F14"}}catch(e){}</script>`;
/** Knappen Nattilstand: skifter, husker valget og farver browserens bjælke med. n er knappen, r er <html> */
export const TEMA_KNAP = `var nat=function(){return r.dataset.tema==="nat"};n.setAttribute("aria-pressed",nat());n.onclick=function(){r.dataset.tema=nat()?"dag":"nat";n.setAttribute("aria-pressed",nat());var c=document.querySelector("meta[name=theme-color]");if(c)c.content=nat()?"#0E0F14":"#F4F0E9";try{localStorage.setItem("sv-tema",r.dataset.tema)}catch(e){}}`;
