// Henter Asgers bytte af kommende forsider (api/_byttet.json på serveren, skrevet af Forsiden i Redaktionen) til avis/byttet.json.
// Over FTPS, fordi filen er lukket udefra, og fordi webhotellet afviser programmer, der henter over https. Kører lige før avis/byg.mjs i
// robotten. Koden gives til curl på stdin, så den ikke står i kommandolinjen. Findes filen ikke, er intet byttet endnu.
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const FIL = join(import.meta.dirname, "byttet.json"), FRA = /^20\d\d-[01]\d-[0-3]\dT[0-2]\d:00$/, ID = /^[\p{L}\p{N}_-]{3,200}$/u;
/** Kun kendte felter: { fra: { top, ny } } */
export function ren(j) {
  const ud = {};
  for (const [fra, r] of Object.entries(j && typeof j === "object" && !Array.isArray(j) ? j : {})) {
    const x = Object.fromEntries(["top", "ny"].filter((f) => typeof r?.[f] === "string" && ID.test(r[f])).map((f) => [f, r[f]]));
    if (FRA.test(fra) && Object.keys(x).length) ud[fra] = x;
  }
  return ud;
}
export const opsaetning = ({ FTP_SERVER, FTP_USERNAME, FTP_PASSWORD, FTP_SERVER_DIR = "public_html/" }) => { const q = (t) => `"${String(t).replace(/[\\"]/g, "\\$&")}"`;
  return `user = ${q(`${FTP_USERNAME}:${FTP_PASSWORD}`)}\nurl = ${q(`ftp://${FTP_SERVER}/${FTP_SERVER_DIR.replace(/^\.?\/+/, "")}api/_byttet.json`)}\n`; };

if (process.argv[1] === import.meta.filename) {
  const r = spawnSync("curl", ["--config", "-", "--ssl-reqd", "--silent", "--show-error", "--max-time", "60", "--retry", "2"], { input: opsaetning(process.env), encoding: "utf8" });
  if (r.status === 78) console.log("Ingen forsider er byttet endnu.");
  else if (r.status !== 0) console.log(`::warning::Asgers bytte af forsider blev ikke hentet (curl ${r.status}). Den forrige udgave bruges.`);
  else {
    let j; try { j = JSON.parse(r.stdout); } catch { console.log("::warning::api/_byttet.json kan ikke læses. Den forrige udgave bruges."); process.exit(0); }
    const ny = JSON.stringify(ren(j), null, 1) + "\n"; if (ny !== (await readFile(FIL, "utf8").catch(() => ""))) await writeFile(FIL, ny);
    console.log(`${Object.keys(ren(j)).length} forsider er byttet.`);
  }
}
