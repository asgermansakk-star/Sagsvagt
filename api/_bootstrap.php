<?php
// Fælles fundament for Sagsvagts API: konfiguration, database, sessioner, sikkerhed og mail.
// Filer, der starter med _, kan ikke hentes udefra (se api/.htaccess).
declare(strict_types=1);

$K = require __DIR__ . '/_konfig.php';
// Alle mails om tilmeldinger (nye, opdaterede, slettede konti) går hertil; i mailen filtreres de til mappen Signup
const TILMELDINGER_TIL = 'mansa@sagsvagt.dk';

// ---------- Svar ----------
function svar(int $kode, array $data = []): never {
    http_response_code($kode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fejl(int $kode, string $besked): never { svar($kode, ['fejl' => $besked]); }
// Sender svaret nu og lukker forbindelsen, så arbejdet bagefter (fx en mail over SMTP) ikke kan måles på svartiden. Kan PHP
// ikke lukke forbindelsen før tid (fastcgi_finish_request og litespeed_finish_request findes ikke, fx php -S i testene),
// sendes intet, og der svares false; så skal kalderen selv svare til sidst som før.
function svar_foerst(array $data): bool {
    $luk = function_exists('fastcgi_finish_request') ? 'fastcgi_finish_request' : (function_exists('litespeed_finish_request') ? 'litespeed_finish_request' : null);
    if (!$luk) return false;
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
    ignore_user_abort(true);
    $luk();
    return true;
}
function nu(): string { return gmdate('Y-m-d\TH:i:s\Z'); }

// ---------- Sikkerhed ----------
// Alle ændringer kræver headeren X-Sagsvagt og JSON. Andre hjemmesider kan ikke sende en egen header uden CORS,
// så det beskytter mod falske formularer (CSRF). Origin skal desuden være vores egen side, hvis den er sat.
function kraev_post(): array {
    global $K;
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fejl(405, 'Kun POST');
    if (($_SERVER['HTTP_X_SAGSVAGT'] ?? '') !== 'api') fejl(403, 'Ikke tilladt');
    $origin = rtrim($_SERVER['HTTP_ORIGIN'] ?? '', '/');
    if ($origin !== '' && !in_array($origin, tilladte_origins(), true)) fejl(403, 'Ikke tilladt');
    $raa = file_get_contents('php://input', false, null, 0, 65536) ?: '';
    $data = json_decode($raa, true);
    if (!is_array($data)) fejl(400, 'Ugyldige data');
    tjek_faelder($data);
    return $data;
}
// Sidens egen adresse (fx https://sagsvagt.dk) plus eventuelle ekstra fra konfigurationen
function tilladte_origins(): array {
    global $K;
    $u = parse_url($K['site_url']);
    $egen = $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
    return array_merge([$egen], $K['ekstra_origins'] ?? []);
}
function ren_email(mixed $e): string {
    $e = mb_strtolower(trim((string)$e));
    return (strlen($e) <= 254 && filter_var($e, FILTER_VALIDATE_EMAIL)) ? $e : '';
}
function ip(): string { return $_SERVER['REMOTE_ADDR'] ?? '?'; }
// Hvem et loft pr. IP-adresse gælder (begraens): en IPv6-bruger har et helt /64-net og kan skifte adresse frit inden for det,
// så kun de første 64 bit tæller (som api/_loft.php). IPv4 tæller som hele adressen.
function ip_noegle(): string {
    $b = @inet_pton(ip());
    if ($b === false || strlen($b) !== 16) return ip();
    if (substr($b, 0, 12) === str_repeat("\0", 10) . "\xff\xff") return inet_ntop(substr($b, 12)); // IPv4 skrevet som IPv6 (::ffff:1.2.3.4)
    return inet_ntop(substr($b, 0, 8) . str_repeat("\0", 8)) . '/64';
}

// ---------- Database ----------
// Lokalt bruges SQLite, hos Simply MySQL. Tabellerne oprettes automatisk første gang.
function db(): PDO {
    static $pdo = null;
    global $K;
    if ($pdo) return $pdo;
    $d = $K['db'];
    if ($d['driver'] === 'sqlite') {
        if (!is_dir(dirname($d['fil']))) mkdir(dirname($d['fil']), 0700, true);
        $pdo = new PDO('sqlite:' . $d['fil']);
        $pdo->exec('PRAGMA foreign_keys = ON');
        $id = 'INTEGER PRIMARY KEY AUTOINCREMENT'; $tekst = 'TEXT';
    } else {
        // Klar besked ved opsætningen, uden at vise adgangskoden: hvilken af oplysningerne i _konfig.php er forkert?
        try {
            $pdo = new PDO("mysql:host={$d['vaert']};dbname={$d['navn']};charset=utf8mb4", $d['bruger'], $d['adgangskode']);
        } catch (PDOException $e) {
            $kode = (int)($e->errorInfo[1] ?? 0) ?: (preg_match('/\[(\d{4})\]/', $e->getMessage(), $m) ? (int)$m[1] : 0);
            fejl(500, match ($kode) {
                1049 => 'Databasen: databasenavnet i _konfig.php findes ikke.',
                1044 => 'Databasen: brugeren i _konfig.php har ikke adgang til databasen (forkert databasenavn eller bruger).',
                1045 => 'Databasen: brugernavn eller adgangskode i _konfig.php er forkert.',
                2002, 2005 => 'Databasen: serveren (vaert) i _konfig.php kan ikke nås.',
                default => "Databasen svarer ikke (fejl $kode).",
            });
        }
        $id = 'INT AUTO_INCREMENT PRIMARY KEY'; $tekst = 'MEDIUMTEXT';
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec("CREATE TABLE IF NOT EXISTS abonnenter (
        id $id, email VARCHAR(254) NOT NULL UNIQUE, kommuner VARCHAR(500) NOT NULL DEFAULT '', emner $tekst, rolle VARCHAR(100) NOT NULL DEFAULT '',
        kilde VARCHAR(100) NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'tilmeldt', oprettet VARCHAR(25) NOT NULL,
        inviteret VARCHAR(25) NULL, adgangskode VARCHAR(255) NULL, profil $tekst NULL, sidst_inde VARCHAR(25) NULL)");
    // mail_fejl: hvornår redaktionen markerede, at mails til adressen kommer retur (kolonnen kom til senere)
    try { $pdo->query('SELECT mail_fejl FROM abonnenter LIMIT 1'); } catch (PDOException $e) { $pdo->exec('ALTER TABLE abonnenter ADD COLUMN mail_fejl VARCHAR(25) NULL'); }
    // Foreningen Sæt Dagsordenen: Sagsvagt optager ikke medlemmer (fjernet 22/11-2026), men dem, der blev det før, står her endnu.
    // medlem = hvornår man blev medlem (NULL = ikke medlem). Rækker, der kun er medlemmer, har status 'medlem', så mandagsmail,
    // invitationer, push og login springer dem over. medlem_venter: bad om det før 22/11-2026 og har ikke brugt linket endnu.
    foreach (['medlem' => 'VARCHAR(25) NULL', 'navn' => 'VARCHAR(100) NULL', 'alder' => 'INT NULL', 'medlem_venter' => 'VARCHAR(25) NULL'] as $kol => $type) {
        try { $pdo->query("SELECT $kol FROM abonnenter LIMIT 1"); } catch (PDOException $e) { $pdo->exec("ALTER TABLE abonnenter ADD COLUMN $kol $type"); }
    }
    // bekraeftet: hvornår adressen blev bekræftet via linket i mailen (dobbelt opt-in). De, der var skrevet op, før
    // kolonnen kom, regnes som bekræftet fra deres tilmelding. mail_afmeldt: afmeldt mandagsmailen via linket i en mail.
    try { $pdo->query('SELECT bekraeftet FROM abonnenter LIMIT 1'); }
    catch (PDOException $e) { $pdo->exec('ALTER TABLE abonnenter ADD COLUMN bekraeftet VARCHAR(25) NULL'); $pdo->exec('UPDATE abonnenter SET bekraeftet = oprettet'); }
    try { $pdo->query('SELECT mail_afmeldt FROM abonnenter LIMIT 1'); } catch (PDOException $e) { $pdo->exec('ALTER TABLE abonnenter ADD COLUMN mail_afmeldt VARCHAR(25) NULL'); }
    // samtykke: hvad man har sagt ja til på mail. 'ja' = mandagsmailen og andre informationer (fluebenet i tilmeldingen),
    // 'mandag' eller 'andre' = kun det ene (Min avis), 'nej' = ingen af dem. NULL = skrevet op før 22/11-2026, hvor man kun sagde
    // ja til mandagsmailen. Hvert svar gemmes også i samtykker med tid og tekstens udgave, så det kan dokumenteres.
    try { $pdo->query('SELECT samtykke FROM abonnenter LIMIT 1'); } catch (PDOException $e) { $pdo->exec('ALTER TABLE abonnenter ADD COLUMN samtykke VARCHAR(10) NULL'); }
    // bekraeft_senest: en konto, der blev logget ind med det samme ved tilmeldingen (Asger 2/12-2026), skal bekræfte sin
    // e-mail inden dette tidspunkt, ellers slettes den (api/_sletning.php). NULL = bekræftet, eller oprettet på den gamle måde.
    try { $pdo->query('SELECT bekraeft_senest FROM abonnenter LIMIT 1'); } catch (PDOException $e) { $pdo->exec('ALTER TABLE abonnenter ADD COLUMN bekraeft_senest VARCHAR(25) NULL'); }
    $pdo->exec("CREATE TABLE IF NOT EXISTS samtykker (id $id, abonnent_id INT NOT NULL, svar VARCHAR(10) NOT NULL, tekst VARCHAR(20) NOT NULL, sted VARCHAR(20) NOT NULL, tid VARCHAR(25) NOT NULL)");
    $pdo->exec('CREATE TABLE IF NOT EXISTS indstillinger (noegle VARCHAR(50) NOT NULL PRIMARY KEY, vaerdi VARCHAR(255) NOT NULL)');
    $pdo->exec("CREATE TABLE IF NOT EXISTS tokens (
        id $id, abonnent_id INT NOT NULL, type VARCHAR(10) NOT NULL, hash CHAR(64) NOT NULL UNIQUE, udloeber VARCHAR(25) NOT NULL, brugt VARCHAR(25) NULL)");
    $pdo->exec("CREATE TABLE IF NOT EXISTS forsoeg (noegle VARCHAR(200) NOT NULL, tid INT NOT NULL)");
    // Indeks til optællingen i begraens(), så tabellen ikke skal læses helt ved hvert kald (fx under et angreb). Laves én gang;
    // indstillingen husker det, så det ikke prøves igen. MySQL: kun de første 150 tegn af nøglen, så det passer i alle udgaver.
    if (!$pdo->query("SELECT 1 FROM indstillinger WHERE noegle = 'db:forsoeg-indeks'")->fetchColumn()) {
        try { $pdo->exec('CREATE INDEX forsoeg_noegle ON forsoeg (' . ($d['driver'] === 'sqlite' ? 'noegle' : 'noegle(150)') . ', tid)'); } catch (PDOException $e) {} // findes allerede
        try { $pdo->exec("INSERT INTO indstillinger (noegle, vaerdi) VALUES ('db:forsoeg-indeks', '1')"); } catch (PDOException $e) {} // to samtidige
    }
    // Fælder (honeypot): hvem der har udfyldt det usynlige felt eller besøgt en fælde-adresse. Slettes efter to døgn.
    $pdo->exec("CREATE TABLE IF NOT EXISTS faelder (id $id, ip VARCHAR(45) NOT NULL, hvad VARCHAR(200) NOT NULL, agent VARCHAR(255) NOT NULL DEFAULT '', tid INT NOT NULL)");
    // Feedback fra testpersonerne i Min avis. Sletter en bruger sin konto, beholdes teksten uden e-mail.
    $pdo->exec("CREATE TABLE IF NOT EXISTS feedback (
        id $id, abonnent_id INT NULL, email VARCHAR(254) NOT NULL DEFAULT '', vurdering VARCHAR(20) NOT NULL DEFAULT '',
        tekst $tekst NOT NULL, side VARCHAR(100) NOT NULL DEFAULT '', kontakt TINYINT NOT NULL DEFAULT 0, oprettet VARCHAR(25) NOT NULL)");
    // Læserfotos (api/foto.php): selve billederne ligger i api/_fotos/, status ny/godkendt/afvist
    $pdo->exec("CREATE TABLE IF NOT EXISTS fotos (
        id $id, navn VARCHAR(80) NOT NULL, email VARCHAR(254) NOT NULL, sag VARCHAR(160) NOT NULL DEFAULT '', sted VARCHAR(120) NOT NULL DEFAULT '',
        tekst $tekst NULL, fil VARCHAR(80) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'ny', oprettet VARCHAR(25) NOT NULL)");
    return $pdo;
}

// Begrænser forsøg: højst $max pr. $sek sekunder pr. nøgle (fx login pr. e-mail og pr. IP)
function begraens(string $noegle, int $max, int $sek): void {
    if (for_mange($noegle, $max, $sek)) fejl(429, 'For mange forsøg. Vent lidt, og prøv igen.');
    noter_forsoeg($noegle);
}
// Tjek og notér hver for sig, når kun mislykkede forsøg skal tælle (login pr. e-mail: ellers kan en fremmed spærre en andens konto)
function for_mange(string $noegle, int $max, int $sek): bool {
    $db = db(); $t = time();
    $db->prepare('DELETE FROM forsoeg WHERE tid < ?')->execute([$t - 86400]);
    $q = $db->prepare('SELECT COUNT(*) FROM forsoeg WHERE noegle = ? AND tid > ?'); $q->execute([$noegle, $t - $sek]);
    return (int)$q->fetchColumn() >= $max;
}
function noter_forsoeg(string $noegle): void { db()->prepare('INSERT INTO forsoeg (noegle, tid) VALUES (?, ?)')->execute([$noegle, time()]); }

// ---------- Fælder (honeypot) ----------
// 1) Formularerne har et usynligt felt (sv_felt). Mennesker ser det ikke, men robotter, der udfylder alle felter, gør. Så svarer vi
//    som ved succes, men gemmer og sender intet. Feltet alene spærrer ikke, for en browsers autoudfyldning kan ramme et menneske.
// 2) Fælde-adresser som /wp-login.php (api/_faelde.php) besøges kun af robotter, der leder efter huller. Rammer en IP-adresse
//    fælderne FAELDE_MAX gange på et døgn, afvises den på formularer og login resten af døgnet.
const FAELDE_FELT = 'sv_felt';
const FAELDE_MAX = 2;
function noter_faelde(string $hvad): void {
    $db = db(); $t = time();
    $db->prepare('DELETE FROM faelder WHERE tid < ?')->execute([$t - 2 * 86400]);
    $db->prepare('INSERT INTO faelder (ip, hvad, agent, tid) VALUES (?, ?, ?, ?)')
        ->execute([substr(ip(), 0, 45), mb_substr($hvad, 0, 200), mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255), $t]);
}
function spaerret(): bool { return for_mange('faelde:' . ip(), FAELDE_MAX, 86400); }
function tjek_faelder(array $in): void {
    if (spaerret()) fejl(403, 'Ikke tilladt');
    if (trim((string)($in[FAELDE_FELT] ?? '')) === '') return;
    noter_faelde('felt:' . basename((string)($_SERVER['SCRIPT_NAME'] ?? '')));
    svar(200, ['ok' => true]);
}
// Login sammenligner med denne hash, når e-mailen ikke findes, så svartiden er den samme (én bcrypt i begge tilfælde)
const DUMMY_HASH = '$2y$12$GKzZliaJnZy1D7eeUmI0qO4M7TS3Mps.EbOIjuVaMbVGs1P89nZ8S';

// ---------- Sessioner ----------
function start_session(): void {
    global $K;
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $https = str_starts_with($K['site_url'], 'https://');
    session_name($https ? '__Host-sagsvagt' : 'sagsvagt');
    session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 60, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax']);
    ini_set('session.gc_maxlifetime', (string)(60 * 60 * 24 * 60));
    session_start();
}
// Et fingeraftryk af adgangskodens hash ligger i sessionen. Skifter man adgangskode (fx via "Glemt adgangskode"),
// passer det ikke længere, så alle andre enheder, der var logget ind, bliver logget ud.
function kode_aftryk(?string $hash): string { return substr(hash('sha256', (string)$hash), 0, 16); }
function log_ind(int $id): void {
    start_session();
    session_regenerate_id(true);
    $q = db()->prepare('SELECT adgangskode FROM abonnenter WHERE id = ?'); $q->execute([$id]);
    $_SESSION['id'] = $id;
    $_SESSION['aftryk'] = kode_aftryk($q->fetchColumn() ?: null);
    db()->prepare('UPDATE abonnenter SET sidst_inde = ? WHERE id = ?')->execute([nu(), $id]);
}
function bruger(): ?array {
    start_session();
    if (empty($_SESSION['id'])) return null;
    $q = db()->prepare("SELECT * FROM abonnenter WHERE id = ? AND status = 'aktiv'"); $q->execute([$_SESSION['id']]);
    $b = $q->fetch() ?: null;
    if ($b && !hash_equals(kode_aftryk($b['adgangskode']), (string)($_SESSION['aftryk'] ?? ''))) { $_SESSION = []; return null; }
    return $b;
}
// Redaktionen: adressen står i admins i _konfig.php, og kontoen er bekræftet via et link i en mail og har en adgangskode.
// Kun e-mailen er ikke nok: så kunne enhver, der skriver sig op med en ny redaktionsadresse, blive admin uden at eje den.
function er_admin(?array $b): bool {
    global $K;
    return $b && !empty($b['bekraeftet']) && !empty($b['adgangskode']) && in_array($b['email'], array_map('ren_email', $K['admins']), true);
}
function kraev_admin(): array { $b = bruger(); if (!er_admin($b)) fejl(403, 'Kun for redaktionen'); return $b; }

// ---------- Tokens til links i mails ----------
// Linket indeholder en tilfældig nøgle; databasen gemmer kun dens SHA-256, så en lækket database ikke giver adgang.
function lav_token(int $abonnent, string $type, int $timer): string {
    $noegle = bin2hex(random_bytes(32));
    db()->prepare('UPDATE tokens SET brugt = ? WHERE abonnent_id = ? AND type = ? AND brugt IS NULL')->execute([nu(), $abonnent, $type]);
    db()->prepare('INSERT INTO tokens (abonnent_id, type, hash, udloeber) VALUES (?, ?, ?, ?)')
        ->execute([$abonnent, $type, hash('sha256', $noegle), gmdate('Y-m-d\TH:i:s\Z', time() + $timer * 3600)]);
    return $noegle;
}
function find_token(string $noegle): ?array {
    if (!preg_match('/^[a-f0-9]{64}$/', $noegle)) return null;
    $q = db()->prepare('SELECT t.*, a.email FROM tokens t JOIN abonnenter a ON a.id = t.abonnent_id WHERE t.hash = ? AND t.brugt IS NULL AND t.udloeber > ?');
    $q->execute([hash('sha256', $noegle), nu()]);
    return $q->fetch() ?: null;
}

// ---------- Indstillinger og lås til opgaver, der kører ved besøg ----------
function indst_hent(string $n): ?string {
    $q = db()->prepare('SELECT vaerdi FROM indstillinger WHERE noegle = ?'); $q->execute([$n]);
    $v = $q->fetchColumn();
    return $v === false ? null : (string)$v;
}
function indst_saet(string $n, string $v): void {
    $db = db();
    $u = $db->prepare('UPDATE indstillinger SET vaerdi = ? WHERE noegle = ?'); $u->execute([$v, $n]);
    if ($u->rowCount() === 0 && indst_hent($n) === null) { try { $db->prepare('INSERT INTO indstillinger (noegle, vaerdi) VALUES (?, ?)')->execute([$n, $v]); } catch (PDOException $e) {} }
}
// Tager låsen $n i $sek sekunder, så to samtidige besøg ikke sender den samme mail to gange. Tiden gemmes med 12 cifre,
// så den kan sammenlignes som tekst i både SQLite og MySQL.
function indst_laas(string $n, int $sek = 120): bool {
    if (indst_hent($n) === null) indst_saet($n, str_pad('0', 12, '0', STR_PAD_LEFT));
    $q = db()->prepare('UPDATE indstillinger SET vaerdi = ? WHERE noegle = ? AND vaerdi < ?');
    $q->execute([str_pad((string)(time() + $sek), 12, '0', STR_PAD_LEFT), $n, str_pad((string)time(), 12, '0', STR_PAD_LEFT)]);
    return $q->rowCount() === 1;
}
function indst_slip(string $n): void { indst_saet($n, str_pad('0', 12, '0', STR_PAD_LEFT)); }

// ---------- Signerede links (afmelding, stop af ugens mail) ----------
// Links, der skal virke i alle gamle mails, signeres med en hemmelig nøgle, der laves første gang og ligger i databasen.
function hemmelighed(): string {
    $db = db();
    $q = $db->prepare('SELECT vaerdi FROM indstillinger WHERE noegle = ?'); $q->execute(['hemmelighed']);
    if ($v = $q->fetchColumn()) return (string)$v;
    try { $db->prepare('INSERT INTO indstillinger (noegle, vaerdi) VALUES (?, ?)')->execute(['hemmelighed', bin2hex(random_bytes(32))]); } catch (PDOException $e) {} // to samtidige
    $q->execute(['hemmelighed']);
    return (string)$q->fetchColumn();
}
function signatur(string $hvad): string { return substr(hash_hmac('sha256', $hvad, hemmelighed()), 0, 32); }
function signatur_ok(string $hvad, string $t): bool { return preg_match('/^[a-f0-9]{32}$/', $t) === 1 && hash_equals(signatur($hvad), $t); }
function afmeld_link(int $id): string { global $K; return $K['site_url'] . "api/afmeld.php?id=$id&t=" . signatur("afmeld:$id"); }

// En lille side i appens design (assets/app.css) til links fra mails (afmelding, bekræftelse, stop, "stadig"). $form: valgfri formular med knap.
// Vores egen mailadresse i teksten kan trykkes på (læserens egen kan ikke). På en bred skærm står teksten midt på siden og er større.
function vis_side(string $titel, string $tekst, string $form = ''): never {
    $e = fn($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    echo '<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">'
       . '<title>' . $e($titel) . ' – Sagsvagt</title><link rel="stylesheet" href="../assets/app.css?v=' . (int)@filemtime(dirname(__DIR__) . '/assets/app.css') . '">'
       . '<style>.v{display:flex;flex-direction:column;padding-block:40px 64px}.v>div{max-width:560px}.v p{margin:16px 0 28px;overflow-wrap:anywhere;text-wrap:pretty}.v p a{text-decoration:underline;text-underline-offset:.18em}'
       . '.v-k{display:flex;flex-wrap:wrap;gap:12px}.v-k p{margin:0}.v-k p a{text-decoration:none}'
       . '@media(min-width:760px){.v{min-height:calc(100vh - 72px);justify-content:center;align-items:center;padding-block:0 120px}.v>div{width:100%;max-width:640px}.v p{font-size:20px}}</style></head>'
       . '<body class="a-side"><header class="a-w a-top"><a class="a-ord" href="../" aria-label="Sagsvagt"><img src="../assets/sagsvagt-ord-lys.svg" width="116" height="30" alt=""></a></header>'
       . '<main class="a-w v"><div><h1 class="a-titel">' . $e($titel) . '</h1><p>'
       . preg_replace('/\bmansa@sagsvagt\.dk\b/', '<a href="mailto:$0">$0</a>', nl2br($e($tekst))) . '</p>'
       . '<div class="v-k">' . $form . '<a class="a-knap' . ($form !== '' ? ' stille' : '') . '" href="../">Til forsiden</a></div></div></main></body></html>';
    exit;
}
function knap_form(string $tekst): string {
    return '<form method="post"><button class="a-knap" type="submit">' . htmlspecialchars($tekst, ENT_QUOTES, 'UTF-8') . '</button></form>';
}

// ---------- Samtykke til mails ----------
// Udgaven af teksten ved fluebenet i tilmeldingen (vagt.html) og i Min avis (min/index.html). Ændres teksten, skal udgaven også.
// "Ja tak, Sagsvagt må sende mig mandagsmailen og andre informationer på mail om nye funktioner, Plus, Pro og arrangementer.
//  Jeg kan sige nej igen når som helst."
const SAMTYKKE_TEKST = '2026-11-22';
// Hvem må få andre informationer end mandagsmailen (bruges af den, der engang sender dem). Afmeldt i en mail = heller ikke dem.
const ANDRE_KAN = "status IN ('tilmeldt', 'inviteret', 'aktiv') AND mail_fejl IS NULL AND bekraeftet IS NOT NULL AND mail_afmeldt IS NULL AND samtykke IN ('ja', 'andre')";
function gem_samtykke(PDO $db, int $id, string $svar, string $sted): void {
    $db->prepare('UPDATE abonnenter SET samtykke = ? WHERE id = ?')->execute([$svar, $id]);
    $db->prepare('INSERT INTO samtykker (abonnent_id, svar, tekst, sted, tid) VALUES (?, ?, ?, ?, ?)')->execute([$id, $svar, SAMTYKKE_TEKST, $sted, nu()]);
}
// Hvad læseren får på mail, til Min avis
function mails_af(array $b): array {
    $til = empty($b['mail_afmeldt']);
    return ['mandag' => $til && in_array($b['samtykke'], [null, 'ja', 'mandag'], true), 'andre' => $til && in_array($b['samtykke'], ['ja', 'andre'], true)];
}

// Antal dage, en ny konto har til at bekræfte sin e-mail, før den slettes (privatliv.html siger det samme)
const BEKRAEFT_FRIST_DAGE = 7;
function bekraeft_frist(): string { return gmdate('Y-m-d\TH:i:s\Z', time() + BEKRAEFT_FRIST_DAGE * 86400); }
// "9. december" til mails og sider
function dansk_dato(string $iso): string {
    $m = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
    $t = strtotime($iso) ?: time();
    return (int)date('j', $t) . '. ' . $m[(int)date('n', $t) - 1];
}

// Dobbelt opt-in: mail med et link, der bekræfter adressen (api/bekraeft.php). $konto: tilmeldt med adgangskode.
// $senest: kontoen er allerede logget ind (tilmeldt med det samme) og slettes, hvis mailen ikke er bekræftet inden da.
function send_bekraeftelse(int $id, string $email, bool $konto = false, ?string $senest = null): bool {
    global $K;
    $q = db()->prepare('SELECT samtykke FROM abonnenter WHERE id = ?'); $q->execute([$id]);
    $samtykke = $q->fetchColumn();
    $mandag = !in_array($samtykke, ['nej', 'andre'], true);
    $link = $K['site_url'] . 'api/bekraeft.php?t=' . lav_token($id, 'bekraeft', 24 * 14);
    [$html, $tekst] = mail_skabelon($konto ? 'Velkommen til Sagsvagt' : 'Bekræft, at du vil have Sagsvagt',
        ($senest ? 'Du er allerede logget ind på avisen. Bekræft din e-mail med knappen herunder senest ' . dansk_dato($senest) . '. Ellers sletter vi din konto.'
         : ($konto ? "Bekræft din e-mail med knappen herunder. Så er din konto klar, og du bliver logget ind på Min avis med det samme."
                : "Tryk på knappen for at bekræfte, at det er dig, der har skrevet dig op."))
        . ($mandag ? ($konto ? ' Du får også' : ' Derefter får du') . ' én mail hver mandag kl. 7 med de sager fra byråd, udvalg og lokaludvalg, der handler om dine emner.'
                   : ' Du har ikke sagt ja til mandagsmailen.' . ($konto ? ' Den kan du slå til under Tilpas i Min avis.' : ''))
        . ($konto ? '' : ' Er din kommune ikke åben endnu, giver vi besked, når den er klar.') . "\n\n"
        . ($samtykke === 'ja' ? "Du har sagt ja til, at Sagsvagt må sende dig mandagsmailen og andre informationer på mail om nye funktioner, Plus, Pro og arrangementer. Du kan sige nej igen når som helst i Min avis, via afmeldingslinket i mailen eller ved at svare på en mail fra os.\n\n" : '')
        . "Har du ikke skrevet dig op, så gør ingenting. Så får du ingen mails fra os.",
        $konto || !$mandag ? 'Bekræft min e-mail' : 'Ja, send mig mandagsmailen', $link,
        "Du får denne mail, fordi $email er skrevet op til Sagsvagt. Linket virker i " . ($senest ? BEKRAEFT_FRIST_DAGE : 14) . " dage.");
    return send_mail($email, $konto ? 'Din konto på Sagsvagt' : 'Bekræft din tilmelding til Sagsvagt', $html, $tekst);
}

// ---------- Mail ----------
// 'smtp' sender via Simplys mailserver til hjemmesider (websmtp.simply.com:587) med login til en rigtig mailkonto.
// Det er nødvendigt, fordi sagsvagt.dk har en streng DMARC-regel (p=reject): mails fra PHP's mail() bliver ikke godkendt
// med SPF/DKIM og bliver derfor afvist af fx Outlook. 'php' bruger mail() (kun som nødløsning), 'fil' gemmer mailen som
// .eml-fil (til lokal test).
// $svarTil: hvem et svar skal gå til (fx brugeren bag en feedback); ellers redaktionens svaradresse.
// $ekstra: flere headere som ['List-Unsubscribe' => '<…>'] (værdierne laver vi selv; linjeskift fjernes for en sikkerheds skyld)
function send_mail(string $til, string $emne, string $html, string $tekst, string $svarTil = '', array $ekstra = []): bool {
    global $K;
    $m = $K['mail'];
    $svarTil = ren_email($svarTil) ?: $m['svar_til']; // ren_email afviser linjeskift, så headeren ikke kan manipuleres
    $graense = 'sv' . bin2hex(random_bytes(12));
    $emneKodet = '=?UTF-8?B?' . base64_encode($emne) . '?=';
    $fraNavn = '=?UTF-8?B?' . base64_encode($m['fra_navn']) . '?=';
    $domaene = substr(strrchr($m['fra'], '@'), 1);
    $hoveder = "From: $fraNavn <{$m['fra']}>\r\nReply-To: $svarTil\r\nDate: " . date('r') . "\r\nMessage-ID: <" . bin2hex(random_bytes(16)) . "@$domaene>\r\n"
             . "MIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=\"$graense\"\r\n";
    foreach ($ekstra as $navn => $vaerdi) $hoveder .= preg_replace('/[^A-Za-z-]/', '', (string)$navn) . ': ' . str_replace(["\r", "\n"], '', (string)$vaerdi) . "\r\n";
    $krop = "--$graense\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($tekst))
          . "--$graense\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$graense--\r\n";
    if ($m['metode'] === 'fil') {
        if (!is_dir($m['mappe'])) mkdir($m['mappe'], 0700, true);
        $navn = gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '-' . preg_replace('/[^a-z0-9]+/', '-', $til) . '.eml'; // flere mails i samme sekund
        return (bool)file_put_contents($m['mappe'] . '/' . $navn, "To: $til\r\nSubject: $emneKodet\r\n$hoveder\r\n$krop");
    }
    if ($m['metode'] === 'smtp') {
        try {
            smtp_send($m['smtp'], $m['fra'], $til, "To: $til\r\nSubject: $emneKodet\r\n$hoveder\r\n$krop");
            return true;
        } catch (Throwable $e) {
            error_log('Sagsvagt: mail til ' . $til . ' fejlede: ' . $e->getMessage());
            return false;
        }
    }
    return mail($til, $emneKodet, $krop, $hoveder, '-f' . $m['fra']);
}

// Lille SMTP-klient: STARTTLS, AUTH LOGIN, MAIL FROM, RCPT TO og DATA. Kaster en fejl med serverens svar, hvis noget går galt.
function smtp_send(array $s, string $fra, string $til, string $data): void {
    $f = @stream_socket_client("tcp://{$s['vaert']}:" . ($s['port'] ?? 587), $nr, $besked, 20);
    if (!$f) throw new RuntimeException("Kan ikke forbinde til {$s['vaert']}: $besked");
    stream_set_timeout($f, 20);
    $laes = function () use ($f): string {
        $svar = '';
        while (($l = fgets($f, 1024)) !== false) { $svar .= $l; if (strlen($l) < 4 || $l[3] === ' ') break; }
        return $svar;
    };
    // $navn står i fejlbeskeden i stedet for selve kommandoen, så brugernavn og adgangskode aldrig havner i loggen
    $kald = function (?string $kommando, array $ok, ?string $navn = null) use ($f, $laes): string {
        if ($kommando !== null) fwrite($f, $kommando . "\r\n");
        $svar = $laes();
        if (!in_array((int)substr($svar, 0, 3), $ok, true)) throw new RuntimeException(trim(($navn ?? strtok($kommando ?? 'hilsen', ' ')) . ': ' . $svar));
        return $svar;
    };
    try {
        $kald(null, [220]);
        $kald('EHLO sagsvagt.dk', [250]);
        if ($s['tls'] ?? true) {
            $kald('STARTTLS', [220]);
            if (!stream_socket_enable_crypto($f, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) throw new RuntimeException('TLS kunne ikke startes');
            $kald('EHLO sagsvagt.dk', [250]);
        }
        $kald('AUTH LOGIN', [334]);
        $kald(base64_encode($s['bruger']), [334], 'login (brugernavn)');
        $kald(base64_encode($s['adgangskode']), [235], 'login (adgangskode)');
        $kald("MAIL FROM:<$fra>", [250]);
        $kald("RCPT TO:<$til>", [250, 251]);
        $kald('DATA', [354]);
        // Linjer, der starter med punktum, fordobles (SMTP), og mailen afsluttes med en linje med ét punktum
        $data = preg_replace('/^\./m', '..', str_replace(["\r\n", "\n"], ["\n", "\r\n"], $data));
        $kald(rtrim($data, "\r\n") . "\r\n.", [250], 'DATA (selve mailen)');
        fwrite($f, "QUIT\r\n");
    } finally {
        fclose($f);
    }
}

// Mail med Sagsvagts udseende og én knap
// I mørk tilstand får mailen samme mørke farver som mandagsmailen (mm_moerk i api/_mandagsmail_lav.php).
function mail_skabelon(string $overskrift, string $tekst, string $knap, string $link, string $fod): array {
    require_once __DIR__ . '/_mandagsmail_lav.php';
    $e = fn($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
    $html = '<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' . MM_MOERK_CSS . '</head>'
      . '<body style="margin:0;padding:0;background:#E6DFD3;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#E6DFD3" style="background:#E6DFD3;"><tr><td align="center" style="padding:24px 12px 40px;">'
      . '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#EEE8DE;border-radius:10px;overflow:hidden;">'
      . '<tr><td bgcolor="#0E0F14" style="background:#0E0F14;background-image:linear-gradient(115deg,#28377A 0%,#0C1430 30%,#0E0F14 55%,#3E0E14 80%,#8A2430 100%);padding:20px 28px;font:700 22px Montserrat,Arial,sans-serif;color:#E6DFD3;">Sagsvagt</td></tr>'
      . '<tr><td style="padding:28px 28px 8px;"><h1 style="margin:0 0 12px;font:700 22px/1.25 Montserrat,Arial,sans-serif;color:#0E0F14;">' . $e($overskrift) . '</h1>'
      . '<p style="margin:0 0 22px;font:15px/1.6 Montserrat,Arial,sans-serif;color:#3E3B40;">' . nl2br($e($tekst)) . '</p>'
      . '<a href="' . $e($link) . '" style="display:inline-block;background:#0E0F14;color:#E6DFD3;font:700 15px Arial,sans-serif;text-decoration:none;padding:13px 24px;border-radius:99px;">' . $e($knap) . '</a>'
      . '<p style="margin:22px 0 0;font:13px/1.5 Arial,sans-serif;color:#56535A;">Virker knappen ikke, så kopiér linket:<br><span style="word-break:break-all;">' . $e($link) . '</span></p></td></tr>'
      . '<tr><td style="padding:20px 28px 24px;font:12px/1.6 Arial,sans-serif;color:#56535A;">' . $e($fod) . '<br>Sagsvagt · CVR 46841514 · Ørestads Boulevard 59C, 2. 226, 2300 København S</td></tr>'
      . '</table></td></tr></table></body></html>';
    return [mm_moerk($html), "$overskrift\n\n$tekst\n\n$knap: $link\n\n--\n$fod\nSagsvagt · CVR 46841514"];
}
