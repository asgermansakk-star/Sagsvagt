<?php
// Glemt adgangskode: sender et link, der virker i én time. Svarer altid det samme, så man ikke kan teste, hvem der er tilmeldt.
// Virker også for den, der er bekræftet eller inviteret, men ikke har valgt en adgangskode endnu. Ubekræftede får intet (de har ikke sagt ja til mail).
// En konto, der blev logget ind ved tilmeldingen og ikke har bekræftet sin e-mail, får ikke en ny adgangskode, men et nyt
// bekræftelseslink (Asger 2/12-2026), så ingen kan overtage en adresse, der ikke er bekræftet.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

$d = kraev_post();
$email = ren_email($d['email'] ?? '');
begraens('glemt-ip:' . ip_noegle(), 10, 3600);
if ($email !== '') begraens('glemt:' . $email, 3, 3600);
// Svaret sendes, før adressen slås op og mailen sendes, så svartiden ikke afslører, om adressen findes (svar_foerst)
$svaret = svar_foerst(['ok' => true]);
if ($email !== '') {
    $q = db()->prepare("SELECT id, status, bekraeftet, bekraeft_senest FROM abonnenter WHERE email = ? AND (status = 'aktiv'
        OR (mail_afmeldt IS NULL AND (status = 'inviteret' OR (status = 'tilmeldt' AND bekraeftet IS NOT NULL))))"); $q->execute([$email]);
    $a = $q->fetch();
    if ($a && $a['status'] === 'aktiv' && $a['bekraeftet'] === null && $a['bekraeft_senest'] !== null) {
        @send_bekraeftelse((int)$a['id'], $email, true, $a['bekraeft_senest']);
    } elseif ($a && $a['status'] === 'aktiv') {
        $link = $K['site_url'] . 'min/adgang.html?token=' . lav_token((int)$a['id'], 'nulstil', 1);
        [$html, $tekst] = mail_skabelon('Vælg en ny adgangskode',
            "Nogen har bedt om at nulstille adgangskoden til din Sagsvagt-konto. Var det dig, så tryk på knappen. Linket virker i én time.\n\nVar det ikke dig, kan du se bort fra mailen. Din adgangskode er ikke ændret.",
            'Vælg ny adgangskode', $link, "Du får denne mail, fordi der er bedt om en ny adgangskode til $email.");
        @send_mail($email, 'Ny adgangskode til Sagsvagt', $html, $tekst);
    } elseif ($a) {
        $link = $K['site_url'] . 'min/adgang.html?token=' . lav_token((int)$a['id'], 'opret', 1);
        [$html, $tekst] = mail_skabelon('Vælg din adgangskode',
            "Nogen har bedt om adgang til Min avis med din e-mail. Du er skrevet op til Sagsvagt, men har ikke valgt en adgangskode endnu. Var det dig, så tryk på knappen. Linket virker i én time.\n\nVar det ikke dig, kan du se bort fra mailen. Så sker der ingenting.",
            'Vælg adgangskode', $link, "Du får denne mail, fordi der er bedt om en adgangskode til $email.");
        @send_mail($email, 'Vælg din adgangskode til Sagsvagt', $html, $tekst);
    }
}
if (!$svaret) svar(200, ['ok' => true]);
