<?php
// Bestillinger fra Erhverv ("Vi vil gerne fortsætte" med faktureringsoplysninger) til hjernen på Mac'en: salg.py bestillinger
// henter dem hver morgen og laver ordrebekræftelse, velkomst og fakturagrundlag som kladder. Kun læsning; intet ændres her.
// Kræver headeren X-Dashboard-Key (samme nøgle som dashboard.php og drift.php; den ligger i Mac'ens nøglering).
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';
require __DIR__ . '/../_erhverv.php';

const NOEGLE_SHA256 = 'b7668301e894baa4c11c32f9d43bd80e662a76b221e0daab6875f113cd3649cc';

if (!hash_equals(NOEGLE_SHA256, hash('sha256', (string)($_SERVER['HTTP_X_DASHBOARD_KEY'] ?? '')))) {
    begraens('dashboard:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 20, 3600);
    fejl(403, 'Ikke tilladt');
}
$db = db(); er_tabeller($db);
svar(200, ['bestillinger' => er_bestillinger($db)]);
