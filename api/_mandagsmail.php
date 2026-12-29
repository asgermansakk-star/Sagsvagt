<?php
// Mandagsmailen: tabellerne, den automatiske planlægning og udsendelsen. Ved første besøg efter søndag kl. 18
// (api/besoeg.php) laves ugens mails (api/_mandagsmail_lav.php) og lægges i kø til mandag kl. 7, og redaktionen får en
// prøvemail med et link, der stopper ugens mail. Køen sendes ved besøg efter tidspunktet, fordi Simply spærrer for
// robotter, så intet udefra kan starte udsendelsen. Admin-siden kan stadig sende eller planlægge i hånden.
declare(strict_types=1);

// Kun dem, der stadig er skrevet op, har bekræftet adressen, ikke har afmeldt mailen, og hvis adresse ikke fejler
const MM_KAN = "status IN ('tilmeldt', 'inviteret', 'aktiv') AND mail_fejl IS NULL AND bekraeftet IS NOT NULL AND mail_afmeldt IS NULL AND (samtykke IS NULL OR samtykke IN ('ja', 'mandag'))";

function mm_tabeller(PDO $db): void {
    $db->exec('CREATE TABLE IF NOT EXISTS mandagsmail_sendt (abonnent_id INT NOT NULL, uge VARCHAR(10) NOT NULL, sendt VARCHAR(25) NOT NULL, PRIMARY KEY (abonnent_id, uge))');
    $db->exec('CREATE TABLE IF NOT EXISTS mandagsmail_koe (abonnent_id INT NOT NULL, uge VARCHAR(10) NOT NULL, emne VARCHAR(255) NOT NULL,
        html MEDIUMTEXT NOT NULL, tekst MEDIUMTEXT NOT NULL, send_efter VARCHAR(25) NOT NULL, forsoeg INT NOT NULL DEFAULT 0, PRIMARY KEY (abonnent_id, uge))');
    // Én række pr. uge, den automatiske planlægning har kørt (så den kun kører én gang), og om redaktionen stoppede den
    $db->exec('CREATE TABLE IF NOT EXISTS mandagsmail_uger (uge VARCHAR(10) NOT NULL PRIMARY KEY, planlagt VARCHAR(25) NOT NULL, antal INT NOT NULL DEFAULT 0, stoppet VARCHAR(25) NULL)');
    // faerdig: hvornår planlægningen blev færdig. Mangler den, døde planlægningen undervejs (kolonnen kom til senere)
    try { $db->query('SELECT faerdig FROM mandagsmail_uger LIMIT 1'); } catch (PDOException $e) { $db->exec('ALTER TABLE mandagsmail_uger ADD COLUMN faerdig VARCHAR(25) NULL'); }
    // mail_spurgt: hvornår læseren sidst blev spurgt, om mailen stadig ønskes. mail_ja: hvornår der blev svaret ja (api/stadig.php)
    foreach (['mail_spurgt', 'mail_ja'] as $kol) {
        try { $db->query("SELECT $kol FROM abonnenter LIMIT 1"); } catch (PDOException $e) { $db->exec("ALTER TABLE abonnenter ADD COLUMN $kol VARCHAR(25) NULL"); }
    }
}

// ---------- "Vil du stadig have mandagsmailen?" (Asger 29/12-2026) ----------
// Mails, som ingen læser, får Gmail og Outlook til at sende alle vores mails i spam. Har en læser ikke logget ind i tre måneder
// og fået mindst MM_STILLE_MAILS mails imens, får læseren ét spørgsmål i stedet for ugens mail. De næste tre uger kommer den
// almindelige mail med en påmindelse øverst, og uden svar holder mailen derefter pause. Et ja gælder et år. Et login, en ny
// bekræftelse eller et ja (også fra en gammel mail) starter mailen igen. Plus og Pro betaler for mailen og spørges ikke.
// Vi gemmer ikke, om mailen åbnes, eller hvilke links der trykkes på: det kræver samtykke (EDPB's retningslinjer 2/2023, afsnit 3.1).
const MM_STILLE_DAGE = 90;
const MM_STILLE_MAILS = 8;
const MM_SVARFRIST = 28;   // dage fra spørgsmålet til pausen
const MM_JA_DAGE = 365;
// '' = almindelig mail, 'spoerg' = spørgsmålet, 'minde' = almindelig mail med påmindelse, 'pause' = ingen mail
// $a: rækken fra abonnenter med mails_siden (antal mandagsmails efter sidste login)
function mm_stadig(array $a, string $uge): string {
    if (in_array($a['pakke'] ?? '', ['plus', 'pro'], true)) return '';
    $dag = fn(string $k): string => substr((string)($a[$k] ?? ''), 0, 10);
    $siden = fn(string $d): float => $d === '' ? INF : (strtotime("$uge UTC") - strtotime("$d UTC")) / 86400;
    $ja = $dag('mail_ja'); $brugt = max($dag('sidst_inde'), $dag('bekraeftet')); $spurgt = $dag('mail_spurgt');
    if ($spurgt !== '' && $spurgt > max($ja, $brugt)) return $siden($spurgt) >= MM_SVARFRIST ? 'pause' : 'minde';
    if ($siden($ja) < MM_JA_DAGE || $siden($brugt) < MM_STILLE_DAGE || (int)($a['mails_siden'] ?? 0) < MM_STILLE_MAILS) return '';
    return 'spoerg';
}
function mm_stadig_link(int $id): string { global $K; return $K['site_url'] . "api/stadig.php?id=$id&t=" . signatur("stadig:$id"); }
// Linket, som mailen har, til den sendes. Så kan redaktionens forhåndsvisning og prøvemail ikke svare for læseren.
function mm_stadig_proeve(string $hvad): string { global $K; return $K['site_url'] . "api/stadig.php?proeve=$hvad"; }

// Sender én mail og husker det. Markerer først, så to samtidige kørsler ikke sender samme mail to gange.
// Svarer 'sendt', 'allerede' eller 'fejl' (så er markeringen fjernet igen).
function mm_send_en(PDO $db, int $id, string $email, string $uge, string $emne, string $html, string $tekst): string {
    try { $db->prepare('INSERT INTO mandagsmail_sendt (abonnent_id, uge, sendt) VALUES (?, ?, ?)')->execute([$id, $uge, nu()]); }
    catch (PDOException $e) { return 'allerede'; }
    // Afmeldingsknappen i Gmail, Apple Mail og Outlook (RFC 8058: ét klik sender en POST til linket)
    $spoerger = str_contains($html, mm_stadig_proeve('spoerg'));
    $link = mm_stadig_link($id);
    foreach (['spoerg', 'minde'] as $h) { $html = str_replace(mm_stadig_proeve($h), htmlspecialchars($link, ENT_COMPAT, 'UTF-8'), $html); $tekst = str_replace(mm_stadig_proeve($h), $link, $tekst); }
    $hoveder = ['List-Unsubscribe' => '<' . afmeld_link($id) . '>, <mailto:' . TILMELDINGER_TIL . '?subject=Afmeld%20Sagsvagt>', 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click'];
    if (send_mail($email, $emne, $html, $tekst, '', $hoveder)) {
        // Havde mailen spørgeskemaet med, tælles det, så hver kun får det et par gange (api/_spoergeskema.php)
        if (str_contains($html, 'spoergeskema.html?id=')) { require_once __DIR__ . '/_spoergeskema.php'; spoerg_noter_vist($db, $id); }
        if ($spoerger) $db->prepare('UPDATE abonnenter SET mail_spurgt = ? WHERE id = ?')->execute([nu(), $id]);
        // Linjen om Erhverv kommer kun med én gang (loop #6)
        if (str_contains($html, 'erhverv.html?kommune=')) { try { $db->prepare('INSERT INTO erhverv_henvist (abonnent_id, tid) VALUES (?, ?)')->execute([$id, nu()]); } catch (PDOException $e) {} }
        return 'sendt';
    }
    $db->prepare('DELETE FROM mandagsmail_sendt WHERE abonnent_id = ? AND uge = ?')->execute([$id, $uge]);
    return 'fejl';
}

// Kaldes ved besøg: sender op til 25 planlagte mails, hvis tiden er kommet. Fejler en mail tre gange, opgives den.
// Låsen (indst_laas) sørger for, at kun ét besøg ad gangen sender: før kunne to samtidige besøg mandag morgen hente de
// samme 25 rækker og sende den samme mail to gange (10/12-2026, gennemgangen "10.000 brugere").
function mm_maaske_send(): void {
    if (!mm_forfaldne(db(), 'mandagsmail_koe')) return;                // intet at sende: ingen skrivning til databasen
    if (!indst_laas('laas:mandagsmail', 300)) return;                  // et andet besøg sender allerede
    try { mm_send_nu(); } finally { indst_slip('laas:mandagsmail'); }
}
// Findes der rækker i køen $tabel, hvis tid er kommet? (Tabellen findes ikke endnu: nej.)
function mm_forfaldne(PDO $db, string $tabel): bool {
    try { $q = $db->prepare("SELECT 1 FROM $tabel WHERE send_efter <= ? AND forsoeg < 3 LIMIT 1"); $q->execute([nu()]); return (bool)$q->fetchColumn(); }
    catch (PDOException $e) { return false; }
}
function mm_send_nu(): void {
    $db = db();
    try {
        $q = $db->prepare('SELECT k.abonnent_id, k.uge, k.emne, k.html, k.tekst, a.email, a.id AS kan FROM mandagsmail_koe k
            LEFT JOIN abonnenter a ON a.id = k.abonnent_id AND ' . MM_KAN . '
            WHERE k.send_efter <= ? AND k.forsoeg < 3 ORDER BY k.send_efter LIMIT 25');
        $q->execute([nu()]);
        $raekker = $q->fetchAll();
    } catch (PDOException $e) { return; } // tabellen findes ikke endnu: intet planlagt
    if (!$raekker) return;
    @set_time_limit(120);
    $slet = $db->prepare('DELETE FROM mandagsmail_koe WHERE abonnent_id = ? AND uge = ?');
    $fejlet = $db->prepare('UPDATE mandagsmail_koe SET forsoeg = forsoeg + 1 WHERE abonnent_id = ? AND uge = ?');
    foreach ($raekker as $r) {
        $id = (int)$r['abonnent_id'];
        // Afmeldt eller markeret som fejlende siden planlægningen: mailen sendes ikke
        if ($r['kan'] === null) { $slet->execute([$id, $r['uge']]); continue; }
        $svar = mm_send_en($db, $id, (string)$r['email'], (string)$r['uge'], (string)$r['emne'], (string)$r['html'], (string)$r['tekst']);
        if ($svar === 'fejl') { $fejlet->execute([$id, $r['uge']]); error_log('Sagsvagt mandagsmail: kunne ikke sende til abonnent ' . $id); }
        else $slet->execute([$id, $r['uge']]);
    }
}

// ---------- Automatisk planlægning ----------
// Mandagen, ugens mail hører til, hvis vi er i vinduet fra søndag kl. 18 til mandag aften (dansk tid); ellers null.
function mm_planlaeg_uge(?DateTimeImmutable $nu = null): ?string {
    $nu = ($nu ?? new DateTimeImmutable('now'))->setTimezone(new DateTimeZone('Europe/Copenhagen'));
    $dag = (int)$nu->format('N');
    if ($dag === 7 && (int)$nu->format('G') >= 18) return $nu->modify('+1 day')->format('Y-m-d');
    if ($dag === 1) return $nu->format('Y-m-d');
    return null;
}
// Mandag kl. 7 dansk tid, i UTC som nu() ("2026-10-26T06:00:00Z"), så det kan sammenlignes som tekst
function mm_kl7(string $uge): string {
    return (new DateTimeImmutable("$uge 07:00:00", new DateTimeZone('Europe/Copenhagen')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
}
// Kommunernes sager fra de filer, robotten lægger på siden (som Min avis henter dem)
function mm_hent_kommune(string $slug): array {
    static $cache = [];
    $rod = dirname(__DIR__);
    $fil = $slug === 'koebenhavn' ? "$rod/assets/sager.json" : "$rod/kommune/" . preg_replace('/[^a-z0-9-]/', '', $slug) . '/sager.json';
    return $cache[$slug] ??= (json_decode((string)@file_get_contents($fil), true) ?: ['emner' => [], 'sager' => []]);
}
// Folketinget og regionerne (avis/niveauer.mjs), som Min avis henter dem. Mangler filen, får mailen bare ingen af de afsnit.
function mm_niveauer(): array { return json_decode((string)@file_get_contents(dirname(__DIR__) . '/assets/niveauer.json'), true) ?: []; }
// Datoen, avisen lukkede for en tid i kommunerne uden for avis/aabning.json, eller null (api/_aabning.json, skrives af avis/byg.mjs)
function mm_aabning(): array { return json_decode((string)@file_get_contents(__DIR__ . '/_aabning.json'), true) ?: []; }
function mm_pause(): ?string {
    $a = mm_aabning();
    return $a && ($a['aabne'] ?? 'alle') !== 'alle' ? (string)($a['siden'] ?? '') : null;
}
function mm_aabne(): array { return json_decode((string)@file_get_contents(dirname(__DIR__) . '/kommune/aabne.json'), true) ?: []; }

// Ugens mail til hver tilmeldt, som admin-siden viser dem. Springer over: dem, der allerede har fået eller har en planlagt
// mail til ugen, mails uden sager, og ventelistemails til dem, der har fået en mail inden for 4 uger.
function mm_ugens_mails(PDO $db, string $uge): array {
    require_once __DIR__ . '/_mandagsmail_lav.php';
    require_once __DIR__ . '/_spoergeskema.php';
    require_once __DIR__ . '/_pakker.php';
    $aabne = mm_aabne();
    if (!$aabne) return [];
    $niveauer = mm_niveauer();
    spoerg_tabeller($db);
    pakker_tabeller($db); // kolonnen pakke findes først, når _pakker.php har lavet den
    $spoergAktiv = spoerg_aktiv($db);
    // Linjen om Erhverv (loop #6): kun når Erhverv tager nye kunder, til læsere med rollen erhverv i spørgeskemaet, én gang
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_henvist (abonnent_id INT NOT NULL PRIMARY KEY, tid VARCHAR(25) NOT NULL)');
    $erhvervAaben = (json_decode((string)@file_get_contents(__DIR__ . '/_erhverv-aaben.json'), true)['aaben'] ?? false) === true;
    $q = $db->prepare('SELECT a.id, a.email, a.kommuner, a.emner, a.status, a.profil, a.pakke, a.bekraeftet, a.sidst_inde, a.mail_spurgt, a.mail_ja, m.sendt, k.send_efter AS planlagt,
        (SELECT sv2.svar FROM spoergeskema_svar sv2 WHERE sv2.abonnent_id = a.id ORDER BY sv2.opdateret DESC LIMIT 1) AS spoerg_seneste,
        (SELECT COUNT(*) FROM erhverv_henvist eh WHERE eh.abonnent_id = a.id) AS erhverv_vist,
        (SELECT MAX(s.sendt) FROM mandagsmail_sendt s WHERE s.abonnent_id = a.id) AS sidst,
        (SELECT COUNT(*) FROM mandagsmail_sendt st WHERE st.abonnent_id = a.id AND st.sendt > COALESCE(a.sidst_inde, a.bekraeftet)) AS mails_siden,
        (SELECT COUNT(*) FROM spoergeskema_sendt ss WHERE ss.abonnent_id = a.id AND ss.runde = ?) AS spoerg_vist,
        (SELECT COUNT(*) FROM spoergeskema_svar sv WHERE sv.abonnent_id = a.id AND sv.runde = ?) AS spoerg_svar
        FROM abonnenter a LEFT JOIN mandagsmail_sendt m ON m.abonnent_id = a.id AND m.uge = ?
        LEFT JOIN mandagsmail_koe k ON k.abonnent_id = a.id AND k.uge = ? WHERE ' . MM_KAN . ' ORDER BY a.oprettet');
    $q->execute([SPOERG_RUNDE, SPOERG_RUNDE, $uge, $uge]);
    $ud = [];
    $fireUger = gmdate('Y-m-d\TH:i:s\Z', strtotime("$uge 00:00:00 UTC") - 27 * 86400);
    foreach ($q->fetchAll() as $a) {
        $erhverv = $erhvervAaben && (int)$a['erhverv_vist'] === 0 && (json_decode((string)($a['spoerg_seneste'] ?? ''), true)['rolle'] ?? '') === 'erhverv';
        $stadig = mm_stadig($a, $uge);
        // Påmindelsen tager spørgeskemaets plads, så der kun er ét spørgsmål i mailen
        $m = mm_mail_til($a, $uge, $aabne, 'mm_hent_kommune', afmeld_link((int)$a['id']), $spoergAktiv && $stadig === '' && spoerg_med($a) ? spoerg_link((int)$a['id']) : '', $niveauer,
            $erhverv ? MM_SITE . 'erhverv.html' : '', $stadig === 'minde' ? mm_stadig_proeve('minde') : '');
        // Spørgsmålet erstatter ugens mail. Ventelisten får kun en mail hver fjerde uge og spørges ikke
        if ($stadig === 'spoerg' && $m['type'] !== 'Venteliste') {
            $m = ['type' => MM_TYPE_SPOERG, 'mail' => mm_lav_stadigmail($uge, mm_dato(gmdate('Y-m-d', strtotime("$uge UTC") + (MM_SVARFRIST - 2) * 86400), true), $m['profil']['navn'], (string)$a['email'], afmeld_link((int)$a['id']), mm_stadig_proeve('spoerg'), $a['status'] === 'aktiv')] + $m;
        }
        $n = $m['mail']['antal'];
        $m['spring'] = $a['sendt'] ? 'har fået ugens mail' : ($a['planlagt'] ? 'er allerede planlagt'
            : ($stadig === 'pause' ? 'på pause, har ikke svaret på, om mailen stadig ønskes' : ($m['type'] === MM_TYPE_SPOERG ? ''
            : ($m['type'] === 'Venteliste' && mm_pause() !== null ? 'kommunen er lukket for en tid' : ($m['type'] === 'Venteliste' ? (($a['sidst'] ?? '') >= $fireUger ? 'ventelistemail inden for 4 uger' : '')
            : ($n['besluttet'] + $n['kommer'] + $n['bydel'] === 0 ? 'ingen sager i ugen' : ''))))));
        $ud[] = ['a' => $a] + $m;
    }
    return $ud;
}

// Kaldes ved besøg: i vinduet søndag kl. 18 til mandag lægges ugens mails i kø én gang, og redaktionen får prøvemailen.
// $nu bruges kun i test; ellers klokken lige nu.
function mm_maaske_planlaeg(?DateTimeImmutable $nu = null): void {
    global $K;
    $uge = mm_planlaeg_uge($nu);
    if ($uge === null) return;
    $db = db(); mm_tabeller($db);
    // Rækken for ugen er en lås: kun det første besøg i vinduet planlægger. Blev planlægningen aldrig færdig (fx fordi den
    // døde midt i en upload, hvor filerne på serveren ikke passede sammen), tager et besøg over efter 10 minutter.
    try { $db->prepare('INSERT INTO mandagsmail_uger (uge, planlagt) VALUES (?, ?)')->execute([$uge, nu()]); }
    catch (PDOException $e) {
        $q = $db->prepare('UPDATE mandagsmail_uger SET planlagt = ? WHERE uge = ? AND faerdig IS NULL AND stoppet IS NULL AND planlagt < ?');
        $q->execute([nu(), $uge, gmdate('Y-m-d\TH:i:s\Z', time() - 600)]);
        if ($q->rowCount() !== 1) return;
    }
    @set_time_limit(180);
    $tid = max(mm_kl7($uge), nu());
    $mails = mm_ugens_mails($db, $uge);
    $ind = $db->prepare('INSERT INTO mandagsmail_koe (abonnent_id, uge, emne, html, tekst, send_efter) VALUES (?, ?, ?, ?, ?, ?)');
    $antal = 0; $typer = []; $sprunget = []; $proeve = null;
    foreach ($mails as $m) {
        if ($m['spring'] !== '') { $sprunget[$m['spring']] = ($sprunget[$m['spring']] ?? 0) + 1; continue; }
        try { $ind->execute([(int)$m['a']['id'], $uge, $m['mail']['emne'], $m['mail']['html'], $m['mail']['tekst'], $tid]); } catch (PDOException $e) { continue; }
        $antal++; $typer[$m['type']] = ($typer[$m['type']] ?? 0) + 1;
        // Prøvemailen er redaktionens egen udgave, hvis redaktionen er skrevet op; ellers den første med flest sager
        $n = $m['mail']['antal']['besluttet'] + $m['mail']['antal']['kommer'];
        if (in_array($m['a']['email'], $K['admins'], true)) $proeve = $m + ['egen' => true];
        elseif (!($proeve['egen'] ?? false) && !in_array($m['type'], ['Venteliste', MM_TYPE_SPOERG], true) && $n > ($proeve['n'] ?? -1)) $proeve = $m + ['n' => $n];
    }
    // Færdig, før prøvemailen sendes, så en fejl derefter ikke giver en ny planlægning og en prøvemail mere
    $db->prepare('UPDATE mandagsmail_uger SET antal = ?, faerdig = ? WHERE uge = ?')->execute([$antal, nu(), $uge]);
    mm_send_proeve($uge, $antal, $typer, $sprunget, $proeve);
    mm_paamind_bekraeftelse($db);
}

// Prøvemailen til redaktionen: et overblik med stop-knap, og en kopi af én af ugens mails
function mm_send_proeve(string $uge, int $antal, array $typer, array $sprunget, ?array $proeve): void {
    global $K;
    $stop = $K['site_url'] . "api/mandagsmail-stop.php?uge=$uge&t=" . signatur("stop:$uge");
    $kl = (new DateTimeImmutable(mm_kl7($uge)))->setTimezone(new DateTimeZone('Europe/Copenhagen'))->format('j/n') . ' kl. 7';
    $liste = fn(array $x) => implode("\n", array_map(fn($k, $v) => "• $v: $k", array_keys($x), $x));
    $tekst = $antal
        ? "$antal " . ($antal === 1 ? 'mail' : 'mails') . " sendes mandag $kl.\n\n" . $liste($typer)
          . ($sprunget ? "\n\nSprunget over:\n" . $liste($sprunget) : '')
          . "\n\nDu behøver ikke gøre noget. Vil du stoppe ugens mail, så tryk på knappen. Det kan også gøres på admin-siden."
          . ($proeve ? "\n\nI næste mail ser du " . (!empty($proeve['egen']) ? 'din egen udgave.' : 'udgaven til ' . $proeve['a']['email'] . '.') : '')
        : "Ingen mails i køen til mandag $kl." . ($sprunget ? "\n\nSprunget over:\n" . $liste($sprunget) : '');
    [$html, $txt] = mail_skabelon($antal ? "Mandagsmailen er klar: $antal " . ($antal === 1 ? 'mail' : 'mails') : 'Ingen mandagsmail i denne uge',
        $tekst, 'Stop ugens mail', $stop, 'Prøvemail til redaktionen fra Sagsvagts automatiske mandagsmail.');
    foreach ($K['admins'] as $til) {
        @send_mail($til, $antal ? "Prøve: mandagsmailen $kl ($antal)" : 'Prøve: ingen mandagsmail i denne uge', $html, $txt);
        // Kopien må ikke kunne afmelde modtageren: afmeldingslinket peger på forsiden i stedet
        if ($proeve) {
            $l = afmeld_link((int)$proeve['a']['id']); $erstat = [$l => $K['site_url'], htmlspecialchars($l, ENT_COMPAT, 'UTF-8') => $K['site_url']];
            @send_mail($til, '[Prøve] ' . $proeve['mail']['emne'], strtr($proeve['mail']['html'], $erstat), strtr($proeve['mail']['tekst'], $erstat));
        }
    }
}

// Stopper ugens automatiske mail: tømmer køen for ugen og husker det, så den ikke planlægges igen. Giver antal fjernede.
function mm_stop(PDO $db, string $uge): int {
    mm_tabeller($db);
    $q = $db->prepare('DELETE FROM mandagsmail_koe WHERE uge = ?'); $q->execute([$uge]);
    try { $db->prepare('INSERT INTO mandagsmail_uger (uge, planlagt, stoppet) VALUES (?, ?, ?)')->execute([$uge, nu(), nu()]); }
    catch (PDOException $e) { $db->prepare('UPDATE mandagsmail_uger SET stoppet = ? WHERE uge = ?')->execute([nu(), $uge]); }
    return $q->rowCount();
}

// Tilmeldte, der ikke har bekræftet (fx skrevet op via Sæt Dagsordenen eller importeret), får linket igen,
// højst 3 gange i alt og højst én gang om ugen. Sendes søndag sammen med planlægningen.
function mm_paamind_bekraeftelse(PDO $db): void {
    $q = $db->prepare("SELECT a.id, a.email, a.adgangskode FROM abonnenter a WHERE a.status IN ('tilmeldt', 'inviteret', 'aktiv') AND a.bekraeftet IS NULL
        AND a.mail_fejl IS NULL AND a.mail_afmeldt IS NULL
        AND (SELECT COUNT(*) FROM tokens t WHERE t.abonnent_id = a.id AND t.type = 'bekraeft') < 3
        AND NOT EXISTS (SELECT 1 FROM tokens t WHERE t.abonnent_id = a.id AND t.type = 'bekraeft' AND t.udloeber > ?) LIMIT 50");
    // Et link udløber efter 14 dage; et link, der udløber senere end om 8 dage, er sendt inden for den sidste uge
    $q->execute([gmdate('Y-m-d\TH:i:s\Z', time() + 8 * 86400)]);
    foreach ($q->fetchAll() as $a) @send_bekraeftelse((int)$a['id'], (string)$a['email'], $a['adgangskode'] !== null);
}

