<?php
// Redaktionen: "I dag" (min/admin.html) i ét kald. Nye læsere og hvor de kom fra, besøg, mandagsmailen, og det nye siden sidst.
//   (standard):  tallene
//   set:         feedbacken er læst; gemmes i databasen, så telefonen og computeren er enige om, hvad der er nyt
// Kun optællinger; ingen e-mailadresser ud over redaktionens egen.
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';
require __DIR__ . '/../_mandagsmail.php';
require __DIR__ . '/../_tragt.php';
require __DIR__ . '/../_pakker.php';

$d = kraev_post();
$admin = kraev_admin();
$db = db(); mm_tabeller($db); pakker_tabeller($db);
if (($d['handling'] ?? '') === 'set') indst_saet('admin:feedback-set', nu());

// En tabel, der først laves ved første brug (fx besøg), må gerne mangle
$rk = function (string $sql, array $p = []) use ($db): array { try { $q = $db->prepare($sql); $q->execute($p); return $q->fetchAll(); } catch (PDOException $e) { return []; } };
$tal = fn(string $sql, array $p = []): int => (int)(array_values($rk($sql, $p)[0] ?? [0])[0] ?? 0);

$zone = new DateTimeZone('Europe/Copenhagen');
$nu = new DateTimeImmutable('now', $zone);
$dag = fn(int $siden): string => $nu->modify("-$siden days")->format('Y-m-d');

// Læserne uden redaktionens egne konti, som på hjemmeskærmen (dashboard.php). Dagen er den danske
$admins = array_map('mb_strtolower', $K['admins'] ?? []);
$l = array_filter($rk("SELECT email, status, oprettet, kilde, mail_fejl FROM abonnenter WHERE status <> 'medlem'"), fn($a) => !in_array(mb_strtolower($a['email']), $admins, true));
$prDag = []; for ($i = 13; $i >= 0; $i--) $prDag[$dag($i)] = 0;
$kilder = []; $laesere = ['ialt' => 0, 'konto' => 0, 'uden' => 0, 'retur' => 0];
foreach ($l as $a) {
    $t = strtotime((string)$a['oprettet']);
    $o = $t ? (new DateTimeImmutable("@$t"))->setTimezone($zone)->format('Y-m-d') : '';
    if (isset($prDag[$o])) $prDag[$o]++;
    if ($o >= $dag(6)) { $g = tragt_gruppe((string)$a['kilde']); $kilder[$g] = ($kilder[$g] ?? 0) + 1; }
    if ($a['status'] === 'afmeldt') continue;
    $laesere['ialt']++;
    if ($a['mail_fejl']) $laesere['retur']++;
    if ($a['status'] === 'aktiv') $laesere['konto']++; elseif (!$a['mail_fejl']) $laesere['uden']++;
}
arsort($kilder);

// Ugens mail: i dag, hvis det er mandag, ellers næste mandag
$uge = $nu->format('N') === '1' ? $nu->format('Y-m-d') : $nu->modify('next monday')->format('Y-m-d');
$u = $rk('SELECT antal, stoppet, faerdig FROM mandagsmail_uger WHERE uge = ?', [$uge])[0] ?? null;
$set = (string)indst_hent('admin:feedback-set');
$avis = @filemtime(dirname(__DIR__, 2) . '/assets/sager.json');

svar(200, [
    'mig' => $admin['email'],
    'laesere' => $laesere + ['i_dag' => $prDag[$dag(0)], 'uge' => array_sum(array_slice($prDag, 7)), 'ugen_foer' => array_sum(array_slice($prDag, 0, 7)),
        'pr_dag' => array_map(fn($k, $n) => ['d' => $k, 'n' => $n], array_keys($prDag), $prDag),
        'kilder' => array_map(fn($k, $n) => ['navn' => (string)$k, 'n' => $n], array_keys(array_slice($kilder, 0, 6, true)), array_slice($kilder, 0, 6, true))],
    'besoeg' => ['i_dag' => $tal('SELECT SUM(antal) FROM besoeg WHERE dato = ?', [$dag(0)]), 'uge' => $tal('SELECT SUM(antal) FROM besoeg WHERE dato >= ?', [$dag(6)])],
    'mail' => ['uge' => $uge, 'kl7' => mm_kl7($uge), 'lagt_klar' => $u !== null && !$u['stoppet'], 'stoppet' => $u['stoppet'] ?? null,
        'i_koe' => $tal('SELECT COUNT(*) FROM mandagsmail_koe WHERE uge = ?', [$uge]), 'sendt' => $tal('SELECT COUNT(*) FROM mandagsmail_sendt WHERE uge = ?', [$uge])],
    'feedback' => ['ialt' => $tal('SELECT COUNT(*) FROM feedback'), 'nye' => $tal('SELECT COUNT(*) FROM feedback WHERE oprettet > ?', [$set])],
    'fotos' => ['nye' => $tal("SELECT COUNT(*) FROM fotos WHERE status = 'ny'")],
    'avis' => $avis ? gmdate('Y-m-d\TH:i:s\Z', $avis) : null,
]);
