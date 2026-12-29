<?php
// Gemmer Min avis-profilen (navn, emner, egne ord, bydel, adresse, gemte sager, politikere man følger og ikon) på serveren.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_dele.php';

$d = kraev_post();
$b = bruger();
if (!$b) fejl(401, 'Ikke logget ind');
$tekster = fn($v, $max, $len) => array_values(array_slice(array_filter(array_map(fn($x) => mb_substr(trim((string)$x), 0, $len), is_array($v) ? $v : []), 'strlen'), 0, $max));
$profil = [
    'navn' => mb_substr(trim((string)($d['navn'] ?? '')), 0, 40),
    'emner' => $tekster($d['emner'] ?? [], 20, 20),
    'ord' => $tekster($d['ord'] ?? [], 12, 60),
    'bydel' => mb_substr(trim((string)($d['bydel'] ?? '')), 0, 100),
    'gemte' => $tekster($d['gemte'] ?? [], 300, 120),
    'velkommen' => !empty($d['velkommen']),
    // Politikere og udvalg, læseren følger (assets/foelg.js): id'er som "ft-110", "kbh-line-barfod" og "udv:kbh:Socialudvalget"
    'foelger' => $tekster($d['foelger'] ?? [], 60, 120),
    // Kommunerne gemmes ikke her: de står i tilmeldingen og ændres kun af redaktionen (Plus og Pro, se priser.html).
    // Profilikonet (id i Min avis): kun bogstaver, tal og bindestreg
    'ikon' => substr(preg_replace('/[^a-z0-9-]/', '', (string)($d['ikon'] ?? '')), 0, 20),
    // Adressen til Nær dig (assets/naer.js og appen) (fundet med api/adresse.php). Kun en adresse i Danmark; ellers ingen.
    'adresse' => (function ($a) {
        if (!is_array($a)) return null;
        $lat = (float)($a['lat'] ?? 0); $lon = (float)($a['lon'] ?? 0); $tekst = mb_substr(trim((string)($a['tekst'] ?? '')), 0, 120);
        if ($tekst === '' || $lat < 54.4 || $lat > 57.9 || $lon < 7.8 || $lon > 15.3) return null;
        return ['tekst' => $tekst, 'lat' => round($lat, 5), 'lon' => round($lon, 5), 'bydel' => mb_substr(trim((string)($a['bydel'] ?? '')), 0, 60) ?: null,
            'radius' => in_array((int)($a['radius'] ?? 1000), [100, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 1750, 2000], true) ? (int)$a['radius'] : 1000];
    })($d['adresse'] ?? null),
    // Dele af Sagsvagt (api/_dele.php) ændres kun af api/dele.php, så en ældre kopi af profilen i browseren ikke sletter en ny del
    'dele' => dele_af($b),
];
db()->prepare('UPDATE abonnenter SET profil = ? WHERE id = ?')->execute([json_encode($profil, JSON_UNESCAPED_UNICODE), $b['id']]);
svar(200, ['ok' => true]);
