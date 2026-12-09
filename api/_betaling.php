<?php
// Plus og Pro betalt med kort eller MobilePay hver måned via QuickPay (Asger 8/12-2026; planen står i ideer/betaling-2026-12-07/plan.md).
//
// Sådan virker det:
//  1. Bestil (api/pakke.php) opretter en aftale hos QuickPay og sender læseren til QuickPays betalingsside. Der trækkes ingen penge,
//     og pakken skifter ikke endnu.
//  2. Når læseren har godkendt kortet eller MobilePay-aftalen, kalder QuickPay api/betal-svar.php. Svaret er signeret med kontoens
//     private nøgle. Først da får læseren Plus eller Pro (betal_aftale_svar).
//  3. Hver dag trækker betal_maaske_traek() de måneder, der er forfaldne. Det første træk sker dagen efter de 14 dages
//     fortrydelsesret, så den, der fortryder, ikke betaler noget (priser.html). Derefter én gang om måneden fra bestillingsdagen.
//     Opgaven kører fra api/besoeg.php som de andre opgaver, fordi Simply spærrer for robotter.
//  4. Afvises et træk, får læseren en mail og prøves igen efter BETAL_PAUSE_DAGE. Efter BETAL_FORSOEG afviste træk i træk
//     opsiges aftalen, og læseren går tilbage til Gratis.
//  5. Opsig i Min avis (api/pakke.php) og sletning af kontoen opsiger aftalen hos QuickPay med det samme.
//
// Nøglerne står i api/_konfig.php under 'quickpay' (se konfig.eksempel.php) og må aldrig i git. Uden nøgler, eller når
// redaktionen ikke har slået betalingen til i Hub (indstillingen betaling:kort), bestilles der med faktura som før.
// Kortdata kommer aldrig forbi vores server: læseren betaler på QuickPays egen side.
declare(strict_types=1);
require_once __DIR__ . '/_pakker.php';

const QP_API = 'https://api.quickpay.net';
const BETAL_FORSOEG = 3;     // [Asger] afviste træk i træk, før læseren går tilbage til Gratis
const BETAL_PAUSE_DAGE = 3;  // dage mellem to forsøg på at trække en afvist måned

// ---------- Opsætning ----------
function betal_konfig(): ?array {
    global $K;
    $q = $K['quickpay'] ?? null;
    return is_array($q) && ($q['api_noegle'] ?? '') !== '' && ($q['privat_noegle'] ?? '') !== '' ? $q : null;
}
// Nye bestillinger betales med kort eller MobilePay, når nøglerne står i _konfig.php, og redaktionen har slået det til i Hub
function betal_slaaet_til(): bool { return betal_konfig() !== null && indst_hent('betaling:kort') === '1'; }

// aftaler: én pr. bestilling. status: oprettet (sendt til betalingssiden), aktiv, opsagt, afbrudt (en nyere bestilling kom før)
// betalt_til: første dag, der ikke er betalt for endnu (NULL = intet trukket endnu; så regnes fra pakke_fra)
// traek: ét pr. forsøg på at trække en måned. beloeb i øre. status: afventer, betalt, afvist
// Rækkerne beholdes til regnskabet, også når kontoen slettes (abonnent_id sættes så til NULL)
function betal_tabeller(PDO $db): void {
    $id = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $db->exec("CREATE TABLE IF NOT EXISTS betal_aftaler (
        id $id, abonnent_id INT NULL, qp_id VARCHAR(30) NOT NULL DEFAULT '', ordre VARCHAR(20) NOT NULL DEFAULT '', pakke VARCHAR(10) NOT NULL,
        kommuner VARCHAR(500) NOT NULL DEFAULT '', status VARCHAR(12) NOT NULL DEFAULT 'oprettet', metode VARCHAR(40) NULL,
        oprettet VARCHAR(25) NOT NULL, aktiv_fra VARCHAR(25) NULL, opsagt VARCHAR(25) NULL, betalt_til VARCHAR(10) NULL,
        fejl INT NOT NULL DEFAULT 0, sidste_fejl VARCHAR(250) NULL, test TINYINT NOT NULL DEFAULT 0)");
    $db->exec("CREATE TABLE IF NOT EXISTS betal_traek (
        id $id, aftale_id INT NOT NULL, abonnent_id INT NULL, qp_id VARCHAR(30) NOT NULL DEFAULT '', ordre VARCHAR(20) NOT NULL DEFAULT '',
        beloeb INT NOT NULL, periode_fra VARCHAR(10) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'afventer',
        oprettet VARCHAR(25) NOT NULL, afgjort VARCHAR(25) NULL, besked VARCHAR(250) NULL)");
}

// ---------- QuickPays API (https://learn.quickpay.net/tech-talk/api/services/) ----------
// En fejl fra QuickPay med HTTP-koden (0, når QuickPay ikke svarede). Kun et afslag (4xx) betyder, at QuickPay har sagt nej;
// ved 0, 5xx, 408, 409 og 429 ved vi ikke, om forespørgslen gik igennem.
final class QpFejl extends RuntimeException {
    public int $http;
    public function __construct(string $besked, int $http) { parent::__construct($besked); $this->http = $http; }
    public function er_afslag(): bool { return $this->http >= 400 && $this->http < 500 && !in_array($this->http, [408, 409, 429], true); }
}
function qp(string $metode, string $sti, array $data = [], array $hoveder = []): array {
    $k = betal_konfig();
    if (!$k) throw new RuntimeException('QuickPay er ikke sat op i _konfig.php.');
    $ch = curl_init(rtrim((string)($k['api_url'] ?? QP_API), '/') . $sti);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $metode, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_USERPWD => ':' . $k['api_noegle'], // Basic auth med tomt brugernavn og API-nøglen som adgangskode
        CURLOPT_HTTPHEADER => array_merge(['Accept-Version: v10', 'Accept: application/json', 'Content-Type: application/json'], $hoveder),
    ]);
    if ($metode !== 'GET') curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data ?: new stdClass(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $raa = curl_exec($ch);
    $kode = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($raa === false) throw new QpFejl('QuickPay svarer ikke: ' . curl_error($ch), 0);
    $j = json_decode((string)$raa, true);
    if ($kode >= 400) throw new QpFejl("QuickPay $kode: " . mb_substr(is_array($j) ? (string)($j['message'] ?? json_encode($j)) : (string)$raa, 0, 200), $kode);
    return is_array($j) ? $j : [];
}
// Ordrenumre skal være unikke hos QuickPay og 4-20 tegn. Den tilfældige ende gør, at en tom testdatabase ikke genbruger et nummer.
function qp_ordre(string $type, int $id): string { return $type . $id . 'x' . bin2hex(random_bytes(3)); }
// Er handlingen godkendt? Den seneste handling af typen skal have status 20000 (Approved), og transaktionen skal være accepteret.
function qp_godkendt(array $t, string $type): ?bool {
    $ops = array_values(array_filter($t['operations'] ?? [], fn($o) => ($o['type'] ?? '') === $type && empty($o['pending'])));
    if (!$ops) return null; // ikke afgjort endnu
    return !empty($t['accepted']) && (string)(end($ops)['qp_status_code'] ?? '') === '20000';
}
function qp_besked(array $t): string {
    $o = end($t['operations']) ?: [];
    return mb_substr(trim(($o['qp_status_msg'] ?? '') . ' ' . ($o['aq_status_msg'] ?? '')) ?: (string)($t['state'] ?? ''), 0, 250);
}
// Callbacks er signeret: HMAC-SHA256 af hele den rå krop med kontoens private nøgle (https://learn.quickpay.net/tech-talk/api/callback/)
function qp_signatur_ok(string $krop, string $signatur): bool {
    $k = betal_konfig();
    return $k !== null && $signatur !== '' && hash_equals(hash_hmac('sha256', $krop, $k['privat_noegle']), strtolower($signatur));
}

// ---------- Datoer ----------
// Næste måned på samme dag som bestillingen ($anker = pakke_fra); findes dagen ikke (31/1 → februar), bruges månedens sidste dag
function plus_maaned(string $d, ?string $anker = null): string {
    $n = (new DateTimeImmutable($d))->modify('first day of next month');
    return $n->format('Y-m-') . sprintf('%02d', min((int)(new DateTimeImmutable($anker ?? $d))->format('j'), (int)$n->format('t')));
}
// Første betalingsdag efter $dag, regnet i hele måneder fra bestillingsdagen
function betal_naeste_betalingsdag(string $pakkeFra, string $dag): string {
    $d = $pakkeFra;
    while ($d <= $dag) $d = plus_maaned($d, $pakkeFra);
    return $d;
}
// Første dag, hvor der må trækkes: dagen efter fortrydelsesfristen
function betal_foerste_traek(string $pakkeFra): string { return date('Y-m-d', strtotime(pakke_fortryd_til($pakkeFra) . ' +1 day')); }

// ---------- Bestil: opret aftalen hos QuickPay og find betalingssiden ----------
function betal_start(PDO $db, array $b, string $pakke, string $kommuner): string {
    global $K;
    betal_tabeller($db);
    // En ældre bestilling, der aldrig blev betalt, gælder ikke længere
    $db->prepare("UPDATE betal_aftaler SET status = 'afbrudt' WHERE abonnent_id = ? AND status = 'oprettet'")->execute([$b['id']]);
    $db->prepare("INSERT INTO betal_aftaler (abonnent_id, pakke, kommuner, status, oprettet) VALUES (?, ?, ?, 'oprettet', ?)")->execute([$b['id'], $pakke, $kommuner, nu()]);
    $aid = (int)$db->lastInsertId();
    $ordre = qp_ordre('sva', $aid);
    $P = PAKKER[$pakke];
    $s = qp('POST', '/subscriptions', ['order_id' => $ordre, 'currency' => 'DKK', 'description' => "Sagsvagt {$P['navn']}, {$P['pris']} kr. pr. måned"]);
    $db->prepare('UPDATE betal_aftaler SET qp_id = ?, ordre = ? WHERE id = ?')->execute([(string)$s['id'], $ordre, $aid]);
    $link = [
        'amount' => $P['pris'] * 100, // øre; beløbet godkendes, men trækkes ikke
        'language' => 'da',
        'continue_url' => $K['site_url'] . 'min/?betaling=ok',
        'cancel_url' => $K['site_url'] . 'min/?betaling=afbrudt',
        'callback_url' => $K['site_url'] . 'api/betal-svar.php',
        // Apple Pay viser kun abonnementets detaljer, når der er en side, hvor man kan styre det
        'management_url' => $K['site_url'] . 'min/',
        'customer_email' => $b['email'],
    ];
    // Uden payment_methods viser QuickPay de metoder, der er slået til på kontoen. Kan begrænses i _konfig.php.
    if (($m = (string)(betal_konfig()['metoder'] ?? '')) !== '') $link['payment_methods'] = $m;
    $l = qp('PUT', "/subscriptions/{$s['id']}/link", $link);
    if (empty($l['url'])) throw new RuntimeException('QuickPay sendte ingen betalingsside.');
    return (string)$l['url'];
}

// ---------- Svar fra QuickPay (api/betal-svar.php) ----------
// Testbetalinger (testkort) kan laves på en rigtig konto. De giver kun en pakke, når _konfig.php siger 'test' => true.
function betal_test_ok(array $t): bool { return empty($t['test_mode']) || !empty(betal_konfig()['test']); }

function betal_aftale_svar(PDO $db, array $s): string {
    betal_tabeller($db);
    $q = $db->prepare('SELECT * FROM betal_aftaler WHERE qp_id = ? AND ordre = ?'); $q->execute([(string)($s['id'] ?? ''), (string)($s['order_id'] ?? '')]);
    $a = $q->fetch();
    if (!$a) return 'ukendt aftale';
    if ($a['status'] !== 'oprettet') return 'allerede ' . $a['status'];
    $ok = qp_godkendt($s, 'authorize');
    if ($ok === null) return 'ikke afgjort';
    if (!$ok) { $db->prepare('UPDATE betal_aftaler SET sidste_fejl = ? WHERE id = ?')->execute([qp_besked($s), $a['id']]); return 'afvist'; }
    if (!betal_test_ok($s)) { error_log('Sagsvagt betaling: testbetaling på aftale ' . $a['id'] . ' ignoreret'); return 'test ignoreret'; }
    $q = $db->prepare('SELECT * FROM abonnenter WHERE id = ?'); $q->execute([$a['abonnent_id']]);
    $b = $q->fetch();
    if (!$b) return 'ingen konto';
    $metode = mb_substr((string)($s['metadata']['brand'] ?? $s['metadata']['type'] ?? $s['acquirer'] ?? ''), 0, 40) ?: null;
    // Den nye aftale er aktiv; en tidligere (fx Plus, når man skifter til Pro) opsiges. Status skiftes kun fra 'oprettet', så
    // kommer QuickPays svar og et gensendt svar samtidig, er det kun det ene, der går videre (ellers dobbelte mails og opsigelser)
    $u = $db->prepare("UPDATE betal_aftaler SET status = 'aktiv', aktiv_fra = ?, metode = ?, test = ? WHERE id = ? AND status = 'oprettet'");
    $u->execute([nu(), $metode, empty($s['test_mode']) ? 0 : 1, $a['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet';
    $gamle = $db->prepare("SELECT * FROM betal_aftaler WHERE abonnent_id = ? AND status = 'aktiv' AND id <> ?"); $gamle->execute([$b['id'], $a['id']]);
    $betaltTil = null;
    $gamle = $gamle->fetchAll();
    foreach ($gamle as $g) {
        // Skift betaling (nyt kort) eller skift mellem Plus og Pro: det, der er betalt, følger med, så måneden ikke trækkes igen
        if (pakke_af($b) !== 'gratis' && $g['betalt_til'] && $g['betalt_til'] > (string)$betaltTil) $betaltTil = $g['betalt_til'];
        betal_opsig_aftale($db, $g);
    }
    // Fra faktura til kort: de måneder, der er faktureret, må ikke trækkes igen. Er fortrydelsesfristen udløbet, dækker
    // fakturaen til næste betalingsdag efter i dag, og kortet tager over derfra. Løber fristen, er der intet faktureret endnu,
    // så kortet betaler fra bestillingsdagen som en ny bestilling (fundet af Testpipeline 9/12-2026).
    if (!$gamle && pakke_af($b) !== 'gratis' && !empty($b['pakke_fra']) && !pakke_kan_fortryde($b))
        $betaltTil = betal_naeste_betalingsdag($b['pakke_fra'], i_dag());
    if ($betaltTil) $db->prepare('UPDATE betal_aftaler SET betalt_til = ? WHERE id = ?')->execute([$betaltTil, $a['id']]);
    $nu = pakke_af($b); $ny = $a['pakke'];
    $db->prepare('UPDATE abonnenter SET ' . pakke_fra_sql() . ', pakke = ?, kommuner = ? WHERE id = ?')
       ->execute([i_dag(), $ny, $a['kommuner'], $b['id']]);
    if ($nu !== $ny) pakke_mails($b, $nu, $ny, $a['kommuner'], '', false, true);
    return 'aktiv';
}

function betal_traek_svar(PDO $db, array $p): string {
    betal_tabeller($db);
    $q = $db->prepare('SELECT * FROM betal_traek WHERE ordre = ?'); $q->execute([(string)($p['order_id'] ?? '')]);
    $t = $q->fetch();
    if (!$t) return 'ukendt træk';
    if ($t['status'] !== 'afventer') return 'allerede ' . $t['status'];
    // Med auto_capture er trækket først betalt, når pengene er hævet (capture); afvises godkendelsen, kommer der ingen capture
    $godkendt = qp_godkendt($p, 'authorize');
    $haevet = qp_godkendt($p, 'capture');
    if ($godkendt === false || $haevet === false) return betal_traek_afvist($db, $t, qp_besked($p));
    if (!$haevet) return 'ikke afgjort';
    if (!betal_test_ok($p)) { error_log('Sagsvagt betaling: testtræk ' . $t['id'] . ' ignoreret'); return 'test ignoreret'; }
    // Kun fra 'afventer' (to samtidige svar: kun det ene går videre)
    $u = $db->prepare("UPDATE betal_traek SET status = 'betalt', afgjort = ?, qp_id = ? WHERE id = ? AND status = 'afventer'");
    $u->execute([nu(), (string)($p['id'] ?? $t['qp_id']), $t['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet';
    $q = $db->prepare('SELECT b.pakke_fra FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE a.id = ?'); $q->execute([$t['aftale_id']]);
    $fra = $q->fetchColumn() ?: null;
    $til = plus_maaned($t['periode_fra'], $fra);
    $db->prepare('UPDATE betal_aftaler SET betalt_til = ?, fejl = 0, sidste_fejl = NULL WHERE id = ?')->execute([$til, $t['aftale_id']]);
    // Blev trækket betalt, efter læseren skiftede pakke eller kort, følger det betalte med til den nye aftale (men ikke til en
    // ny bestilling efter Gratis: så er pakke_fra nyere end perioden)
    if ($fra && $fra <= $t['periode_fra'])
        $db->prepare("UPDATE betal_aftaler SET betalt_til = ? WHERE abonnent_id = ? AND status = 'aktiv' AND id <> ? AND (betalt_til IS NULL OR betalt_til < ?)")
           ->execute([$til, $t['abonnent_id'], $t['aftale_id'], $til]);
    return 'betalt';
}

function betal_traek_afvist(PDO $db, array $t, string $besked): string {
    global $K;
    $u = $db->prepare("UPDATE betal_traek SET status = 'afvist', afgjort = ?, besked = ? WHERE id = ? AND status = 'afventer'");
    $u->execute([nu(), $besked, $t['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet'; // et andet svar nåede først (fejl tælles og mails sendes kun én gang)
    $db->prepare('UPDATE betal_aftaler SET fejl = fejl + 1, sidste_fejl = ? WHERE id = ?')->execute([$besked, $t['aftale_id']]);
    $q = $db->prepare('SELECT a.*, b.email, b.kommuner AS b_kommuner, b.pakke AS b_pakke FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE a.id = ?');
    $q->execute([$t['aftale_id']]);
    $a = $q->fetch();
    if (!$a || $a['status'] !== 'aktiv') return 'afvist';
    $P = PAKKER[$a['pakke']] ?? PAKKER['plus'];
    if ((int)$a['fejl'] >= BETAL_FORSOEG) {
        // Tilbage til Gratis med den første kommune, som når redaktionen sætter pakken til Gratis (api/admin/pakker.php)
        betal_opsig_aftale($db, $a);
        $foerste = trim((string)(preg_split('/,/', (string)$a['b_kommuner'])[0] ?? ''));
        $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, kommuner = ? WHERE id = ?')->execute([$foerste, $a['abonnent_id']]);
        $tekst = "Vi har prøvet at trække betalingen for Sagsvagt {$P['navn']} " . BETAL_FORSOEG . " gange, men den blev afvist. Derfor er din aftale stoppet, og du følger nu {$foerste} gratis.\n\nVil du have {$P['navn']} igen, kan du bestille under Tilpas i Min avis.";
        [$html, $txt] = mail_skabelon("Sagsvagt {$P['navn']} er stoppet", $tekst, 'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du havde Sagsvagt {$P['navn']}.");
        @send_mail($a['email'], "Sagsvagt {$P['navn']} er stoppet", $html, $txt);
        $l = "{$a['email']} er sat tilbage til Gratis efter " . BETAL_FORSOEG . " afviste træk. Seneste svar fra QuickPay: $besked\n";
        @send_mail(TILMELDINGER_TIL, "Betaling stoppet: {$P['navn']} til {$a['email']}", '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($l, ENT_QUOTES, 'UTF-8') . '</pre>', $l);
        return 'stoppet';
    }
    $tekst = "Vi kunne ikke trække betalingen for Sagsvagt {$P['navn']} ({$P['pris']} kr.). Vi prøver igen om " . BETAL_PAUSE_DAGE . " dage.\n\nHar du fået nyt kort, så gå til Tilpas i Min avis og tryk Skift betaling. Afvises betalingen " . BETAL_FORSOEG . " gange, stopper aftalen, og du går tilbage til Gratis.";
    [$html, $txt] = mail_skabelon('Betalingen blev afvist', $tekst, 'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du har Sagsvagt {$P['navn']}.");
    @send_mail($a['email'], 'Betalingen for Sagsvagt blev afvist', $html, $txt);
    return 'afvist';
}

// ---------- Opsig ----------
// Stopper aftalen hos QuickPay. Lykkes det ikke, stoppes den alligevel her (så trækkes der ikke mere), og redaktionen får en mail.
function betal_opsig_aftale(PDO $db, array $a): void {
    $fejl = null;
    if ($a['qp_id'] !== '') {
        try { qp('POST', "/subscriptions/{$a['qp_id']}/cancel"); } catch (Throwable $e) { $fejl = $e->getMessage(); }
    }
    $db->prepare("UPDATE betal_aftaler SET status = 'opsagt', opsagt = ?, sidste_fejl = COALESCE(?, sidste_fejl) WHERE id = ?")->execute([nu(), $fejl, $a['id']]);
    if ($fejl) {
        $l = "Aftale {$a['qp_id']} (ordre {$a['ordre']}) kunne ikke opsiges hos QuickPay: $fejl\nOpsig den i QuickPay Manager. Sagsvagt trækker ikke mere på den.\n";
        @send_mail(TILMELDINGER_TIL, 'Opsig en aftale i QuickPay', '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($l, ENT_QUOTES, 'UTF-8') . '</pre>', $l);
    }
}
function betal_opsig_alle(PDO $db, int $abonnent): void {
    betal_tabeller($db);
    $q = $db->prepare("SELECT * FROM betal_aftaler WHERE abonnent_id = ? AND status IN ('aktiv', 'oprettet')"); $q->execute([$abonnent]);
    foreach ($q->fetchAll() as $a) {
        if ($a['status'] === 'aktiv') betal_opsig_aftale($db, $a);
        else $db->prepare("UPDATE betal_aftaler SET status = 'afbrudt' WHERE id = ?")->execute([$a['id']]);
    }
}
function betal_aktiv(PDO $db, int $abonnent): ?array {
    betal_tabeller($db);
    $q = $db->prepare("SELECT * FROM betal_aftaler WHERE abonnent_id = ? AND status = 'aktiv' ORDER BY id DESC LIMIT 1"); $q->execute([$abonnent]);
    return $q->fetch() ?: null;
}

// ---------- Det daglige træk (api/besoeg.php) ----------
// Returnerer, hvad der skete, til Hub og testene. $tving springer "én gang i døgnet" over.
function betal_maaske_traek(bool $tving = false): array {
    if (!betal_konfig()) return ['sprunget_over' => 'ikke sat op'];
    $db = db(); betal_tabeller($db);
    $idag = i_dag();
    if (!$tving && substr((string)indst_hent('drift:betal-dag'), 0, 10) === $idag) return ['sprunget_over' => 'kørt i dag'];
    if (!indst_laas('laas:betaling', 600)) return ['sprunget_over' => 'kører allerede'];
    indst_saet('drift:betal-dag', $idag);
    $ud = ['trukket' => 0, 'afventer' => 0, 'fejl' => []];
    try {
        // Træk, der stadig afventer efter et døgn: spørg QuickPay (hvis callbacken gik tabt)
        $q = $db->prepare("SELECT * FROM betal_traek WHERE status = 'afventer' AND qp_id <> '' AND oprettet < ?"); $q->execute([gmdate('Y-m-d\TH:i:s\Z', time() - 86400)]);
        foreach ($q->fetchAll() as $t) {
            try { betal_traek_svar($db, qp('GET', "/payments/{$t['qp_id']}")); } catch (Throwable $e) { $ud['fejl'][] = $e->getMessage(); }
        }
        // Træk, hvor QuickPay ikke svarede på POST /recurring: find betalingen på ordrenummeret. Findes den ikke, nåede
        // forespørgslen aldrig frem, og trækket lægges væk uden at tælle som afvist, så det sendes igen nedenfor.
        $q = $db->prepare("SELECT * FROM betal_traek WHERE status = 'afventer' AND qp_id = '' AND oprettet < ?"); $q->execute([gmdate('Y-m-d\TH:i:s\Z', time() - 3600)]);
        foreach ($q->fetchAll() as $t) {
            try {
                $fundet = qp('GET', '/payments?order_id=' . rawurlencode((string)$t['ordre']));
                if ($fundet && isset($fundet[0]['id'])) {
                    $db->prepare('UPDATE betal_traek SET qp_id = ? WHERE id = ?')->execute([(string)$fundet[0]['id'], $t['id']]);
                    betal_traek_svar($db, $fundet[0]);
                } else {
                    $db->prepare("UPDATE betal_traek SET status = 'ikke_sendt', afgjort = ?, besked = 'QuickPay modtog aldrig trækket' WHERE id = ?")->execute([nu(), $t['id']]);
                }
            } catch (Throwable $e) { $ud['fejl'][] = "Træk {$t['id']}: " . $e->getMessage(); }
        }
        $q = $db->query("SELECT a.*, b.pakke AS b_pakke, b.pakke_fra FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE a.status = 'aktiv'");
        foreach ($q->fetchAll() as $a) {
            if ($a['b_pakke'] !== $a['pakke'] || !$a['pakke_fra'] || !isset(PAKKER[$a['pakke']])) continue; // pakken er sat i hånden
            $periode = $a['betalt_til'] ?: $a['pakke_fra'];
            if ($periode > $idag || betal_foerste_traek($a['pakke_fra']) > $idag) continue; // ikke forfaldent, eller fortrydelsesfristen løber
            // Også træk på en tidligere aftale tæller (et skift, mens et træk afventer svar), så perioden ikke trækkes to gange
            $sidst = $db->prepare('SELECT status, oprettet, aftale_id FROM betal_traek WHERE abonnent_id = ? AND periode_fra = ? ORDER BY id DESC LIMIT 1');
            $sidst->execute([$a['abonnent_id'], $periode]);
            $s = $sidst->fetch();
            if ($s && $s['status'] === 'afventer') { $ud['afventer']++; continue; }
            // Pausen efter et afvist træk gælder kun samme aftale; en ny aftale (nyt kort eller skift) prøver med det samme
            if ($s && $s['status'] === 'afvist' && (int)$s['aftale_id'] === (int)$a['id'] && substr($s['oprettet'], 0, 10) > date('Y-m-d', strtotime("$idag -" . BETAL_PAUSE_DAGE . ' days'))) continue;
            try { betal_traek_en($db, $a, $periode); $ud['trukket']++; } catch (Throwable $e) { $ud['fejl'][] = "Aftale {$a['id']}: " . $e->getMessage(); }
        }
    } finally { indst_slip('laas:betaling'); }
    if ($ud['fejl']) throw new RuntimeException(implode(' · ', $ud['fejl'])); // vises under Drift i Hub
    return $ud;
}
function betal_traek_en(PDO $db, array $a, string $periode): void {
    global $K;
    $P = PAKKER[$a['pakke']];
    $db->prepare("INSERT INTO betal_traek (aftale_id, abonnent_id, beloeb, periode_fra, status, oprettet) VALUES (?, ?, ?, ?, 'afventer', ?)")
       ->execute([$a['id'], $a['abonnent_id'], $P['pris'] * 100, $periode, nu()]);
    $tid = (int)$db->lastInsertId();
    $ordre = qp_ordre('svt', $tid);
    $db->prepare('UPDATE betal_traek SET ordre = ? WHERE id = ?')->execute([$ordre, $tid]);
    try {
        $p = qp('POST', "/subscriptions/{$a['qp_id']}/recurring",
            ['amount' => $P['pris'] * 100, 'order_id' => $ordre, 'auto_capture' => true,
             'description' => "Sagsvagt {$P['navn']} fra " . pakke_dato($periode)], // description kræves af MobilePay
            ['QuickPay-Callback-Url: ' . $K['site_url'] . 'api/betal-svar.php']);
    } catch (QpFejl $e) {
        // Kun et afslag fra QuickPay (fx en aftale, der er stoppet hos QuickPay) er et afvist træk. Svarede QuickPay ikke,
        // eller fejlede de selv (5xx), kan pengene være hævet: trækket bliver stående som 'afventer' og slås op på
        // ordrenummeret ved næste kørsel, eller callbacken afgør det. Det må ikke trækkes igen, og læseren får ingen mail.
        if (!$e->er_afslag()) throw $e;
        betal_traek_afvist($db, ['id' => $tid, 'aftale_id' => $a['id']], mb_substr($e->getMessage(), 0, 250));
        return;
    }
    $db->prepare('UPDATE betal_traek SET qp_id = ? WHERE id = ?')->execute([(string)($p['id'] ?? ''), $tid]);
    if (qp_godkendt($p, 'capture') !== null || qp_godkendt($p, 'authorize') === false) betal_traek_svar($db, $p); // allerede afgjort
}
