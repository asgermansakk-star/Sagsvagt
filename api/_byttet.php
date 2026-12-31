<?php
// Asgers bytte af kommende forsider (Forsiden i Redaktionen, min/admin.html). Ligger i api/_byttet.json, som kun findes på serveren:
//   { "2027-01-01T08:00": { "top": "<sag>", "ny": "<sag>", "foer": { "top": "<robottens valg>" } } }
// Forsiden henter dem gennem api/byttet.php, så et bytte gælder med det samme, og robotten henter filen over FTPS og bygger dem ind.
declare(strict_types=1);
const BYT_FELTER = ['top', 'ny'];
function byt_fil(): string { return __DIR__ . '/_byttet.json'; }
function byt_laes(): array { $j = json_decode((string)@file_get_contents(byt_fil()), true); return is_array($j) ? $j : []; }
function byt_version(array $b): string { return substr(hash('sha256', (string)json_encode($b)), 0, 16); }
// Skrives ved siden af og skiftes på én gang, så ingen læser en halv fil
function byt_gem(array $b): bool {
    $ny = byt_fil() . '.' . bin2hex(random_bytes(4)) . '.ny';
    $t = json_encode($b ?: new stdClass(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (@file_put_contents($ny, $t) !== strlen((string)$t)) { @unlink($ny); return false; }
    return @rename($ny, byt_fil());
}
