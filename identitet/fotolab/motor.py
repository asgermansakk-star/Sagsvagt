# Fotomotor til Sagsvagts egne fotos: retter op, beskærer, løfter lyset lokalt, farver og skærper. Kun numpy og ffmpeg.
import subprocess, numpy as np, math, os
RAA = os.environ.get("FOTOTUR", os.path.expanduser("~/Pictures/Fototur 2026-12-21/"))  # originalerne ligger ikke i repoet
W0, H0 = 3888, 2592

def laes(n, rot=0.0, bredde=2400, stoej=0):
    """Læs IMG_n, drej rot grader (med uret), skær den største ramme i samme format ud og skalér til bredde."""
    vf = []
    if stoej: vf.append(f"hqdn3d={stoej}:{stoej*1.5}:0:0")
    if abs(rot) > 0.01:
        a = math.radians(abs(rot)); s = 1 / (math.cos(a) + (W0 / H0) * math.sin(a))
        w, h = int(W0 * s) // 2 * 2, int(H0 * s) // 2 * 2
        vf += [f"rotate={math.radians(rot)}", f"crop={w}:{h}"]
    hh = int(round(bredde * H0 / W0)) // 2 * 2
    vf.append(f"scale={bredde}:{hh}:flags=lanczos")
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{RAA}IMG_{n}.JPG", "-vf", ",".join(vf), "-pix_fmt", "rgb48le", "-f", "rawvideo", "-"], capture_output=True)
    assert r.returncode == 0, r.stderr.decode()
    return np.frombuffer(r.stdout, dtype="<u2").reshape(hh, bredde, 3).astype(np.float32) / 65535

lin = lambda x: np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.clip(x, 0, None) ** (1 / 2.4) - 0.055).astype(np.float32)
lum = lambda x: (x @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))

def kasse(a, r):
    """Gennemsnit i en kasse med radius r (integralbillede)."""
    h, w = a.shape
    p = np.pad(a, ((r + 1, r), (r + 1, r)), mode="edge").astype(np.float64).cumsum(0).cumsum(1)
    return ((p[2 * r + 1:, 2 * r + 1:] - p[:-2 * r - 1, 2 * r + 1:] - p[2 * r + 1:, :-2 * r - 1] + p[:-2 * r - 1, :-2 * r - 1]) / (2 * r + 1) ** 2).astype(np.float32)

def guidet(p, r, eps):
    """Kantbevarende udjævning (guided filter, He m.fl.) af p med sig selv som guide."""
    m = kasse(p, r); v = kasse(p * p, r) - m * m
    a = v / (v + eps); b = m - a * m
    return kasse(a, r) * p + kasse(b, r)

def skulder(y, knae=0.72):
    """Blød rulning af højlys: uændret under knæet, går mod 1 derover."""
    o = y.copy(); m = y > knae
    o[m] = knae + (1 - knae) * np.tanh((y[m] - knae) / (1 - knae))
    return o

def forbedr(img, maal=0.19, lokal=0.72, detalje=1.05, wb=0.5, wbfast=None, kontrast=1.08, vib=0.18, sort=0.008, hvid=0.985, tone=1.0, himmel=0.0, maks_loeft=6.0, maet=1.0):
    x = lin(img)
    Y = lum(x) + 1e-5
    # Hvidbalance: det lyseste, mindst farvede (himlen, lyse facader) skal være neutralt
    if wbfast is not None: x = x * np.array(wbfast, dtype=np.float32)
    elif wb > 0:
        t = np.percentile(Y, 92); m = Y >= t
        g = x[m].mean(0); g = g.mean() / g
        g = 1 + (np.clip(g, 0.85, 1.18) - 1) * wb
        x = x * g.astype(np.float32)
    Y = lum(x) + 1e-5
    # Eksponering: medianen løftes til målet
    gain = min(maks_loeft, maal / float(np.median(Y)))
    L = np.log2(Y * gain)
    # Lokal tone: det store lysforløb trykkes sammen omkring målet, detaljerne beholdes og forstærkes en smule
    r = max(8, int(img.shape[1] * 0.03))
    B = guidet(L, r, 0.25)
    midt = math.log2(maal)
    L2 = midt + lokal * (B - midt) + detalje * (L - B)
    Y2 = skulder(2 ** L2)
    x = x * (Y2 / Y)[..., None]
    # Farvede lys (neon, lysende facader) må ikke klippe i én kanal og skifte farve: hele punktet dæmpes, så tonen holder
    top = x.max(-1); over = top > 1
    x[over] = x[over] / top[over][:, None] * (1 + np.tanh((top[over] - 1) * 0.5) * 0.0)[:, None]
    # Mætning bevares efter løftet (lidt under 1 i de løftede skygger, så de ikke bliver grelle)
    v = srgb(np.clip(x, 0, 4))
    # Sort- og hvidpunkt
    g = lum(v); lo, hi = np.percentile(g, 0.6), np.percentile(g, 99.6)
    lo2 = min(lo, 0.10); hi2 = max(hi, 0.80)
    v = (v - lo2) / (hi2 - lo2) * (hvid - sort) + sort
    # S-kurve omkring midten
    if kontrast != 1:
        v = np.clip(v, 0, 1); v = 0.5 + (v - 0.5) * kontrast - (kontrast - 1) * 2.2 * (v - 0.5) ** 3
    # Himmel: gråvejrshimlen får lidt krop øverst (som et gråfilter), kun i lyse, farveløse områder
    g = lum(np.clip(v, 0, 1))
    if himmel > 0:
        mx, mn = v.max(-1), v.min(-1)
        maske = np.clip((g - 0.72) / 0.18, 0, 1) * np.clip(1 - (mx - mn) / 0.12, 0, 1)
        maske = kasse(maske.astype(np.float32), max(4, img.shape[1] // 300))
        ned = np.linspace(1, 0.25, v.shape[0], dtype=np.float32)[:, None]
        v = v * (1 - himmel * maske * ned)[..., None] + np.array([-0.004, 0.0, 0.010], dtype=np.float32) * (himmel * maske * ned)[..., None]
        g = lum(np.clip(v, 0, 1))
    # Farve: de matte farver løftes mest (vibrance), de mættede næsten ikke
    c = v - g[..., None]; s = (v.max(-1) - v.min(-1))
    f = maet * (1 + vib * np.clip(1 - s * 2.2, 0, 1))
    v = g[..., None] + c * f[..., None]
    # Fælles tone for hele sættet: skyggerne en anelse kølige (avisens blæk), højlysene en anelse varme (papiret)
    if tone:
        sk = np.clip(1 - g * 2.2, 0, 1)[..., None] ** 1.5; hl = np.clip((g - 0.55) * 2.2, 0, 1)[..., None]
        v = v + tone * (sk * np.array([-0.006, 0.0, 0.012], dtype=np.float32) + hl * np.array([0.008, 0.002, -0.010], dtype=np.float32))
    return np.clip(v, 0, 1)

def pixeler(v, felter, blok=14):
    """Slør felter (x0,y0,x1,y1 i andele af billedet) med store blokke, så nummerplader og ansigter ikke kan læses."""
    h, w = v.shape[:2]
    for x0, y0, x1, y1 in felter:
        a, b, c, d = int(y0 * h), int(y1 * h), int(x0 * w), int(x1 * w)
        for yy in range(a, b, blok):
            for xx in range(c, d, blok):
                v[yy:min(yy + blok, b), xx:min(xx + blok, d)] = v[yy:min(yy + blok, b), xx:min(xx + blok, d)].mean((0, 1))
    return v

def udsnit(v, forhold, fx=0.5, fy=0.5, zoom=1.0):
    """Skær et udsnit i forholdet bredde/højde. fx, fy: hvor i billedet udsnittet lægges (0 venstre/top, 1 højre/bund)."""
    h, w = v.shape[:2]
    cw = min(w, h * forhold) / zoom; ch = cw / forhold
    x = int(round((w - cw) * fx)); y = int(round((h - ch) * fy))
    return v[y:y + int(ch), x:x + int(cw)]

def gem(v, sti, bredde, hoejde, q=3, skarp=0.38, maks=None):
    """Skalér til bredde x højde og gem som jpg, png eller webp (webp via cwebp)."""
    h, w = v.shape[:2]
    rng = np.random.default_rng(7)
    raw = np.clip(v * 255 + rng.uniform(-0.5, 0.5, v.shape), 0, 255).round().astype(np.uint8).tobytes()
    vf = f"scale={bredde}:{hoejde}:flags=lanczos,unsharp=3:3:{skarp}:3:3:0"
    os.makedirs(os.path.dirname(sti) or ".", exist_ok=True)
    if sti.endswith(".webp"):
        png = sti[:-5] + ".tmp.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", "-", "-vf", vf, png], input=raw, check=True)
        # maks: højeste filstørrelse i bytes; kvaliteten sænkes trinvis, til filen er let nok (siderne viser mange ad gangen)
        while True:
            subprocess.run(["cwebp", "-quiet", "-q", str(q), "-m", "6", png, "-o", sti], check=True)
            if not maks or os.path.getsize(sti) <= maks or q <= 30: break
            q -= 5
        os.remove(png)
    else:
        ekstra = ["-q:v", str(q), "-pix_fmt", "yuvj420p"] if sti.endswith(".jpg") else []
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", "-", "-vf", vf, *ekstra, sti], input=raw, check=True)
