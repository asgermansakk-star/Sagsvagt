// Redaktionen (min/admin.html, Asger 27/12-2026: "Det skal være lettere at være admin"). I dag viser det, der venter, og tallene
// (api/admin/overblik.php, ét kald). Læsere, mails og resten åbner i et ark med én ting ad gangen. Intet bliver sendt, slettet
// eller slået til, uden at spørgsmålet først siger præcis, hvem og hvor mange det rammer.
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), R = document.documentElement;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ikon = (d) => `<svg class="a-ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const VIDERE = ikon("M9.500 5.500 16 12l-6.500 6.500"), NED = ikon("M5.500 9.500 12 16l6.500-6.500");
  const api = async (fil, data) => {
    const r = await fetch("../api/" + fil, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify(data || {}) })
      .catch(() => { throw new Error("Der er ingen forbindelse. Prøv igen."); });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (r.status === 401 || (r.status === 403 && !$("#faner").hidden)) visLogin("Log ind igen for at fortsætte.");
    throw Object.assign(new Error(j.fejl || "Noget gik galt. Prøv igen."), { status: r.status });
  };
  const ZONE = "Europe/Copenhagen", som = (iso, o) => new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso).toLocaleString("da-DK", { timeZone: ZONE, ...o });
  const dato = (iso) => (iso ? som(iso, { day: "numeric", month: "short", ...(som(iso, { year: "numeric" }) === som(new Date().toISOString(), { year: "numeric" }) ? {} : { year: "numeric" }) }) : "");
  const langDag = (iso) => som(iso, { weekday: "long", day: "numeric", month: "long" });
  const idag = () => new Date().toLocaleDateString("sv-SE", { timeZone: ZONE });
  const n = (x, en, flere) => `${x} ${x === 1 ? en : flere}`;
  const stort = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const raekke = (g, titel, meta = "", hoejre = "", mere = "") => `<li><button type="button" data-g="${g}"${mere}><span><b>${esc(titel)}</b>${meta ? `<small>${esc(meta)}</small>` : ""}</span>${hoejre !== "" ? `<em>${esc(hoejre)}</em>` : ""}${VIDERE}</button></li>`;
  const linkraekke = (href, titel) => `<li><a href="${href}"><span><b>${esc(titel)}</b></span>${VIDERE}</a></li>`;

  // Kort besked nederst, der går væk igen. En fejl bliver stående lidt længere
  let bt; const besked = (t, fejl) => { const b = $("#besked"), aaben = $("dialog[open]:not(#sporg)") || document.body; aaben.append(b); b.textContent = t; b.hidden = !t; clearTimeout(bt); bt = setTimeout(() => { b.hidden = true; }, fejl ? 9000 : 5000); };
  const fejl = (e) => besked(e.message, true);

  // Spørgsmålet før noget, der ikke er småt. knapper: [[tekst, svar], …]; Fortryd er altid med
  const spoerg = (titel, tekst, knapper) => new Promise((ok) => {
    const d = $("#sporg"); $("#sporg-t").textContent = titel; $("#sporg-p").textContent = tekst; $("#sporg-p").hidden = !tekst;
    $("#sporg-k").innerHTML = knapper.map(([t], i) => `<button class="a-knap${i ? " stille" : ""}" type="button" value="${i}">${esc(t)}</button>`).join("") + '<button class="a-knap stille" type="button" value="">Fortryd</button>';
    let svar = null;
    $("#sporg-k").onclick = (e) => { const k = e.target.closest("button"); if (!k) return; svar = k.value === "" ? null : knapper[+k.value][1]; d.close(); };
    d.onclose = () => ok(svar); d.showModal(); $("#sporg-k").lastElementChild.focus();
  });
  const ja = (titel, tekst, knap) => spoerg(titel, tekst, [[knap, true]]);

  // Arket: én ting ad gangen
  let hvad = "";
  const ark = (navn, titel, html, bred = false) => { hvad = navn; const d = $("#ark"); d.classList.toggle("bred", bred); $("#ark-t").textContent = titel; $("#ark-i").innerHTML = html; if (!d.open) { d.showModal(); $("#ark-t").focus({ preventScroll: true }); } d.scrollTop = 0; };
  const luk = () => { if ($("#ark").open) $("#ark").close(); };
  $("#ark").addEventListener("close", () => { hvad = ""; $("#ark-i").innerHTML = ""; });
  for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // tryk uden for
  const henter = '<p class="r-graa" role="status">Henter …</p>';

  // ---------- Data ----------
  let O = null, L = [], PM = null, laengde = 40, filter = "alle";
  const NAVN = { tilmeldt: "Uden konto", inviteret: "Inviteret", aktiv: "Har konto", afmeldt: "Afmeldt" };
  const kanInviteres = (a) => (a.status === "tilmeldt" || a.status === "inviteret") && !a.mail_fejl;
  const FILTRE = { alle: ["Alle", (a) => a.status !== "afmeldt"], uden: ["Uden konto", kanInviteres], retur: ["Kom retur", (a) => a.mail_fejl && a.status !== "afmeldt"], pakke: ["Plus og Pro", (a) => a.pakke && a.status !== "afmeldt"], afmeldt: ["Afmeldt", (a) => a.status === "afmeldt"] };
  const hentOverblik = async (data) => { O = await api("admin/overblik.php", data); visIdag(); visMandag(); visMere(); };
  const hentLaesere = async () => { L = (await api("admin/abonnenter.php")).abonnenter.filter((a) => a.email.toLowerCase() !== O.mig.toLowerCase()); // din egen konto retter du i Min avis
    visLaesere(); visIdag(); };
  // Beskeden til dem i lukkede kommuner findes kun under en pause (409, når ingen er lukket)
  const hentPause = async () => { try { PM = await api("admin/pausemail.php", { handling: "forhaand" }); } catch { PM = null; } visIdag(); visMails(); };

  // ---------- I dag ----------
  const mailHvornaar = () => { const d = O.mail.uge, i = idag(), im = new Date(Date.parse(i) + 864e5).toISOString().slice(0, 10); return d === i ? "i dag" : d === im ? "i morgen" : som(d, { weekday: "long" }); };
  const mailSet = () => { try { return localStorage.getItem("sv-red-mail") === O.mail.uge; } catch { return false; } };
  function visIdag() {
    if (!O) return;
    const v = [], m = O.mail, retur = L.filter(FILTRE.retur[1]).length, nye = L.filter((a) => a.status === "tilmeldt" && !a.mail_fejl).length;
    if (O.avis && Date.now() - Date.parse(O.avis) > 36 * 36e5) v.push(["avis-gammel", "Avisen er ikke opdateret", `Sidst ${som(O.avis, { weekday: "long", hour: "2-digit", minute: "2-digit" })}`]);
    if (PM?.mangler) v.push(["pause", "Skriv til dem, hvis kommune er lukket", `${PM.mangler} har ikke fået besked`]);
    if (m.stoppet && !m.i_koe && !m.sendt) v.push(["mandag", "Mandagsmailen er stoppet", `Den bliver ikke sendt ${mailHvornaar()}`]);
    else if (!m.sendt && !mailSet() && Date.parse(m.kl7) - Date.now() < 40 * 36e5) v.push(["mandag", "Se mandagsmailen", `Den bliver sendt ${mailHvornaar()} kl. 7`]);
    if (O.feedback.nye) v.push(["feedback", O.feedback.nye === 1 ? "Læs en ny besked fra en læser" : `Læs ${O.feedback.nye} nye beskeder fra læsere`]);
    if (O.fotos.nye) v.push(["fotos", O.fotos.nye === 1 ? "Se et nyt læserfoto" : `Se ${O.fotos.nye} nye læserfotos`]);
    if (retur) v.push(["vis-retur", retur === 1 ? "Ret en e-mail, der kom retur" : `Ret ${retur} e-mails, der kom retur`]);
    if (nye) v.push(["vis-uden", nye === 1 ? "Invitér en læser uden konto" : `Invitér ${nye} læsere uden konto`]);
    $("#venter").innerHTML = v.length ? `<ul class="r-l">${v.map((x) => raekke(...x)).join("")}</ul>` : '<p class="r-intet">Intet venter på dig</p>';
    $("#tael").hidden = !v.length; $("#tael").innerHTML = `${v.length}<span class="a-skjult"> venter</span>`;
    const l = O.laesere, top = Math.max(1, ...l.pr_dag.map((d) => d.n));
    $("#tal").innerHTML = `<div class="r-tal"><div><b>${l.uge}</b><span>sidste 7 dage</span></div><div><b>${l.ialt}</b><span>læsere i alt</span></div><div><b>${O.besoeg.i_dag}</b><span>besøg i dag</span></div></div>`
      + `<div class="r-soejler" role="img" aria-label="Nye læsere pr. dag i 14 dage: ${l.pr_dag.map((d) => `${dato(d.d)} ${d.n}`).join(", ")}">${l.pr_dag.map((d) => `<i style="height:${Math.round(100 * d.n / top)}%" title="${dato(d.d)}: ${d.n}"></i>`).join("")}</div><div class="r-akse"><span>${dato(l.pr_dag[0].d)}</span><span>${l.i_dag} i dag</span></div>`;
    $("#kilder-boks").hidden = !l.kilder.length;
    $("#kilder").innerHTML = l.kilder.map((k) => `<li style="display:flex;justify-content:space-between;gap:16px;padding:12px 0"><b>${esc(kilde(k.navn))}</b><em>${k.n}</em></li>`).join("");
  }
  const KILDER = { direkte: "Direkte", google: "Google", facebook: "Facebook", mail: "Mandagsmailen", kommune: "En kommuneside", ven: "Delt af en ven", "instagram.com": "Instagram", "min-avis": "Min avis" };
  // Hos den enkelte læser står kilden, som den blev gemt ("www.google.com", "min-avis|pakke=pro")
  const kilde = (k) => { k = String(k).split("|")[0].trim(); const g = /(^|\.)google\./.test(k) ? "google" : /(^|\.)facebook\.com$|^fb(-del)?$/.test(k) ? "facebook" : k === "mm" ? "mail" : k; return KILDER[g] || (/^stregen/.test(g) ? `Filmen (${g})` : g); };

  // ---------- Forsiden: de næste udgaver ----------
  // Robotten lægger udgaverne tre dage frem (avis/udgaver.mjs). Her kan de to øverste sager byttes, til udgaven begynder.
  // F: { basis, byt, version, valg, sager, idag }. byt er hele sættet; "foer" er robottens valg, så det kan sættes tilbage
  let A = null, F = null;
  const BYTIKON = ikon("M7.500 4.500 4 8l3.500 3.500M4 8h13M16.500 12.500 20 16l-3.500 3.500M20 16H7"), FELT = { top: "Øverst", ny: "Nummer 2" };
  const hentFil = async (f) => { const r = await fetch(`../assets/${f}`, { cache: "no-cache" }).catch(() => null); if (!r?.ok) throw new Error("Avisen kunne ikke hentes. Prøv igen om lidt."); return r.json(); };
  const hentForside = async () => {
    const [a, u, d, s] = await Promise.all([import("./avisen.js"), hentFil("udgaver.json"), hentFil("avis.json"), api("admin/udgaver.php")]);
    A = a; F = { basis: u.udgaver, sager: new Map(d.sager.map((x) => [x.i, x])), idag: d.idag, ...s };
  };
  const udgaver = () => A.medByt(F.basis, F.byt, (i) => F.sager.has(i));
  const klok = (fra) => `kl. ${+fra.slice(11, 13)}`;
  const dagNavn = (d) => { const x = A.dageFra(d, idag()); return x === 0 ? "I dag" : x === 1 ? "I morgen" : stort(langDag(d)); };
  const naarKort = (fra) => { const x = dagNavn(fra.slice(0, 10)); return `${x.startsWith("I ") ? x.toLowerCase() : som(fra.slice(0, 10), { weekday: "long" })} ${klok(fra)}`; };
  const erByttet = (fra, f) => { const r = F.byt[fra]; return !!r?.[f] && r[f] !== r.foer?.[f]; };
  const sagen = (s, over, meta, attr, mere = "") => { const i = `${s?.b ? `<img src="../${esc(s.b)}" width="76" height="76" loading="lazy" alt="">` : '<i class="r-uden"></i>'}<span>${over ? `<small>${over}</small>` : ""}<b>${esc(s ? A.sat(s.t) : "Vælg en sag")}</b>${meta ? `<small>${meta}</small>` : ""}</span>`;
    return attr ? `<li><button class="r-sag" type="button" ${attr}>${i}${mere}</button></li>` : `<li><div class="r-sag r-fast">${i}</div></li>`; };
  const sagMeta = (s) => (s ? esc(`${s.o} ${A.kortDag(s.d, F.idag)}`) : "");
  function visForside() {
    const t = A.danskTid(), alle = udgaver(), nu = A.udgaveNu(alle, t), dage = new Map();
    for (const u of alle.filter((x) => x.fra > t)) dage.set(u.fra.slice(0, 10), [...(dage.get(u.fra.slice(0, 10)) || []), u]);
    const kort = (u, fast) => `<article class="r-udg"><div class="r-udg-h"><h3>${stort(klok(u.fra))}<small>${esc(u.navn)}</small></h3><button class="r-link" type="button" data-g="forside" data-fra="${u.fra}" aria-label="Se forsiden ${naarKort(u.fra)}">Se forsiden</button></div><ul class="r-l">${["top", "ny"].map((f) => {
      const s = F.sager.get(u[f]); return !s && fast ? "" : sagen(s, FELT[f] + (erByttet(u.fra, f) ? ' · <span class="r-merke" style="display:inline">Byttet af dig</span>' : ""), sagMeta(s), fast ? "" : `data-g="byt" data-fra="${u.fra}" data-f="${f}"`, BYTIKON); }).join("")}</ul></article>`;
    $("#udgaver").innerHTML = (nu ? `<h2 class="a-afsnit">På forsiden nu</h2>${kort(nu, true)}` : "")
      + ([...dage].map(([d, l]) => `<div class="r-afsnit"><h2 class="a-afsnit">${dagNavn(d)}</h2>${l.map((u) => kort(u)).join("")}</div>`).join("") || '<p class="r-graa" style="padding-top:28px">Der er ingen nye udgaver endnu. De kommer, når robotten har kørt.</p>');
  }
  // Hvor en sag står i de udgaver, der kommer, og de sager, der har stået der før: en sag er kun ny én gang
  const pladser = () => { const t = A.danskTid(), paa = new Map(), brugt = new Set(); for (const u of udgaver()) for (const f of ["top", "ny"]) if (u[f]) u.fra > t ? paa.set(u[f], { fra: u.fra, f }) : brugt.add(u[f]); return { paa, brugt }; };
  let B = null; // det, der byttes: { fra, f }
  function visByt(fra, f) {
    B = { fra, f }; const o = erByttet(fra, f) ? F.byt[fra].foer?.[f] : null, s = o && F.sager.get(o);
    ark("byt", f === "top" ? "Byt tophistorien" : "Byt nummer 2", `<p class="r-graa">${stort(naarKort(fra))}</p>${s ? `<h3>Robottens valg</h3><ul class="r-l">${sagen(s, "", sagMeta(s), `data-g="byt-til" data-id="${esc(o)}"`)}</ul>` : ""}`
      + `<div class="r-soeg" style="margin-top:20px"><label class="a-skjult" for="byt-soeg">Søg i alle sager</label>${ikon("M10.500 17.500a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.700 15.700 20.500 20.500")}<input id="byt-soeg" type="search" placeholder="Søg i alle sager" autocomplete="off"></div><ul class="r-l" id="byt-liste" style="margin-top:8px"></ul>`);
    visKandidater();
  }
  function visKandidater() {
    const { fra, f } = B, q = $("#byt-soeg").value.trim().toLowerCase().split(/\s+/).filter(Boolean), { paa, brugt } = pladser(), nu = F.sager.get(udgaver().find((u) => u.fra === fra)?.[f]);
    // Kan sagen ikke bruges her, siger rækken hvorfor. Uden søgning vises kun dem, der kan
    const nej = (s) => { const p = paa.get(s.i); return f === "top" && !s.b ? "Har intet billede" : brugt.has(s.i) ? "Har været på forsiden" : p && (!nu || (p.f === "top" && !nu.b)) ? `Står øverst ${naarKort(p.fra)}` : ""; };
    const l = (q.length ? [...F.sager.values()].filter((s) => s.s !== "kommer" && q.every((o) => `${s.t} ${s.u} ${s.x}`.toLowerCase().includes(o))).sort((a, b) => (a.d < b.d ? 1 : -1)) : F.valg.map((i) => F.sager.get(i)).filter((s) => s && !nej(s))).filter((s) => s !== nu);
    const ledige = [...l.filter((s) => !paa.has(s.i)), ...l.filter((s) => paa.has(s.i))].slice(0, 40);
    $("#byt-liste").innerHTML = ledige.map((s) => { const n = nej(s), p = paa.get(s.i); return sagen(s, "", n ? esc(n) : sagMeta(s) + (p ? ` · <span class="r-merke" style="display:inline">Bytter plads med ${naarKort(p.fra)}</span>` : ""), `data-g="byt-til" data-id="${esc(s.i)}"${n ? " disabled" : ""}`); }).join("") || `<li class="r-graa" style="padding:20px 0">${q.length ? "Ingen sager passer til søgningen" : "Der er ingen flere sager lige nu"}</li>`;
  }
  async function bytTil(id) {
    const { fra, f } = B, ny = structuredClone(F.byt), gl = udgaver().find((u) => u.fra === fra)?.[f], p = pladser().paa.get(id);
    const saet = (fra, f, id) => {
      const r = (ny[fra] ||= {}), b = F.basis.find((u) => u.fra === fra)?.[f], foer = r.foer?.[f] ?? b;
      // Har robotten allerede bygget byttet ind, skal dens gamle valg skrives; ellers er det nok at fjerne byttet
      if (id === foer && id === b) { delete r[f]; if (r.foer) delete r.foer[f]; } else { r[f] = id; if (foer) (r.foer ||= {})[f] = foer; }
      if (!r.top && !r.ny) delete ny[fra];
    };
    saet(fra, f, id); if (p && gl) saet(p.fra, p.f, gl);
    try { Object.assign(F, await api("admin/udgaver.php", { handling: "gem", byt: ny, version: F.version })); }
    catch (e) { if (e.status === 409) { await hentForside(); visForside(); luk(); } throw e; }
    luk(); visForside(); $(`#udgaver [data-fra="${fra}"][data-f="${f}"]`)?.focus({ preventScroll: true });
    besked(p && gl ? `Byttet. Den gamle sag står nu ${naarKort(p.fra)}` : "Byttet");
  }

  // ---------- Læsere ----------
  // Kommunerne er skrevet frit ("Kbh", "Københavns Kommune"), så søgningen på København skal også finde dem
  const soegetekst = (a) => `${a.email} ${a.kommuner} ${/\b(kbh|cph|k(ø|oe|o)benhavns?)\b/i.test(a.kommuner) ? "københavn" : ""} ${a.rolle}`.toLowerCase();
  const paaListen = () => { const q = $("#soeg").value.trim().toLowerCase().split(/\s+/).filter(Boolean); return L.filter((a) => (q.length && filter === "alle" ? true : FILTRE[filter][1](a)) && q.every((o) => soegetekst(a).includes(o))); };
  const laeserMeta = (a) => [a.kommuner || "Ingen kommune", a.mail_fejl && a.status !== "afmeldt" ? "Mails kommer retur" : NAVN[a.status] || a.status, a.pakke ? (a.pakke === "pro" ? "Pro" : "Plus") : ""].filter(Boolean).join(" · ");
  function visLaesere() {
    const l = paaListen(), kan = l.filter(kanInviteres);
    $("#chips").innerHTML = Object.entries(FILTRE).map(([k, [t, f]]) => [k, t, L.filter(f).length]).filter(([k, , x]) => x || k === "alle" || k === filter).map(([k, t, x]) => `<button class="a-pille" type="button" data-g="filter" data-v="${k}" aria-pressed="${k === filter}">${t} <i>${x}</i></button>`).join("");
    $("#liste").innerHTML = l.slice(0, laengde).map((a) => raekke("laeser", a.email, laeserMeta(a), "", ` data-id="${a.id}"`)).join("");
    $("#liste-tom").hidden = !!l.length; $("#liste-tom").textContent = $("#soeg").value.trim() ? "Ingen læsere passer til søgningen" : "Ingen her";
    $("#flere").hidden = l.length <= laengde;
    $("#invit").hidden = filter !== "uden" || !kan.length;
    $("#invit button").textContent = kan.length === 1 ? "Invitér den ene på listen" : `Invitér alle ${Math.min(200, kan.length)} på listen`;
  }
  const vaelgFilter = (f) => { filter = f; laengde = 40; $("#soeg").value = ""; visLaesere(); };
  const visLaeser = (id) => {
    const a = L.find((x) => +x.id === +id); if (!a) return luk();
    const v = a.pakke || "gratis";
    ark("laeser", a.email, `<p class="r-graa">${[NAVN[a.status] || a.status, `tilmeldt ${dato(a.oprettet)}`, a.sidst_inde ? `sidst inde ${dato(a.sidst_inde)}` : "", a.rolle, a.kilde ? `fra ${kilde(a.kilde)}` : ""].filter(Boolean).map(esc).join(" · ")}</p>`
      + (kanInviteres(a) ? `<div class="r-knapper"><button class="a-knap" type="button" data-g="inviter" data-id="${a.id}">${a.status === "inviteret" ? "Send invitationen igen" : "Send invitation"}</button></div>` : "")
      + `<form id="laeser-form" data-id="${a.id}" novalidate><label class="r-felt">E-mail<input id="f-email" type="email" value="${esc(a.email)}" autocapitalize="off" autocomplete="off" spellcheck="false"></label>`
      + `<label class="r-felt">Kommuner<input id="f-kommuner" value="${esc(a.kommuner)}" autocomplete="off" placeholder="København, Aarhus"></label>`
      + (a.emner ? `<p class="r-graa" style="margin-top:12px">Emner: ${esc(a.emner)}</p>` : "")
      + `<div class="r-knapper" id="f-gem" hidden><button class="a-knap" type="submit">Gem ændringen</button></div></form>`
      + (a.status === "afmeldt" ? "" : `<p class="r-felt" id="p-navn">Pakke${a.pakke_gave ? ", givet uden betaling" : ""}</p><div class="r-valg" role="group" aria-labelledby="p-navn">${[["gratis", "Gratis"], ["plus", "Plus"], ["pro", "Pro"]].map(([k, t]) => `<button type="button" data-g="pakke" data-id="${a.id}" data-v="${k}" aria-pressed="${k === v}">${t}</button>`).join("")}</div>`)
      + `<ul class="r-l" style="margin-top:28px;border-top:1px solid var(--streg)">${a.status === "afmeldt" ? "" : raekke("retur", a.mail_fejl ? "Mails kommer frem igen" : "Mails kommer retur", a.mail_fejl ? "" : "Så sender vi ikke flere", "", ` data-id="${a.id}"`) + raekke("afmeld", "Afmeld", "", "", ` data-id="${a.id}"`)}${raekke("slet", "Slet helt", "", "", ` data-id="${a.id}"`)}</ul>`);
  };
  const inviter = async (ids, hvem) => {
    if (!(await ja(`Send invitation til ${hvem}?`, "De får en mail med et link, hvor de vælger en adgangskode.", ids.length === 1 ? "Send invitationen" : `Send ${ids.length} invitationer`))) return;
    besked("Sender …");
    const j = await api("admin/inviter.php", { ids });
    besked(n(j.sendt, "invitation er sendt", "invitationer er sendt") + (j.fejlede.length ? `. Kunne ikke sende til ${j.fejlede.join(", ")}` : ""), j.fejlede.length > 0);
    await hentLaesere(); if (hvad === "laeser") visLaeser(ids[0]);
  };

  // ---------- Mails ----------
  let M = null; // ugens mails: { uge, stoppet, liste: [{ id, email, emne, html, tekst, st, grund }] }
  function visMandag() {
    if (!O) return;
    const m = O.mail, naar = mailHvornaar(), knap = (g, t, stille) => `<button class="a-knap${stille ? " stille" : ""}" type="button" data-g="${g}">${t}</button>`;
    const st = m.sendt ? `Sendt til ${n(m.sendt, "læser", "læsere")}${m.i_koe ? `, ${m.i_koe} er på vej` : ""}` : m.i_koe ? `Sendes af sig selv ${naar} kl. 7 til ${n(m.i_koe, "læser", "læsere")}`
      : m.stoppet ? "Stoppet. Den bliver ikke sendt" : `Sendes af sig selv ${naar} kl. 7`;
    $("#mandag").innerHTML = `<h2>${stort(langDag(m.uge))}</h2><p>${st}</p><div class="r-knapper">${knap("mandag", m.stoppet && !m.i_koe && !m.sendt ? "Se og send den alligevel" : "Se mailen")}${m.sendt && !m.i_koe || (m.stoppet && !m.i_koe) ? "" : knap("stop", "Stop den", true)}</div>`;
  }
  let P = null, S = null, T = null, K = null; // push, spørgeskema, tip, pakker
  function visMails() {
    $("#mail-rk").innerHTML = (PM ? raekke("pause", "Besked til lukkede kommuner", PM.mangler ? `${PM.mangler} har ikke fået den` : "Sendt til alle") : "")
      + raekke("push", "Beskeder på telefonen", P ? (P.aktiv ? "Slået til" : "Slået fra") : "") + raekke("skema", "Spørgeskema i mandagsmailen", S ? `${S.aktiv ? "Slået til" : "Slået fra"} · ${S.svar} svar` : "") + raekke("tip", "Tip til lokale medier", T ? n(T.redaktioner.filter((r) => +r.aktiv).length, "medie", "medier") : "");
  }
  const kl7 = (uge) => (O && uge === O.mail.uge ? O.mail.kl7 : new Date(new Date(`${uge}T07:00:00`)).toISOString().replace(/\.\d+Z$/, "Z"));
  async function visUgen(uge = O.mail.uge) {
    ark("mandag", "Mandagsmailen", '<p class="r-graa" role="status">Laver ugens mails …</p>', true);
    const j = await api("admin/mandagsmail.php", { handling: "forhaand", uge });
    if (hvad !== "mandag") return;
    try { if (uge === O.mail.uge) localStorage.setItem("sv-red-mail", uge); } catch { /* uden lager huskes det ikke */ }
    M = { uge, stoppet: !!j.uge?.stoppet, liste: j.mails.map((m) => ({ id: m.a.id, email: m.a.email, ...m.mail, grund: m.spring, st: m.a.sendt ? "sendt" : m.a.planlagt ? "planlagt" : m.spring ? "spring" : "klar" })) };
    tegnUgen(); visIdag();
  }
  function tegnUgen() {
    const l = M.liste, t = (s) => l.filter((m) => m.st === s).length, faar = l.filter((m) => m.st !== "spring" && m.html), ikke = l.filter((m) => m.st === "spring" || m.st === "fejl"), klar = t("klar"), foer = Date.parse(kl7(M.uge)) > Date.now(), kan = klar + t("planlagt");
    const vises = faar.length ? faar : l.filter((m) => m.html);
    ark("mandag", stort(langDag(M.uge)), `<p class="r-graa">${faar.length ? `${n(faar.length, "læser får den", "læsere får den")}` : "Ingen får en mail i denne uge"}${t("sendt") ? `, ${t("sendt")} har fået den` : ""}</p>`
      + (klar && M.stoppet && foer ? `<div class="r-knapper"><button class="a-knap" type="button" data-g="send-kl7">Send ${n(klar, "mail", "mails")} ${som(M.uge, { weekday: "long" })} kl. 7</button></div>` : "")
      + (vises.length ? `<label class="r-felt">Se den, som læseren får den<select id="m-hvem">${vises.map((m) => `<option value="${m.id}">${esc(m.email)}</option>`).join("")}</select></label><p style="margin-top:16px;font-weight:600" id="m-emne"></p><iframe class="r-ramme" id="m-ramme" title="Mailen" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>` : "")
      + (ikke.length ? `<details><summary>${n(ikke.length, "læser får den ikke", "læsere får den ikke")}${NED}</summary><ul class="r-l">${ikke.map((m) => `<li style="padding:12px 0"><span><b>${esc(m.email)}</b><small>${esc(stort(m.grund || "Kunne ikke sendes"))}</small></span></li>`).join("")}</ul></details>` : "")
      + `<details><summary>Send den selv${NED}</summary><label class="r-felt" style="margin-top:4px">Mandag<input type="date" id="m-uge" value="${M.uge}"></label><div class="r-knapper"><button class="a-knap stille" type="button" data-g="send-nu"${kan ? "" : " disabled"}>${kan ? `Send ${n(kan, "mail", "mails")} nu` : "Ingen mails at sende"}</button></div></details>`, true);
    if (vises.length) visMail(vises[0].id);
  }
  const visMail = (id) => { const m = M.liste.find((x) => +x.id === +id); if (!m) return; $("#m-emne").textContent = m.emne; $("#m-ramme").srcdoc = m.html; };
  // Én mail ad gangen. Serveren husker, hvem der har fået ugens mail, så ingen får den to gange, heller ikke ved et nyt tryk
  async function sendUgen(senere) {
    const l = M.liste.filter((m) => m.st === "klar" || m.st === "fejl" || (!senere && m.st === "planlagt")), naar = `${langDag(M.uge)} kl. 7`;
    if (!l.length || !(await ja(`Send mandagsmailen til ${n(l.length, "læser", "læsere")}${senere ? ` ${naar}` : " nu"}?`, senere ? "Du kan stoppe den indtil da." : "Det kan ikke fortrydes.", senere ? "Send mandag kl. 7" : `Send ${n(l.length, "mail", "mails")} nu`))) return;
    const ku = $("#ark").querySelectorAll("button:not(.r-luk)"); for (const k of ku) k.disabled = true;
    let ok = 0, nej = 0;
    for (const [i, m] of l.entries()) {
      besked(`${senere ? "Lægger klar" : "Sender"} ${i + 1} af ${l.length} …`);
      try { const s = await api("admin/mandagsmail.php", { handling: senere ? "planlaeg" : "send", uge: M.uge, id: m.id, tid: kl7(M.uge), emne: m.emne, html: m.html, tekst: m.tekst }); m.st = senere && !s.allerede ? "planlagt" : "sendt"; ok++; }
      catch (e) { m.st = "fejl"; m.grund = e.message; nej++; }
    }
    await hentOverblik().catch(() => {}); if (hvad === "mandag") tegnUgen();
    besked(`${n(ok, "mail er", "mails er")} ${senere ? "lagt klar" : "sendt"}${nej ? `. ${nej} kunne ikke sendes` : ""}`, nej > 0);
  }
  const visPause = () => { if (!PM) return;
    ark("pause", "Besked til lukkede kommuner", `<p class="r-graa">${PM.mangler ? `${n(PM.mangler, "læser", "læsere")} har ikke fået besked om, at deres kommune er lukket for en tid` : "Alle har fået besked"}${PM.delvist ? `. ${PM.delvist} følger også en åben kommune og får den ikke` : ""}</p>`
      + `<div class="r-knapper">${PM.mangler ? `<button class="a-knap" type="button" data-g="pause-send">Send til ${n(PM.mangler, "læser", "læsere")}</button>` : ""}<button class="a-knap stille" type="button" data-g="pause-proeve">Send en prøve til mig</button></div>`
      + `<p style="margin-top:24px;font-weight:600">${esc(PM.mail.emne)}</p><iframe class="r-ramme" id="m-ramme" title="Mailen" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>`
      + (PM.modtagere.length ? `<details><summary>Hvem får den${NED}</summary><ul class="r-l">${PM.modtagere.map((m) => `<li style="padding:12px 0"><span><b>${esc(m.email)}</b><small>${esc(m.kommuner)} · ${m.sendt ? `Sendt ${dato(m.sendt)}` : "Ikke sendt"}</small></span></li>`).join("")}</ul></details>` : ""), true);
    $("#m-ramme").srcdoc = PM.mail.html; };
  const visPush = () => ark("push", "Beskeder på telefonen", `<p class="r-graa">${n(P.personer, "læser har", "læsere har")} sagt ja til beskeder. ${P.aktiv ? "De får højst én, hver gang avisen bliver opdateret" : "Der bliver ikke sendt nogen, før du slår det til"}${P.sidst_sendt ? `. Sidst sendt ${dato(P.sidst_sendt)}` : ""}</p><div class="r-knapper"><button class="a-knap" type="button" data-g="push-aktiv">${P.aktiv ? "Slå fra" : "Slå til"}</button>${P.aktiv ? '<button class="a-knap stille" type="button" data-g="push-koer">Send de nye nu</button>' : ""}</div>`);
  // Navnene skal passe med avis/spoergeskema.mjs
  const SP = {
    brug: ["Hvad bruger du Sagsvagt til?", { mandagsmail: "Mandagsmailen", minavis: "Min avis", forside: "Forsiden og sagerne", soeg: "Søgningen", kort: "Kort eller mødekalender", push: "Beskeder på telefonen", andet: "Andet" }],
    hyppighed: ["Hvor tit læser du mandagsmailen?", { hver_uge: "Hver uge", par_gange: "Et par gange om måneden", sjaeldent: "Sjældnere", aldrig: "Aldrig eller får den ikke" }],
    rammer: ["Hvor godt rammer sagerne? (1-5)", null], hjulpet: ["Har Sagsvagt hjulpet dig med noget konkret?", { ja: "Ja", nej: "Nej", ved_ikke: "Ved ikke" }], anbefal: ["Anbefale til en ven eller kollega (0-10)", null],
    rolle: ["Hvad passer bedst på dig?", { borger: "Borger", politiker: "Lokalpolitiker", journalist: "Journalist", forening: "Forening eller organisation", kommune: "Ansat i en kommune", erhverv: "I en virksomhed", andet: "Andet" }],
    betale: ["Højst betale om måneden", { nej: "Intet, ville stoppe", under_30: "Under 30 kr.", "30_59": "30-59 kr.", "60_99": "60-99 kr.", "100_plus": "100 kr. eller mere" }] };
  const visSkema = () => ark("skema", "Spørgeskema i mandagsmailen", `<p class="r-graa">${n(S.vist, "læser har", "læsere har")} fået det, og ${S.svar} har svaret. ${S.kan_faa} kan få det i næste mail</p><div class="r-knapper"><button class="a-knap${S.aktiv ? " stille" : ""}" type="button" data-g="skema-aktiv">${S.aktiv ? "Slå fra" : "Slå til"}</button></div>`
    + (S.svar ? Object.entries(SP).map(([k, [t, navne]]) => { const o = S.optalt[k] || {}, nk = navne ? Object.keys(navne) : Object.keys(o).sort((a, b) => a - b), sum = Object.values(o).reduce((a, b) => a + b, 0), snit = !navne && sum ? Object.entries(o).reduce((a, [x, y]) => a + x * y, 0) / sum : null;
      return `<h3>${esc(t)}${snit != null ? ` · gennemsnit ${snit.toFixed(1).replace(".", ",")}` : ""}${k === "anbefal" && S.nps != null ? ` · NPS ${S.nps}` : ""}</h3><div class="r-svar">${nk.map((x) => `<span>${esc(navne ? navne[x] : x)}</span><b>${o[x] || 0}</b>`).join("")}</div>`; }).join("")
      + (S.tekster.length ? `<h3>Det, de skrev</h3><ul class="r-post">${S.tekster.map((x) => `<li><small class="r-graa">${dato(x.tid)}${x.rolle ? ` · ${esc(SP.rolle[1][x.rolle] || x.rolle)}` : ""} · ${x.email ? esc(x.email) : "vil ikke kontaktes"}</small>${x.hjulpet ? `<p>${esc(x.hjulpet)}</p>` : ""}${x.mangler ? `<p><b>Mangler:</b> ${esc(x.mangler)}</p>` : ""}</li>`).join("")}</ul>` : "") : ""));
  const visTip = () => ark("tip", "Tip til lokale medier", `${T.redaktioner.length ? `<ul class="r-l">${T.redaktioner.map((r) => raekke("tip-en", r.navn, `${T.kommuner[r.kommune] || r.kommune} · ${+r.aktiv ? n(+r.sendt || 0, "mail sendt", "mails sendt") : "Stoppet"}`, "", ` data-id="${r.id}"`)).join("")}</ul>` : '<p class="r-graa">Et medie får en mail, når der er nye sager fra deres kommune</p>'}`
    + `<h3>Tilføj et medie</h3><form id="tip-form" novalidate><label class="r-felt">Navn<input id="t-navn" autocomplete="off"></label><label class="r-felt">Kommune<select id="t-kommune"><option value="">Vælg</option>${Object.entries(T.kommuner).sort((a, b) => a[1].localeCompare(b[1], "da")).map(([s, x]) => `<option value="${esc(s)}">${esc(x)}</option>`).join("")}</select></label><label class="r-felt">E-mails, adskilt med komma<input id="t-mod" autocapitalize="off" autocomplete="off"></label><div class="r-knapper"><button class="a-knap" type="submit">Tilføj</button></div></form>`);
  const tipR = (id) => T.redaktioner.find((r) => +r.id === +id);
  const visTipEn = (id) => { const r = tipR(id); if (!r) return visTip(); ark("tip-en", r.navn, `<p class="r-graa">${esc(T.kommuner[r.kommune] || r.kommune)} · ${esc(r.modtagere)}${r.sidst_sendt ? ` · sidst ${dato(r.sidst_sendt)}` : ""}</p><ul class="r-l">${raekke("tip-se", "Se mailen", "", "", ` data-id="${id}"`)}${raekke("tip-proeve", "Send en prøve til mig", "", "", ` data-id="${id}"`)}${raekke("tip-aktiv", +r.aktiv ? "Stop" : "Start igen", "", "", ` data-id="${id}"`)}${raekke("tip-slet", "Slet", "", "", ` data-id="${id}"`)}</ul>`); };

  // ---------- Mere ----------
  function visMere() {
    if (!O) return;
    $("#mere-rk").innerHTML = raekke("feedback", "Beskeder fra læsere", "", O.feedback.ialt) + raekke("fotos", "Læserfotos", O.fotos.nye ? n(O.fotos.nye, "nyt", "nye") : "") + raekke("pakker", "Plus og Pro") + raekke("gave", "Giv en gratis pakke") + raekke("import", "Læg læsere ind fra en mail")
      + linkraekke("erhverv-admin.html", "Erhvervskunder") + linkraekke("saelg.html", "Send til en erhvervskunde") + linkraekke("../index.html", "Avisen") + linkraekke("./", "Min avis")
      + `<li><button type="button" id="nat" aria-pressed="false"><span><b>Nattilstand</b></span><em></em></button></li>` + raekke("logud", "Log ud");
    const k = $("#nat"), vis = () => { const p = R.dataset.tema === "nat"; k.setAttribute("aria-pressed", p); $("em", k).textContent = p ? "Til" : "Fra"; };
    k.onclick = () => { R.dataset.tema = R.dataset.tema === "nat" ? "dag" : "nat"; $("meta[name=theme-color]").content = R.dataset.tema === "nat" ? "#0E0F14" : "#F4F0E9"; try { localStorage.setItem("sv-tema", R.dataset.tema); } catch { /* huskes ikke */ } vis(); }; vis();
  }
  const INDTRYK = { godt: "Godt", blandet: "Blandet", daarligt: "Dårligt" };
  const visFeedback = async () => {
    ark("feedback", "Beskeder fra læsere", henter);
    const l = (await api("admin/feedback.php")).feedback || []; if (hvad !== "feedback") return;
    ark("feedback", "Beskeder fra læsere", l.length ? `<ul class="r-post">${l.map((f) => `<li><small class="r-graa">${[dato(f.oprettet), INDTRYK[f.vurdering] || f.vurdering, f.side].filter(Boolean).map(esc).join(" · ")}</small><p>${esc(f.tekst)}</p>${f.email && +f.kontakt ? `<p><a class="r-link" style="text-decoration:underline" href="mailto:${esc(f.email)}?subject=${encodeURIComponent("Din besked til Sagsvagt")}">Svar ${esc(f.email)}</a></p>` : `<small class="r-graa">${f.email ? `${esc(f.email)} vil ikke kontaktes` : "Kontoen er slettet"}</small>`}</li>`).join("")}</ul>` : '<p class="r-graa">Ingen endnu</p>');
    if (O.feedback.nye) await hentOverblik({ handling: "set" });
  };
  const FOTO = { ny: "Ny", godkendt: "Godkendt", afvist: "Afvist" };
  const visFotos = async () => {
    if (hvad !== "fotos") ark("fotos", "Læserfotos", henter);
    const l = (await api("admin/fotos.php")).fotos || []; if (hvad !== "fotos") return;
    ark("fotos", "Læserfotos", l.length ? `<ul class="r-post">${l.map((f) => `<li><small class="r-graa">${[dato(f.oprettet), FOTO[f.status] || f.status, f.navn, f.email, f.sted].filter(Boolean).map(esc).join(" · ")}${f.sag ? ` · <a href="../sag/${esc(f.sag)}.html" target="_blank" rel="noopener" style="text-decoration:underline">Sagen</a>` : ""}</small>${f.tekst ? `<p>${esc(f.tekst)}</p>` : ""}<div class="foto"></div><div class="r-knapper" style="margin-top:14px"><button class="a-pille" type="button" data-g="foto-se" data-id="${f.id}">Se billedet</button>${f.status === "godkendt" ? "" : `<button class="a-pille" type="button" data-g="foto-ja" data-id="${f.id}">Godkend</button>`}${f.status === "afvist" ? "" : `<button class="a-pille" type="button" data-g="foto-nej" data-id="${f.id}">Afvis</button>`}</div></li>`).join("")}</ul><p class="r-graa">Et godkendt foto kommer først på siden, når Claude har lagt det ind</p>` : '<p class="r-graa">Ingen endnu</p>');
  };
  const visPakker = () => {
    const b = K.betalende.filter((r) => !r.gave), sum = b.reduce((s, r) => s + r.pris, 0), k = K.kort || {}, navn = (p) => K.pakker[p]?.navn || p;
    const betaling = (r) => { const x = r.betaling; return x ? `${x.metode || "MobilePay"}${x.test ? " (test)" : ""}, ${x.betalt_til ? `betalt til ${x.betalt_til}` : `første træk ${x.foerste_traek}`}${x.fejl ? `, ${x.fejl} afvist` : ""}` : `Faktura${r.faktura_til ? ` til ${r.faktura_til}` : ""}`; };
    ark("pakker", "Plus og Pro", `<p class="r-graa">${n(b.length, "læser betaler", "læsere betaler")}, i alt ${sum} kr. om måneden. Man kan ${K.aaben ? "" : "ikke "}bestille lige nu</p><div class="r-knapper"><button class="a-knap stille" type="button" data-g="pakker-aaben">${K.aaben ? "Luk for bestilling" : "Åbn for bestilling"}</button>${b.length ? '<button class="a-knap stille" type="button" data-g="pakker-csv">Hent liste til fakturaer</button>' : ""}</div>`
      + (b.length ? `<ul class="r-l" style="margin-top:20px">${b.map((r) => `<li style="padding:14px 0"><span><b>${esc(r.email)}</b><small>${esc(`${navn(r.pakke)}, ${r.pris} kr. fra ${r.pakke_fra || ""} · ${betaling(r)}${r.pakke_slut ? ` · opsagt, slutter ${r.pakke_slut}` : ""}`)}</small></span></li>`).join("")}</ul>` : "")
      + `<h3>MobilePay</h3><p class="r-graa" style="margin-top:6px">${!k.sat_op ? "Ikke sat op endnu" : `${k.slaaet_til ? "Slået til" : "Slået fra. Nye bestillinger betales med faktura"}${k.test ? ". Kører i testmiljøet" : ""}${k.slaaet_til && !k.webhook ? ". Webhooken er ikke registreret" : ""}. Trukket denne måned: ${(k.denne_maaned?.sum || 0) / 100} kr.${k.fejl ? ` Seneste fejl: ${esc(k.fejl)}` : ""}${k.koersel ? ` Kørt nu: ${esc(k.koersel.sprunget_over || `${k.koersel.trukket || 0} sendt til MobilePay`)}${k.koersel.fejl?.length ? `, fejl: ${esc(k.koersel.fejl.join("; "))}` : ""}` : ""}`}</p>`
      + (k.sat_op ? `<div class="r-knapper"><button class="a-knap stille" type="button" data-g="mp-aktiv">${k.slaaet_til ? "Slå MobilePay fra" : "Slå MobilePay til"}</button><button class="a-knap stille" type="button" data-g="mp-traek">Træk forfaldne nu</button></div>` : ""));
  };
  const visGave = () => ark("gave", "Giv en gratis pakke", `<form id="gave-form" novalidate><label class="r-felt" style="margin-top:4px">E-mail<input id="g-email" type="email" autocapitalize="off" autocomplete="off" spellcheck="false"></label><p class="r-felt" id="g-p">Pakke</p><div class="r-valg" role="group" aria-labelledby="g-p"><button type="button" data-g="gave-valg" data-v="pro" aria-pressed="true">Pro</button><button type="button" data-g="gave-valg" data-v="plus" aria-pressed="false">Plus</button></div><label class="r-felt">Note til dig selv<input id="g-note" autocomplete="off"></label><div class="r-knapper"><button class="a-knap" type="submit">Giv pakken</button></div></form>`
    + (K.gaver.length ? `<h3>Har fået en</h3><ul class="r-l">${K.gaver.map((g) => raekke("gave-fjern", g.email, [K.pakker[g.pakke]?.navn || g.pakke, g.note, g.brugt ? `givet ${dato(g.brugt)}` : +g.konto ? "mangler at bekræfte e-mailen" : "ikke oprettet endnu"].filter(Boolean).join(" · "), "", ` data-v="${esc(g.email)}"`)).join("")}</ul>` : ""));
  const visImport = () => ark("import", "Læg læsere ind fra en mail", '<form id="import-form" novalidate><label class="r-felt" style="margin-top:4px">Indsæt e-mails eller hele tabellen fra tilmeldingsmailen<textarea id="i-tekst"></textarea></label><div class="r-knapper"><button class="a-knap" type="submit">Læg ind</button></div></form>');
  const csv = () => {
    const l = [["E-mail", "Pakke", "Pris pr. måned inkl. moms", "Fra", "Betaling", "Faktura til", "Kommuner"], ...K.betalende.filter((r) => !r.gave).map((r) => [r.email, K.pakker[r.pakke]?.navn || r.pakke, r.pris, (r.pakke_fra || "") + (r.pakke_slut ? ` (opsagt, slutter ${r.pakke_slut})` : ""), r.betaling ? `MobilePay${r.betaling.betalt_til ? `, betalt til ${r.betaling.betalt_til}` : ""}` : "Faktura", r.faktura_til || "", r.kommuner])];
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["\ufeff" + l.map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" })), download: `sagsvagt-plus-pro-${idag().slice(0, 7)}.csv` }); a.click();
  };
  // Et ark, hvis data hentes, når det åbnes
  const hentOgVis = async (navn, titel, hent, vis) => { ark(navn, titel, henter); await hent(); if (hvad === navn) vis(); visMails(); };
  const pakker = async (d) => { K = await api("admin/pakker.php", d); };
  const tip = async (d) => { const j = await api("admin/tips.php", d); if (j.redaktioner) T = j; return j; };

  // ---------- Handlinger ----------
  const status = async (id, handling, mere, tekst) => { await api("admin/status.php", { id: +id, handling, ...mere }); besked(tekst); await Promise.all([hentLaesere(), hentOverblik()]); };
  const G = {
    byt: (k) => visByt(k.dataset.fra, k.dataset.f), "byt-til": (k) => bytTil(k.dataset.id),
    forside: (k) => ark("forside", stort(naarKort(k.dataset.fra)), `<iframe class="r-ramme" style="margin-top:4px;height:min(74dvh,760px)" name="sv-proeve" title="Forsiden" src="../index.html?udgave=${k.dataset.fra}"></iframe>`),
    luk, start: async () => { await api("admin/start.php"); $("#login-besked").textContent = "Har redaktionens e-mail ingen konto endnu, er der sendt en invitation til den."; },
    "avis-gammel": () => besked("Skriv til Claude i samtalen Sagsvagt, så bliver robotten tjekket."),
    pause: visPause, mandag: () => visUgen(), feedback: visFeedback, fotos: visFotos,
    "vis-retur": () => { vaelgFilter("retur"); location.hash = "laesere"; }, "vis-uden": () => { vaelgFilter("uden"); location.hash = "laesere"; },
    filter: (k) => vaelgFilter(k.dataset.v), flere: () => { laengde += 100; visLaesere(); }, laeser: (k) => visLaeser(k.dataset.id),
    inviter: (k) => { const a = L.find((x) => +x.id === +k.dataset.id); return inviter([+a.id], a.email); },
    "inviter-alle": () => { const l = paaListen().filter(kanInviteres).slice(0, 200); return inviter(l.map((a) => +a.id), l.length === 1 ? l[0].email : `${l.length} læsere`); },
    retur: async (k) => { const a = L.find((x) => +x.id === +k.dataset.id); await status(a.id, "mail_fejl", { til: !a.mail_fejl }, a.mail_fejl ? "Der bliver sendt mails igen" : "Der bliver ikke sendt flere mails"); visLaeser(a.id); },
    afmeld: async (k) => { const a = L.find((x) => +x.id === +k.dataset.id); if (await ja(`Afmeld ${a.email}?`, "De får ingen mails og kan ikke logge ind. Efter 30 dage bliver de slettet.", "Afmeld")) { await status(a.id, "afmeld", {}, `${a.email} er afmeldt`); luk(); } },
    slet: async (k) => { const a = L.find((x) => +x.id === +k.dataset.id); if (await ja(`Slet ${a.email} helt?`, "Kontoen og alt om læseren forsvinder. Det kan ikke fortrydes.", "Slet helt")) { await status(a.id, "slet", {}, `${a.email} er slettet`); luk(); } },
    pakke: async (k) => {
      const a = L.find((x) => +x.id === +k.dataset.id), til = k.dataset.v, navn = til === "pro" ? "Pro" : "Plus"; if (til === (a.pakke || "gratis")) return;
      if (til === "gratis") {
        if (!(await ja(`Sæt ${a.email} til Gratis?`, "De beholder kun deres første kommune.", "Sæt til Gratis"))) return;
        await pakker(a.pakke_gave ? { handling: "gave_fjern", email: a.email } : { handling: "saet", id: +a.id, pakke: "gratis" });
      } else {
        const s = await spoerg(`Giv ${a.email} ${navn}?`, "", [["Gratis for dem", "gave"], ["De skal betale", "saet"]]); if (!s) return;
        if (s === "saet" && a.pakke_gave) await pakker({ handling: "gave_fjern", email: a.email });
        await pakker(s === "gave" ? { handling: "gave", email: a.email, pakke: til, note: "" } : { handling: "saet", id: +a.id, pakke: til });
      }
      await hentLaesere(); visLaeser(a.id); besked(til === "gratis" || L.find((x) => +x.id === +a.id)?.pakke === til ? "Pakken er skiftet" : "De får pakken, når de har bekræftet deres e-mail");
    },
    stop: async () => { if (!(await ja("Stop mandagsmailen?", `Ingen får den ${mailHvornaar()}. Du kan stadig sende den selv bagefter.`, "Stop den"))) return; await api("admin/mandagsmail.php", { handling: "fortryd", uge: O.mail.uge }); await hentOverblik(); besked("Mandagsmailen er stoppet"); },
    "send-kl7": () => sendUgen(true), "send-nu": () => sendUgen(false),
    "pause-proeve": async () => { const j = await api("admin/pausemail.php", { handling: "proeve" }); besked(`Prøven er sendt til ${j.til}`); },
    "pause-send": async (k) => { if (!(await ja(`Send beskeden til ${n(PM.mangler, "læser", "læsere")}?`, "Det kan ikke fortrydes. Ingen får den to gange.", `Send ${n(PM.mangler, "mail", "mails")}`))) return; k.disabled = true; besked("Sender …"); try { const j = await api("admin/pausemail.php", { handling: "send" }); besked(`${n(j.sendt, "mail er sendt", "mails er sendt")}${j.fejl ? `. ${j.fejl} kunne ikke sendes` : ""}`, j.fejl > 0); } finally { await hentPause(); if (hvad === "pause") visPause(); } },
    push: () => hentOgVis("push", "Beskeder på telefonen", async () => { P = await api("admin/push.php", { handling: "status" }); }, visPush),
    "push-aktiv": async () => { if (!P.aktiv && !(await ja("Slå beskeder til?", `${n(P.personer, "læser", "læsere")} får en besked på telefonen, når der er nye sager til dem.`, "Slå til"))) return; P = await api("admin/push.php", { handling: "aktiv", til: !P.aktiv }); visPush(); visMails(); },
    "push-koer": async () => { P = await api("admin/push.php", { handling: "koer" }); visPush(); besked(P.koersel?.koert ? `${n(P.koersel.sendt || 0, "besked er sendt", "beskeder er sendt")}` : "Der var intet nyt at sende"); },
    skema: () => hentOgVis("skema", "Spørgeskema i mandagsmailen", async () => { S = await api("admin/spoergeskema.php", { handling: "status" }); }, visSkema),
    "skema-aktiv": async () => { S = await api("admin/spoergeskema.php", { handling: "aktiv", til: !S.aktiv }); visSkema(); visMails(); },
    tip: () => hentOgVis("tip", "Tip til lokale medier", () => tip({}), visTip), "tip-en": (k) => visTipEn(k.dataset.id),
    "tip-se": async (k) => { const r = tipR(k.dataset.id), j = await tip({ handling: "forhaand", id: +r.id }); if (!j.mail) return besked("Der er ingen tip fra de sidste 14 dage"); ark("tip-mail", j.mail.emne, '<iframe class="r-ramme" id="m-ramme" title="Mailen" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>', true); $("#m-ramme").srcdoc = j.mail.html; },
    "tip-proeve": async (k) => { const j = await tip({ handling: "proeve", id: +k.dataset.id }); besked(j.ok ? `Prøven er sendt til ${j.sendt_til.join(", ")}` : "Der er ingen tip at sende"); },
    "tip-aktiv": async (k) => { const r = tipR(k.dataset.id); await tip({ handling: "gem", id: +r.id, navn: r.navn, kommune: r.kommune, modtagere: r.modtagere, aktiv: !+r.aktiv }); visTipEn(r.id); },
    "tip-slet": async (k) => { const r = tipR(k.dataset.id); if (await ja(`Slet ${r.navn}?`, "De får ikke flere tip.", "Slet")) { await tip({ handling: "slet", id: +r.id }); visTip(); } },
    "foto-se": async (k) => { const j = await api("admin/fotos.php", { handling: "vis", id: +k.dataset.id }); $(".foto", k.closest("li")).innerHTML = `<a href="${esc(j.data)}" download="${esc(j.fil)}"><img src="${esc(j.data)}" alt="Læserens foto. Tryk for at gemme det"></a>`; k.remove(); },
    "foto-ja": (k) => foto(k, "godkendt"), "foto-nej": (k) => foto(k, "afvist"),
    pakker: () => hentOgVis("pakker", "Plus og Pro", () => pakker({}), visPakker), "pakker-csv": csv,
    "pakker-aaben": async () => { if (!(await ja(K.aaben ? "Luk for bestilling?" : "Åbn for bestilling?", K.aaben ? "De, der har Plus eller Pro, beholder det." : "Så kan læserne bestille Plus og Pro, og du skal sende fakturaerne.", K.aaben ? "Luk" : "Åbn"))) return; await pakker({ handling: "aaben", til: !K.aaben }); visPakker(); },
    "mp-aktiv": async () => { const p = K.kort.slaaet_til; if (!(await ja(p ? "Slå MobilePay fra?" : "Slå MobilePay til?", p ? "Nye bestillinger betales med faktura. De aftaler, der findes, bliver stadig trukket." : "Nye bestillinger bliver trukket hver måned.", p ? "Slå fra" : "Slå til"))) return; await pakker({ handling: "betaling", til: !p }); visPakker(); },
    "mp-traek": async () => { if (!(await ja("Træk forfaldne betalinger nu?", "Beløbene bliver trukket hos læserne i MobilePay.", "Træk nu"))) return; await pakker({ handling: "traek" }); visPakker(); },
    gave: () => hentOgVis("gave", "Giv en gratis pakke", () => pakker({}), visGave),
    "gave-valg": (k) => { for (const b of k.parentNode.children) b.setAttribute("aria-pressed", b === k); },
    "gave-fjern": async (k) => { if (!(await ja(`Tag pakken fra ${k.dataset.v}?`, "De går tilbage til Gratis med deres første kommune.", "Tag den tilbage"))) return; await pakker({ handling: "gave_fjern", email: k.dataset.v }); await hentLaesere(); visGave(); },
    import: visImport,
    logud: async () => { try { localStorage.removeItem("sv-inde"); localStorage.removeItem("sv-hvem"); sessionStorage.removeItem("sv-konto"); } catch { /* intet at glemme */ } await api("logud.php").catch(() => {}); visLogin(); },
  };
  const foto = async (k, s) => { await api("admin/fotos.php", { handling: "status", id: +k.dataset.id, status: s }); await Promise.all([visFotos(), hentOverblik()]); };
  document.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-g]"); if (!k || k.disabled || !G[k.dataset.g]) return;
    if (k.dataset.arbejder) return; k.dataset.arbejder = "1"; // et dobbelttryk sender ikke to gange
    try { await G[k.dataset.g](k); } catch (x) { fejl(x); } finally { delete k.dataset.arbejder; }
  });
  const FORM = {
    "login-form": async () => { $("#login-besked").textContent = ""; await api("login.php", { email: $("#l-email").value, adgangskode: $("#l-kode").value }); $("#l-kode").value = ""; try { localStorage.setItem("sv-inde", "1"); } catch { /* huskes ikke */ } await ind(); },
    "laeser-form": async (f) => {
      const a = L.find((x) => +x.id === +f.dataset.id), m = $("#f-email").value.trim(), k = $("#f-kommuner").value.trim();
      if (m !== a.email) await api("admin/status.php", { id: +a.id, handling: "ret_email", email: m });
      if (k !== a.kommuner) await api("admin/status.php", { id: +a.id, handling: "ret_kommuner", kommuner: k });
      await hentLaesere(); visLaeser(a.id); besked("Gemt");
    },
    "gave-form": async () => { const m = $("#g-email").value.trim(), j = await api("admin/pakker.php", { handling: "gave", email: m, pakke: $("#gave-form [aria-pressed=true]").dataset.v, note: $("#g-note").value }); K = j; await hentLaesere(); visGave(); besked(j.gave === "givet" ? `${m} har fået pakken` : `${m} får pakken, når de har oprettet sig`); },
    "import-form": async () => { const j = await api("admin/importer.php", { tekst: $("#i-tekst").value }); await Promise.all([hentLaesere(), hentOverblik()]); luk(); besked(`${j.nye} lagt ind, ${j.opdateret} opdateret, ${j.fandtes} fandtes allerede`); },
    "tip-form": async () => { await tip({ handling: "gem", navn: $("#t-navn").value, kommune: $("#t-kommune").value, modtagere: $("#t-mod").value, aktiv: true }); visTip(); besked("Mediet er tilføjet. Den første mail kommer, når der er nye sager"); },
  };
  document.addEventListener("submit", async (e) => {
    const f = e.target, g = FORM[f.id]; if (!g) return; e.preventDefault();
    const k = $("[type=submit]", f); if (k.disabled) return; k.disabled = true;
    try { await g(f); } catch (x) { if (f.id === "login-form") $("#login-besked").textContent = x.message; else fejl(x); } finally { k.disabled = false; }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "soeg") { laengde = 40; visLaesere(); }
    if (e.target.id === "byt-soeg") visKandidater();
    if (e.target.closest("#laeser-form")) { const a = L.find((x) => +x.id === +e.target.form.dataset.id); $("#f-gem").hidden = $("#f-email").value.trim() === a.email && $("#f-kommuner").value.trim() === a.kommuner; }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "m-hvem") visMail(e.target.value);
    if (e.target.id === "m-uge" && e.target.value) visUgen(e.target.value).catch(fejl);
  });

  // ---------- Fanerne og login ----------
  const FANER = ["idag", "forsiden", "laesere", "mails", "mere"];
  function visFane() {
    const f = FANER.includes(location.hash.slice(1)) ? location.hash.slice(1) : "idag";
    for (const x of FANER) $(`#v-${x}`).hidden = x !== f;
    for (const a of $("#faner").querySelectorAll("a")) a.hash === `#${f}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    luk(); scrollTo(0, 0);
    if (f === "forsiden") { if (!F) $("#udgaver").innerHTML = henter; hentForside().then(visForside).catch((e) => { if (!F) $("#udgaver").innerHTML = ""; fejl(e); }); }
    // Status på de små mails hentes først, når fanen åbnes
    if (f === "mails" && !P) Promise.allSettled([api("admin/push.php", { handling: "status" }), api("admin/spoergeskema.php", { handling: "status" }), tip({})]).then(([p, s]) => { P = p.value || null; S = s.value || null; visMails(); });
  }
  addEventListener("hashchange", () => { if (!$("#faner").hidden) visFane(); });
  function visLogin(tekst = "") { luk(); $("#faner").hidden = true; for (const x of FANER) $(`#v-${x}`).hidden = true; $("#login").hidden = false; $("#login-besked").textContent = tekst; if (matchMedia("(hover:hover)").matches) $("#l-email").focus(); }
  async function ind() {
    O = await api("admin/overblik.php");
    $("#login").hidden = true; $("#faner").hidden = false;
    visIdag(); visMandag(); visMere(); visMails(); visFane();
    await Promise.all([hentLaesere(), hentPause()]).catch(fejl);
  }
  // Kommer man tilbage til siden efter en pause, er tallene friske
  let sidst = Date.now();
  document.addEventListener("visibilitychange", () => { if (document.hidden || $("#faner").hidden || Date.now() - sidst < 6e4) return; sidst = Date.now(); Promise.all([hentOverblik(), hentLaesere(), hentPause(), ...(F && !$("#v-forsiden").hidden && !hvad ? [hentForside().then(visForside)] : [])]).catch(() => {}); });
  ind().catch((e) => visLogin(e.status === 401 || e.status === 403 ? "" : "Serveren svarer ikke. Prøv igen om lidt."));
})();
