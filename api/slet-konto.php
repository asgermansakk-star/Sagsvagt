<?php
// Brugeren sletter selv sin konto: tilmelding, profil, gemte sager, links fra mails og mandagsmailens kø og historik slettes.
// Kræver adgangskoden, så en åben computer ikke er nok. Feedback beholdes uden e-mail.
// Er man også medlem af Sæt Dagsordenen, bliver rækken stående med status 'medlem'.
declare(strict_types=1);
require __DIR__ . '/_pakker.php';

$d = kraev_post();
$b = bruger();
if (!$b) fejl(401, 'Ikke logget ind');
begraens('slet:' . $b['id'], 5, 900);
if (!password_verify((string)($d['adgangskode'] ?? ''), (string)$b['adgangskode'])) fejl(401, 'Adgangskoden er forkert.');
if (er_admin($b)) fejl(400, 'Redaktionens konto kan ikke slettes her.');

// Det samme som redaktionens sletning og sletningen efter 30 dage (api/_sletning.php): betalingsaftaler stoppes hos MobilePay
// og beholdes til regnskabet uden personen, links, push, mandagsmailens kø og historik, samtykker og spørgeskemaet slettes,
// og feedback og svar beholdes uden person. Er man også medlem af Sæt Dagsordenen, slettes kun Sagsvagt-delen: medlemskab,
// navn, alder, kommuner og adgangskode bliver, og rækken får status 'medlem'.
require __DIR__ . '/_sletning.php';
$erMedlem = !empty($b['medlem']);
slet_abonnent(db(), (int)$b['id'], $erMedlem);

// Log ud
$_SESSION = [];
$p = session_get_cookie_params();
setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => $p['samesite']]);
session_destroy();

// Redaktionen får besked, så adressen også kan fjernes andre steder (fx gamle tilmeldingsmails)
$linjer = $erMedlem
    ? "{$b['email']} har slettet sin konto i Min avis. Profilen og tilmeldingen til Sagsvagt er slettet, men medlemskabet af Sæt Dagsordenen er bevaret.\n"
    : "{$b['email']} har slettet sin konto i Min avis. Kontoen, profilen og tilmeldingen er slettet fra databasen.\n";
@send_mail(TILMELDINGER_TIL, "Konto slettet: {$b['email']}", '<p style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($linjer, ENT_QUOTES, 'UTF-8') . '</p>', $linjer);
svar(200, ['ok' => true, 'medlem' => $erMedlem, 'besked' => $erMedlem
    ? 'Din Sagsvagt-konto er slettet. Din konto på Sæt Dagsordenen er der stadig. Vil du også slette den, så gør det under Indstillinger på saetdagsordenen.dk.'
    : 'Din konto er slettet.']);
