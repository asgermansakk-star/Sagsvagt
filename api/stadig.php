<?php
// "Ja, jeg vil stadig have den": knappen i spørgsmålet til dem, der ikke har brugt Sagsvagt i tre måneder (mm_stadig i
// api/_mandagsmail.php). Linket er personligt og signeret (?id=…&t=…) og virker også, når mailen er sat på pause.
// Ét klik er nok: den, der trykker ja og lukker siden, må ikke ende på pause, fordi en knap mere ikke blev set. Åbner en
// sikkerhedsscanner linket, sker der ikke andet, end at læseren får den mail, vedkommende selv har bedt om, som før.
// ?proeve: linket i redaktionens forhåndsvisning, som ikke må svare for læseren (mm_send_en sætter det rigtige ind).
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_mandagsmail.php';

if (isset($_GET['proeve'])) vis_side('Det er en prøve', 'I den rigtige mail svarer læseren ja her.');
$id = (int)($_GET['id'] ?? 0);
if ($id <= 0 || !signatur_ok("stadig:$id", (string)($_GET['t'] ?? ''))) { http_response_code(400); vis_side('Linket virker ikke', 'Svar på mailen, eller skriv til mansa@sagsvagt.dk, så ordner vi det.'); }
$db = db(); mm_tabeller($db);
$q = $db->prepare('SELECT ' . MM_KAN . ' AS kan FROM abonnenter WHERE id = ?'); $q->execute([$id]);
$a = $q->fetch();
// Afmeldt i mellemtiden: et ja her skriver ikke nogen op igen
if (!$a || !$a['kan']) vis_side('Du er afmeldt', "Du får ikke mandagsmailen.\n\nVil du have den igen, så skriv dig op på sagsvagt.dk.");
if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') $db->prepare('UPDATE abonnenter SET mail_ja = ? WHERE id = ?')->execute([nu(), $id]);
vis_side('Tak. Du får stadig mandagsmailen', 'Den kommer mandag kl. 7, når der er sager til dig.');
