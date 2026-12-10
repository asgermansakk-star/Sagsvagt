<?php
// MobilePays webhook: kaldes, når en aftale er godkendt, afvist, udløbet eller stoppet, eller når et træk er betalt, afvist
// eller annulleret (MP_HAENDELSER i api/_betaling.php). Kroppen skal være signeret med webhookens hemmelighed; ellers afvises
// den. Vi bruger kun hændelsen som et prik og slår aftalen eller trækket op hos MobilePay selv. Svarer vi ikke 2xx inden for
// 10 sekunder, prøver MobilePay igen senere.
// Apache med PHP som CGI fjerner ofte Authorization-hovedet; .htaccess sender det videre, og getallheaders() er reserven.
declare(strict_types=1);
require __DIR__ . '/_betaling.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fejl(405, 'Kun POST');
if (!betal_konfig()) fejl(503, 'Betaling er ikke sat op.');
$krop = file_get_contents('php://input', false, null, 0, 262144) ?: '';
if (!mp_signatur_ok($krop, (string)($_SERVER['REQUEST_URI'] ?? ''), (string)($_SERVER['HTTP_HOST'] ?? ''), (string)($_SERVER['HTTP_X_MS_DATE'] ?? ''),
        (string)($_SERVER['HTTP_X_MS_CONTENT_SHA256'] ?? ''), (string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? (function_exists('getallheaders') ? (array_change_key_case(getallheaders())['authorization'] ?? '') : '')))) {
    noter_faelde('betal-svar uden gyldig signatur');
    fejl(403, 'Forkert signatur');
}
$h = json_decode($krop, true);
if (!is_array($h)) fejl(400, 'Ugyldige data');
try { $udfald = betal_haendelse(db(), $h); }
catch (Throwable $e) { error_log('Sagsvagt betaling: ' . $e->getMessage()); fejl(502, 'MobilePay svarede ikke'); } // MobilePay prøver igen
svar(200, ['ok' => true, 'udfald' => $udfald]);
