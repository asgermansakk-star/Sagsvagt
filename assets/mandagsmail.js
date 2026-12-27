// Mandagsmailen: den ugentlige mail med sagerne om modtagerens emner.
// Bruges i browseren (Min avis viser din egen mail) og i Node (avis/tjek-mandagsmail.mjs sammenligner med serverens mail).
// Mailen er bygget med tabeller og inline-styling, så den ser rigtig ud i Gmail, Outlook og Apple Mail.
//
//   lavMandagsmail({ data, profil, idag, linkTil, modtager })
//   data:     indholdet af assets/sager.json ({ emner, sager }). data.fund (valgfri): for hvert søgeord med små bogstaver de sager
//             (id → true), der nævner det et sted i hele teksten (api/soeg.php); uden fund søges kun i overskrift og resumé
//   profil:   { navn, emner: ["trafik", …], ord: ["Lersøparken", …], bydel: "Valby Lokaludvalg" }
//   idag:     "2026-10-12" (mandagen, mailen sendes)
//   linkTil:  (sag) => adresse, som overskriften linker til (kommunens side, mens avisen er lukket)
//   modtager: e-mailadressen, der står i bunden af mailen
//   logo:     adressen på logoet (som standard på sagsvagt.dk)
//   afmeld:   personligt afmeldingslink (api/afmeld.php); uden link står redaktionens mail
//   data.niveauer (valgfri): indholdet af assets/niveauer.json. Så får mailen et afsnit for Folketinget og for læserens
//             region(er) efter kommunens sager (assets/niveauvalg.js). profil.kommuner og profil.pakke afgør regionerne.
// api/_mandagsmail_lav.php laver den samme mail på serveren. Ret begge; avis/tjek-mandagsmail.mjs sammenligner dem.
// Giver { emne, preheader, html, tekst, antal }.

import { vaelgNiveauer } from "./niveauvalg.js";

const C = {
  nat: "#0E0F14", kalk: "#E6DFD3", kalkLys: "#EEE8DE", kalkMoerk: "#D9D1C3", muted: "#56535A", rule: "#CFC6B8", brod: "#3E3B40",
  vin: "#8A2430", bordeaux: "#3E0E14", rosen: "#DCA9A5", indigo: "#28377A", blaek: "#0C1430", lyng: "#B7BBD8", sten: "#8D8A86", rubin: "#B04A50", grafit: "#2A2B33",
};
const SANS = "Montserrat, 'Segoe UI', Arial, sans-serif";
const SERIF = SANS; // Montserrat er Sagsvagts eneste skrift
// Mørk tilstand: mailprogrammer i mørk tilstand (Apple Mail, Outlook-apps) viser mailen med disse farver i stedet for at farve
// om på egen hånd. moerk() giver hvert element en klasse ud fra dets egne farver; [data-ogsb]/[data-ogsc] er Outlooks markering
// af elementer, den har farvet om. Samme tekst og regler som i api/_mandagsmail_lav.php.
const MOERK_CSS = '<style>:root{color-scheme:light dark;supported-color-schemes:light dark}@media (prefers-color-scheme:dark){.mm-bg{background:#16171D!important}.mm-kort{background:#23242C!important}.mm-kort2{background:#1D1E25!important}.mm-streg{background:#3A3B44!important}.mm-lys{background:#E6DFD3!important}.mm-knap{background:#E6DFD3!important;color:#0E0F14!important}.mm-tx{color:#E6DFD3!important}.mm-tx2{color:#CFC7BA!important}.mm-mu{color:#A29CA3!important}.mm-vin{color:#DCA9A5!important}.mm-ind{color:#B7BBD8!important}.mm-vinkant{border-color:#DCA9A5!important}.mm-dag{display:none!important}.mm-nat{display:block!important}}[data-ogsb] .mm-bg{background:#16171D!important}[data-ogsb] .mm-kort{background:#23242C!important}[data-ogsb] .mm-kort2{background:#1D1E25!important}[data-ogsb] .mm-streg{background:#3A3B44!important}[data-ogsb] .mm-lys{background:#E6DFD3!important}[data-ogsb] .mm-knap{background:#E6DFD3!important}[data-ogsc] .mm-knap{color:#0E0F14!important}[data-ogsc] .mm-tx{color:#E6DFD3!important}[data-ogsc] .mm-tx2{color:#CFC7BA!important}[data-ogsc] .mm-mu{color:#A29CA3!important}[data-ogsc] .mm-vin{color:#DCA9A5!important}[data-ogsc] .mm-ind{color:#B7BBD8!important}[data-ogsc] .mm-vinkant{border-color:#DCA9A5!important}</style>';
const moerk = (html) => html.replace(/ style="([^"]*)"/g, (m, s) => {
  const k = [];
  const bg = (s.match(/(?:^|;)background(?:-color)?:(#[0-9A-F]{6})/) || [])[1] || "";
  const fg = (s.match(/(?:^|;)color:(#[0-9A-F]{6})/) || [])[1] || "";
  const knap = bg === C.nat && fg === C.kalk;
  if (bg && !s.includes("background-image")) {
    const b = { [C.kalk]: "mm-bg", [C.kalkLys]: "mm-kort", [C.kalkMoerk]: "mm-kort2", [C.rule]: "mm-streg", [C.nat]: knap ? "mm-knap" : "mm-lys" }[bg] || "";
    if (b) k.push(b);
  }
  if (fg && !knap) {
    const f = { [C.nat]: "mm-tx", [C.brod]: "mm-tx2", [C.muted]: "mm-mu", [C.vin]: "mm-vin", [C.indigo]: "mm-ind" }[fg] || "";
    if (f) k.push(f);
  }
  if (new RegExp(`border[a-z-]*:[^;]*${C.vin}`).test(s)) k.push("mm-vinkant");
  return (k.length ? ` class="${k.join(" ")}"` : "") + m;
});
const SITE = "https://sagsvagt.dk/";
const REDAKTION = "mansa@sagsvagt.dk";
// Mailens billeder (logoet og symbolet i bunden). Mailen skal give mening uden dem.
const MAIL = `${SITE}assets/mail/`;

const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dag = (iso) => new Date(iso + "T12:00:00Z");
const dato = (iso, o) => dag(iso).toLocaleDateString("da-DK", { timeZone: "UTC", ...o });
const kort = (iso) => dato(iso, { day: "numeric", month: "long" });
const stor = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const alder = (idag, iso) => (dag(idag) - dag(iso)) / 864e5;
const ugenr = (iso) => { const t = dag(iso); const d = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - d + 3); const f = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7); };
const klip = (t = "", n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " …" : t);
const hvor = (u) => (/Lokaludvalg$/.test(u) ? u.replace(/\s*Lokaludvalg$/, "") + " Lokaludvalg" : u);
// Links fra mailen til sagsvagt.dk får ?fra=mm, så besøgstælleren (api/besoeg.php) kan se, at klikket kom fra mandagsmailen
// (som mm_fra i api/_mandagsmail_lav.php). Forsiden får den ikke: med ?… bliver en logget ind læser på den åbne forside.
// En beslutningslinje uden indhold: kun et navn og et udsagnsord ("Teknik- og Miljøudvalget beslutter.", "Økonomiudvalget
// anbefaler."), eller næsten ingen bogstaver (":", "1."). Som mm_tom_beslutning i api/_mandagsmail_lav.php.
export const tomBeslutning = (t) => { t = t.trim(); return (t.match(/\p{L}/gu) || []).length < 3 || /^[\p{L}\s,\-–]{0,80}\s(?:beslutter|anbefaler|indstiller|godkender|tiltræder|vedtager|drøfter|orienteres)\s*[.:]?$/iu.test(t); };
export const fraMm = (url) => { const [sti, ...anker] = url.split("#"); return `${sti}${sti.includes("?") ? "&" : "?"}fra=mm${anker.length ? `#${anker.join("#")}` : ""}`; };

// ---------- Udvælgelse ----------
// Tre sager pr. sektion: den vigtigste fuldt ud, de næste to kort (kun overskriften). Resten ligger i Min avis.
// (Asger 1/12: "for meget tekst".) Faste punkter som "Spørgsmål fra borgere" springes over i bydelen.
const VIS = 3;
// Folketinget og regionerne: højst tre sager pr. niveau fra ugen der gik og de næste to uger (som mm_vaelg_niveauer)
const NIVEAU_VIS = 3, NIVEAU_FRA = 7, NIVEAU_TIL = 14;
const RUTINE = /^(?:spørgsmål fra borgere|borgerhenvendelser|godkendelse af (?:dagsorden|referat)|meddelelser|eventuelt|evt\.|valg af ordstyrer|næste møde)/i;
export function vaelgSager({ data, profil, idag }) {
  const ord = (profil.ord || []).map((o) => o.trim()).filter(Boolean);
  const emner = (profil.emner || []).filter((id) => data.emner[id]);
  const vurder = (s) => {
    const tekst = `${s.t} ${s.d}`.toLowerCase();
    const mE = emner.filter((id) => s.e.includes(id)), mO = ord.filter((o) => tekst.includes(o.toLowerCase()) || !!data.fund?.[o.toLowerCase()]?.[s.id]);
    const iTitel = emner.filter((id) => s.et.includes(id)).length + ord.filter((o) => s.t.toLowerCase().includes(o.toLowerCase())).length;
    const hits = mE.length + mO.length * 2;
    return { ...s, mE, mO, hits, score: s.v * 6 + hits * 4 + iTitel * 8 - Math.max(0, alder(idag, s.dato)) * 0.35 - s.r * 25 };
  };
  const mine = data.sager.filter((s) => !s.r).map(vurder).filter((s) => s.hits > 0);
  // Samme sag i flere møder (fx et udvalg, der anbefaler, og Økonomiudvalget, der behandler den bagefter) har samme
  // overskrift i samme kommune: den står kun én gang i mailen. Kommer den på igen, står den under det, der kommer, for så
  // er den ikke færdigbehandlet.
  const noegle = (s) => `${s.ks ?? ""}|${(s.t || "").trim().replace(/\s+/g, " ").toLowerCase()}`;
  const unik = (l) => { const set = new Set(); return l.filter((s) => { const k = noegle(s); if (set.has(k)) return false; set.add(k); return true; }); };
  // Det, politikerne skal tage stilling til, før orienteringer ("Orientering om …", "B-sag - Orientering …"), derefter efter dato
  const orient = (s) => (/^(?:[A-Z]-sag\s*-\s*)?orientering/i.test(s.t) ? 1 : 0);
  const kommer = unik(mine.filter((s) => s.st === "kommer" && -alder(idag, s.dato) >= 0 && -alder(idag, s.dato) <= 14)
    .sort((a, b) => orient(a) - orient(b) || a.dato.localeCompare(b.dato) || b.score - a.score));
  const paaVej = new Set(kommer.map(noegle));
  // Ugen der gik: de sidste 7 dage. Er der næsten intet, kigger vi 14 dage tilbage.
  // Kun det, der er besluttet, står under "Besluttet" (før kom "behandlet" med, fx sager uden beslutning)
  const sketI = (dage) => unik(mine.filter((s) => s.st === "besluttet" && !paaVej.has(noegle(s)) && alder(idag, s.dato) >= 0 && alder(idag, s.dato) <= dage).sort((a, b) => b.score - a.score));
  let dage = 7;
  let sket = sketI(dage);
  if (sket.length < 3) { dage = 14; sket = sketI(dage); }
  const vist = [...sket.slice(0, VIS), ...kommer.slice(0, VIS)];
  const brugt = new Set(vist.map((s) => s.id)), set = new Set(vist.map(noegle));
  const bydel = profil.bydel
    ? data.sager.filter((s) => s.u === profil.bydel && !s.r && !RUTINE.test(s.t) && !brugt.has(s.id) && !set.has(noegle(s)) && Math.abs(alder(idag, s.dato)) <= 14 && set.add(noegle(s))).map(vurder).slice(0, 2)
    : [];
  return { besluttet: sket.slice(0, VIS), flereBesluttet: Math.max(0, sket.length - VIS), alleSket: sket, kommer: kommer.slice(0, VIS), flereKommer: Math.max(0, kommer.length - VIS), alleKommer: kommer, bydel, dage, emner, ord: profil.ord || [] };
}

// Mailens top (logo, uge og dato) og bund (afsender, afmelding), fælles for mandagsmailen og ventelistemailen.
// Designet er farveblokke (Asger 30/11: "pænere opdelinger, eventuelt med blokfarver"): et hoved i Blæk, hver sektion som sin
// egen blok med et farvet bånd (Vin for besluttet, Indigo for det, der kommer, Grafit for bydelen) og lige hårstreger mellem sagerne.
// Toppen: det lyse logo og ugen på Blæk. Blæk, Vin, Indigo og Grafit farves ikke om i mørk tilstand.
const mailTop = ({ emne, preheader, uge, idag }) => `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no, date=no, address=no"><title>${esc(emne)}</title>${MOERK_CSS}</head>
<body style="margin:0;padding:0;background:${C.kalk};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.kalk}" style="background:${C.kalk};"><tr><td align="center" style="padding:24px 12px 40px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td bgcolor="${C.blaek}" style="background:${C.blaek};border-radius:16px 16px 0 0;padding:28px 28px 0;">
  <a href="${SITE}" style="text-decoration:none;"><img src="${MAIL}logo-hvid.png" width="132" height="41" alt="Sagsvagt" style="display:block;border:0;"></a>
  <p style="margin:22px 0 0;font:600 13px/1.4 ${SANS};color:${C.lyng};">Uge ${uge}, ${esc(dato(idag, { weekday: "long", day: "numeric", month: "long" }))}</p>
</td></tr>
`;
// Resten af hovedet: hilsenen og det, der står under den, på samme Blæk-flade med runde hjørner forneden
const mailHoved = (navn, under = "") => `<tr><td bgcolor="${C.blaek}" style="background:${C.blaek};border-radius:0 0 16px 16px;padding:10px 28px 28px;">
  <h1 style="margin:0;font:800 32px/1.15 ${SANS};color:${C.kalk};">God morgen${navn ? `, ${esc(navn)}` : ""}.</h1>${under}
</td></tr>
`;
// En sektion som blok: farvet bånd med titel og antal, lys flade under. indhold er rækker (<tr>) til fladen.
const blok = (farve, titel, antal, indhold) => `<tr><td style="padding:16px 0 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.kalkLys}" style="background:${C.kalkLys};border-radius:16px;overflow:hidden;">
<tr><td bgcolor="${farve}" style="background:${farve};padding:16px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="font:800 19px/1.25 ${SANS};color:${C.kalk};">${esc(titel)}</td>${antal ? `<td align="right" style="font:600 13px/1.25 ${SANS};color:${C.kalk};white-space:nowrap;">${esc(antal)}</td>` : ""}</tr></table></td></tr>
${indhold}</table>
</td></tr>
`;
// Lige hårstreg mellem to sager i en blok (Rule; i mørk tilstand mm-streg)
const haarstreg = `<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${C.rule}" style="background:${C.rule};font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
`;
// Bunden: logosymbolet og den samme tekst centreret på kalk
const mailBund = (modtager, afmeld = "") => `<tr><td align="center" style="padding:30px 32px 30px;font:12px/1.6 ${SANS};color:${C.muted};">
  <img src="${MAIL}symbol.png" width="23" height="28" alt="" style="display:block;border:0;margin:0 auto 14px;">
  Sagsvagt er partineutral og bygger på kommunernes egne dagsordener og referater.<br>
  Sendt til ${modtager ? esc(modtager) : "dig"}, fordi du er skrevet op til Sagsvagt.
  <!-- Linkene på deres egen linje med luft, så de er nemme at ramme med en finger -->
  <br><a href="mailto:${REDAKTION}?subject=${encodeURIComponent("Ret mine emner")}" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.indigo};">Ret dine emner</a><a href="${afmeld ? esc(afmeld) : `mailto:${REDAKTION}?subject=${encodeURIComponent("Afmeld Sagsvagt")}`}" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.indigo};">Afmeld</a><a href="${SITE}privatliv.html" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.indigo};">Privatliv</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;

// Emnetegningen til den store sag i hver sektion: samme valg som på sagsvagt.dk (avis/emnebilleder.mjs)
const VARIANTER = { trafik: 3, bolig: 3, byggeri: 3, klima: 3, skole: 3, budget: 2, affald: 2, social: 2, kultur: 2, aeldre: 2, unge: 2, erhverv: 2, generel: 4 };
const billede = (s) => {
  const id = [...(s.et || []), ...(s.e || [])].find((e) => VARIANTER[e]) || "generel";
  const n = [...String(s.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % VARIANTER[id];
  return `${SITE}assets/emner/${id}${n ? `-${n + 1}` : ""}.jpg`;
};

// Bunden af tekstudgaven: med personligt afmeldingslink, når det findes
const tekstBund = (afmeld, ret = true) => afmeld
  ? `\n\n--\nDu får denne mail, fordi du har skrevet dig op til Sagsvagt.\nAfmeld: ${afmeld}${ret ? `\nRet dine emner: ${REDAKTION}` : ""}\n`
  : `\n\n--\nDu får denne mail, fordi du har skrevet dig op til Sagsvagt. ${ret ? "Afmeld eller ret dine emner: " : "Afmeld: "}${REDAKTION}\n`;

// ---------- Den mørke mail ----------
// Asger 30/11: mørk mail med tynde overskrifter, inspireret af et nyhedsbrev, han fandt på Pinterest. Nat som bund, Mødet-fladen
// i toppen, én lys blok (det besluttede) og mørke blokke til det, der kommer, og bydelen. En mørk mail bliver sjældent farvet om
// (Asgers problem var den lyse mail i mørk tilstand). nat() giver hvert element en klasse ud fra dets egne farver, og NAT_CSS
// sætter de samme farver igen i mørk tilstand og der, hvor Outlook har farvet om ([data-ogsb]/[data-ogsc]).
// Samme tekst og regler som i api/_mandagsmail_lav.php. mailTop, mailBund og moerk() ovenfor bruges stadig af tipslisten.
const N = { flade: "#16171E", flade2: "#1D1E26", haar: "#2E2F38", tx2: "#C9C4BC", mu: "#A29CA3" };
const NAT_CSS = '<style>@font-face{font-family:Montserrat;font-style:normal;font-weight:300 800;src:url(https://sagsvagt.dk/assets/fonts/montserrat-latin.woff2) format("woff2")}:root{color-scheme:light dark;supported-color-schemes:light dark}@media (prefers-color-scheme:dark){.mn-bg{background-color:#0E0F14!important}.mn-f{background-color:#16171E!important}.mn-f2{background-color:#1D1E26!important}.mn-h{background-color:#2E2F38!important}.mn-l{background-color:#EEE8DE!important}.mn-r{background-color:#CFC6B8!important}.mn-ly{background-color:#B7BBD8!important}.mn-ro{background-color:#DCA9A5!important}.mn-v{background-color:#8A2430!important}.mn-tn{color:#0E0F14!important}.mn-tb{color:#3E3B40!important}.mn-tm{color:#56535A!important}.mn-tv{color:#8A2430!important}.mn-ti{color:#28377A!important}.mn-tk{color:#EEE8DE!important}.mn-t2{color:#C9C4BC!important}.mn-tu{color:#A29CA3!important}.mn-tr{color:#DCA9A5!important}.mn-tl{color:#B7BBD8!important}.mn-tbl{color:#0C1430!important}.mn-kn{border-color:#0E0F14!important}.mn-kk{border-color:#EEE8DE!important}}[data-ogsb] .mn-bg{background-color:#0E0F14!important}[data-ogsb] .mn-f{background-color:#16171E!important}[data-ogsb] .mn-f2{background-color:#1D1E26!important}[data-ogsb] .mn-h{background-color:#2E2F38!important}[data-ogsb] .mn-l{background-color:#EEE8DE!important}[data-ogsb] .mn-r{background-color:#CFC6B8!important}[data-ogsb] .mn-ly{background-color:#B7BBD8!important}[data-ogsb] .mn-ro{background-color:#DCA9A5!important}[data-ogsb] .mn-v{background-color:#8A2430!important}[data-ogsc] .mn-tn{color:#0E0F14!important}[data-ogsc] .mn-tb{color:#3E3B40!important}[data-ogsc] .mn-tm{color:#56535A!important}[data-ogsc] .mn-tv{color:#8A2430!important}[data-ogsc] .mn-ti{color:#28377A!important}[data-ogsc] .mn-tk{color:#EEE8DE!important}[data-ogsc] .mn-t2{color:#C9C4BC!important}[data-ogsc] .mn-tu{color:#A29CA3!important}[data-ogsc] .mn-tr{color:#DCA9A5!important}[data-ogsc] .mn-tl{color:#B7BBD8!important}[data-ogsc] .mn-tbl{color:#0C1430!important}[data-ogsc] .mn-kn{border-color:#0E0F14!important}[data-ogsc] .mn-kk{border-color:#EEE8DE!important}</style>';
const NAT_BG = { [C.nat]: "mn-bg", [N.flade]: "mn-f", [N.flade2]: "mn-f2", [N.haar]: "mn-h", [C.kalkLys]: "mn-l", [C.rule]: "mn-r", [C.lyng]: "mn-ly", [C.rosen]: "mn-ro", [C.vin]: "mn-v" };
const NAT_FG = { [C.nat]: "mn-tn", [C.brod]: "mn-tb", [C.muted]: "mn-tm", [C.vin]: "mn-tv", [C.indigo]: "mn-ti", [C.kalkLys]: "mn-tk", [N.tx2]: "mn-t2", [N.mu]: "mn-tu", [C.rosen]: "mn-tr", [C.lyng]: "mn-tl", [C.blaek]: "mn-tbl" };
const NAT_KANT = { [C.nat]: "mn-kn", [C.kalkLys]: "mn-kk" };
const nat = (html) => html.replace(/ style="([^"]*)"/g, (m, s) => {
  const bg = (s.match(/(?:^|;)background(?:-color)?:(#[0-9A-F]{6})/) || [])[1] || "";
  const fg = (s.match(/(?:^|;)color:(#[0-9A-F]{6})/) || [])[1] || "";
  const kant = (s.match(/(?:^|;)border:[^;]*(#[0-9A-F]{6})/) || [])[1] || "";
  const k = [NAT_BG[bg], NAT_FG[fg], NAT_KANT[kant]].filter(Boolean);
  return (k.length ? ` class="${k.join(" ")}"` : "") + m;
});
// Farverne i en lys og en mørk blok
const LYS = { tx: C.nat, t2: C.brod, mu: C.muted, besl: C.vin, kom: C.indigo, link: C.indigo, for: C.nat, undl: C.rule };
const MRK = { tx: C.kalkLys, t2: N.tx2, mu: N.mu, besl: C.rosen, kom: C.lyng, link: C.rosen, for: C.kalkLys, undl: N.haar };
// Toppen: Mødet-fladen (Blæk, hvis billedet ikke vises) med logoet og ugen og derunder modtagerens kommune om natten som et
// billede over hele kommunen med kommunegrænsen (avis/kommunekort.mjs). Kortet står ikke bag teksten, så overskriften kan læses.
// natHoved lukker den samme flade.
const natTop = ({ emne, preheader, uge, idag, kort = "" }) => `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no, date=no, address=no"><title>${esc(emne)}</title>${NAT_CSS}</head>
<body style="margin:0;padding:0;background:${C.nat};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.nat}" style="background:${C.nat};"><tr><td align="center" style="padding:24px 12px 40px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td bgcolor="${C.blaek}" background="${MAIL}moedet.jpg" style="background:${C.blaek} url(${MAIL}moedet.jpg) center/cover no-repeat;border-radius:22px 6px;padding:28px 28px 30px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle"><a href="${SITE}" style="text-decoration:none;"><img src="${MAIL}logo-hvid.png" width="132" height="41" alt="Sagsvagt" style="display:block;border:0;"></a></td><td align="right" valign="middle" style="font:600 12px/1.45 ${SANS};color:${C.lyng};">Uge ${uge}<br>${esc(stor(dato(idag, { weekday: "long", day: "numeric", month: "long" })))}</td></tr></table>
${kort ? `  <img src="${MAIL}kommunekort/${kort}.jpg" width="544" height="199" alt="Kort over kommunen" style="display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:14px 4px;margin:24px 0 0;">
` : ""}`;
// Hilsenen og den store, tynde overskrift. Uden titel er hilsenen overskriften.
const natHoved = (hilsen, titel = "", under = "") => (titel
  ? `  <p style="margin:34px 0 0;font:600 15px/1.4 ${SANS};color:${C.kalkLys};">${esc(hilsen)}</p>
  <h1 style="margin:10px 0 0;font:300 34px/1.15 ${SANS};color:${C.kalkLys};">${esc(titel)}</h1>`
  : `  <h1 style="margin:34px 0 0;font:300 34px/1.15 ${SANS};color:${C.kalkLys};">${esc(hilsen)}</h1>`) + `${under}
</td></tr>
`;
// En sektion som blok: lys (kalk) eller mørk flade, tynd overskrift og antal. label: det revne vin-mærkat over overskriften
// (mailens ene collage-greb). ikon: et lille ikon over overskriften. indhold er rækker (<tr>) til blokken.
const natBlok = (lys, titel, antal, indhold, label = "", ikon = "") => `<tr><td style="padding:16px 0 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${lys ? C.kalkLys : N.flade}" style="background:${lys ? C.kalkLys : N.flade};border-radius:22px 6px;overflow:hidden;">
<tr><td style="padding:30px 24px 4px;">${ikon ? `<img src="${ikon}" width="32" height="32" alt="" style="display:block;border:0;margin:0 0 14px;">` : ""}${label ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td background="${MAIL}label-vin.png" style="background:url(${MAIL}label-vin.png) center/100% 100% no-repeat;padding:8px 16px 9px 14px;font:700 12px/1 ${SANS};color:${C.kalkLys};">${esc(label)}</td></tr></table>` : ""}
  <h2 style="margin:${label ? 14 : 0}px 0 0;font:300 28px/1.15 ${SANS};color:${lys ? C.nat : C.kalkLys};">${esc(titel)}</h2>${antal ? `<p style="margin:6px 0 0;font:600 12px/1.4 ${SANS};color:${lys ? C.muted : N.mu};">${esc(antal)}</p>` : ""}
</td></tr>
${indhold}</table>
</td></tr>
`;
// Lige hårstreg mellem to sager i en blok
const natHaar = (lys) => `<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${lys ? C.rule : N.haar}" style="background:${lys ? C.rule : N.haar};font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
`;
// "Og N sager mere": linket skal kunne åbnes uden login (som mm_flere_link i api/_mandagsmail_lav.php). Én sag mere: selve
// sagen. Flere: emnesiden for den første af dem i dens kommune, som også er åben. Uden emne eller kommune: den første sag.
const flereLink = (rest, linkTil) => {
  const s = rest[0], e = s.mE?.[0] ?? s.e?.[0] ?? "";
  if (rest.length === 1 || !e || !s.ks) return linkTil(s);
  return fraMm(`${SITE}${s.ks === "koebenhavn" ? "" : `kommune/${s.ks}/`}emne/${e}.html`);
};
// "Og N sager mere" som knap med streg (8 px hjørner). rest: sagerne, der ikke er plads til
const natFlere = (lys, rest, linkTil, n = rest.length) => `<tr><td style="padding:4px 24px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border:1px solid ${lys ? C.nat : C.kalkLys};border-radius:8px;"><a href="${esc(flereLink(rest, linkTil))}" style="display:inline-block;padding:14px 20px;font:700 15px/1 ${SANS};color:${lys ? C.nat : C.kalkLys};text-decoration:none;">Og ${n} ${n === 1 ? "sag" : "sager"} mere om dine emner ›</a></td></tr></table></td></tr>
`;
// Bunden på Nat: logosymbolet og den samme tekst centreret
const natBund = (modtager, afmeld = "") => `<tr><td align="center" style="padding:34px 32px 30px;font:12px/1.6 ${SANS};color:${N.mu};">
  <img src="${MAIL}symbol.png" width="23" height="28" alt="" style="display:block;border:0;margin:0 auto 14px;">
  Sagsvagt er partineutral og bygger på kommunernes egne dagsordener og referater.<br>
  Sendt til ${modtager ? esc(modtager) : "dig"}, fordi du er skrevet op til Sagsvagt.
  <!-- Linkene på deres egen linje med luft, så de er nemme at ramme med en finger -->
  <br><a href="mailto:${REDAKTION}?subject=${encodeURIComponent("Ret mine emner")}" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.rosen};">Ret dine emner</a><a href="${afmeld ? esc(afmeld) : `mailto:${REDAKTION}?subject=${encodeURIComponent("Afmeld Sagsvagt")}`}" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.rosen};">Afmeld</a><a href="${fraMm(`${SITE}privatliv.html`)}" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:${C.rosen};">Privatliv</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;

// ---------- Mailen ----------
export function lavMandagsmail({ data, profil = {}, idag, linkTil = (s) => s.k, modtager = "", afmeld = "", logo = `${MAIL}logo.png` }) {
  const v = vaelgSager({ data, profil, idag });
  const uge = ugenr(idag);
  // Følger modtageren flere kommuner (sagerne har ks/kn fra Min avis), står kommunen efter udvalget
  const flere = new Set(data.sager.map((s) => s.ks).filter(Boolean)).size > 1;
  const hvorSag = (s) => hvor(s.u) + (flere && s.kn && !s.u.includes(s.kn) ? `, ${s.kn}` : ""); // ikke "Herning Byråd, Herning"
  const nB = v.besluttet.length + v.flereBesluttet, nK = v.kommer.length + v.flereKommer;
  const navn = (profil.navn || "").trim();
  const tal = (n, en, flere) => `${n === 0 ? "Ingen" : n} ${n === 1 ? en : flere}`;
  const dele = [nB && tal(nB, "beslutning", "beslutninger"), nK && `${tal(nK, "sag", "sager")} på vej`].filter(Boolean);
  const emne = dele.length ? `Uge ${uge}: ${dele.join(" og ")} om dine emner` : `Uge ${uge}: Ingen nye sager om dine emner`;
  const top = v.besluttet[0] || v.kommer[0];
  const preheader = top ? `${top.t}${nB + nK > 1 ? ` og ${nB + nK === 2 ? "én sag" : `${nB + nK - 1} sager`} mere` : ""}.` : "Der er ingen nye sager om dine emner i denne uge.";

  // Stemmetallet står allerede i udfaldet ("med 50 stemmer mod 3"); vi tilføjer kun dem, der undlod
  const stemmer = (s) => (s.tal?.undlod ? ` <b style="white-space:nowrap;">${s.tal.undlod} undlod.</b>` : "");
  // Afstemningen som bjælke, neutral som på sitet: for i blokkens tekstfarve, imod i sten, undlod i stregfarven
  const afst = (s, P) => {
    const t = s.tal, ialt = t ? t.for + t.imod + (t.undlod || 0) : 0;
    if (s.st !== "besluttet" || !ialt) return "";
    const dele = [[t.for, P.for], [t.imod, C.sten], [t.undlod || 0, P.undl]].filter(([n]) => n > 0);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:240px;margin:12px 0 0;border-radius:5px;overflow:hidden;"><tr>${dele.map(([n, f]) => `<td width="${Math.round((100 * n) / ialt)}%" height="4" bgcolor="${f}" style="background:${f};font-size:0;line-height:0;">&nbsp;</td>`).join(`<td width="2" style="font-size:0;line-height:0;">&nbsp;</td>`)}</tr></table>
  <p style="margin:6px 0 0;font:12px/1.4 ${SANS};color:${P.mu};"><b style="color:${P.tx};">${t.for}</b> for · <b style="color:${P.tx};">${t.imod}</b> imod${t.undlod ? ` · <b style="color:${P.tx};">${t.undlod}</b> undlod` : ""}</p>`;
  };

  // Beslutningen, som den står i mailen: udfaldet, ellers kommunens beslutningstekst. Tom, når der ikke står andet end
  // udvalget og et udsagnsord (tomBeslutning), så mailen aldrig skriver "Beslutning: Teknik- og Miljøudvalget beslutter."
  const beslutning = (s) => (s.st !== "besluttet" || tomBeslutning(s.ud || s.kb || "") ? "" : s.ud || klip(s.kb, 220));
  // Status og sted over overskriften
  const status = (s, lang, P) => s.st === "besluttet" ? `<span style="color:${P.besl};font-weight:700;">Besluttet ${kort(s.dato)}</span>`
    : s.st === "kommer" ? `<span style="color:${P.kom};font-weight:700;">${esc(stor(dato(s.dato, { weekday: "long", day: "numeric", month: "long" })))}</span>`
    : `<span style="font-weight:700;">Behandlet ${kort(s.dato)}</span>`;
  // Links som tekst med pil i stedet for knapper
  const mere = (s, t, P) => `<p style="margin:12px 0 0;"><a href="${esc(linkTil(s))}" style="font:700 15px/1.4 ${SANS};color:${P.link};text-decoration:none;">${t} ›</a></p>`;
  // Kort sag: en lille emnetegning til venstre, derefter status, overskrift og afstemningen. Billede og overskrift er linket.
  const kortSag = (s, P) => `<tr><td style="padding:20px 24px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="88" valign="top" style="padding:3px 16px 0 0;"><a href="${esc(linkTil(s))}" style="text-decoration:none;"><img src="${billede(s)}" width="88" height="50" alt="" style="display:block;width:88px;height:50px;border:0;border-radius:8px 2px;"></a></td><td valign="top">
  <p style="margin:0 0 6px;font:600 12px/1.45 ${SANS};color:${P.mu};">${status(s, false, P)} · ${esc(hvorSag(s))}</p>
  <a href="${esc(linkTil(s))}" style="font:700 15px/1.4 ${SANS};color:${P.tx};text-decoration:none;">${esc(klip(s.t, 100))}</a>${afst(s, P)}
  </td></tr></table>
</td></tr>`;
  // Den store sag: emnetegningen øverst i blokken, derefter status, overskrift og beslutningen (eller resuméet, hvis der ikke er en)
  const sag = (s, P) => {
    const bt = beslutning(s);
    const besl = bt
      ? `<p style="margin:12px 0 0;font:15px/1.5 ${SANS};color:${P.tx};"><b style="color:${P.besl};">Beslutning:</b> ${esc(bt)}${s.ud ? stemmer(s) : ""}</p>` : "";
    return `<tr><td style="padding:20px 24px 22px;">
  <a href="${esc(linkTil(s))}" style="text-decoration:none;"><img src="${billede(s)}" width="552" height="310" alt="" style="display:block;width:100%;max-width:552px;height:auto;border:0;border-radius:14px 4px;"></a>
  <p style="margin:18px 0 6px;font:600 12px/1.45 ${SANS};color:${P.mu};">${status(s, true, P)} · ${esc(hvorSag(s))}</p>
  <a href="${esc(linkTil(s))}" style="font:700 19px/1.3 ${SANS};color:${P.tx};text-decoration:none;">${esc(klip(s.t, 120))}</a>
  ${besl || (s.d ? `<p style="margin:10px 0 0;font:15px/1.55 ${SANS};color:${P.t2};">${esc(klip(s.d, 120))}</p>` : "")}${afst(s, P)}
  ${mere(s, "Læs hele sagen", P)}
</td></tr>`;
  };
  // fuld: den første sag vises stort (bydelen vises kun kort); en lige hårstreg mellem sagerne; "flere" som knap nederst
  const sektion = (lys, titel, liste, rest, fuld = true, top = "", label = "", ikon = "") => {
    if (!liste.length) return "";
    const P = lys ? LYS : MRK;
    return natBlok(lys, titel, "",
      top + liste.map((s, i) => (i > 0 ? natHaar(lys) : "") + (i === 0 && fuld ? sag(s, P) : kortSag(s, P))).join("") + (rest.length ? natFlere(lys, rest, linkTil) : ""), label, ikon);
  };

  // Folketinget og læserens region(er): et mørkt afsnit hver efter kommunens sager. Linkene går til Sagsvagts egne sider
  // (url), aldrig til Folketingets eller regionens. Under Folketinget står forslagets nummer ("L 100") i stedet for udvalget,
  // og udfaldet ("vedtaget") får stort begyndelsesbogstav, når det står alene i tekstudgaven.
  const kommunerNu = (profil.kommuner || []).length ? profil.kommuner : [...new Set(data.sager.map((s) => s.ks).filter(Boolean))];
  const niveauer = vaelgNiveauer({ niveauer: data.niveauer, emner: v.emner, ord: v.ord, kommuner: kommunerNu, pakke: profil.pakke, max: NIVEAU_VIS, idag, fra: NIVEAU_FRA, til: NIVEAU_TIL })
    .map((n) => ({ ...n, sager: n.sager.map((s) => ({ ...s, u: s.n === "ft" && s.nr ? s.nr : s.u, ...(s.ud ? { ud: stor(s.ud) } : {}) })) }));

  const liste = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} og ${l.at(-1)}` : l[0] || "");
  const ingen = !v.besluttet.length && !v.kommer.length && !v.bydel.length;
  // Ugen der kommer: fem dage fra mailens dag med antallet af sager om dine emner og de udvalg, der behandler dem
  const UGEDAG = ["man", "tir", "ons", "tor", "fre", "lør", "søn"], UGEDAG_LANG = ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag", "Søndag"];
  const fem = [0, 1, 2, 3, 4].map((i) => {
    const t = new Date(dag(idag).getTime() + i * 864e5), iso = t.toISOString().slice(0, 10), l = v.alleKommer.filter((s) => s.dato === iso), w = (t.getUTCDay() + 6) % 7;
    return { kort: UGEDAG[w], lang: UGEDAG_LANG[w], nr: t.getUTCDate(), n: l.length, udvalg: [...new Set(l.map((s) => hvor(s.u)))] };
  });
  // Ugen der kommer i den mørke dagsordensblok: fem dage som små felter, dagene med sager i Lyng
  const kalender = fem.some((d) => d.n) ? `<tr><td style="padding:20px 24px 20px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${fem.map((d, i) => `<td width="20%" valign="top" style="padding:0 ${i < 4 ? 6 : 0}px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${d.n ? C.lyng : N.flade2}" style="padding:9px 2px 10px;border-radius:8px;background:${d.n ? C.lyng : N.flade2};">
    <p style="margin:0;font:600 12px/1.3 ${SANS};color:${d.n ? C.blaek : N.mu};">${d.kort}</p>
    <p style="margin:2px 0 0;font:700 19px/1.2 ${SANS};color:${d.n ? C.blaek : N.mu};">${d.nr}</p>
    <p style="margin:2px 0 0;font:600 12px/1.3 ${SANS};color:${d.n ? C.blaek : N.mu};">${d.n ? `${d.n} ${d.n === 1 ? "sag" : "sager"}` : "&ndash;"}</p>
  </td></tr></table></td>`).join("")}</tr></table>
</td></tr>
${natHaar(false)}` : "";
  // Ugens tal i toppen: to mørke felter med tallet i Rosen (besluttet) og Lyng (på vej)
  const felter = [[nB, nB === 1 ? "beslutning" : "beslutninger", C.rosen], [nK, `${nK === 1 ? "sag" : "sager"} på vej`, C.lyng]].filter(([x]) => x > 0);
  const ugensTal = felter.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;"><tr>${felter.map(([x, t, f], i) => `<td width="50%" valign="top" style="padding:0 ${i < felter.length - 1 ? 8 : 0}px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${N.flade2}" style="background:${N.flade2};border-radius:8px;padding:16px 18px 15px;">
    <p style="margin:0;font:300 40px/1 ${SANS};color:${f};">${x}</p>
    <p style="margin:8px 0 0;font:600 12px/1.35 ${SANS};color:${C.kalkLys};">${esc(t)}</p>
  </td></tr></table></td>`).join("")}</tr></table>` : "";
  const titel = dele.length ? `${stor(dele.join(" og "))} om dine emner` : ingen ? "Ingen nye sager om dine emner i denne uge" : `Nyt fra ${hvor(profil.bydel || "")}`;
  // Hilsenen er overskriften, og de to tal siger resten (Asger 1/12: for meget tekst). Uden tal står titlen under hilsenen.
  const under = (ingen ? `\n  <p style="margin:12px 0 0;font:15px/1.55 ${SANS};color:${N.tx2};">Vi holder øje og skriver, når der sker noget.</p>` : "")
    + (ugensTal ? `\n  ${ugensTal}` : "");
  // Kommunen i toppen: den første, modtageren følger
  const kommuneKort = (profil.kommuner || [])[0] || (data.sager.find((s) => s.ks) || {}).ks || "";
  const html = natTop({ emne, preheader, uge, idag, kort: kommuneKort }) + natHoved(`God morgen${navn ? `, ${navn}` : ""}.`, ugensTal ? "" : titel, under)
    + sektion(true, v.dage === 7 ? "Besluttet i ugen der gik" : "Besluttet de seneste to uger", v.besluttet, v.alleSket.slice(VIS), true, "", "", `${MAIL}besluttet.png`)
    + sektion(false, "Det skal de tage stilling til", v.kommer, v.alleKommer.slice(VIS), true, kalender, "De næste to uger")
    + sektion(false, `Fra ${hvor(profil.bydel || "")}`, v.bydel, [], false, "", "", `${MAIL}bydel-moerk.png`)
    + niveauer.map((n) => sektion(false, n.navn, n.sager, [], false)).join("")
    + natBund(modtager, afmeld);

  // Ren tekst til mailprogrammer, der ikke viser HTML
  const linje = (s) => `- ${s.t}\n  ${s.st === "besluttet" ? `Besluttet ${kort(s.dato)}` : s.st === "kommer" ? `På dagsordenen ${kort(s.dato)}` : `Behandlet ${kort(s.dato)}`}, ${hvorSag(s)}${beslutning(s) ? `\n  ${beslutning(s)}${s.ud && s.tal ? ` ${s.tal.for} for, ${s.tal.imod} imod.` : ""}` : ""}\n  ${linkTil(s)}`;
  const del = (t, l) => (l.length ? `\n\n${t.toUpperCase()}\n\n${l.map(linje).join("\n\n")}` : "");
  const tekst = `Sagsvagt, uge ${uge}\n\nGod morgen${navn ? `, ${navn}` : ""}.${ingen ? " Der er ingen nye sager om dine emner i denne uge." : ""}`
    + del("Besluttet", v.besluttet) + del("På dagsordenen de næste to uger", v.kommer) + del(`Fra ${hvor(profil.bydel || "")}`, v.bydel)
    + niveauer.map((n) => del(n.navn, n.sager)).join("") + tekstBund(afmeld);

  return { emne, preheader, html: nat(html), tekst, antal: { besluttet: nB, kommer: nK, bydel: v.bydel.length, niveauer: niveauer.reduce((a, n) => a + n.sager.length, 0) } };
}

// ---------- Ventelistemailen ----------
// Til tilmeldte, hvis kommune ikke er åben endnu (eller som ikke har skrevet en kommune): en kort mail om, at deres
// kommune er på vej, hvilke kommuner der er åbne, og et link, de kan dele, så kommunen rykker op i køen.
// kommuner: de navne, de skrev ved tilmeldingen. aabne: navnene på de åbne kommuner.
export function lavVentemail({ kommuner = [], aabne = [], idag, navn = "", modtager = "", afmeld = "", logo = `${MAIL}logo.png` }) {
  const uge = ugenr(idag);
  const liste = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} og ${l.at(-1)}` : l[0] || "");
  const hvem = liste(kommuner);
  const emne = hvem ? `Uge ${uge}: Sagsvagt er på vej til ${hvem}` : `Uge ${uge}: Hvilken kommune vil du følge?`;
  const preheader = hvem ? `Vi giver besked, så snart ${hvem} er åben.` : "Svar på mailen med din kommune, så kommer den i køen.";
  const del = `${SITE}vagt.html?fra=mandagsmail${kommuner[0] ? `&kommune=${encodeURIComponent(kommuner[0])}` : ""}#tilmeld`;
  const p = (t) => `<p style="margin:12px 0 0;font:15px/1.55 ${SERIF};color:${C.brod};">${t}</p>`;
  // Hvor langt vi er: et stort tal og en bjælke i stedet for en liste, der vokser med hver ny kommune
  const IALT = 98, pct = Math.round((100 * aabne.length) / IALT);
  const fremdrift = aabne.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
  <tr><td style="padding:0 0 8px;font:700 12px/1.4 ${SANS};color:${C.nat};"><span style="font:300 34px/1.1 ${SANS};color:${C.vin};">${aabne.length}</span> af ${IALT} kommuner er åbne</td></tr>
  <tr><td style="font-size:0;line-height:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:5px;overflow:hidden;"><tr><td width="${pct}%" height="10" bgcolor="${C.vin}" style="background:${C.vin};font-size:0;line-height:0;">&nbsp;</td><td height="10" bgcolor="${C.rule}" style="background:${C.rule};font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
  <tr><td style="padding:8px 0 0;font:12px/1.5 ${SANS};color:${C.muted};"><a href="${fraMm(`${SITE}kommune/`)}" style="display:inline-block;padding:12px 0;color:${C.indigo};font-weight:600;">Se de åbne kommuner</a></td></tr>
</table>` : "";
  const titel = hvem ? `Sagsvagt er på vej til ${hvem}` : "Hvilken kommune vil du følge?";
  const html = natTop({ emne, preheader, uge, idag }) + natHoved(`God morgen${navn ? `, ${navn}` : ""}.`, titel) + `<tr><td style="padding:16px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.kalkLys}" style="background:${C.kalkLys};border-radius:22px 6px;"><tr><td style="padding:16px 24px 28px;">
  ${hvem
    ? p(`Sagsvagt er endnu ikke åben i <b style="color:${C.nat};">${esc(hvem)}</b>. Vi åbner kommune for kommune, der hvor flest skriver sig op, og du får besked, så snart ${esc(hvem)} er med.`)
    : p("Du har ikke skrevet, hvilken kommune du vil følge. Svar på denne mail med navnet på din kommune, så sætter vi den i køen.")}
  ${fremdrift}
  ${hvem ? `<p style="margin:20px 0 0;"><a href="${esc(del)}" style="display:inline-block;padding:14px 20px;border-radius:8px;background:${C.nat};color:${C.kalk};font:700 15px/1.2 ${SANS};text-decoration:none;">Del Sagsvagt med en nabo</a></p>
  <p style="margin:10px 0 0;font:12px/1.5 ${SANS};color:${C.muted};">Jo flere fra ${esc(hvem)}, der skriver sig op, jo før åbner vi.</p>` : ""}
</td></tr></table></td></tr>` + natBund(modtager, afmeld);
  const tekst = `Sagsvagt, uge ${uge}\n\nGod morgen${navn ? `, ${navn}` : ""}.\n\n`
    + (hvem ? `Sagsvagt er endnu ikke åben i ${hvem}. Vi åbner kommune for kommune, der hvor flest skriver sig op, og du får besked, så snart ${hvem} er med.\n\nDel Sagsvagt med en nabo: ${del}`
      : "Du har ikke skrevet, hvilken kommune du vil følge. Svar på denne mail med navnet på din kommune, så sætter vi den i køen.")
    + (aabne.length ? `\n\nLige nu følger vi byrådene i ${aabne.length} af ${IALT} kommuner: ${fraMm(`${SITE}kommune/`)}` : "")
    + tekstBund(afmeld, false);
  return { emne, preheader, html: nat(html), tekst, antal: { besluttet: 0, kommer: 0, bydel: 0 }, vente: true };
}
export { C as MAILFARVER, SANS as MAILSKRIFT, MAIL as MAILBILLEDER, esc as mailEsc, moerk, mailTop };
