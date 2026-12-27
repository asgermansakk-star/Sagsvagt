// Resumé i almindeligt sprog øverst på sagen, så en elev i 9. klasse kan forstå den (Asger 2/12-2026).
// Resuméerne ligger i avis/resume.json (skrevet med AI ud fra kommunens tekst) og bruges kun, når sagen stadig har
// samme type (dagsorden/referat) som da resuméet blev skrevet, så det aldrig er forældet. Kommunens egen tekst står
// stadig foldet sammen under "Læs hele sagen", og kommunens titel står i kildelinjen.
import { retDobbelt } from "./tekst.mjs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { harBeslutning } from "./moedekilder.mjs";

export async function laesResume() {
  try { return JSON.parse(await readFile(join(import.meta.dirname, "resume.json"), "utf8")).sager || {}; } catch { return {}; }
}

// Et resumé er forældet, når sagen har skiftet type (dagsorden → referat), eller når det blev skrevet ud fra et referat
// uden beslutning ("Referatet viser ikke, hvad der blev besluttet.") og beslutningen er kommet siden (hent-kk.mjs henter
// referater uden beslutning igen). Så vises kommunens egen tekst, til resume-lav.mjs har skrevet resuméet om.
export function resumeForaeldet(r, s) {
  return !r || r.type !== s.type || (s.type === "referat" && /^Referatet viser ikke/i.test(r.status || "") && harBeslutning(s));
}

// Sagerne, robotten skriver resumé til (avis/resume-lav.mjs): København fra fra (1/11-2026) og de andre kommuner kun fra
// fraAlle (Asger 16/12-2026: "ja, fremover"; gamle sider bygges ikke om). Kun sager med tekst, der ikke er rutinepunkter, og
// som mangler et resumé eller har et forældet. København først, ellers nyeste først.
export function resumeKandidater(kk, andre, resumeer, { fra, fraAlle, rutine }) {
  const skal = (s, fraDato) => s.dato >= fraDato && !rutine.test(s.titel) && s.afsnit?.length && resumeForaeldet(resumeer[s.id], s);
  const nyest = (a, b) => b.dato.localeCompare(a.dato) || a.id.localeCompare(b.id);
  return [...kk.filter((s) => skal(s, fra)).sort(nyest), ...andre.filter((s) => skal(s, fraAlle)).sort(nyest)];
}

// "Udvalget anbefalede planen. Referatet viser ikke, hvad der blev besluttet." modsiger sig selv. Står der en beslutning, falder
// den anden sætning væk; står den alene, bliver den (27/12-2026)
export const udenModsigelse = (t = "") => t.replace(/(?<=\S[.!?]) Referatet viser ikke, hvad der blev besluttet(?: ud ?over det(?:te)?)?\.(?=\s|$)/, "").trim();

export function medResume(s, resumeer) {
  const r = resumeer[s.id];
  if (resumeForaeldet(r, s) || !Array.isArray(r.resume) || !r.resume.length) return s;
  return { ...s, resume: r.resume.map(retDobbelt), ...(r.status ? { resumeStatus: udenModsigelse(r.status) } : {}), ...(r.naeste ? { naeste: r.naeste } : {}), ...(r.lavet ? { resumeLavet: String(r.lavet).slice(0, 10) } : {}), ...(r.overskrift && !s.kommunensTitel ? { kommunensTitel: s.titel, titel: retDobbelt(r.overskrift.trim()) } : {}) };
}

export function resumeBoks(s, esc) {
  if (!s.resume) return "";
  return `<div class="resume">${s.resume.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
}
