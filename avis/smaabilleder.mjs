// Små udgaver af billederne til listernes miniaturer (teknisk gennemgang 9/12-2026, fund 2). Miniaturen er 96×54 px
// (128×72 på computeren), men hentede hele billedet på 1200 px og ca. 100 KB; Borgerrepræsentationens side har over 250 af dem.
// Nu får hver miniature to små udgaver i assets/smaa/: 240 px og 480 px brede (til skærme med to eller tre gange så mange punkter).
// - Emnetegningerne (assets/emner/) er et fast sæt og ligger som WebP i repoet. Laves igen, hvis en tegning skiftes:
//     for f in assets/emner/*.jpg; do n=$(basename "$f" .jpg); for w in 240 480; do
//       cwebp -quiet -q 72 -resize $w 0 "$f" -o "assets/smaa/emner/$n-$w.webp"; done; done
// - Plankort og stedkort kommer til med nye sager. De laves her ved bygningen som JPEG (jpeg-js; ingen WebP-koder uden
//   nye pakker) og kun, når den lille udgave mangler eller er ældre end billedet.
// Findes en lille udgave ikke, bruges det store billede som før.
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import jpeg from "jpeg-js";

export const BREDDER = [240, 480];
const erEmne = (fil) => /^assets\/emner\/[^/]+\.jpg$/.test(fil);

// Stien til den lille udgave: assets/plankort/123.jpg → assets/smaa/plankort/123-240.jpg
export const lilleSti = (fil, w) => `assets/smaa/${fil.replace(/^assets\//, "").replace(/\.(jpe?g|png)$/i, "")}-${w}.${erEmne(fil) ? "webp" : "jpg"}`;

// Vægte til at skalere én akse ned: hvert nyt punkt er gennemsnittet af de gamle punkter, det dækker (også brøkdele)
function vaegte(fra, til) {
  const f = fra / til, ud = [];
  for (let x = 0; x < til; x++) {
    const a = x * f, b = (x + 1) * f, l = [];
    for (let i = Math.floor(a); i < Math.ceil(b) && i < fra; i++) { const v = Math.min(b, i + 1) - Math.max(a, i); if (v > 0) l.push([i, v / f]); }
    ud.push(l);
  }
  return ud;
}

// Skalerer et RGBA-billede ned til bredden w (højden følger med)
export function skalerNed({ data, width, height }, w) {
  const h = Math.max(1, Math.round((height * w) / width));
  const vx = vaegte(width, w), vy = vaegte(height, h);
  const mid = new Float32Array(w * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) for (const [i, v] of vx[x]) {
    const s = (y * width + i) * 4, d = (y * w + x) * 4;
    mid[d] += data[s] * v; mid[d + 1] += data[s + 1] * v; mid[d + 2] += data[s + 2] * v;
  }
  const ud = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (const [j, v] of vy[y]) { const s = (j * w + x) * 4; r += mid[s] * v; g += mid[s + 1] * v; b += mid[s + 2] * v; }
    const d = (y * w + x) * 4;
    ud[d] = Math.round(r); ud[d + 1] = Math.round(g); ud[d + 2] = Math.round(b); ud[d + 3] = 255;
  }
  return { data: ud, width: w, height: h };
}

// Laver de små udgaver af filerne (stier fra roden). Returnerer mængden af filer, der har små udgaver.
export async function bygSmaa(ROD, filer) {
  const klar = new Set();
  let nye = 0;
  for (const fil of new Set(filer)) {
    if (!fil || !/\.jpe?g$/i.test(fil)) continue;
    const stier = BREDDER.map((w) => join(ROD, lilleSti(fil, w)));
    if (erEmne(fil)) { if (stier.every((s) => existsSync(s))) klar.add(fil); continue; }
    try {
      const kilde = await stat(join(ROD, fil));
      const gamle = await Promise.all(stier.map((s) => stat(s).catch(() => null)));
      if (gamle.every((g) => g && g.mtimeMs >= kilde.mtimeMs)) { klar.add(fil); continue; }
      const billede = jpeg.decode(await readFile(join(ROD, fil)), { useTArray: true, maxMemoryUsageInMB: 256 });
      for (const [i, w] of BREDDER.entries()) {
        await mkdir(dirname(stier[i]), { recursive: true });
        await writeFile(stier[i], jpeg.encode(skalerNed(billede, Math.min(w, billede.width)), 72).data);
      }
      klar.add(fil); nye++;
    } catch (e) {
      console.log(`Lille udgave af ${fil} kunne ikke laves: ${e.message}`);
    }
  }
  if (nye) console.log(`${nye} billeder fik små udgaver i assets/smaa/`);
  return klar;
}

// src, srcset og sizes til en miniature (96 px bred på telefonen og 128 px på computeren)
export const SMAA_SIZES = "(min-width: 640px) 128px, 96px";
export const smaaAttr = (fil, rod, klar) => (klar.has(fil)
  ? `src="${rod}${lilleSti(fil, BREDDER[0])}" srcset="${BREDDER.map((w) => `${rod}${lilleSti(fil, w)} ${w}w`).join(", ")}" sizes="${SMAA_SIZES}"`
  : `src="${rod}${fil}"`);
