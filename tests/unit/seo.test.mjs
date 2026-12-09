import { test } from "node:test";
import assert from "node:assert/strict";
import { sagTitel, sagTitler, sagBeskrivelse, klip, sagDatoer, skalNoindex, TITEL_MAKS, BESKRIVELSE_MAKS } from "../../avis/seo.mjs";

const sag = (x = {}) => ({ id: "aarhus-2026-12-03-tmu-4", titel: "Gensidig orientering", udvalg: "Teknisk Udvalg", kommune: "Aarhus", dato: "2026-12-03", nr: 4, status: "besluttet", ...x });

test("titlen har overskriften først og så udvalg, kommune og dato", () => {
  assert.equal(sagTitel(sag({ titel: "Budget 2027" })), "Budget 2027 · Teknisk Udvalg, Aarhus 3. dec. 2026 – Sagsvagt");
  assert.equal(sagTitel(sag()), "Gensidig orientering · Teknisk Udvalg, Aarhus 3. dec. 2026");
  // Københavns sager har kommunen med, også når kommune mangler i data
  assert.equal(sagTitel(sag({ kommune: undefined, udvalg: "Økonomiudvalget", dato: "2026-05-05" })), "Gensidig orientering · Økonomiudvalget, København 5. maj 2026");
});

test("kommunen gentages ikke, når den står i udvalgets navn", () => {
  assert.equal(sagTitel(sag({ udvalg: "Aarhus Byråd", titel: "Budget" })), "Budget · Aarhus Byråd 3. dec. 2026 – Sagsvagt");
});

test("for lange titler: først ryger \" – Sagsvagt\", så udvalget, og til sidst klippes overskriften ved et helt ord (højst ned til ca. 40 tegn)", () => {
  assert.equal(sagTitel(sag({ titel: "Status på vejarbejdet" })), "Status på vejarbejdet · Teknisk Udvalg, Aarhus 3. dec. 2026");
  assert.equal(sagTitel(sag({ titel: "Orientering om status på vejarbejdet" })), "Orientering om status på vejarbejdet · Aarhus 3. dec. 2026");
  const lang = "Forslag til lokalplan for boliger og erhverv ved den gamle havn med tilhørende kommuneplantillæg";
  const t = sagTitel(sag({ titel: lang }));
  assert.ok(t.length <= TITEL_MAKS, t);
  assert.match(t, /^Forslag til lokalplan for boliger og( erhverv)?… · Aarhus 3\. dec\. 2026$/);
  const overskrift = t.split(" · ")[0];
  assert.ok(overskrift.endsWith("…") && overskrift.length > 30 && overskrift.length <= 40, overskrift);
  assert.ok(lang.startsWith(overskrift.slice(0, -1)));
});

test("sager, der ellers ville hedde det samme, får udvalget og derefter punktnummeret med", () => {
  // Samme kommune og dag, forskellige udvalg: udvalget kommer med, selv om titlen så bliver lang
  const x = sag({ titel: "Orientering om status på vejarbejdet", nr: 1 }), y = sag({ titel: "Orientering om status på vejarbejdet", udvalg: "Børn og Unge-udvalget", nr: 1 });
  const ty = sagTitler([x, y]);
  assert.equal(ty.get(x).titel, "Orientering om status på vejarbejdet · Teknisk Udvalg, Aarhus 3. dec. 2026");
  assert.match(ty.get(y).titel, /· Børn og Unge-udvalget, Aarhus 3\. dec\. 2026$/);
  const a = sag({ nr: 4 }), b = sag({ nr: 9 }), c = sag({ udvalg: "Børn og Unge-udvalget", nr: 4 });
  const t = new Map([...sagTitler([a, b, c])].map(([s, v]) => [s, v.titel]));
  assert.match(t.get(a), /, pkt\. 4/);
  assert.match(t.get(b), /, pkt\. 9/);
  assert.doesNotMatch(t.get(c), /pkt\./);
  assert.equal(new Set(t.values()).size, 3);
});

test("beskrivelsen siger status, udvalg, kommune og dato før resuméet", () => {
  assert.equal(sagBeskrivelse(sag({ dek: "Udvalget godkendte en ny parkeringsstrategi for midtbyen med færre pladser på gaden og flere i husene." }), "Aarhus Kommune"),
    "Besluttet i Teknisk Udvalg, Aarhus Kommune, 3. december 2026: Udvalget godkendte en ny parkeringsstrategi for midtbyen med færre pladser på gaden og flere i husene.");
  assert.match(sagBeskrivelse(sag({ status: "kommer", dek: "" }), "Aarhus Kommune"), /^På dagsordenen i Teknisk Udvalg, Aarhus Kommune, 3\. december 2026\. Læs sagen/);
  // Et resumé i almindeligt sprog går forud for underrubrikken
  assert.match(sagBeskrivelse(sag({ resume: ["Kort og klart."], dek: "Lang og tung." }), "Aarhus Kommune"), /: Kort og klart\.$/);
});

test("en kort underrubrik som \"Godkendt.\" får udfaldet med, og beskrivelsen bliver aldrig for lang", () => {
  assert.match(sagBeskrivelse(sag({ dek: "Godkendt.", udfald: "Indstillingen blev godkendt med 7 stemmer mod 2." }), "Aarhus Kommune"), /: Indstillingen blev godkendt med 7 stemmer mod 2\.$/);
  assert.match(sagBeskrivelse(sag({ dek: "Ny busrute.", udfald: "Indstillingen blev godkendt." }), "Aarhus Kommune"), /: Ny busrute\. Indstillingen blev godkendt\.$/);
  assert.match(sagBeskrivelse(sag({ dek: "Godkendt.", udfald: "Godkendt." }), "Aarhus Kommune"), /: Godkendt\.$/);
  const b = sagBeskrivelse(sag({ dek: "ord ".repeat(100) }), "Aarhus Kommune");
  assert.ok(b.length <= BESKRIVELSE_MAKS && b.endsWith("…"), b);
});

test("sager med samme beskrivelse får overskriften med i den, andre gør ikke", () => {
  const a = sag({ titel: "Budget 2027", dek: "Anbefales." }), b = sag({ titel: "Takster 2027", dek: "Anbefales." }), c = sag({ titel: "Ny skole", dek: "En ny skole i Gellerup." });
  const t = sagTitler([a, b, c], () => "Aarhus Kommune");
  assert.equal(t.get(a).beskrivelse, "Besluttet i Teknisk Udvalg, Aarhus Kommune, 3. december 2026 – Budget 2027: Anbefales.");
  assert.equal(t.get(b).beskrivelse, "Besluttet i Teknisk Udvalg, Aarhus Kommune, 3. december 2026 – Takster 2027: Anbefales.");
  assert.equal(t.get(c).beskrivelse, "Besluttet i Teknisk Udvalg, Aarhus Kommune, 3. december 2026: En ny skole i Gellerup.");
});

test("klip klipper ved et helt ord", () => {
  assert.equal(klip("kort", 10), "kort");
  assert.equal(klip("et to tre fire fem", 10), "et to tre…");
});

test("datePublished ligger aldrig i fremtiden: et kommende møde får dagen, sagen blev hentet", () => {
  const idag = "2026-12-09";
  // Kommende møde, hentet i går
  assert.deepEqual(sagDatoer(sag({ dato: "2026-12-15", hentet: "2026-12-08T05:12:00.000Z" }), idag), { datePublished: "2026-12-08", dateModified: "2026-12-08" });
  // Kommende møde uden hentedato: i dag
  assert.deepEqual(sagDatoer(sag({ dato: "2027-01-01", hentet: undefined }), idag), { datePublished: idag, dateModified: idag });
  // Afholdt møde, referatet hentet bagefter: mødedatoen og dagen for den seneste hentning
  assert.deepEqual(sagDatoer(sag({ dato: "2026-11-20", hentet: "2026-11-24T05:00:00.000Z" }), idag), { datePublished: "2026-11-20", dateModified: "2026-11-24" });
  // Dagsordenen hentet før mødet og ikke siden: dagen, den blev hentet
  assert.deepEqual(sagDatoer(sag({ dato: "2026-12-03", hentet: "2026-11-28T05:00:00.000Z" }), idag), { datePublished: "2026-11-28", dateModified: "2026-11-28" });
  // En hentedato efter i dag (forkert ur) giver aldrig en dato efter i dag
  const d = sagDatoer(sag({ dato: "2026-12-20", hentet: "2026-12-30T00:00:00Z" }), idag);
  assert.ok(d.datePublished <= idag && d.dateModified <= idag && d.datePublished <= d.dateModified, JSON.stringify(d));
});

test("noindex: rutinesager, orienterings- og underskriftspunkter og politikerhåndbogen, men ikke almindelige sager", () => {
  assert.equal(skalNoindex(sag({ titel: "Ny skole i Gellerup" })), false);
  assert.equal(skalNoindex(sag({ titel: "Mødeplan 2027", rutine: true })), true);
  for (const titel of ["Gensidig orientering", "Gensidig orientering (O)", "Orienteringspunkter", "Orienteringssager", "Digital underskriftsside"]) assert.equal(skalNoindex(sag({ titel })), true, titel);
  assert.equal(skalNoindex(sag({ titel: "Orientering om ny cykelsti" })), false);
  assert.equal(skalNoindex(sag({ titel: "2. Personale", udvalg: "Politikerhåndbogen", kommune: "Skanderborg" })), true);
});
