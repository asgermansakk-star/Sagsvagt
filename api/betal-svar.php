<?php
// QuickPay kalder her, når en aftale er godkendt (Subscription) eller et månedligt træk er afgjort (Payment). Se api/_betaling.php.
// Kroppen skal være signeret med kontoens private nøgle; ellers afvises den. Svarer vi ikke 200, prøver QuickPay igen senere.
declare(strict_types=1);
require __DIR__ . '/_betaling.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fejl(405, 'Kun POST');
if (!betal_konfig()) fejl(503, 'Betaling er ikke sat op.');
$krop = file_get_contents('php://input', false, null, 0, 262144) ?: '';
if (!qp_signatur_ok($krop, (string)($_SERVER['HTTP_QUICKPAY_CHECKSUM_SHA256'] ?? ''))) {
    noter_faelde('betal-svar uden gyldig signatur');
    fejl(403, 'Forkert signatur');
}
$t = json_decode($krop, true);
if (!is_array($t)) fejl(400, 'Ugyldige data');
$type = (string)($_SERVER['HTTP_QUICKPAY_RESOURCE_TYPE'] ?? $t['type'] ?? '');
$db = db();
$udfald = match ($type) {
    'Subscription' => betal_aftale_svar($db, $t),
    'Payment' => betal_traek_svar($db, $t),
    default => 'ukendt type',
};
svar(200, ['ok' => true, 'udfald' => $udfald]);
