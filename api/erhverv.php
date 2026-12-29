<?php
// Sagsvagt Erhverv: kundens kortside (erhverv/overblik.html) og listen (erhverv/sager.html) henter data her med nøglen fra linket.
//   rapport: kunden, signalerne og kundens vurderinger. Tæller besøget (sidst set og forrige besøg, så siden kan vise "nyt").
//            Plus overblikket: tilJer, maaske, aaben og kommuner (api/_erhverv.php, "Overblikket").
//   vurder:  kunden markerer et signal som relevant (ja), ikke relevant (nej) eller fjerner markeringen ('').
//   mail:    kunden slår den ugentlige mail til eller fra.
//   login:   logget ind på en konto med kundens e-mail (eller redaktionen): svarer med kundens nøgle (api/_erhverv.php, er_kunde_for_konto).
//   fortsaet: kunden i prøve trykker "Vi vil gerne fortsætte" og udfylder faktureringsoplysningerne (CVR, fakturamail, EAN,
//            reference, kontakt, betaling pr. måned eller år). De gemmes i erhverv_bestillinger, og Asger får en mail med svar-til kunden.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_erhverv.php';

$d = kraev_post();
begraens('erhverv:' . ip_noegle(), 120, 600);
$db = db(); er_tabeller($db);
// Logget ind uden link: kontoen giver kundens nøgle, og siden fortsætter med den som med linket
if (($d['handling'] ?? '') === 'login') {
    $b = bruger();
    if (!$b) fejl(401, 'Ikke logget ind.');
    $k = er_kunde_for_konto($db, $b);
    if (!$k) fejl(403, 'Kontoen ' . $b['email'] . ' har ikke adgang til Sagsvagt Erhverv. Skriv til mansa@sagsvagt.dk, så åbner vi for den.');
    svar(200, ['k' => er_noegle($k)]);
}
$kunde = er_kunde($db, (string)($d['k'] ?? ''));
if (!$kunde) {
    // Udløbet prøve eller ikke bekræftet endnu: sig det, i stedet for at linket ikke virker
    $k = er_kunde($db, (string)($d['k'] ?? ''), false);
    if ($k && $k['status'] === 'proeve') fejl(403, 'Prøveperioden sluttede ' . mm_dato((string)$k['proeve_slut']) . '. Skriv til mansa@sagsvagt.dk, hvis I vil fortsætte; så åbner vi rapporten igen med det samme.');
    if ($k && $k['status'] === 'venter') fejl(403, 'Bekræft først jeres e-mail med linket i mailen fra Sagsvagt.');
    if ($k && $k['status'] === 'pause') fejl(403, 'Rapporten er sat på pause. Skriv til mansa@sagsvagt.dk for at åbne den igen.');
    fejl(404, 'Linket virker ikke længere. Skriv til mansa@sagsvagt.dk, så sender vi et nyt.');
}
$id = (int)$kunde['id'];

$handling = (string)($d['handling'] ?? 'rapport');
if ($handling === 'vurder') {
    $sid = (string)($d['id'] ?? ''); $v = (string)($d['v'] ?? '');
    if (!preg_match('/^[a-z0-9\/._-]{1,160}$/', $sid) || !in_array($v, ['ja', 'nej', ''], true)) fejl(400, 'Ugyldig vurdering.');
    $db->prepare('DELETE FROM erhverv_vurderinger WHERE kunde_id = ? AND signal_id = ?')->execute([$id, $sid]);
    if ($v !== '') $db->prepare('INSERT INTO erhverv_vurderinger (kunde_id, signal_id, vurdering, tid) VALUES (?, ?, ?, ?)')->execute([$id, $sid, $v, nu()]);
    svar(200, ['ok' => true]);
}
if ($handling === 'foelg') {
    $sid = (string)($d['id'] ?? '');
    $s = null; foreach (er_signaler_til($kunde) as $x) if ($x['id'] === $sid) { $s = $x; break; }
    if (!$s || empty($s['n'])) fejl(404, 'Signalet findes ikke længere.');
    foreach (er_noegler([$s])[$s['n']] as $n) $db->prepare('DELETE FROM erhverv_foelger WHERE kunde_id = ? AND noegle = ?')->execute([$id, $n]);
    if (!empty($d['til'])) $db->prepare('INSERT INTO erhverv_foelger (kunde_id, noegle, titel, dato, tid) VALUES (?, ?, ?, ?, ?)')->execute([$id, $s['n'], mb_substr(er_titel($s), 0, 300), $s['dato'], nu()]);
    svar(200, ['ok' => true]);
}
if ($handling === 'pipeline') {
    // Status, note og ansvarlig på et signal (ref s:<nøgle>) eller et udbud (ref u:<TED-nummer>). Status '' fjerner det.
    $ref = (string)($d['ref'] ?? ''); $status = (string)($d['status'] ?? '');
    if (!preg_match('/^(s:[^\x00-\x1f]{3,215}|u:\d{1,8}-\d{4})$/u', $ref) || ($status !== '' && !isset(ER_PIPELINE[$status]))) fejl(400, 'Ugyldig pipeline.');
    // Et signal ligger der én gang, også når det har haft flere nøgler (er_noegler)
    $refs = $ref[0] === 's' ? array_map(fn($n) => "s:$n", er_noegler(er_signaler_til($kunde))[substr($ref, 2)] ?? [substr($ref, 2)]) : [$ref];
    foreach ($refs as $r) $db->prepare('DELETE FROM erhverv_pipeline WHERE kunde_id = ? AND ref = ?')->execute([$id, $r]);
    if ($status === '') svar(200, ['ok' => true]);
    $ref = $refs[0];
    $titel = mb_substr(trim((string)($d['titel'] ?? '')), 0, 300) ?: $ref;
    $note = mb_substr((string)($d['note'] ?? ''), 0, 4000); $ansv = mb_substr(trim((string)($d['ansvarlig'] ?? '')), 0, 80);
    $db->prepare('INSERT INTO erhverv_pipeline (kunde_id, ref, titel, status, note, ansvarlig, opdateret) VALUES (?, ?, ?, ?, ?, ?, ?)')->execute([$id, $ref, $titel, $status, $note, $ansv, nu()]);
    // Et signal i pipelinen følges automatisk, så kunden får besked i mandagsmailen, når sagen rykker
    if (str_starts_with($ref, 's:') && in_array($status, ['undersoeger', 'kontakt', 'byder'], true)) {
        $n = substr($ref, 2);
        if (!in_array($n, array_column(er_foelger($db, $kunde), 'noegle'), true)) {
            $sd = ''; foreach (er_signaler_til($kunde) as $x) if (($x['n'] ?? '') === $n && $x['dato'] > $sd) $sd = $x['dato'];
            if ($sd !== '') $db->prepare('INSERT INTO erhverv_foelger (kunde_id, noegle, titel, dato, tid) VALUES (?, ?, ?, ?, ?)')->execute([$id, $n, $titel, $sd, nu()]);
        }
    }
    svar(200, ['ok' => true]);
}
if ($handling === 'mail') {
    $db->prepare('UPDATE erhverv_kunder SET mail = ? WHERE id = ?')->execute([empty($d['til']) ? 0 : 1, $id]);
    svar(200, ['ok' => true, 'mail' => empty($d['til']) ? 0 : 1]);
}

if ($handling === 'fortsaet') {
    // "Vi vil gerne fortsætte" i prøven. Asger får en mail med kundens adresse som svar-til og tager kontakten om pris og vilkår.
    // Prøven, prisen og status ændres ikke her: det beslutter Asger. Højst én mail pr. kunde pr. døgn; trykker de igen, er svaret bare ok.
    if ($kunde['status'] !== 'proeve') fejl(400, 'I er allerede kunde. Skriv til mansa@sagsvagt.dk, hvis noget skal ændres.');
    // Faktureringsoplysningerne (formularen i rapporten). Uden dem virker knappen som før: Asger får kun en mail.
    $b = null;
    if (isset($d['cvr']) || isset($d['fakturamail'])) {
        $ren = fn(string $f, int $max) => mb_substr(trim(preg_replace('/[\x00-\x1f\x7f]+/u', ' ', (string)($d[$f] ?? ''))), 0, $max);
        $b = ['firma' => $ren('firma', 120) ?: (string)$kunde['firma'], 'cvr' => preg_replace('/\s+/', '', (string)($d['cvr'] ?? '')),
              'fakturamail' => $ren('fakturamail', 254), 'ean' => preg_replace('/\s+/', '', (string)($d['ean'] ?? '')), 'reference' => $ren('reference', 60),
              'kontakt' => $ren('kontakt', 100), 'betaling' => (string)($d['betaling'] ?? 'md'), 'kommentar' => $ren('kommentar', 1000)];
        if (!preg_match('/^\d{8}$/', $b['cvr'])) fejl(400, 'CVR-nummeret skal være 8 cifre.');
        if (!filter_var($b['fakturamail'], FILTER_VALIDATE_EMAIL)) fejl(400, 'Skriv den e-mail, fakturaen skal sendes til.');
        if ($b['ean'] !== '' && !preg_match('/^\d{13}$/', $b['ean'])) fejl(400, 'EAN-nummeret skal være 13 cifre. Lad feltet være tomt, hvis I ikke har et.');
        if (!in_array($b['betaling'], ['md', 'aar'], true)) fejl(400, 'Vælg, om I vil betale pr. måned eller pr. år.');
        // Har kunden allerede sendt formularen, og er oplysningerne nu anderledes, får Asger en ny mail (se nedenfor)
        $q = $db->prepare('SELECT firma, cvr, fakturamail, ean, reference, kontakt, betaling, kommentar FROM erhverv_bestillinger WHERE kunde_id = ?'); $q->execute([$id]);
        $gammel = $q->fetch() ?: null;
        $rettet = $gammel !== null && array_map('strval', $gammel) !== array_map('strval', $b);
        $db->beginTransaction();
        $db->prepare('DELETE FROM erhverv_bestillinger WHERE kunde_id = ?')->execute([$id]);
        $db->prepare('INSERT INTO erhverv_bestillinger (kunde_id, firma, cvr, fakturamail, ean, reference, kontakt, betaling, kommentar, oprettet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
           ->execute([$id, $b['firma'], $b['cvr'], $b['fakturamail'], $b['ean'], $b['reference'], $b['kontakt'], $b['betaling'], $b['kommentar'], nu()]);
        if (empty($kunde['cvr'])) $db->prepare('UPDATE erhverv_kunder SET cvr = ? WHERE id = ?')->execute([$b['cvr'], $id]);
        // Fik kunden linket som sms, har vi ingen mail endnu: fakturamailen bliver kundens mail
        if (trim((string)$kunde['email']) === '') { $db->prepare('UPDATE erhverv_kunder SET email = ? WHERE id = ?')->execute([$b['fakturamail'], $id]); $kunde['email'] = $b['fakturamail']; }
        $db->commit();
    }
    // Én mail pr. døgn; retter kunden oplysningerne samme døgn, kommer der en ny med de rettede (højst tre rettelser pr. døgn)
    $n = 'erhverv-fortsaet:' . $id;
    $foerste = !for_mange($n, 1, 86400);
    $ret = !$foerste && !empty($rettet) && !for_mange("erhverv-fortsaet-ret:$id", 3, 86400);
    if ($foerste || $ret) {
        $t = "{$kunde['firma']} vil gerne fortsætte efter prøven.\n\nKontakt: " . ($kunde['kontakt'] ?: '-') . " <{$kunde['email']}>\nProdukt: " . (ER_PRODUKTER[$kunde['produkt']] ?? $kunde['produkt'])
           . "\nKommuner: " . implode(', ', er_daekning_navne($kunde))
           . "\nPrøven slutter: " . ($kunde['proeve_slut'] ? mm_dato((string)$kunde['proeve_slut']) : '-') . "\nBesøg på rapporten: " . (int)$kunde['besoeg']
           . ($b ? "\n\nFakturering\nFirma: {$b['firma']}\nCVR: {$b['cvr']}\nFakturamail: {$b['fakturamail']}\nEAN: " . ($b['ean'] ?: '-') . "\nReference: " . ($b['reference'] ?: '-')
               . "\nKontaktperson: " . ($b['kontakt'] ?: '-') . "\nBetaling: " . ($b['betaling'] === 'aar' ? 'pr. år' : 'pr. måned') . ($b['kommentar'] !== '' ? "\nBesked: {$b['kommentar']}" : '')
               . "\n\nHjernen laver ordrebekræftelse, velkomst og fakturagrundlag som kladder næste morgen (salg.py bestillinger)." : '')
           . "\n\nKunden har fået at vide, at du skriver eller ringer inden for én hverdag om pris og vilkår. Tryk svar for at skrive til kunden.\n";
        if ($ret) $t = "{$kunde['firma']} har rettet faktureringsoplysningerne. Brug disse i stedet for dem i den første mail.\n\n" . $t;
        if (!send_mail(TILMELDINGER_TIL, $ret ? "Erhverv: {$kunde['firma']} har rettet faktureringsoplysningerne" : "Erhverv: {$kunde['firma']} vil gerne fortsætte", '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($t, ENT_QUOTES, 'UTF-8') . '</pre>', $t, (string)$kunde['email']))
            fejl(502, 'Beskeden kom ikke frem. Skriv til mansa@sagsvagt.dk, så svarer vi inden for én hverdag.');
        noter_forsoeg($ret ? "erhverv-fortsaet-ret:$id" : $n);
        $db->prepare('UPDATE erhverv_kunder SET noter = ? WHERE id = ?')->execute([trim((string)($kunde['noter'] ?? '') . "\n" . nu() . ($ret ? ': rettede faktureringsoplysningerne' : ': vil gerne fortsætte (knappen i rapporten)')), $id]);
    }
    svar(200, ['ok' => true]);
}

// Et besøg tæller, når der er gået over en halv time siden sidst; "forrige" er det besøg før, så nyt siden sidst giver mening.
// stille: telefonen kigger selv efter nyt om morgenen for at give besked. Det er ikke et besøg, så intet tælles eller flyttes
$forrige = $kunde['sidst_set'];
if (($d['stille'] ?? false) === true) {
    if ($forrige && strtotime($forrige) >= time() - 1800) $forrige = $kunde['forrige_set'];
} elseif (!$forrige || strtotime($forrige) < time() - 1800) {
    $db->prepare('UPDATE erhverv_kunder SET forrige_set = sidst_set, sidst_set = ?, besoeg = besoeg + 1 WHERE id = ?')->execute([nu(), $id]);
} else {
    $forrige = $kunde['forrige_set'];
    $db->prepare('UPDATE erhverv_kunder SET sidst_set = ? WHERE id = ?')->execute([nu(), $id]);
}
$p = $db->prepare('SELECT ref, titel, status, note, ansvarlig, opdateret FROM erhverv_pipeline WHERE kunde_id = ? ORDER BY opdateret DESC'); $p->execute([$id]);
$q = $db->prepare('SELECT signal_id, vurdering FROM erhverv_vurderinger WHERE kunde_id = ?'); $q->execute([$id]);
$i = er_indeks();
$navne = array_column($i['kommuner'], 'navn', 'slug');
$signaler = er_signaler_til($kunde);
// Overblikket (skitse D): op til tre sager til jer, måske til jer, beløb i tidlige sager og dækningen pr. kommune
$tilJer = er_til_jer_liste($kunde, $signaler);
$noegler = er_noegler($signaler); $pipeline = []; // den nyeste, når to sager er blevet til ét projekt
foreach ($p->fetchAll() as $r) { if ($r['ref'][0] === 's') $r['ref'] = 's:' . ($noegler[substr($r['ref'], 2)][0] ?? substr($r['ref'], 2)); $pipeline[$r['ref']] ??= $r; }
svar(200, [
    'kunde' => ['firma' => $kunde['firma'], 'produkt' => $kunde['produkt'], 'produktnavn' => ER_PRODUKTER[$kunde['produkt']] ?? '',
        'kommuner' => array_map(fn($s) => ['slug' => $s, 'navn' => $navne[$s] ?? $s], er_kunde_kommuner($kunde)),
        'daekning' => er_daekning_navne($kunde),
        'kontakt' => (string)$kunde['kontakt'], 'email' => (string)$kunde['email'], 'cvr' => (string)($kunde['cvr'] ?? ''),
        'ord' => er_liste((string)$kunde['ord']), 'brancher' => er_brancher($kunde), 'status' => $kunde['status'], 'proeve_slut' => $kunde['proeve_slut'], 'mail' => (int)$kunde['mail'], 'varsel' => (int)($kunde['varsel'] ?? 1),
        'modtagere' => er_modtagere($kunde), 'forrige' => $forrige],
    'meta' => ['genereret' => $i['genereret'] ?? null, 'dage' => $i['dage'] ?? 90, 'raekke' => $i['raekke'], 'stadier' => $i['stadier'], 'typer' => er_navne()['typer']],
    'signaler' => $signaler,
    'foelger' => er_foelger($db, $kunde, $signaler),
    'udbud' => er_udbud_til($kunde),
    'pipeline' => array_values($pipeline), 'pipelineStatus' => ER_PIPELINE,
    'udbudGrupper' => ['alle' => $i['udbudGrupper'] ?? [], 'produkt' => er_udbud_grupper((string)$kunde['produkt']), 'hentet' => $i['udbudHentet'] ?? null],
    'vurderinger' => array_column($q->fetchAll(), 'vurdering', 'signal_id'),
    'tilJer' => $tilJer,
    'maaske' => er_maaske($kunde, $signaler, $tilJer),
    'aaben' => er_aaben($kunde, $signaler),
    'kommuner' => er_daekning($kunde, $signaler),
    'fliser' => er_flise_noegle($kunde), // natkortet på kortsiden (api/flise.php)
]);
