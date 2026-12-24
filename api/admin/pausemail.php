<?php
// Redaktionen: beskeden til dem, hvis kommune er lukket for en tid (avis/aabning.json, Asger 24/12-2026). Sendes kun, når
// redaktionen selv trykker. Den går til dem, der ingen åben kommune følger, og som må få mails (MM_KAN). Den bruger mandagsmailens
// spærre (mandagsmail_sendt) med nøglen fra pausens dato i stedet for ugen, så ingen kan få den to gange, heller ikke ved et nyt tryk.
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';
require __DIR__ . '/../_mandagsmail.php';
require_once __DIR__ . '/../_mandagsmail_lav.php';

$d = kraev_post();
$admin = kraev_admin();
$db = db();
mm_tabeller($db);

$pause = mm_pause();
if ($pause === null) fejl(409, 'Avisen er ikke på pause i nogen kommuner.');
$noegle = 'p' . str_replace('-', '', $pause); // p20261224, højst 10 tegn
$slugs = array_column(mm_aabne(), 'slug');
$navne = mm_aabning()['kommuner'] ?? [];
$EMNER = mm_hent_kommune('koebenhavn')['emner'];

$q = $db->prepare('SELECT a.id, a.email, a.kommuner, a.emner, a.profil, m.sendt FROM abonnenter a
    LEFT JOIN mandagsmail_sendt m ON m.abonnent_id = a.id AND m.uge = ? WHERE ' . MM_KAN . ' ORDER BY a.oprettet');
$q->execute([$noegle]);
$modtagere = []; $delvist = 0; $uden = 0;
foreach ($q->fetchAll() as $a) {
    $p = mm_profil($a, $EMNER, $slugs);
    $lukkede = mm_lukkede($a, $slugs, $navne);
    if ($p['kommuner']) { if ($lukkede) $delvist++; continue; } // følger også en åben kommune: ser det i Min avis
    if (!$lukkede) { $uden++; continue; }                       // har ikke skrevet en kommune, vi kender
    $modtagere[] = ['a' => $a, 'navn' => $p['navn'], 'kommuner' => $lukkede];
}
$lav = fn(array $m, string $til, string $afmeld) => mm_lav_pausemail($m['kommuner'], gmdate('Y-m-d'), $m['navn'], $til, $afmeld);

$handling = (string)($d['handling'] ?? '');
if ($handling === 'forhaand') {
    $foerste = $modtagere[0] ?? ['navn' => '', 'kommuner' => ['Odsherred']];
    svar(200, [
        'modtagere' => array_map(fn($m) => ['email' => $m['a']['email'], 'kommuner' => implode(', ', $m['kommuner']), 'sendt' => $m['a']['sendt']], $modtagere),
        'mangler' => count(array_filter($modtagere, fn($m) => $m['a']['sendt'] === null)),
        'delvist' => $delvist, 'uden' => $uden, 'mail' => $lav($foerste, (string)($foerste['a']['email'] ?? ''), ''),
    ]);
}
if ($handling === 'proeve') {
    $mail = $lav($modtagere[0] ?? ['navn' => '', 'kommuner' => ['Odsherred']], $admin['email'], '');
    if (!send_mail($admin['email'], '[Prøve] ' . $mail['emne'], $mail['html'], $mail['tekst'])) fejl(502, 'Prøvemailen kunne ikke sendes.');
    svar(200, ['ok' => true, 'til' => $admin['email']]);
}
if ($handling === 'send') {
    @set_time_limit(180);
    ignore_user_abort(true); // lukkes siden undervejs, bliver resten stadig sendt
    $tal = ['sendt' => 0, 'allerede' => 0, 'fejl' => 0];
    foreach ($modtagere as $m) {
        if ($m['a']['sendt'] !== null) { $tal['allerede']++; continue; }
        $mail = $lav($m, (string)$m['a']['email'], afmeld_link((int)$m['a']['id']));
        $tal[mm_send_en($db, (int)$m['a']['id'], (string)$m['a']['email'], $noegle, $mail['emne'], $mail['html'], $mail['tekst'])]++;
    }
    svar(200, ['ok' => true] + $tal);
}
fejl(400, 'Ukendt handling');
