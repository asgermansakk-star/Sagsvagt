<?php
// Tragten uden cookies (audit/rejse.md, "Måling og test"): hvor mange ser en sag, åbner tilmeldingen, sender den og trykker
// Bestil. Kun optællinger pr. dag, sidetype, hændelse, variant og kilde, som besøgstælleren (api/besoeg.php): ingen
// IP-adresse, intet id og intet om den besøgende. Bruges af api/besoeg.php og api/admin/dashboard.php.
declare(strict_types=1);

// Hændelser, siden selv må sende som h (assets/tragt.js): tilmeldingen vist, påbegyndt, sendt og godkendt af serveren,
// og et tryk på Bestil i Min avis. Alt andet afvises.
const TRAGT_KLIENT = ['tilmeld-vist', 'tilmeld-start', 'tilmeld-ok', 'bestil-klik'];
// Hændelser, serveren selv udleder af et almindeligt besøg: en sagsside er set, og et klik fra mandagsmailen (?fra=mm)
const TRAGT_AFLEDTE = ['sag-vist', 'mail-klik'];
// Varianterne i et A/B-forsøg (assets/tragt.js). Alt andet gemmes som '' (intet forsøg).
const TRAGT_VARIANTER = ['a', 'b'];
// Højst så mange forskellige kilder pr. dag; resten samles i "andet" (som besøgstælleren)
const TRAGT_MAKS_KILDER = 40;

function tragt_klient_ok(string $h): bool { return in_array($h, TRAGT_KLIENT, true); }
function tragt_variant(string $v): string { return in_array($v, TRAGT_VARIANTER, true) ? $v : ''; }

// Sidetypen ud fra stien (den er allerede tjekket af besoeg.php): én af en fast liste, så tabellen ikke vokser med hver side
function tragt_sidetype(string $sti): string {
    if ($sti === '/' || $sti === '/vagt.html') return 'forside';
    if (str_starts_with($sti, '/sag/')) return 'sag';
    if (preg_match('~^/(?:kommune/[^/]+/)?sted/~', $sti)) return 'sted';
    if (preg_match('~^/(?:kommune/[^/]+/)?bydel/~', $sti)) return 'bydel';
    if (preg_match('~^/(?:kommune/[^/]+/)?emne/~', $sti)) return 'emne';
    if (str_starts_with($sti, '/udvalg/')) return 'udvalg';
    if (str_starts_with($sti, '/kommune/')) return 'kommune';
    if (str_starts_with($sti, '/min/')) return 'min';
    if ($sti === '/priser.html') return 'priser';
    if (str_starts_with($sti, '/erhverv')) return 'erhverv';
    return 'andet';
}

// Hændelserne i et almindeligt besøg (uden h). $kilde er ?fra= eller domænet, man kom fra.
function tragt_afledte(string $sti, string $kilde): array {
    $ud = [];
    if (tragt_sidetype($sti) === 'sag') $ud[] = 'sag-vist';
    if ($kilde === 'mm') $ud[] = 'mail-klik';
    return $ud;
}

// Kildegruppen i oversigten: "sag", "sted", "mail", "google" … Kilden fra en tilmelding kan have tilføjelser
// ("min-avis|pakke=pro|v=b"), og kommunesider og henvisninger har et navn bagefter ("kommune-aarhus", "ven-1a2b3c").
function tragt_gruppe(string $kilde): string {
    $k = mb_strtolower(trim(explode('|', $kilde)[0]));
    if ($k === '' || $k === 'direkte') return 'direkte';
    if ($k === 'mm' || $k === 'mandagsmail') return 'mail';
    if (preg_match('/(?:^|\.)google\./', $k)) return 'google';
    if (preg_match('/(?:^|\.)(?:facebook\.com|fb\.com)$|^(?:fb|fb-del)$|^l\.facebook/', $k)) return 'facebook';
    if (preg_match('/^(kommune|ven|login-væg|priser)[-\s]/u', $k, $m)) return $m[1];
    return mb_substr($k, 0, 40);
}

function tragt_tabel(PDO $db): void {
    $db->exec('CREATE TABLE IF NOT EXISTS tragt (dato VARCHAR(10) NOT NULL, side VARCHAR(20) NOT NULL, h VARCHAR(20) NOT NULL, v VARCHAR(2) NOT NULL DEFAULT \'\', kilde VARCHAR(60) NOT NULL, antal INT NOT NULL DEFAULT 0, PRIMARY KEY (dato, side, h, v, kilde))');
}

// Lægger 1 til (dato, sidetype, hændelse, variant, kilde). Ukendte hændelser og varianter gemmes aldrig.
function tragt_tael(PDO $db, string $dato, string $side, string $h, string $v, string $kilde): void {
    if (!in_array($h, array_merge(TRAGT_KLIENT, TRAGT_AFLEDTE), true)) return;
    $v = tragt_variant($v);
    $kilde = mb_substr($kilde === '' ? 'direkte' : $kilde, 0, 60);
    tragt_tabel($db);
    if ($kilde !== 'direkte') {
        $kendt = $db->prepare('SELECT 1 FROM tragt WHERE dato = ? AND kilde = ? LIMIT 1'); $kendt->execute([$dato, $kilde]);
        if (!$kendt->fetchColumn()) {
            $q = $db->prepare('SELECT COUNT(DISTINCT kilde) FROM tragt WHERE dato = ?'); $q->execute([$dato]);
            if ((int)$q->fetchColumn() >= TRAGT_MAKS_KILDER) $kilde = 'andet';
        }
    }
    $p = [$dato, $side, $h, $v, $kilde];
    $up = $db->prepare('UPDATE tragt SET antal = antal + 1 WHERE dato = ? AND side = ? AND h = ? AND v = ? AND kilde = ?');
    $up->execute($p);
    if ($up->rowCount() === 0) {
        try { $db->prepare('INSERT INTO tragt (dato, side, h, v, kilde, antal) VALUES (?, ?, ?, ?, ?, 1)')->execute($p); }
        catch (PDOException $e) { $up->execute($p); } // to samtidige første hændelser
    }
}

// Tragten til oversigten (api/admin/dashboard.php) for de sidste $dage dage: trinene i rækkefølge, de samme fordelt på
// kildegruppe, og varianterne i et A/B-forsøg. Oprettet, bekræftet og betalende tælles i abonnenter (kun antal).
// $uden/$admins: redaktionens egne konti tæller ikke med (som resten af oversigten).
function tragt_oversigt(PDO $db, int $dage, string $uden = '', array $admins = []): array {
    $fra = gmdate('Y-m-d', time() - ($dage - 1) * 86400);
    $rk = function (string $sql, array $p) use ($db): array { $q = $db->prepare($sql); $q->execute($p); return $q->fetchAll(PDO::FETCH_ASSOC); };
    tragt_tabel($db);
    $h = $kilder = $varianter = [];
    foreach ($rk('SELECT h, kilde, v, SUM(antal) n FROM tragt WHERE dato >= ? GROUP BY h, kilde, v', [$fra]) as $r) {
        $n = (int)$r['n']; $g = tragt_gruppe((string)$r['kilde']);
        $h[$r['h']] = ($h[$r['h']] ?? 0) + $n;
        $kilder[$g][$r['h']] = ($kilder[$g][$r['h']] ?? 0) + $n;
        if ($r['v'] !== '') $varianter[$r['v']][$r['h']] = ($varianter[$r['v']][$r['h']] ?? 0) + $n;
    }
    $besoeg = 0;
    try { $besoeg = (int)$rk('SELECT SUM(antal) n FROM besoeg WHERE dato >= ?', [$fra])[0]['n']; } catch (PDOException $e) {}
    $oprettet = $bekraeftet = $betaler = 0;
    try {
        foreach ($rk("SELECT kilde, COUNT(*) n, SUM(CASE WHEN bekraeftet IS NOT NULL THEN 1 ELSE 0 END) b FROM abonnenter WHERE oprettet >= ? AND status <> 'medlem'$uden GROUP BY kilde", array_merge([$fra], $admins)) as $r) {
            $g = tragt_gruppe((string)$r['kilde']);
            $oprettet += (int)$r['n']; $bekraeftet += (int)$r['b'];
            $kilder[$g]['oprettet'] = ($kilder[$g]['oprettet'] ?? 0) + (int)$r['n'];
            $kilder[$g]['bekraeftet'] = ($kilder[$g]['bekraeftet'] ?? 0) + (int)$r['b'];
        }
        // pakke findes først, når api/_pakker.php har lavet kolonnen
        $betaler = (int)$rk("SELECT COUNT(*) n FROM abonnenter WHERE oprettet >= ? AND pakke IN ('plus', 'pro')$uden", array_merge([$fra], $admins))[0]['n'];
    } catch (PDOException $e) {}
    $trin = [
        ['trin' => 'besoeg', 'navn' => 'Besøg', 'n' => $besoeg],
        ['trin' => 'mail-klik', 'navn' => 'Klik fra mandagsmailen', 'n' => $h['mail-klik'] ?? 0],
        ['trin' => 'sag-vist', 'navn' => 'Sagssider set', 'n' => $h['sag-vist'] ?? 0],
        ['trin' => 'tilmeld-vist', 'navn' => 'Tilmeldingen vist', 'n' => $h['tilmeld-vist'] ?? 0],
        ['trin' => 'tilmeld-start', 'navn' => 'Tilmeldingen påbegyndt', 'n' => $h['tilmeld-start'] ?? 0],
        ['trin' => 'tilmeld-ok', 'navn' => 'Tilmeldingen sendt', 'n' => $h['tilmeld-ok'] ?? 0],
        ['trin' => 'oprettet', 'navn' => 'Nye tilmeldinger', 'n' => $oprettet],
        ['trin' => 'bekraeftet', 'navn' => 'Heraf bekræftet', 'n' => $bekraeftet],
        ['trin' => 'bestil-klik', 'navn' => 'Tryk på Bestil', 'n' => $h['bestil-klik'] ?? 0],
        ['trin' => 'betaler', 'navn' => 'Heraf Plus eller Pro', 'n' => $betaler],
    ];
    ksort($kilder); ksort($varianter);
    return ['fra' => $fra, 'trin' => $trin, 'kilder' => $kilder, 'varianter' => $varianter];
}
