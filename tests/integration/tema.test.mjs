// Ingen stilark og ingen åben side må følge telefonens mørke tilstand; mørk er læserens eget valg (Asger 27/12-2026, avis/tema.mjs)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const ROD = join(import.meta.dirname, "../.."), laes = (f) => readFileSync(join(ROD, f), "utf8");
test("ingen stilark og ingen side følger telefonens mørke tilstand", () => {
  const stil = readdirSync(join(ROD, "assets")).filter((f) => f.endsWith(".css")).map((f) => `assets/${f}`);
  const sider = ["start.html", "index.html", "vagt.html", "min/index.html", "min/admin.html", "404.html", "om.html", "priser.html", "privatliv.html", "salgsbetingelser.html", "presse.html", "oversigt.html", "kommunekassen.html", "skoler.html", "erhverv.html", "emne/parkering.html", "politikere/index.html", "del/glasmenu.html", "del/hoved-koebenhavn.html"];
  for (const f of [...stil, ...sider]) assert.ok(!laes(f).includes("prefers-color-scheme"), f);
});
// Unittestene henter ikke hele min/, så Redaktionens linje i toppen tjekkes her
test("Redaktionen har samme linje i toppen som resten af siden", async () => { const { TEMA } = await import("../../avis/tema.mjs"); assert.ok(laes("min/admin.html").includes(TEMA)); });
