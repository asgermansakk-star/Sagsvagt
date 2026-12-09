// "Besluttet" står kun over sager, hvor referatet har en beslutning (avis/forside.mjs og avis/nyforside.mjs).
// København 9/12-2026: "Besluttet" over "Økonomiudvalget skal godkende 119,9 mio. kr. til vejreparationer i København",
// men mødet var holdt, og beslutningen var ikke lagt ud.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { statusOrd, forsideDele } from "../../avis/forside.mjs";
import { nyForside } from "../../avis/nyforside.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const H = { esc, ROD, hvorNavn: (u) => u, erLokaludvalg: (u) => /Lokaludvalg/.test(u), billedeSti: () => "assets/emner/budget.jpg" };
const sag = (id, mere = {}) => ({ id, url: `sag/${id}.html`, titel: `Sag ${id}`, dato: "2026-12-08", status: "besluttet", udvalg: "Økonomiudvalget", vaegt: 3, score: 30, emner: [], udfald: "", ...mere });
const vej = sag("kk-2026-12-08-oekonomiudvalget-23", { status: "behandlet", titel: "Økonomiudvalget skal godkende 119,9 mio. kr. til vejreparationer i København" });

test("statusOrd: besluttet, på dagsordenen og behandlet", () => {
  assert.equal(statusOrd({ status: "besluttet" }), "Besluttet");
  assert.equal(statusOrd({ status: "kommer" }), "På dagsordenen");
  assert.equal(statusOrd({ status: "behandlet" }), "Behandlet");
});

test("avisforsiden: en behandlet sag uden beslutning får ikke råbet 'Besluttet'", async () => {
  const html = await nyForside({ sager: [vej], nyheder: [vej], top: vej, idag: "2026-12-09", H, hoved: "", krop: "", efter: "" });
  const kort = html.slice(html.lastIndexOf('<p class="kick', html.indexOf("119,9 mio.")), html.indexOf("119,9 mio."));
  assert.match(kort, /Behandlet/);
  assert.doesNotMatch(kort, /Besluttet/);
  // Dagens sag skriver også "Behandlet 8. dec." og ikke "Besluttet 8. dec."
  assert.doesNotMatch(html, /<p class="meta">Besluttet/);
  // En besluttet sag uden emne hedder stadig "Besluttet"
  const b = sag("b", { titel: "Budgettet blev vedtaget" });
  assert.match(await nyForside({ sager: [b], nyheder: [b], top: b, idag: "2026-12-09", H, hoved: "", krop: "", efter: "" }), /<p class="kick indigo">Besluttet<\/p>/);
});

test("papirforsiden: Dagens sag og mærkatet skriver 'Behandlet', når beslutningen ikke er lagt ud", () => {
  const { sager, collage } = forsideDele({ sager: [vej], gitter: [], top: vej, idag: "2026-12-09", H });
  assert.match(sager, /Behandlet 8\. dec\./);
  assert.doesNotMatch(sager, /Besluttet 8\. dec\./);
  assert.match(collage, /Behandlet 8\. dec\./);
});
