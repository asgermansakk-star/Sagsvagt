// Lys er det normale på hele hjemmesiden, uanset hvad telefonen eller computeren står på (Asger 27/12-2026: "Jeg vil gerne have at det normale
// på hjemmesiden er lys tilstand"). Mørk får kun den, der selv har valgt Nattilstand; valget ligger i localStorage "sv-tema" ("nat" eller "dag")
// og sættes som html[data-tema], før siden tegnes. Stilarkene må derfor ikke bruge prefers-color-scheme (tests/integration/tema.test.mjs).
// Undtaget: mandagsmailen og favicon.svg, som vises af mailprogrammet og browseren og ikke af siden.
/** Browserens bjælke og læserens eget valg. Skal stå i <head> før stilarket */
export const TEMA = `<meta name="theme-color" content="#F4F0E9"><script>try{if(localStorage.getItem("sv-tema")==="nat"){document.documentElement.dataset.tema="nat";document.querySelector("meta[name=theme-color]").content="#0E0F14"}}catch(e){}</script>`;
/** Knappen Nattilstand: skifter, husker valget og farver browserens bjælke med. n er knappen, r er <html>. Valget gemmes med det samme;
    assets/doegn.js viser solnedgangen og skifter siden midt i den (saet). Er den ikke hentet, skifter siden med det samme */
export const TEMA_KNAP = `var nat=function(){return n.getAttribute("aria-pressed")==="true"},saet=function(x){r.dataset.tema=x?"nat":"dag";var c=document.querySelector("meta[name=theme-color]");if(c)c.content=x?"#0E0F14":"#F4F0E9"};n.setAttribute("aria-pressed",r.dataset.tema==="nat");n.onclick=function(){var x=!nat();n.setAttribute("aria-pressed",x);try{localStorage.setItem("sv-tema",x?"nat":"dag")}catch(e){}if(typeof svDoegn==="function")svDoegn(n,x,saet);else saet(x)}`;
