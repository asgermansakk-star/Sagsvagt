<?php
// Salgssiden til mobilen (min/saelg.html, Asger 3/12-2026): Asger skriver kundens mail eller telefonnummer og sender
// rapportlinket, enten som en prøve på 30 dage eller med formularen til bestilling åben ("Vi vil gerne fortsætte").
//   start: de åbne kommuner, produkterne og de seneste kunder fra salgssiden
//   send:  opretter prøven (eller bruger kundens eksisterende), og sender mailen fra serveren. Er det et telefonnummer,
//          sendes intet herfra: siden åbner Beskeder med teksten, og Asger trykker selv send. Med qr = true sendes intet,
//          og siden viser linket som en QR-kode, kunden kan scanne under mødet (mail og telefon er så frivillige).
//   Brancherne giver rapportens "Til jer"; uden dem er det felt tomt.
// Kræver login som redaktør. Prisen, fakturaen og kundens status efter prøven er stadig Asgers beslutning.
declare(strict_types=1);
require __DIR__ . '/../_bootstrap.php';
require __DIR__ . '/../_erhverv.php';

$d = kraev_post();
$admin = kraev_admin();
$db = db(); er_tabeller($db);
$handling = (string)($d['handling'] ?? 'start');
$SAELGER = (string)($K['saelger'] ?? 'Asger Mansa');
const SAELG_NOTE = 'Fra salgssiden';
const SAELG_MDR = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
$dato = fn(string $d) => (int)substr($d, 8, 2) . '. ' . SAELG_MDR[(int)substr($d, 5, 2) - 1];

if ($handling === 'start') {
    $q = $db->prepare("SELECT id, firma, kontakt, email, tlf, produkt, status, proeve_slut, oprettet, besoeg, sidst_set FROM erhverv_kunder WHERE noter LIKE ? ORDER BY id DESC LIMIT 8");
    $q->execute(['%' . SAELG_NOTE . '%']);
    svar(200, ['kommuner' => er_indeks()['kommuner'], 'produkter' => ['signaler' => ER_PRODUKTER['signaler'], 'energi' => ER_PRODUKTER['energi']],
        'brancher' => ER_BRANCHER, 'proeve_dage' => ER_PROEVE_DAGE, 'seneste' => $q->fetchAll()]);
}

if ($handling === 'send') {
    $ren = fn(string $f, int $max) => mb_substr(trim(preg_replace('/[\x00-\x1f\x7f]+/u', ' ', (string)($d[$f] ?? ''))), 0, $max);
    $firma = $ren('firma', 120);
    $kontakt = $ren('kontakt', 100);
    $til = $ren('til', 254);
    if ($firma === '') fejl(400, 'Skriv firmaets navn.');
    $qr = !empty($d['qr']);
    // Mail eller telefon: et @ betyder mail, ellers skal det være et telefonnummer (8 cifre bliver +45)
    $email = ''; $tlf = '';
    if ($qr && $til === '') {
        // QR-koden under mødet: ingen mail eller telefon er nødvendig
    } elseif (str_contains($til, '@')) {
        $email = ren_email($til);
        if ($email === '') fejl(400, 'Mailadressen ser forkert ud.');
    } else {
        $tal = preg_replace('/[\s\-().]+/', '', $til);
        if (preg_match('/^(?:\+45|0045)?(\d{8})$/', $tal, $m)) $tlf = '+45' . $m[1];
        elseif (preg_match('/^(?:\+|00)(\d{8,15})$/', $tal, $m)) $tlf = '+' . $m[1];
        else fejl(400, 'Skriv en mail eller et telefonnummer.');
    }
    $aabne = array_column(er_indeks()['kommuner'], 'navn', 'slug');
    $kommuner = array_slice(array_values(array_unique(array_intersect(array_map('strval', (array)($d['kommuner'] ?? [])), array_keys($aabne)))), 0, 5);
    if (!$kommuner) fejl(400, 'Vælg mindst én kommune (højst fem).');
    $produkt = in_array($d['produkt'] ?? '', ['signaler', 'energi'], true) ? $d['produkt'] : 'signaler';
    $bestil = ($d['hvad'] ?? 'proeve') === 'bestil';
    $mails = !empty($d['mails']) && $email !== '';
    $idag = er_idag();
    $slut = (new DateTimeImmutable($idag))->modify('+' . ER_PROEVE_DAGE . ' days')->format('Y-m-d');
    $brancher = er_rens_brancher($d['brancher'] ?? []);
    $hvordan = $qr ? 'qr' : ($email !== '' ? 'mail' : 'sms');
    $note = nu() . ': ' . SAELG_NOTE . ', ' . ($bestil ? 'bestilling' : 'prøve') . ($qr ? ' vist som QR-kode' : " sendt som $hvordan");

    // Findes kunden allerede (samme mail eller telefon), bruges den, og linket sendes igen. Ellers oprettes en prøve.
    $q = $db->prepare("SELECT * FROM erhverv_kunder WHERE ((email <> '' AND email = ?) OR (tlf <> '' AND tlf = ?)) AND status IN ('venter', 'proeve', 'aktiv') ORDER BY id DESC LIMIT 1");
    $q->execute([$email ?: '-', $tlf ?: '-']);
    $k = $q->fetch();
    // Ingen mail eller telefon (QR-koden): samme firma fra salgssiden i dag genbruges, så to tryk ikke giver to kunder
    if (!$k && $email === '' && $tlf === '') {
        $q = $db->prepare("SELECT * FROM erhverv_kunder WHERE firma = ? AND email = '' AND tlf = '' AND status = 'proeve' AND oprettet >= ? AND noter LIKE ? ORDER BY id DESC LIMIT 1");
        $q->execute([$firma, gmdate('Y-m-d\TH:i:s\Z', time() - 43200), '%' . SAELG_NOTE . '%']);
        $k = $q->fetch();
    }
    if ($k) {
        // I prøven bruges det, Asger lige har valgt (kommuner, produkt, brancher). En betalende kunde beholder sine, for de
        // hænger sammen med prisen; kvitteringen siger det.
        $proeve = $k['status'] !== 'aktiv';
        $db->prepare("UPDATE erhverv_kunder SET noter = ?, status = CASE WHEN status = 'venter' THEN 'proeve' ELSE status END,
            proeve_slut = CASE WHEN status = 'venter' THEN ? ELSE proeve_slut END WHERE id = ?")
           ->execute([trim((string)($k['noter'] ?? '') . "\n" . $note), $slut, (int)$k['id']]);
        if ($proeve) {
            $db->prepare('UPDATE erhverv_kunder SET kommuner = ?, produkt = ? WHERE id = ?')->execute([implode(',', $kommuner), $produkt, (int)$k['id']]);
        }
        if ($brancher !== '' && ($proeve || trim((string)($k['brancher'] ?? '')) === '')) {
            $db->prepare('UPDATE erhverv_kunder SET brancher = ? WHERE id = ?')->execute([$brancher, (int)$k['id']]);
        }
        $ny = false;
    } else {
        $db->prepare('INSERT INTO erhverv_kunder (firma, kontakt, email, tlf, produkt, kommuner, brancher, status, proeve_slut, noter, mail, oprettet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
           ->execute([$firma, $kontakt, $email, $tlf, $produkt, implode(',', $kommuner), $brancher, 'proeve', $slut, $note, $mails ? 1 : 0, nu()]);
        $k = ['id' => (int)$db->lastInsertId()];
        $ny = true;
    }
    $q = $db->prepare('SELECT * FROM erhverv_kunder WHERE id = ?'); $q->execute([(int)$k['id']]); $k = $q->fetch();
    if ($bestil && $k['status'] !== 'proeve') fejl(400, "{$k['firma']} er allerede kunde. Send rapporten i stedet.");
    $link = er_link($k) . ($bestil ? '&bestil' : '');
    $navne = array_map(fn($s) => $aabne[$s] ?? $s, er_liste((string)$k['kommuner']));
    $steder = count($navne) > 1 ? implode(', ', array_slice($navne, 0, -1)) . ' og ' . end($navne) : ($navne[0] ?? '');
    $hej = 'Hej' . ($k['kontakt'] !== '' ? ' ' . explode(' ', $k['kontakt'])[0] : '');
    $gratis = $k['status'] === 'proeve' && $k['proeve_slut'] ? ' Den er gratis til ' . $dato((string)$k['proeve_slut']) . ' og stopper af sig selv.' : '';

    if ($bestil) {
        $sms = "$hej. Tak for snakken. Her kan I bestille Sagsvagt Erhverv til {$k['firma']}: $link\nJeg sender en ordrebekræftelse med prisen, før der kommer en faktura.\nMvh $SAELGER, Sagsvagt";
        $emne = 'Bestilling af Sagsvagt Erhverv';
        $tekst = "$hej\n\nTak for snakken. Knappen åbner jeres rapport fra $steder med formularen til bestillingen. Skriv, hvor fakturaen skal sendes hen.\n\nJeg sender en ordrebekræftelse med prisen inden for én hverdag. Der sendes ingen faktura, før I har den.\n\nVenlig hilsen\n$SAELGER, Sagsvagt";
        $knap = 'Åbn bestillingen';
    } else {
        $sms = "$hej. Tak for snakken. Her er jeres rapport fra Sagsvagt med tidlige signaler fra $steder.$gratis\n$link\nMvh $SAELGER, Sagsvagt";
        $emne = 'Jeres rapport fra Sagsvagt Erhverv';
        $tekst = "$hej\n\nTak for snakken. Her er rapporten til {$k['firma']} med tidlige signaler fra $steder." . ($gratis ? "$gratis Der kommer ingen regning.\n\nVil I fortsætte efter prøven, så tryk på \"Vi vil gerne fortsætte\" i rapporten." : '') . "\n\nVenlig hilsen\n$SAELGER, Sagsvagt";
        $knap = 'Åbn rapporten';
    }
    $sendt = false;
    if ($email !== '' && !$qr) {
        [$html, $txt] = mail_skabelon($emne, $tekst, $knap, $link, "Du får denne mail, fordi $SAELGER fra Sagsvagt har sendt den til $email efter jeres snak.");
        $sendt = send_mail($email, $emne, $html, $txt, (string)$admin['email']);
        if (!$sendt) fejl(502, 'Mailen kunne ikke sendes. Prøv igen, eller send linket som sms.');
    }
    svar(200, ['ok' => true, 'ny' => $ny, 'id' => (int)$k['id'], 'hvordan' => $hvordan, 'sendt' => $sendt, 'link' => $link,
        'tlf' => $tlf, 'sms' => $email === '' && !$qr ? $sms : null, 'firma' => $k['firma'], 'status' => $k['status'], 'kommuner' => $navne,
        'produkt' => ER_PRODUKTER[$k['produkt']] ?? $k['produkt']]);
}
fejl(400, 'Ukendt handling.');
