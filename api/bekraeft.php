<?php
// Bekræftelse af en tilmelding (dobbelt opt-in) via linket fra send_bekraeftelse(). Først derefter får man mandagsmailen.
// GET viser en side med én knap, så sikkerhedsscannere, der åbner links i mails, ikke bekræfter på andres vegne.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

$noegle = (string)($_GET['t'] ?? '');
$t = find_token($noegle);
if (!$t || $t['type'] !== 'bekraeft') {
    http_response_code(400);
    vis_side('Linket virker ikke', 'Linket er udløbet eller allerede brugt. Har du allerede bekræftet, er du skrevet op. Ellers kan du skrive dig op igen på sagsvagt.dk, så får du et nyt link.');
}
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $db = db();
    $db->prepare('UPDATE tokens SET brugt = ? WHERE id = ?')->execute([nu(), $t['id']]);
    // Adgangskoden fra tilmeldingen er valgt af en, der ikke havde vist, at e-mailen er deres. Nogen kan have skrevet en anden op
    // med deres egen adgangskode og vente på, at ejeren bekræfter (sikkerhedsgennemgangen 9/12-2026, M2). Derfor beholdes koden
    // kun, når linket bruges i den browser, der blev logget ind ved tilmeldingen. Ellers slettes den, alle sessioner på kontoen
    // logges ud (kode_aftryk), og den, der bekræfter, vælger selv en adgangskode (se nederst). Status 'tilmeldt' uden kode
    // er det samme som en bekræftet tilmelding uden konto, så "Glemt adgangskode" virker også bagefter.
    $q = $db->prepare('SELECT status, adgangskode, bekraeftet, bekraeft_senest FROM abonnenter WHERE id = ?'); $q->execute([$t['abonnent_id']]);
    $foer = $q->fetch();
    $fremmedKode = $foer && $foer['adgangskode'] !== null && $foer['bekraeftet'] === null && ($foer['bekraeft_senest'] !== null || $foer['status'] === 'tilmeldt');
    $inde = $fremmedKode ? bruger() : null;
    $nulstillet = $fremmedKode && !($inde && (int)$inde['id'] === (int)$t['abonnent_id']);
    if ($nulstillet) $db->prepare("UPDATE abonnenter SET adgangskode = NULL, status = 'tilmeldt' WHERE id = ? AND status IN ('aktiv', 'tilmeldt')")->execute([$t['abonnent_id']]);
    // Var det en konto, der blev logget ind ved tilmeldingen og endnu ikke var bekræftet? (se api/tilmeld.php)
    $q = $db->prepare("SELECT id FROM abonnenter WHERE id = ? AND status = 'aktiv' AND bekraeftet IS NULL AND bekraeft_senest IS NOT NULL AND adgangskode IS NOT NULL");
    $q->execute([$t['abonnent_id']]);
    $nyKonto = (bool)$q->fetchColumn();
    // En konto, der blev oprettet med adgangskode ved tilmeldingen, bliver først aktiv nu, hvor adressen er bekræftet.
    // Det står først, fordi det kræver, at adressen ikke var bekræftet før (en konto, redaktionen har lukket, åbnes ikke igen).
    $aktiveret = $db->prepare("UPDATE abonnenter SET status = 'aktiv' WHERE id = ? AND status = 'tilmeldt' AND adgangskode IS NOT NULL AND bekraeftet IS NULL");
    $aktiveret->execute([$t['abonnent_id']]);
    $db->prepare('UPDATE abonnenter SET bekraeftet = COALESCE(bekraeftet, ?), bekraeft_senest = NULL, mail_afmeldt = NULL WHERE id = ?')->execute([nu(), $t['abonnent_id']]);
    // Bad man om at blive medlem af Sæt Dagsordenen, før Sagsvagt holdt op med at spørge (22/11-2026), er man det nu
    $db->prepare('UPDATE abonnenter SET medlem = COALESCE(medlem, medlem_venter), medlem_venter = NULL WHERE id = ? AND medlem_venter IS NOT NULL')->execute([$t['abonnent_id']]);
    $q = $db->prepare('SELECT status, samtykke, kilde FROM abonnenter WHERE id = ?'); $q->execute([$t['abonnent_id']]);
    $a = $q->fetch();
    // Valgte man Plus eller Pro, før man skrev sig op (kilden "…|pakke=pro", se vagt.html), åbner Min avis med pakken valgt
    $min = '../min/' . (preg_match('/\|pakke=(plus|pro)(?:\||$)/', (string)$a['kilde'], $m) ? '#pakke=' . $m[1] : '');
    $konto = $a['status'] === 'aktiv';
    $mandag = !in_array($a['samtykke'], ['nej', 'andre'], true);
    // Logget ind via linket (Asger 21/11-2026): bliver kontoen aktiv netop nu, og er linket brugt inden for et døgn efter
    // tilmeldingen, logges man ind og sendes direkte til Min avis. Linket kan kun bruges én gang, og kun med knappen
    // (POST), så sikkerhedsscannere i mailprogrammer ikke logger nogen ind. Et ældre link (det virker i 14 dage og kan
    // ligge i andres mailfiltre) bekræfter stadig adressen, men så logger man selv ind med sin adgangskode.
    $udstedt = strtotime((string)$t['udloeber']) - 24 * 14 * 3600;
    // Det samme gælder en konto, der blev logget ind ved tilmeldingen (fx når mailen åbnes på telefonen).
    if ($konto && ($aktiveret->rowCount() === 1 || $nyKonto) && time() - $udstedt <= 24 * 3600) {
        log_ind((int)$t['abonnent_id']);
        header('Location: ' . $min, true, 303);
        exit;
    }
    // Adgangskoden blev slettet (se øverst): inden for samme døgn går man direkte til siden, hvor man vælger sin egen og bliver
    // logget ind. Linket dér virker i en time og kun én gang. Et ældre link bruger "Glemt adgangskode", som sender et nyt.
    if ($nulstillet && time() - $udstedt <= 24 * 3600) {
        header('Location: ../min/adgang.html?token=' . lav_token((int)$t['abonnent_id'], 'opret', 1) . substr($min, strlen('../min/')), true, 303);
        exit;
    }
    vis_side('Tak, du er skrevet op', ($mandag ? 'Du får Sagsvagts mail hver mandag kl. 7 med de sager, der handler om dine emner.' : 'Din e-mail er bekræftet. Du får ikke mandagsmailen.')
        . ($nulstillet ? "\n\nVælg en adgangskode, før du logger ind på Min avis." : ($konto ? '' : ' Er din kommune ikke åben endnu, giver vi besked, når den er klar.'))
        . ($mandag ? "\n\nKan du ikke finde mailen mandag, så kig i mappen med uønsket mail, og markér den som \"Ikke uønsket\"." : ''),
        $nulstillet ? '<p><a href="../min/adgang.html" style="color:#28377A;font-weight:600;">Vælg adgangskode</a></p>'
        : ($konto ? '<p><a href="' . $min . '" style="color:#28377A;font-weight:600;">Log ind på Min avis</a></p>' : ''));
}
$q = db()->prepare('SELECT samtykke FROM abonnenter WHERE id = ?'); $q->execute([$t['abonnent_id']]);
$samtykke = $q->fetchColumn();
vis_side('Bekræft din tilmelding', 'Tryk på knappen for at bekræfte, at ' . $t['email'] . ($samtykke === 'nej' ? ' er din.' : ' skal have Sagsvagts mandagsmail'
    . ($samtykke === 'ja' ? ' og andre informationer på mail om nye funktioner, Plus, Pro og arrangementer.' : '.')), knap_form('Bekræft'));
