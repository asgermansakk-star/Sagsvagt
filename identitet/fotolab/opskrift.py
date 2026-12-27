# Opskriften pr. foto: hvilken optagelse, hvor meget den drejes, hvordan lyset sættes, og hvor udsnittet lægges.
# kilde: IMG-nummer. rot: grader med uret. fx, fy, zoom: udsnittets placering (0 venstre/top, 1 højre/bund) og forstørrelse.
# pixeler: felter (x0,y0,x1,y1 i andele af hele billedet efter drejning), der sløres. Resten går til motor.forbedr.
FOTOS = {
 "Boligblokke": dict(kilde=5965, rot=-1.6, himmel=0.16, fy=0.3),
 "Bunker": dict(kilde=5962, himmel=0.12, fy=0.45),
 "Bus": dict(kilde=6023, himmel=0.16, fx=0.15, fy=0.75, zoom=1.12, pixeler=[(0.298, 0.712, 0.345, 0.742), (0.615, 0.583, 0.640, 0.615)]),
 "DR byen og metro": dict(kilde=6144, maal=0.075, wb=0, lokal=0.9, vib=0.0, stoej=2, kontrast=1.04, himmel=0, fy=0.9),
 "Fodboldbane": dict(kilde=5896, himmel=0.2, fy=0.85),
 "Fællesskab": dict(kilde=5936, himmel=0.14, fy=0.7),
 "Grundtvigskirken": dict(kilde=6019, himmel=0.16, fy=0.2),
 "Gynge": dict(kilde=5978, himmel=0.12, fy=0.75),
 "Københavns universitet": dict(kilde=6114, maal=0.15, wb=0.2, stoej=2, fy=0.35, pixeler=[(0.358, 0.793, 0.397, 0.817), (0.518, 0.783, 0.557, 0.807), (0.783, 0.798, 0.812, 0.817)]),
 "Laventkaj": dict(kilde=6033, himmel=0.2, fy=0.55, zoom=1.12),
 "Mand alene på stranden": dict(kilde=6072, maal=0.13, wb=0, stoej=2, kontrast=1.14, lokal=0.85, fy=0.45, zoom=1.1),
 "Marmormolen": dict(kilde=6045, himmel=0.14, fy=0.5),
 "Metro 1": dict(kilde=6155, maal=0.02, wb=0, lokal=1.0, vib=0, stoej=3, maks_loeft=1.6, kontrast=1.0, fx=0.47, fy=0.56, zoom=2.0),
 "Metro 2": dict(kilde=6134, maal=0.085, wb=0, lokal=0.9, vib=0.0, stoej=2, kontrast=1.04, fx=1.0, fy=0.35, zoom=1.6),
 "Natur": dict(kilde=5986, himmel=0.16, fy=0.6),
 "Parkerede biler": dict(kilde=5970, himmel=0.22, fx=0.65, fy=0.75, zoom=1.15, pixeler=[(0.852, 0.562, 0.888, 0.582)]),
 "Parkerede cykler": dict(kilde=5892, fy=0.8),
 "Skole lejeplads": dict(kilde=6105, maal=0.16, wb=0.3, himmel=0.08, fy=0.1),
 "Skov": dict(kilde=5928, himmel=0.08, fy=0.5),
 "Sneglen": dict(kilde=6062, maal=0.125, wb=0, stoej=2, kontrast=1.14, lokal=0.85, fx=0.65, fy=0.6, zoom=1.1),
 "Stillads": dict(kilde=5908, fy=0.5),
 "Togbane": dict(kilde=5921, himmel=0.2, fy=0.8),
 "Trafik": dict(kilde=5995, maal=0.16, wb=0.3, himmel=0.1, stoej=1, fy=0.3, pixeler=[(0.845, 0.802, 0.882, 0.822)]),
}
