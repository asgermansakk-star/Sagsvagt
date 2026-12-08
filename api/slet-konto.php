<?php
// Brugeren sletter selv sin konto: tilmelding, profil, gemte sager og links fra mails slettes.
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

$db = db();
// Betaler man for Plus eller Pro med kort eller MobilePay, stoppes aftalen hos QuickPay. Aftaler og træk beholdes til regnskabet uden personen.
require __DIR__ . '/_betaling.php';
betal_opsig_alle($db, (int)$b['id']);
$db->prepare('UPDATE betal_aftaler SET abonnent_id = NULL WHERE abonnent_id = ?')->execute([$b['id']]);
$db->prepare('UPDATE betal_traek SET abonnent_id = NULL WHERE abonnent_id = ?')->execute([$b['id']]);
$db->prepare('DELETE FROM tokens WHERE abonnent_id = ?')->execute([$b['id']]);
try { $db->prepare('DELETE FROM push_abonnementer WHERE abonnent_id = ?')->execute([$b['id']]); } catch (PDOException $e) {} // findes kun, når push er brugt
$db->prepare('DELETE FROM samtykker WHERE abonnent_id = ?')->execute([$b['id']]);
$db->prepare("UPDATE feedback SET abonnent_id = NULL, email = '' WHERE abonnent_id = ?")->execute([$b['id']]);
try { // findes kun, når spørgeskemaet er brugt; svarene beholdes uden person
    $db->prepare('UPDATE spoergeskema_svar SET abonnent_id = NULL WHERE abonnent_id = ?')->execute([$b['id']]);
    $db->prepare('DELETE FROM spoergeskema_sendt WHERE abonnent_id = ?')->execute([$b['id']]);
} catch (PDOException $e) {}
// Er man også medlem af Sæt Dagsordenen, slettes kun Sagsvagt-delen: medlemskab, navn, alder, kommuner og adgangskode bliver
$erMedlem = !empty($b['medlem']);
if ($erMedlem) $db->prepare("UPDATE abonnenter SET status = 'medlem', profil = NULL, emner = '', samtykke = NULL WHERE id = ?")->execute([$b['id']]);
else $db->prepare('DELETE FROM abonnenter WHERE id = ?')->execute([$b['id']]);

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
    ? 'Din Sagsvagt-konto er slettet. Du er stadig medlem af Sæt Dagsordenen. Vil du også melde dig ud, så skriv til kontakt@saetdagsordenen.dk.'
    : 'Din konto er slettet.']);
