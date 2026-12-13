<?php
// Hvem er logget ind? Min avis spørger her, når siden åbnes. 401 betyder: vis login.
declare(strict_types=1);
require __DIR__ . '/_pakker.php';
require __DIR__ . '/_betaling.php';

$db = db(); // Tjekker forbindelsen til databasen, så fejl i _konfig.php viser sig her, også når man ikke er logget ind
pakker_tabeller($db);
$b = bruger();
if (!$b) fejl(401, 'Ikke logget ind');
// Kommer læseren tilbage fra MobilePay, spørger vi MobilePay om aftalen, så pakken skifter med det samme (api/_betaling.php)
// En gratis pakke fra redaktionen, der venter på kontoen, gives her (pakke_gave_anvend i _pakker.php)
if (betal_tjek_ventende($db, (int)$b['id']) | pakker_udloeb($db, (int)$b['id']) > 0 | pakke_gave_anvend($db, (string)$b['email'])) { $q = $db->prepare('SELECT * FROM abonnenter WHERE id = ?'); $q->execute([$b['id']]); $b = array_merge($b, $q->fetch() ?: []); }
svar(200, [
    'email' => $b['email'],
    // Logget ind ved tilmeldingen, men mailen er ikke bekræftet: linjen øverst (assets/konto.js) og fristen
    'bekraeftet' => $b['bekraeftet'] !== null,
    'bekraeft_senest' => $b['bekraeftet'] === null ? ($b['bekraeft_senest'] ?? null) : null,
    'profil' => $b['profil'] ? json_decode($b['profil'], true) : null,
    'tilmelding' => ['kommuner' => $b['kommuner'], 'emner' => $b['emner'], 'rolle' => $b['rolle']],
    // Hvad læseren får på mail (api/samtykke.php). Uden svar (skrevet op før 22/11-2026): kun mandagsmailen
    'mails' => mails_af($b),
    'admin' => er_admin($b),
    // Plus og Pro (priser.html): læserens pakke, og om bestilling er åben
    'pakke' => pakke_af($b),
    'fortryd_til' => pakke_kan_fortryde($b) && empty($b['pakke_slut']) ? pakke_fortryd_til($b['pakke_fra']) : null,
    // Opsagt efter fristen: pakken gælder til og med denne dag, så følger læseren slut_kommune gratis
    'pakke_slut' => $b['pakke_slut'] ?? null, 'slut_kommune' => $b['slut_kommune'] ?? null,
    'pakke_gave' => !empty($b['pakke_gave']),
    // kort: nye bestillinger betales med MobilePay (api/_betaling.php). betaling: læserens aktive aftale, så Min avis kan vise Skift betaling
    'pakker' => ['aaben' => pakker_aaben($db), 'liste' => PAKKER, 'kort' => betal_slaaet_til(), 'regioner' => pakker_regioner()],
    'betaling' => ($a = betal_aktiv($db, (int)$b['id'])) ? ['metode' => $a['metode'], 'fejl' => (int)$a['fejl'] > 0] : null,
    'betaling_venter' => betal_venter($db, (int)$b['id']),
]);
