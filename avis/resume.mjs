// Resumé i almindeligt sprog øverst på sagen, så en elev i 9. klasse kan forstå den (Asger 2/12-2026).
// Resuméerne ligger i avis/resume.json (skrevet med AI ud fra kommunens tekst) og bruges kun, når sagen stadig har
// samme type (dagsorden/referat) som da resuméet blev skrevet, så det aldrig er forældet. Kommunens egen tekst står
// stadig foldet sammen under "Læs hele sagen", og kommunens titel står i kildelinjen.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function laesResume() {
  try { return JSON.parse(await readFile(join(import.meta.dirname, "resume.json"), "utf8")).sager || {}; } catch { return {}; }
}

export function medResume(s, resumeer) {
  const r = resumeer[s.id];
  if (!r || r.type !== s.type || !Array.isArray(r.resume) || !r.resume.length) return s;
  return { ...s, resume: r.resume, ...(r.status ? { resumeStatus: r.status } : {}), ...(r.naeste ? { naeste: r.naeste } : {}), ...(r.overskrift && !s.kommunensTitel ? { kommunensTitel: s.titel, titel: r.overskrift.trim() } : {}) };
}

export function resumeBoks(s, esc) {
  if (!s.resume) return "";
  return `<div class="resume">${s.resume.map((p) => `<p>${esc(p)}</p>`).join("")}<p class="resume-note">Skrevet i almindeligt sprog af Sagsvagt med hjælp fra AI ud fra kommunens egen tekst.</p></div>`;
}
