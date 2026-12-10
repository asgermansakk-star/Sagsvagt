<?php
// Plus og Pro betalt med MobilePay hver måned, direkte via Vipps MobilePays Recurring API uden en mellemmand
// (Asger 10/12-2026: "Ja, byg om"; før QuickPay). API: https://developer.vippsmobilepay.com/docs/APIs/recurring-api/
//
// Sådan virker det:
//  1. Bestil (api/pakke.php) opretter en aftale hos MobilePay og sender læseren til MobilePay, hvor aftalen godkendes i appen.
//     Der trækkes ingen penge, og pakken skifter ikke endnu.
//  2. Aftalen er godkendt, når MobilePay siger ACTIVE. Det spørger vi selv MobilePay om (GET agreement), når læseren kommer
//     tilbage til Min avis (api/mig.php), når MobilePays webhook melder noget (api/betal-svar.php), og i det daglige job.
//     Vi stoler kun på det, MobilePays API svarer; webhookens indhold bruges kun som et prik.
//  3. Hver dag opretter betal_maaske_traek() de træk, der er forfaldne. Et træk skal oprettes mindst én dag før forfaldsdagen,
//     så det oprettes dagen før og forfalder dagen efter de 14 dages fortrydelsesret (priser.html, salgsbetingelser.html).
//     Derefter én gang om måneden fra bestillingsdagen. Opgaven kører fra api/besoeg.php, fordi Simply spærrer for robotter.
//  4. Afvises et træk, får læseren en mail og prøves igen efter BETAL_PAUSE_DAGE. Efter BETAL_FORSOEG afviste træk i træk
//     stoppes aftalen, og læseren går tilbage til Gratis.
//  5. Opsig i Min avis (api/pakke.php) og sletning af kontoen stopper aftalen hos MobilePay med det samme. Stopper læseren
//     aftalen i MobilePay-appen, går de tilbage til Gratis.
//
// Nøglerne står i api/_konfig.php under 'mobilepay' (se konfig.eksempel.php) og må aldrig i git. Uden nøgler, eller når
// redaktionen ikke har slået betalingen til i Hub (indstillingen betaling:kort), bestilles der med faktura som før.
// Kortdata kommer aldrig forbi os: læseren betaler i MobilePay-appen.
// Kolonnen qp_id hedder sådan fra QuickPay-tiden og holder nu MobilePays id (agreementId for aftaler, chargeId for træk).
declare(strict_types=1);
require_once __DIR__ . '/_pakker.php';

const MP_API = 'https://api.vipps.no';
const MP_API_TEST = 'https://apitest.vipps.no';
const BETAL_FORSOEG = 3;     // [Asger] afviste træk i træk, før læseren går tilbage til Gratis
const BETAL_PAUSE_DAGE = 3;  // dage mellem to forsøg på at trække en afvist måned
const MP_HAENDELSER = ['recurring.agreement-activated.v1', 'recurring.agreement-rejected.v1', 'recurring.agreement-stopped.v1',
    'recurring.agreement-expired.v1', 'recurring.charge-captured.v1', 'recurring.charge-failed.v1', 'recurring.charge-canceled.v1'];

// ---------- Opsætning ----------
function betal_konfig(): ?array {
    global $K;
    $m = $K['mobilepay'] ?? null;
    if (!is_array($m)) return null;
    foreach (['client_id', 'client_secret', 'abonnement_noegle', 'msn'] as $n) if (trim((string)($m[$n] ?? '')) === '') return null;
    return $m;
}
// Nye bestillinger betales med MobilePay, når nøglerne står i _konfig.php, og redaktionen har slået det til i Hub
function betal_slaaet_til(): bool { return betal_konfig() !== null && indst_hent('betaling:kort') === '1'; }
function mp_test(): bool { return !empty(betal_konfig()['test']); }

// aftaler: én pr. bestilling. status: oprettet (sendt til MobilePay), aktiv, opsagt, afbrudt (aldrig godkendt, eller en nyere
// bestilling kom før). betalt_til: første dag, der ikke er betalt for endnu (NULL = intet trukket endnu; så regnes fra pakke_fra)
// traek: ét pr. forsøg på at trække en måned. beloeb i øre. status: afventer, betalt, afvist, ikke_sendt
// Rækkerne beholdes til regnskabet, også når kontoen slettes (abonnent_id sættes så til NULL)
function betal_tabeller(PDO $db): void {
    pakker_tabeller($db); // pakke_slut og slut_kommune bruges, også når kun webhooken kører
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

// ---------- MobilePays API ----------
// En fejl fra MobilePay med HTTP-koden (0, når MobilePay ikke svarede). Kun et afslag (4xx) betyder, at MobilePay har sagt nej;
// ved 0, 5xx, 408, 409 og 429 ved vi ikke, om forespørgslen gik igennem.
final class MpFejl extends RuntimeException {
    public int $http;
    public function __construct(string $besked, int $http) { parent::__construct($besked); $this->http = $http; }
    public function er_afslag(): bool { return $this->http >= 400 && $this->http < 500 && !in_array($this->http, [408, 409, 429], true); }
}
function mp_url(): string {
    $k = betal_konfig();
    return rtrim((string)($k['api_url'] ?? (!empty($k['test']) ? MP_API_TEST : MP_API)), '/');
}
function mp_http(string $metode, string $sti, ?array $data, array $hoveder): array {
    $ch = curl_init(mp_url() . $sti);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $metode, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => array_merge(['Accept: application/json', 'Content-Type: application/json'], $hoveder)]);
    if ($metode !== 'GET') curl_setopt($ch, CURLOPT_POSTFIELDS, $data === null ? '' : json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $raa = curl_exec($ch);
    $kode = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($raa === false) throw new MpFejl('MobilePay svarer ikke: ' . curl_error($ch), 0);
    $j = json_decode((string)$raa, true);
    if ($kode >= 400) {
        $besked = is_array($j) ? (string)($j['detail'] ?? $j['title'] ?? $j['message'] ?? json_encode($j, JSON_UNESCAPED_UNICODE)) : (string)$raa;
        throw new MpFejl("MobilePay $kode: " . mb_substr($besked, 0, 200), $kode);
    }
    return is_array($j) ? $j : [];
}
// Adgangsnøglen gælder en time i test og et døgn i drift; den genbruges i samme kald til PHP
function mp_token(): string {
    static $token = null, $udloeber = 0;
    if ($token !== null && time() < $udloeber) return $token;
    $k = betal_konfig();
    if (!$k) throw new RuntimeException('MobilePay er ikke sat op i _konfig.php.');
    $j = mp_http('POST', '/accesstoken/get', null, ['client_id: ' . $k['client_id'], 'client_secret: ' . $k['client_secret'],
        'Ocp-Apim-Subscription-Key: ' . $k['abonnement_noegle'], 'Merchant-Serial-Number: ' . $k['msn']]);
    if (empty($j['access_token'])) throw new MpFejl('MobilePay sendte ingen adgangsnøgle.', 0);
    $token = (string)$j['access_token'];
    $udloeber = time() + max(60, (int)($j['expires_in'] ?? 3600) - 300);
    return $token;
}
// $noegle: Idempotency-Key, som MobilePay kræver på alt andet end GET. Samme nøgle igen giver samme svar, ikke et nyt træk.
function mp(string $metode, string $sti, ?array $data = null, string $noegle = ''): array {
    $k = betal_konfig();
    if (!$k) throw new RuntimeException('MobilePay er ikke sat op i _konfig.php.');
    $h = ['Authorization: Bearer ' . mp_token(), 'Ocp-Apim-Subscription-Key: ' . $k['abonnement_noegle'], 'Merchant-Serial-Number: ' . $k['msn'],
        'Vipps-System-Name: sagsvagt', 'Vipps-System-Version: 1', 'Vipps-System-Plugin-Name: sagsvagt-betaling', 'Vipps-System-Plugin-Version: 1'];
    if ($metode !== 'GET') $h[] = 'Idempotency-Key: ' . ($noegle !== '' ? $noegle : bin2hex(random_bytes(12)));
    return mp_http($metode, $sti, $data, $h);
}
// Ordrenumre: 4-20 tegn af bogstaver, tal, - og _. Den tilfældige ende gør, at en tom testdatabase ikke genbruger et nummer.
function qp_ordre(string $type, int $id): string { return $type . $id . 'x' . bin2hex(random_bytes(3)); }
function mp_aftale_hent(string $id): array { return mp('GET', '/recurring/v3/agreements/' . rawurlencode($id)); }
function mp_traek_hent(string $aftale, string $traek): array {
    return mp('GET', '/recurring/v3/agreements/' . rawurlencode($aftale) . '/charges/' . rawurlencode($traek));
}

// ---------- Webhooks (api/betal-svar.php) ----------
// Hemmeligheden får vi, når webhooken registreres (betal_webhook_registrer). Den kan også stå i _konfig.php.
function mp_webhook_hemmelighed(): string {
    return (string)(betal_konfig()['webhook_hemmelighed'] ?? '') ?: (string)indst_hent('mobilepay:webhook-hemmelighed');
}
// Registrér api/betal-svar.php hos MobilePay én gang (fra Hub, når betalingen slås til). Gemmer id og hemmelighed.
function betal_webhook_registrer(): bool {
    global $K;
    if (mp_webhook_hemmelighed() !== '') return false;
    $j = mp('POST', '/webhooks/v1/webhooks', ['url' => $K['site_url'] . 'api/betal-svar.php', 'events' => MP_HAENDELSER]);
    if (empty($j['secret'])) throw new MpFejl('MobilePay sendte ingen hemmelighed for webhooken.', 0);
    indst_saet('mobilepay:webhook-id', (string)($j['id'] ?? ''));
    indst_saet('mobilepay:webhook-hemmelighed', (string)$j['secret']);
    return true;
}
// Signeret som beskrevet på https://developer.vippsmobilepay.com/docs/APIs/webhooks-api/request-authentication/:
// x-ms-content-sha256 er base64(SHA-256(krop)), og Authorization har Signature=base64(HMAC-SHA256(hemmelighed,
// "POST\n<sti og query>\n<x-ms-date>;<host>;<x-ms-content-sha256>")).
function mp_signatur_ok(string $krop, string $sti, string $host, string $dato, string $indhold, string $auth): bool {
    $hem = mp_webhook_hemmelighed();
    if ($hem === '' || $dato === '' || $indhold === '' || $auth === '') return false;
    if (!hash_equals(base64_encode(hash('sha256', $krop, true)), $indhold)) return false;
    if (!preg_match('/Signature=([A-Za-z0-9+\/=]+)/', $auth, $m)) return false;
    $forventet = base64_encode(hash_hmac('sha256', "POST\n$sti\n$dato;$host;$indhold", $hem, true));
    return hash_equals($forventet, $m[1]);
}
// En hændelse fra webhooken: slå aftalen eller trækket op hos MobilePay og afgør det derfra
function betal_haendelse(PDO $db, array $h): string {
    $aftale = (string)($h['agreementId'] ?? '');
    if ($aftale === '') return 'ingen aftale';
    $type = (string)($h['eventType'] ?? '');
    if (str_starts_with($type, 'recurring.agreement-')) return betal_aftale_svar($db, mp_aftale_hent($aftale));
    if (str_starts_with($type, 'recurring.charge-') && ($c = (string)($h['chargeId'] ?? '')) !== '') return betal_traek_svar($db, mp_traek_hent($aftale, $c));
    return 'ukendt hændelse';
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
// Opsiger læseren efter fortrydelsesfristen, gælder pakken resten af den betalte periode (Asger 10/12-2026). Giver den sidste
// dag, eller null, når der ikke er betalt for mere end i dag (så går læseren til Gratis med det samme). Med MobilePay er det
// betalt_til; med faktura den periode, fakturaen dækker (til næste betalingsdag regnet fra bestillingsdagen).
function pakke_slutdato(array $b, ?array $aftale): ?string {
    if (pakke_af($b) === 'gratis' || empty($b['pakke_fra']) || pakke_kan_fortryde($b)) return null;
    if (!empty($b['pakke_slut'])) return (string)$b['pakke_slut'];
    $idag = i_dag();
    $til = $aftale ? ($aftale['betalt_til'] ?: null) : betal_naeste_betalingsdag($b['pakke_fra'], $idag);
    return $til && $til > $idag ? date('Y-m-d', strtotime("$til -1 day")) : null;
}
function betal_i_morgen(): string { return date('Y-m-d', strtotime(i_dag() . ' +1 day')); }

// ---------- Bestil: opret aftalen hos MobilePay ----------
function betal_start(PDO $db, array $b, string $pakke, string $kommuner): string {
    global $K;
    betal_tabeller($db);
    // En ældre bestilling, der aldrig blev godkendt, gælder ikke længere
    $db->prepare("UPDATE betal_aftaler SET status = 'afbrudt' WHERE abonnent_id = ? AND status = 'oprettet'")->execute([$b['id']]);
    $db->prepare("INSERT INTO betal_aftaler (abonnent_id, pakke, kommuner, status, oprettet, test) VALUES (?, ?, ?, 'oprettet', ?, ?)")
       ->execute([$b['id'], $pakke, $kommuner, nu(), mp_test() ? 1 : 0]);
    $aid = (int)$db->lastInsertId();
    $ordre = qp_ordre('sva', $aid);
    $db->prepare('UPDATE betal_aftaler SET ordre = ? WHERE id = ?')->execute([$ordre, $aid]);
    $P = PAKKER[$pakke];
    $a = mp('POST', '/recurring/v3/agreements', [
        'pricing' => ['type' => 'LEGACY', 'amount' => $P['pris'] * 100, 'currency' => 'DKK'], // øre
        'interval' => ['unit' => 'MONTH', 'count' => 1],
        'merchantRedirectUrl' => $K['site_url'] . 'min/?betaling=ok',
        // Siden, hvor læseren kan styre og opsige aftalen ("Administrer hos forretningen" i appen)
        'merchantAgreementUrl' => $K['site_url'] . 'min/',
        'productName' => "Sagsvagt {$P['navn']}",
        'productDescription' => "{$P['pris']} kr. pr. måned. Første betaling efter 14 dages fortrydelsesret.",
        'externalId' => $ordre,
    ], $ordre);
    if (empty($a['agreementId']) || empty($a['vippsConfirmationUrl'])) throw new RuntimeException('MobilePay sendte ingen aftale.');
    $db->prepare('UPDATE betal_aftaler SET qp_id = ? WHERE id = ?')->execute([(string)$a['agreementId'], $aid]);
    return (string)$a['vippsConfirmationUrl'];
}

// ---------- Aftalens status hos MobilePay ----------
// $s er aftalen, som MobilePays API returnerer den (GET agreement)
function betal_aftale_svar(PDO $db, array $s): string {
    betal_tabeller($db);
    $q = $db->prepare('SELECT * FROM betal_aftaler WHERE qp_id = ?'); $q->execute([(string)($s['id'] ?? '')]);
    $a = $q->fetch();
    if (!$a || (string)($s['id'] ?? '') === '') return 'ukendt aftale';
    $status = (string)($s['status'] ?? '');
    if ($a['status'] === 'aktiv' && $status === 'STOPPED') return betal_aftale_stoppet($db, $a);
    if ($a['status'] !== 'oprettet') return 'allerede ' . $a['status'];
    if ($status === 'EXPIRED' || $status === 'STOPPED') {
        $db->prepare("UPDATE betal_aftaler SET status = 'afbrudt', sidste_fejl = ? WHERE id = ? AND status = 'oprettet'")->execute(["MobilePay: $status", $a['id']]);
        return 'afbrudt';
    }
    if ($status !== 'ACTIVE') return 'ikke afgjort';
    $q = $db->prepare('SELECT * FROM abonnenter WHERE id = ?'); $q->execute([$a['abonnent_id']]);
    $b = $q->fetch();
    if (!$b) return 'ingen konto';
    // Den nye aftale er aktiv; en tidligere (fx Plus, når man skifter til Pro) stoppes. Status skiftes kun fra 'oprettet', så
    // kommer to svar samtidig (læseren kommer tilbage, og webhooken melder), er det kun det ene, der går videre
    $u = $db->prepare("UPDATE betal_aftaler SET status = 'aktiv', aktiv_fra = ?, metode = 'MobilePay' WHERE id = ? AND status = 'oprettet'");
    $u->execute([nu(), $a['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet';
    $gamle = $db->prepare("SELECT * FROM betal_aftaler WHERE abonnent_id = ? AND status = 'aktiv' AND id <> ?"); $gamle->execute([$b['id'], $a['id']]);
    $betaltTil = null;
    $gamle = $gamle->fetchAll();
    foreach ($gamle as $g) {
        // Skift betaling eller skift mellem Plus og Pro: det, der er betalt, følger med, så måneden ikke trækkes igen
        if (pakke_af($b) !== 'gratis' && $g['betalt_til'] && $g['betalt_til'] > (string)$betaltTil) $betaltTil = $g['betalt_til'];
        betal_opsig_aftale($db, $g);
    }
    // Fra faktura til MobilePay: de måneder, der er faktureret, må ikke trækkes igen. Er fortrydelsesfristen udløbet, dækker
    // fakturaen til næste betalingsdag efter i dag, og MobilePay tager over derfra. Løber fristen, er der intet faktureret endnu,
    // så MobilePay betaler fra bestillingsdagen som en ny bestilling (fundet af Testpipeline 9/12-2026).
    if (!$gamle && pakke_af($b) !== 'gratis' && !empty($b['pakke_fra']) && !pakke_kan_fortryde($b))
        $betaltTil = betal_naeste_betalingsdag($b['pakke_fra'], i_dag());
    if ($betaltTil) $db->prepare('UPDATE betal_aftaler SET betalt_til = ? WHERE id = ?')->execute([$betaltTil, $a['id']]);
    $nu = pakke_af($b); $ny = $a['pakke'];
    // En opsagt pakke, der fortsættes (pakke_slut), er ikke opsagt længere
    $db->prepare('UPDATE abonnenter SET ' . pakke_fra_sql() . ', pakke = ?, kommuner = ?, pakke_slut = NULL, slut_kommune = NULL, pakke_gave = NULL WHERE id = ?')
       ->execute([i_dag(), $ny, $a['kommuner'], $b['id']]);
    if ($nu !== $ny) pakke_mails($b, $nu, $ny, $a['kommuner'], '', false, true);
    return 'aktiv';
}
// Læseren har stoppet aftalen i MobilePay-appen: tilbage til Gratis, som når de opsiger i Min avis
function betal_aftale_stoppet(PDO $db, array $a): string {
    $u = $db->prepare("UPDATE betal_aftaler SET status = 'opsagt', opsagt = ?, sidste_fejl = 'Stoppet i MobilePay' WHERE id = ? AND status = 'aktiv'");
    $u->execute([nu(), $a['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet';
    $q = $db->prepare('SELECT * FROM abonnenter WHERE id = ?'); $q->execute([$a['abonnent_id']]);
    $b = $q->fetch();
    // Har læseren en anden aktiv aftale (et skift), eller er pakken sat i hånden, røres pakken ikke
    $andre = $db->prepare("SELECT COUNT(*) FROM betal_aftaler WHERE abonnent_id = ? AND status = 'aktiv'"); $andre->execute([$a['abonnent_id']]);
    if (!$b || (int)$andre->fetchColumn() > 0 || pakke_af($b) !== $a['pakke']) return 'stoppet';
    $foerste = trim((string)(preg_split('/,/', (string)$b['kommuner'])[0] ?? ''));
    $fortrudt = pakke_kan_fortryde($b);
    // Er der betalt for mere end i dag, beholder læseren pakken perioden ud, som når de opsiger i Min avis
    if ($slut = pakke_slutdato($b, $a)) {
        $db->prepare('UPDATE abonnenter SET pakke_slut = ?, slut_kommune = ? WHERE id = ?')->execute([$slut, $foerste, $b['id']]);
        pakke_mails($b, $a['pakke'], 'gratis', $foerste, '', false, true, $slut);
        return 'stoppet af læseren';
    }
    $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, pakke_slut = NULL, slut_kommune = NULL, kommuner = ? WHERE id = ?')->execute([$foerste, $b['id']]);
    pakke_mails($b, $a['pakke'], 'gratis', $foerste, '', $fortrudt, true);
    return 'stoppet af læseren';
}
// Kommer læseren tilbage fra MobilePay (api/mig.php): spørg om de nyeste aftaler, så pakken skifter med det samme
// Giver true, hvis en aftale blev afgjort (så skal læserens række hentes igen)
function betal_tjek_ventende(PDO $db, int $abonnent): bool {
    if (!betal_konfig()) return false;
    $afgjort = false;
    betal_tabeller($db);
    $q = $db->prepare("SELECT qp_id FROM betal_aftaler WHERE abonnent_id = ? AND status = 'oprettet' AND qp_id <> '' AND oprettet > ? ORDER BY id DESC LIMIT 2");
    $q->execute([$abonnent, gmdate('Y-m-d\TH:i:s\Z', time() - 1800)]);
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $id) {
        try { $afgjort = in_array(betal_aftale_svar($db, mp_aftale_hent((string)$id)), ['aktiv', 'afbrudt'], true) || $afgjort; }
        catch (Throwable $e) { error_log('Sagsvagt betaling: ' . $e->getMessage()); }
    }
    return $afgjort;
}

// ---------- Trækkets status hos MobilePay ----------
// $c er trækket, som MobilePays API returnerer det. Vi sætter orderId = vores ordrenummer, så chargeId er ordrenummeret.
function betal_traek_svar(PDO $db, array $c): string {
    betal_tabeller($db);
    $q = $db->prepare('SELECT * FROM betal_traek WHERE ordre = ?'); $q->execute([(string)($c['id'] ?? '')]);
    $t = $q->fetch();
    if (!$t || (string)($c['id'] ?? '') === '') return 'ukendt træk';
    if ($t['status'] !== 'afventer') return 'allerede ' . $t['status'];
    $status = (string)($c['status'] ?? '');
    if ($status === 'FAILED' || $status === 'CANCELLED')
        return betal_traek_afvist($db, $t, mb_substr(trim("MobilePay $status: " . ($c['failureReason'] ?? '') . ' ' . ($c['failureDescription'] ?? '')), 0, 250));
    if (!in_array($status, ['CHARGED', 'PARTIALLY_REFUNDED', 'REFUNDED'], true)) return 'ikke afgjort';
    // Kun fra 'afventer' (to samtidige svar: kun det ene går videre)
    $u = $db->prepare("UPDATE betal_traek SET status = 'betalt', afgjort = ?, qp_id = ? WHERE id = ? AND status = 'afventer'");
    $u->execute([nu(), (string)$c['id'], $t['id']]);
    if ($u->rowCount() !== 1) return 'allerede behandlet';
    $q = $db->prepare('SELECT b.pakke_fra FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE a.id = ?'); $q->execute([$t['aftale_id']]);
    $fra = $q->fetchColumn() ?: null;
    $til = plus_maaned($t['periode_fra'], $fra);
    $db->prepare('UPDATE betal_aftaler SET betalt_til = ?, fejl = 0, sidste_fejl = NULL WHERE id = ?')->execute([$til, $t['aftale_id']]);
    // Blev trækket betalt, efter læseren skiftede pakke, følger det betalte med til den nye aftale (men ikke til en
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
        $l = "{$a['email']} er sat tilbage til Gratis efter " . BETAL_FORSOEG . " afviste træk. Seneste svar fra MobilePay: $besked\n";
        @send_mail(TILMELDINGER_TIL, "Betaling stoppet: {$P['navn']} til {$a['email']}", '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($l, ENT_QUOTES, 'UTF-8') . '</pre>', $l);
        return 'stoppet';
    }
    $tekst = "Vi kunne ikke trække betalingen for Sagsvagt {$P['navn']} ({$P['pris']} kr.) med MobilePay. Vi prøver igen om " . BETAL_PAUSE_DAGE . " dage.\n\nTjek, at det kort, du betaler med i MobilePay, virker, eller tryk Skift betaling under Tilpas i Min avis. Afvises betalingen " . BETAL_FORSOEG . " gange, stopper aftalen, og du går tilbage til Gratis.";
    [$html, $txt] = mail_skabelon('Betalingen blev afvist', $tekst, 'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du har Sagsvagt {$P['navn']}.");
    @send_mail($a['email'], 'Betalingen for Sagsvagt blev afvist', $html, $txt);
    return 'afvist';
}

// ---------- Opsig ----------
// Stopper aftalen hos MobilePay (træk, der ikke er gennemført, annulleres samtidig). Lykkes det ikke, stoppes den alligevel her
// (så trækker vi ikke mere), og redaktionen får en mail.
function betal_opsig_aftale(PDO $db, array $a): void {
    // Først her, så webhooken om stoppet (som kan nå frem, før vi er færdige) ikke tror, at læseren stoppede den i appen
    $db->prepare("UPDATE betal_aftaler SET status = 'opsagt', opsagt = ? WHERE id = ?")->execute([nu(), $a['id']]);
    $fejl = null;
    if ($a['qp_id'] !== '') {
        try { mp('PATCH', '/recurring/v3/agreements/' . rawurlencode($a['qp_id']), ['status' => 'STOPPED'], 'stop-' . $a['qp_id']); }
        catch (Throwable $e) { $fejl = $e->getMessage(); }
    }
    if ($fejl) {
        $db->prepare('UPDATE betal_aftaler SET sidste_fejl = ? WHERE id = ?')->execute([mb_substr($fejl, 0, 250), $a['id']]);
        $l = "Aftale {$a['qp_id']} (ordre {$a['ordre']}) kunne ikke stoppes hos MobilePay: $fejl\nStop den i MobilePays erhvervsportal. Sagsvagt trækker ikke mere på den.\n";
        @send_mail(TILMELDINGER_TIL, 'Stop en aftale i MobilePay', '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($l, ENT_QUOTES, 'UTF-8') . '</pre>', $l);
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
// Venter en bestilling fra den sidste halve time stadig på, at læseren godkender den i MobilePay? (Min avis, når de kommer tilbage)
function betal_venter(PDO $db, int $abonnent): bool {
    betal_tabeller($db);
    $q = $db->prepare("SELECT COUNT(*) FROM betal_aftaler WHERE abonnent_id = ? AND status = 'oprettet' AND oprettet > ?");
    $q->execute([$abonnent, gmdate('Y-m-d\\TH:i:s\\Z', time() - 1800)]);
    return (int)$q->fetchColumn() > 0;
}
function betal_aktiv(PDO $db, int $abonnent): ?array {
    betal_tabeller($db);
    $q = $db->prepare("SELECT * FROM betal_aftaler WHERE abonnent_id = ? AND status = 'aktiv' ORDER BY id DESC LIMIT 1"); $q->execute([$abonnent]);
    return $q->fetch() ?: null;
}

// ---------- Det daglige job (api/besoeg.php) ----------
// Returnerer, hvad der skete, til Hub og testene. $tving springer "én gang i døgnet" over.
function betal_maaske_traek(bool $tving = false): array {
    if (!betal_konfig()) return ['sprunget_over' => 'ikke sat op'];
    $db = db(); betal_tabeller($db);
    $idag = i_dag(); $imorgen = betal_i_morgen();
    if (!$tving && substr((string)indst_hent('drift:betal-dag'), 0, 10) === $idag) return ['sprunget_over' => 'kørt i dag'];
    if (!indst_laas('laas:betaling', 600)) return ['sprunget_over' => 'kører allerede'];
    indst_saet('drift:betal-dag', $idag);
    $ud = ['trukket' => 0, 'afventer' => 0, 'fejl' => []];
    $tid = fn(int $sek) => gmdate('Y-m-d\TH:i:s\Z', time() - $sek);
    try {
        // Bestillinger, hvor læseren aldrig kom tilbage, og webhooken ikke nåede frem: spørg MobilePay. En aftale, der ikke
        // godkendes, udløber efter 10 minutter hos MobilePay; er den stadig 'oprettet' efter to døgn, lægges den væk.
        $q = $db->prepare("SELECT * FROM betal_aftaler WHERE status = 'oprettet' AND oprettet < ?"); $q->execute([$tid(900)]);
        foreach ($q->fetchAll() as $a) {
            try {
                if ($a['qp_id'] !== '') betal_aftale_svar($db, mp_aftale_hent($a['qp_id']));
                if ($a['oprettet'] < $tid(172800)) $db->prepare("UPDATE betal_aftaler SET status = 'afbrudt' WHERE id = ? AND status = 'oprettet'")->execute([$a['id']]);
            } catch (Throwable $e) { $ud['fejl'][] = "Aftale {$a['id']}: " . $e->getMessage(); }
        }
        // Træk, der stadig afventer efter et døgn: spørg MobilePay (hvis webhooken gik tabt)
        $q = $db->prepare("SELECT t.*, a.qp_id AS aftale_mp FROM betal_traek t JOIN betal_aftaler a ON a.id = t.aftale_id WHERE t.status = 'afventer' AND t.qp_id <> '' AND t.oprettet < ?");
        $q->execute([$tid(86400)]);
        foreach ($q->fetchAll() as $t) {
            try { betal_traek_svar($db, mp_traek_hent($t['aftale_mp'], $t['qp_id'])); } catch (Throwable $e) { $ud['fejl'][] = $e->getMessage(); }
        }
        // Træk, hvor MobilePay ikke svarede, da det blev oprettet: slå det op på ordrenummeret (= chargeId). Findes det ikke,
        // nåede forespørgslen aldrig frem, og trækket lægges væk uden at tælle som afvist, så det sendes igen nedenfor.
        $q = $db->prepare("SELECT t.*, a.qp_id AS aftale_mp FROM betal_traek t JOIN betal_aftaler a ON a.id = t.aftale_id WHERE t.status = 'afventer' AND t.qp_id = '' AND t.oprettet < ?");
        $q->execute([$tid(3600)]);
        foreach ($q->fetchAll() as $t) {
            try {
                $c = mp_traek_hent($t['aftale_mp'], $t['ordre']);
                $db->prepare('UPDATE betal_traek SET qp_id = ? WHERE id = ?')->execute([(string)($c['id'] ?? $t['ordre']), $t['id']]);
                betal_traek_svar($db, $c);
            } catch (MpFejl $e) {
                if ($e->http !== 404) { $ud['fejl'][] = "Træk {$t['id']}: " . $e->getMessage(); continue; }
                $db->prepare("UPDATE betal_traek SET status = 'ikke_sendt', afgjort = ?, besked = 'MobilePay modtog aldrig trækket' WHERE id = ?")->execute([nu(), $t['id']]);
            } catch (Throwable $e) { $ud['fejl'][] = "Træk {$t['id']}: " . $e->getMessage(); }
        }
        $q = $db->query("SELECT a.*, b.pakke AS b_pakke, b.pakke_fra FROM betal_aftaler a JOIN abonnenter b ON b.id = a.abonnent_id WHERE a.status = 'aktiv'");
        foreach ($q->fetchAll() as $a) {
            if ($a['b_pakke'] !== $a['pakke'] || !$a['pakke_fra'] || !isset(PAKKER[$a['pakke']])) continue; // pakken er sat i hånden
            $periode = $a['betalt_til'] ?: $a['pakke_fra'];
            // Et træk skal oprettes mindst en dag før, det forfalder: oprettes i dag, forfalder i morgen
            $forfald = max($periode, betal_foerste_traek($a['pakke_fra']), $imorgen);
            if ($forfald > $imorgen) continue; // ikke forfaldent, eller fortrydelsesfristen løber
            // Også træk på en tidligere aftale tæller (et skift, mens et træk afventer svar), så perioden ikke trækkes to gange
            $sidst = $db->prepare('SELECT status, oprettet, aftale_id FROM betal_traek WHERE abonnent_id = ? AND periode_fra = ? ORDER BY id DESC LIMIT 1');
            $sidst->execute([$a['abonnent_id'], $periode]);
            $s = $sidst->fetch();
            if ($s && $s['status'] === 'afventer') { $ud['afventer']++; continue; }
            // Pausen efter et afvist træk gælder kun samme aftale; en ny aftale (skift) prøver med det samme
            if ($s && $s['status'] === 'afvist' && (int)$s['aftale_id'] === (int)$a['id'] && substr($s['oprettet'], 0, 10) > date('Y-m-d', strtotime("$idag -" . BETAL_PAUSE_DAGE . ' days'))) continue;
            try { betal_traek_en($db, $a, $periode, $forfald); $ud['trukket']++; } catch (Throwable $e) { $ud['fejl'][] = "Aftale {$a['id']}: " . $e->getMessage(); }
        }
    } finally { indst_slip('laas:betaling'); }
    if ($ud['fejl']) throw new RuntimeException(implode(' · ', $ud['fejl'])); // vises under Drift i Hub
    return $ud;
}
function betal_traek_en(PDO $db, array $a, string $periode, string $forfald): void {
    $P = PAKKER[$a['pakke']];
    $db->prepare("INSERT INTO betal_traek (aftale_id, abonnent_id, beloeb, periode_fra, status, oprettet) VALUES (?, ?, ?, ?, 'afventer', ?)")
       ->execute([$a['id'], $a['abonnent_id'], $P['pris'] * 100, $periode, nu()]);
    $tid = (int)$db->lastInsertId();
    $ordre = qp_ordre('svt', $tid);
    $db->prepare('UPDATE betal_traek SET ordre = ? WHERE id = ?')->execute([$ordre, $tid]);
    try {
        $c = mp('POST', '/recurring/v3/agreements/' . rawurlencode($a['qp_id']) . '/charges', [
            'amount' => $P['pris'] * 100, 'transactionType' => 'DIRECT_CAPTURE', 'due' => $forfald, 'retryDays' => 2, 'orderId' => $ordre,
            'description' => "Sagsvagt {$P['navn']} fra " . pakke_dato($periode)], $ordre);
    } catch (MpFejl $e) {
        // Kun et afslag fra MobilePay er et afvist træk. Svarede MobilePay ikke, eller fejlede de selv (5xx), kan trækket være
        // oprettet: det bliver stående som 'afventer' og slås op på ordrenummeret ved næste kørsel. Ingen mail til læseren.
        if (!$e->er_afslag()) throw $e;
        // Har læseren stoppet aftalen i appen (og gik webhooken tabt), er det ikke en afvist betaling
        try { $s = mp_aftale_hent($a['qp_id']); } catch (Throwable) { $s = null; }
        if ($s && ($s['status'] ?? '') !== 'ACTIVE') {
            $db->prepare("UPDATE betal_traek SET status = 'ikke_sendt', afgjort = ?, besked = ? WHERE id = ?")->execute([nu(), 'Aftalen er ' . ($s['status'] ?? '?') . ' hos MobilePay', $tid]);
            betal_aftale_svar($db, $s);
            return;
        }
        betal_traek_afvist($db, ['id' => $tid, 'aftale_id' => $a['id']], mb_substr($e->getMessage(), 0, 250));
        return;
    }
    $db->prepare('UPDATE betal_traek SET qp_id = ? WHERE id = ?')->execute([(string)($c['chargeId'] ?? $ordre), $tid]);
}
