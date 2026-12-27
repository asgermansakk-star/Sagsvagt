<?php
// Dele af Sagsvagt, som en konto har valgt (Asger 21/12-2026): Sæt Dagsordenen, Erhverv og shoppen.
// Logget ud viser forsiden vejene til alle tre. Logget ind ser man kun dem, man er kommet ind ad (?del=… på vejen,
// gemt af assets/konto.js og sendt til api/dele.php efter login). Listen står i profilen som "dele".
declare(strict_types=1);

const DELE = ['sd', 'erhverv', 'shop'];

// Kun kendte dele, hver højst én gang, i fast rækkefølge
function dele_rens($v): array {
    $l = is_array($v) ? array_map(fn($x) => strtolower(trim((string)$x)), $v) : [];
    return array_values(array_filter(DELE, fn($d) => in_array($d, $l, true)));
}

// Profilens dele fra rækken i abonnenter (tom liste, hvis der ingen er)
function dele_af(?array $b): array {
    $p = $b && !empty($b['profil']) ? json_decode((string)$b['profil'], true) : null;
    return dele_rens(is_array($p) ? ($p['dele'] ?? []) : []);
}
