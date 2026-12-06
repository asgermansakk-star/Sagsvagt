<?php
// Finder en adresse til radaren i Min avis ("Nær dig" under Mine sager), også som forslag, mens læseren skriver (Asger 6/12-2026).
// Opslaget sker her på serveren hos Photon (komoot, bygget på OpenStreetMap og lavet til søgning mens man skriver), så
// læserens browser ikke selv kontakter en tredjepart. Photon modtager kun den skrevne tekst, ikke hvem der spørger.
// Nominatim, som vi brugte før, forbyder forslag mens man skriver, og Danmarks Adresser (DAWA) kræver nu en nøgle.
// Højst 400 opslag i timen pr. læser (browseren venter, til man holder en pause i skrivningen).
// Adressen gemmes først, når læseren vælger den (api/profil.php). Samme omregning lokalt: tests/lokal-login.mjs.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

$d = kraev_post();
$b = bruger();
if (!$b) fejl(401, 'Ikke logget ind');
$q = trim(preg_replace('/\s+/u', ' ', (string)($d['q'] ?? '')));
if (mb_strlen($q) < 3 || mb_strlen($q) > 120) fejl(400, 'Skriv vejnavn, husnummer og gerne postnummer.');

$time = gmdate('YmdH');
$noegle = 'adresse:' . $b['id'];
[$t, $n] = array_pad(explode(':', indst_hent($noegle) ?? ''), 2, '0');
$n = $t === $time ? (int)$n : 0;
if ($n >= 400) fejl(429, 'Du har søgt mange gange. Prøv igen om lidt.');
indst_saet($noegle, $time . ':' . ($n + 1));

global $K;
$param = ['q' => $q, 'limit' => 8, 'bbox' => '7.8,54.5,15.3,57.8'];
// Forslag tæt på læserens nuværende adresse kommer først
$naer = $d['naer'] ?? null;
if (is_array($naer) && is_numeric($naer['lat'] ?? null) && is_numeric($naer['lon'] ?? null)) { $param['lat'] = (float)$naer['lat']; $param['lon'] = (float)$naer['lon']; }
$url = 'https://photon.komoot.io/api/?' . http_build_query($param) . '&layer=house&layer=street';
$ctx = stream_context_create(['http' => [
    'header' => "User-Agent: Sagsvagt/1.0 (+" . rtrim($K['site_url'], '/') . "/om.html)\r\nAccept: application/json\r\n",
    'timeout' => 6, 'ignore_errors' => true,
]]);
$raa = @file_get_contents($url, false, $ctx);
$j = $raa ? json_decode($raa, true) : null;
if (!is_array($j) || !isset($j['features'])) fejl(502, 'Adressesøgningen svarer ikke lige nu. Prøv igen om lidt.');

$ud = []; $set = [];
foreach ($j['features'] as $f) {
    $p = $f['properties'] ?? [];
    if (($p['countrycode'] ?? '') !== 'DK') continue;
    $vej = (string)($p['street'] ?? $p['name'] ?? '');
    if ($vej === '') continue;
    $nr = ($p['type'] ?? '') === 'house' ? (string)($p['housenumber'] ?? '') : '';
    $by = trim(($p['postcode'] ?? '') . ' ' . ($p['city'] ?? ''));
    $tekst = mb_substr($vej . ($nr !== '' ? " $nr" : '') . ($by !== '' ? ", $by" : ''), 0, 120);
    // Samme vej kommer i flere stykker: vis den én gang pr. by
    $k = $nr !== '' ? $tekst : $vej . '|' . ($p['city'] ?? '');
    if (isset($set[$k])) continue;
    $set[$k] = true;
    [$lon, $lat] = $f['geometry']['coordinates'] ?? [0, 0];
    $ud[] = ['tekst' => $tekst, 'vej' => $vej, 'lat' => round((float)$lat, 5), 'lon' => round((float)$lon, 5),
        'bydel' => $p['district'] ?? null, 'kommune' => null, 'praecis' => $nr !== ''];
    if (count($ud) === 6) break;
}
svar(200, ['resultater' => $ud, 'kilde' => '© OpenStreetMap-bidragydere']);
