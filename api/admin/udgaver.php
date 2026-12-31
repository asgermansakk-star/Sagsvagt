<?php
// Redaktionen: Forsiden, de kommende udgaver (Asger 1/1-2027). Se avis/udgaver.mjs.
//   (standard):  byttene, sagerne, der kan byttes ind (de bedste først), og klokken i Danmark
//   gem:         {byt, version} hele sættet af bytte på én gang, så to sager, der bytter plads, aldrig står halvt byttet
// En udgave, der er begyndt, ligger fast. Er byttene ændret et andet sted imens (en anden fane), gemmes intet.
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';
require __DIR__ . '/../_byttet.php';

$d = kraev_post();
kraev_admin();
$nu = (new DateTimeImmutable('now', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d\TH:i');
$rod = dirname(__DIR__, 2);
$json = fn(string $f): array => json_decode((string)@file_get_contents($f), true) ?: [];

if (($d['handling'] ?? '') === 'gem') {
    if (!is_array($d['byt'] ?? null)) fejl(400, 'Byttet mangler.');
    $laas = @fopen(byt_fil() . '.laas', 'c');
    if (!$laas || !flock($laas, LOCK_EX)) fejl(500, 'Byttet kunne ikke gemmes. Prøv igen.');
    $gl = byt_laes();
    if (byt_version($gl) !== (string)($d['version'] ?? '')) fejl(409, 'Forsiden er ændret et andet sted. Den er hentet igen, så prøv en gang til.');
    $kommende = array_filter(array_column($json("$rod/assets/udgaver.json")['udgaver'] ?? [], 'fra'), fn($f) => $f > $nu);
    $sager = array_column($json("$rod/assets/avis.json")['sager'] ?? [], null, 'i');
    if (!$kommende || !$sager) fejl(503, 'Avisen er ved at blive opdateret. Prøv igen om lidt.');
    // De begyndte ligger fast og huskes i 14 dage, så robotten når at bygge dem ind
    $graense = substr((new DateTimeImmutable("$nu -14 days"))->format('Y-m-d\TH:i'), 0, 16);
    $ny = array_filter($gl, fn($fra) => $fra <= $nu && $fra >= $graense, ARRAY_FILTER_USE_KEY);
    $brugt = [];
    foreach ($d['byt'] as $fra => $r) {
        if (!in_array($fra, $kommende, true) || !is_array($r)) continue; // begyndt imens, eller robotten har lagt andre tider
        $ud = [];
        foreach (BYT_FELTER as $f) {
            $id = $r[$f] ?? null;
            if ($id === null) continue;
            $s = is_string($id) ? ($sager[$id] ?? null) : null;
            if (!$s || $s['s'] === 'kommer') fejl(400, 'Sagen kan ikke stå på forsiden.');
            if ($f === 'top' && empty($s['b'])) fejl(400, 'Tophistorien skal have et billede.');
            if (isset($brugt[$id])) fejl(400, 'Den samme sag kan ikke stå to steder.');
            $brugt[$id] = true;
            $ud[$f] = $id;
            $o = $r['foer'][$f] ?? null;
            if (is_string($o) && preg_match('/^[\p{L}\p{N}_-]{3,200}$/u', $o)) $ud['foer'][$f] = $o;
        }
        if ($ud) $ny[$fra] = $ud;
    }
    ksort($ny);
    if (!byt_gem($ny)) fejl(500, 'Byttet kunne ikke gemmes. Prøv igen.');
    flock($laas, LOCK_UN);
}
$byt = byt_laes();
svar(200, ['byt' => $byt ?: new stdClass(), 'version' => byt_version($byt), 'valg' => $json(__DIR__ . '/../_udgavevalg.json'), 'nu' => $nu]);
