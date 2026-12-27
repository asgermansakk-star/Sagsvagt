# Bygger alle udgaver af Sagsvagts egne fotos ud fra opskriften: emnefotos (1200 x 674), små udgaver, emnekort,
# stedfotos, vejene ind og (hvor der ikke er et frit foto) sektorkortene. Køres med hånden:
#   python3 byg.py <sti til repoet> [navn ...]
import sys, os, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import *; import opskrift
ROD = sys.argv[1]; kun = sys.argv[2:]
F = json.load(open(os.path.join(ROD, "identitet/fotos-sagsvagt.json"), encoding="utf-8"))
slug = lambda n: re.sub(r"[^a-z0-9]+", "-", n.lower().replace("æ", "ae").replace("ø", "oe").replace("å", "aa")).strip("-")
brug = {}  # foto -> liste af (slags, navn)
for emne, l in F["emner"].items():
    for i, n in enumerate(l): brug.setdefault(n, []).append(("emne", emne + (f"-{i+1}" if i else "")))
for emne, n in F["kort"].items(): brug.setdefault(n, []).append(("kort", emne))
for n in F["steder"]: brug.setdefault(n, []).append(("sted", slug(n)))
for vej, n in F["veje"].items(): brug.setdefault(n, []).append(("vej", vej))
FRIE = json.load(open(f"{ROD}/avis/sektor-fotos.json"))["fotos"]
for s, n in F["sektorer"].items(): brug.setdefault(n, []).append(("sektor", s))
for navn, o in opskrift.FOTOS.items():
    if kun and not any(k.lower() in navn.lower() for k in kun): continue
    o = dict(o); n = o.pop("kilde"); rot = o.pop("rot", 0); st = o.pop("stoej", 0); felter = o.pop("pixeler", None)
    fx, fy, zoom = o.pop("fx", 0.5), o.pop("fy", 0.5), o.pop("zoom", 1.0)
    v = forbedr(laes(n, rot, 2880, st), **o)
    if felter: v = pixeler(v, felter)
    b169, b32 = udsnit(v, 16 / 9, fx, fy, zoom), udsnit(v, 3 / 2, fx, fy, zoom)
    for slags, x in brug.get(navn, []):
        if slags == "emne":
            gem(b169, f"{ROD}/assets/emner/{x}.jpg", 1200, 674, q=4)
            for w in (240, 480): gem(b169, f"{ROD}/assets/smaa/emner/{x}-{w}.webp", w, round(w * 9 / 16), q=62, skarp=0.3, maks=w * 46)
        elif slags == "kort": gem(b169, f"{ROD}/assets/emner/kort/{x}.webp", 640, 360, q=68, skarp=0.3, maks=48_000)
        elif slags == "sted": gem(b169, f"{ROD}/assets/fotos/sted/{x}.jpg", 1200, 674, q=4)
        elif slags == "vej":
            for w in (480, 960): gem(b32, f"{ROD}/assets/fotos/vej-{x}-{w}.webp", w, w * 2 // 3, q=70, skarp=0.3, maks=w * 130)
        elif slags == "sektor" and os.environ.get("SEKTOR") and x not in FRIE:  # sektorer med frit foto (avis/sektor-fotos.json) røres ikke
            for w in (480, 960): gem(b32, f"{ROD}/assets/sektorer/{x}-{w}.webp", w, w * 2 // 3, q=70, skarp=0.3, maks=w * 110)
    print(navn, [x for _, x in brug.get(navn, [])], flush=True)
