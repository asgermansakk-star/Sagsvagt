// Stedkortet på papirforsiden (vagt.html) skal vises helt: 19/12-2026 stod der "ørre Campus" og "…penhavns Kommune",
// fordi kortet (800×450) blev skåret til 3:2. Nu får det sit eget forhold, og stedet, kommunen og kreditten står som tekst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { forsideDele } from "../../avis/forside.mjs";

const ROD = join(import.meta.dirname, "..", "..");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const KORT = "assets/stedkort/nat/101-noerre-campus.jpg";
const H = { esc, ROD, hvorNavn: (u) => u, erLokaludvalg: () => false, billedeSti: () => KORT, stedkort: () => ({ fil: KORT, sted: "Nørre Campus", kommune: "København" }) };
const s = { id: "kk-1", url: "sag/kk-1.html", titel: "Plan for ny byudvikling", dato: "2026-12-17", status: "behandlet", udvalg: "Økonomiudvalget", vaegt: 3, score: 30, emner: [], udfald: "" };

// JPEG-størrelse fra SOF-markøren
const jpegStr = (b) => { for (let i = 2; i < b.length;) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l; } };

test("papirforsiden: stedkortet vises i sit eget forhold med sted, kommune og kredit som tekst", () => {
  const { collage, sager } = forsideDele({ sager: [s], gitter: [], top: s, idag: "2026-12-19", H });
  for (const html of [collage, sager]) {
    assert.match(html, /class="[^"]*riv-kort sted-kort"[^>]*width="800" height="450"/);
    assert.match(html, /Nørre Campus, København · Kort:\u00a0©\u00a0OpenStreetMap-bidragydere/);
  }
  // Uden stedkort (emnetegning) er alt som før
  const { collage: c2 } = forsideDele({ sager: [s], gitter: [], top: s, idag: "2026-12-19", H: { ...H, billedeSti: () => "assets/emner/budget.jpg" } });
  assert.doesNotMatch(c2, /sted-kort|OpenStreetMap/);
});

test("stilen: stedkortet har forholdet 16:9 på forsiden, og alle stedkort er 800×450 (16:9)", () => {
  const css = readFileSync(join(ROD, "assets", "stilren.css"), "utf8");
  assert.match(css, /\.collage \.foto\.sted-kort, \.riv-foto\.sted-kort \{ aspect-ratio: 16 \/ 9;/);
  const filer = readdirSync(join(ROD, "assets", "stedkort", "nat")).filter((f) => f.endsWith(".jpg"));
  assert.ok(filer.length > 100);
  for (const f of filer) assert.deepEqual(jpegStr(readFileSync(join(ROD, "assets", "stedkort", "nat", f))), [800, 450], f);
});
