<?php
// Avisens tre prisklasser (priser.html). Gratis følger den ene kommune fra tilmeldingen og kan kun få den skiftet af
// redaktionen; Plus og Pro vælger selv deres kommuner op til grænsen i Min avis og kan selv opsige.
// Bestilling er lukket, indtil redaktionen åbner den på admin-siden (indstillingen "pakker:aaben"), fx når erhvervskontoen
// er oprettet. Betalingen sker med faktura fra redaktionens regnskabsprogram: en bestilling eller opsigelse giver
// redaktionen en mail, og admin-siden viser, hvem der skal faktureres. Kommunerne står i tilmeldingen (abonnenter.kommuner),
// som Min avis og mandagsmailen læser.
declare(strict_types=1);
require_once __DIR__ . '/_bootstrap.php';

// Pris pr. måned inkl. moms og det største antal kommuner. region: læseren vælger en region og får alle dens kommuner
// (Pro, Asger 13/12-2026). 'kommuner' gælder så kun, hvis regionerne ikke kan læses (pakker_regioner er tom)
const PAKKER = [
    'gratis' => ['navn' => 'Gratis', 'pris' => 0, 'kommuner' => 1],
    'plus' => ['navn' => 'Plus', 'pris' => 29, 'kommuner' => 3],
    'pro' => ['navn' => 'Pro', 'pris' => 99, 'kommuner' => 10, 'region' => true],
];
// Regionerne med deres åbne kommuner, til Pro: [regionens slug => ['navn' => 'Region Midtjylland', 'kommuner' => [slugs]]].
// Kommunernes region står i assets/niveauer.json (avis/niveauer.mjs), kommunerne i samme rækkefølge som kommune/aabne.json
function pakker_regioner(): array {
    $n = json_decode((string)@file_get_contents(__DIR__ . '/../assets/niveauer.json'), true) ?: [];
    $ud = [];
    foreach ($n['regioner'] ?? [] as $r) $ud[$r['slug']] = ['navn' => $r['navn'], 'kommuner' => []];
    foreach (array_keys(pakker_kommuner()) as $k) { $r = $n['kommuner'][$k] ?? null; if ($r && isset($ud[$r])) $ud[$r]['kommuner'][] = $k; }
    return array_filter($ud, fn($r) => $r['kommuner']);
}

function pakker_tabeller(PDO $db): void {
    // pakke: NULL er Gratis. pakke_fra: første dag i pakken (fakturaen regnes derfra). faktura_til: navn, firma eller CVR på fakturaen
    // pakke_slut: opsagt efter fortrydelsesfristen; pakken gælder til og med denne dag, så går læseren til Gratis med slut_kommune
    // pakke_gave: '1', når redaktionen har givet pakken gratis (pakke_gave_giv); så faktureres og trækkes der intet
    foreach (['pakke' => 'VARCHAR(10) NULL', 'pakke_fra' => 'VARCHAR(10) NULL', 'faktura_til' => 'VARCHAR(200) NULL',
              'pakke_slut' => 'VARCHAR(10) NULL', 'slut_kommune' => 'VARCHAR(100) NULL', 'pakke_gave' => 'VARCHAR(1) NULL'] as $kol => $type) {
        try { $db->query("SELECT $kol FROM abonnenter LIMIT 1"); } catch (PDOException $e) { $db->exec("ALTER TABLE abonnenter ADD COLUMN $kol $type"); }
    }
    // Gratis pakker, som redaktionen giver ud fra e-mailen (fx til moddebattører, Asger 10/12-2026). Findes kontoen ikke endnu,
    // venter gaven, til de opretter sig og har bekræftet e-mailen. brugt: hvornår den blev givet til kontoen
    $db->exec('CREATE TABLE IF NOT EXISTS pakke_gaver (email VARCHAR(200) NOT NULL PRIMARY KEY, pakke VARCHAR(10) NOT NULL, note VARCHAR(200) NULL,
        oprettet VARCHAR(30) NOT NULL, brugt VARCHAR(30) NULL)');
}
// Opsagte pakker, hvis betalte periode er slut: tilbage til Gratis med den kommune, læseren valgte ved opsigelsen
// (api/besoeg.php hver dag, og api/mig.php for læseren selv). $id: kun den læser.
function pakker_udloeb(PDO $db, ?int $id = null): int {
    $q = $db->prepare('SELECT id, kommuner, slut_kommune FROM abonnenter WHERE pakke_slut IS NOT NULL AND pakke_slut < ?' . ($id ? ' AND id = ?' : ''));
    $q->execute($id ? [i_dag(), $id] : [i_dag()]);
    $n = 0;
    foreach ($q->fetchAll() as $r) {
        $k = trim((string)($r['slut_kommune'] ?: (preg_split('/,/', (string)$r['kommuner'])[0] ?? '')));
        $u = $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, pakke_slut = NULL, slut_kommune = NULL, kommuner = ? WHERE id = ? AND pakke_slut IS NOT NULL');
        $u->execute([$k, $r['id']]);
        $n += $u->rowCount();
    }
    return $n;
}
// Redaktionen giver en pakke gratis. Findes en bekræftet konto med e-mailen, får den pakken med det samme; ellers venter gaven
function pakke_gave_giv(PDO $db, string $email, string $pakke, string $note = ''): bool {
    $email = mb_strtolower(trim($email));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fejl(400, 'Skriv en gyldig e-mail.');
    if ($pakke === 'gratis' || !isset(PAKKER[$pakke])) fejl(400, 'Vælg Plus eller Pro.');
    $db->prepare('DELETE FROM pakke_gaver WHERE email = ?')->execute([$email]);
    $db->prepare('INSERT INTO pakke_gaver (email, pakke, note, oprettet) VALUES (?, ?, ?, ?)')->execute([$email, $pakke, mb_substr(trim($note), 0, 200) ?: null, nu()]);
    return pakke_gave_anvend($db, $email);
}
// Giver en ventende gave til kontoen (api/mig.php, når læseren åbner Min avis, og pakke_gave_giv). Kun bekræftede konti, så ingen
// får en andens gave ved at skrive sig op med deres e-mail. En betalingsaftale stoppes, så der ikke trækkes for en gratis pakke.
function pakke_gave_anvend(PDO $db, string $email): bool {
    $email = mb_strtolower(trim($email));
    $q = $db->prepare('SELECT * FROM pakke_gaver WHERE email = ? AND brugt IS NULL'); $q->execute([$email]);
    $g = $q->fetch();
    if (!$g) return false;
    $q = $db->prepare("SELECT id FROM abonnenter WHERE LOWER(email) = ? AND status <> 'afmeldt' AND bekraeftet IS NOT NULL"); $q->execute([$email]);
    $id = $q->fetchColumn();
    if (!$id) return false;
    require_once __DIR__ . '/_betaling.php';
    betal_opsig_alle($db, (int)$id);
    $db->prepare("UPDATE abonnenter SET pakke = ?, pakke_fra = ?, pakke_gave = '1', faktura_til = NULL, pakke_slut = NULL, slut_kommune = NULL WHERE id = ?")
       ->execute([$g['pakke'], i_dag(), $id]);
    $db->prepare('UPDATE pakke_gaver SET brugt = ? WHERE email = ?')->execute([nu(), $email]);
    return true;
}
// Redaktionen tager gaven tilbage: den ventende gave slettes, og har kontoen fået den, går de til Gratis med den første kommune
function pakke_gave_fjern(PDO $db, string $email): void {
    $email = mb_strtolower(trim($email));
    $db->prepare('DELETE FROM pakke_gaver WHERE email = ?')->execute([$email]);
    $q = $db->prepare("SELECT id, kommuner FROM abonnenter WHERE LOWER(email) = ? AND pakke_gave = '1'"); $q->execute([$email]);
    foreach ($q->fetchAll() as $r) {
        $foerste = trim((string)(preg_split('/,/', (string)$r['kommuner'])[0] ?? ''));
        $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, pakke_gave = NULL, kommuner = ? WHERE id = ?')->execute([$foerste, $r['id']]);
    }
}
function pakker_aaben(PDO $db): bool {
    // Er avisen kun åben i nogle kommuner (api/_aabning.json), kan Plus og Pro ikke give flere kommuner, så de kan ikke bestilles
    $a = json_decode((string)@file_get_contents(__DIR__ . '/_aabning.json'), true);
    if (is_array($a) && ($a['aabne'] ?? 'alle') !== 'alle') return false;
    $q = $db->prepare("SELECT vaerdi FROM indstillinger WHERE noegle = 'pakker:aaben'"); $q->execute();
    return $q->fetchColumn() === '1';
}
function pakker_saet_aaben(PDO $db, bool $til): void {
    $db->prepare("DELETE FROM indstillinger WHERE noegle = 'pakker:aaben'")->execute();
    $db->prepare("INSERT INTO indstillinger (noegle, vaerdi) VALUES ('pakker:aaben', ?)")->execute([$til ? '1' : '0']);
}
function pakke_af(array $b): string { return isset(PAKKER[$b['pakke'] ?? '']) ? (string)$b['pakke'] : 'gratis'; }
function i_dag(): string { return (new DateTimeImmutable('now', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d'); }
// Fortrydelsesret: 14 dage fra bestillingen (pakke_fra). Fortryder læseren inden da, betaler de ingenting (priser.html).
const FORTRYD_DAGE = 14;
// Skift mellem Plus og Pro (Asger 9/12-2026: "overfør"): skiftet er ikke en ny bestilling. pakke_fra bliver stående, så
// fortrydelsesfristen ikke starter forfra, og betalingsdagen er den samme. Det, der er betalt, følger med til den nye pakke,
// og den nye pris gælder fra næste træk. Er der ikke trukket noget endnu, trækkes den nye pris, når den første frist er udløbet.
function pakke_er_skift(string $nu, string $ny): bool { return $nu !== 'gratis' && $ny !== 'gratis' && $nu !== $ny; }
// SQL til UPDATE abonnenter: behold pakke_fra, når læseren allerede har en betalt pakke; ellers sæt den til parameteren
function pakke_fra_sql(): string {
    $betalte = implode(', ', array_map(fn($p) => "'$p'", array_keys(array_diff_key(PAKKER, ['gratis' => 1]))));
    return "pakke_fra = CASE WHEN pakke IN ($betalte) AND pakke_fra IS NOT NULL THEN pakke_fra ELSE ? END";
}
function pakke_fortryd_til(?string $fra): ?string { return $fra ? date('Y-m-d', strtotime("$fra +" . FORTRYD_DAGE . ' days')) : null; }
function pakke_kan_fortryde(array $b): bool {
    if (!empty($b['pakke_gave'])) return false; // en gave er ikke købt, så der er intet at fortryde
    $til = pakke_fortryd_til($b['pakke_fra'] ?? null);
    return pakke_af($b) !== 'gratis' && $til !== null && (new DateTimeImmutable('now', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d') <= $til;
}
function pakke_dato(string $iso): string { return date('j/n-Y', strtotime($iso)); }
// De åbne kommuner som slug => navn (kommune/aabne.json, som avis/kommuner.mjs skriver)
function pakker_kommuner(): array {
    return array_column(json_decode((string)@file_get_contents(__DIR__ . '/../kommune/aabne.json'), true) ?: [], 'navn', 'slug');
}

// Mails, når pakken skifter: redaktionen får besked, og læseren får en kvittering. $kort: betalt med MobilePay
// (api/_betaling.php) i stedet for faktura. Teksterne til læseren ved kort er udkast, som Asger skal godkende.
// $slut: opsagt efter fristen, og pakken gælder til og med den dag (api/pakke.php, pakke_slutdato i api/_betaling.php)
function pakke_mails(array $b, string $nu, string $ny, string $kommuner, string $fakturaTil, bool $fortrudt, bool $kort, ?string $slut = null): void {
    global $K;
    $P = PAKKER[$ny]; $F = PAKKER[$nu];
    // Ved et skift mellem Plus og Pro løber den første frist videre (pakke_er_skift)
    $skift = pakke_er_skift($nu, $ny) && !empty($b['pakke_fra']);
    $fristTil = pakke_fortryd_til($skift ? $b['pakke_fra'] : i_dag());
    $fristLoeber = i_dag() <= $fristTil;
    $foersteTraek = date('Y-m-d', strtotime("$fristTil +1 day"));
    $stop = $kort ? "Aftalen i MobilePay er stoppet, så der trækkes ikke mere." : '';
    $linjer = $fortrudt
        ? "{$b['email']} har fortrudt {$F['navn']} inden for de 14 dage og skal ikke betale noget. Følger nu {$kommuner} gratis.\n" . ($kort ? "$stop Der er ikke trukket noget.\n" : "Send ingen faktura, og kreditér den, hvis den allerede er sendt.\n")
        : ($ny === 'gratis' && $slut
        ? "{$b['email']} har opsagt {$F['navn']} ({$F['pris']} kr. pr. måned) og beholder den til og med " . pakke_dato($slut) . ", som er betalt. Derefter følger de {$kommuner} gratis.\n" . ($kort ? "$stop\n" : "Send ikke flere fakturaer efter perioden, der slutter " . pakke_dato($slut) . ".\n")
        : ($ny === 'gratis'
        ? "{$b['email']} har opsagt {$F['navn']} ({$F['pris']} kr. pr. måned) og følger nu {$kommuner} gratis.\n" . ($kort ? "$stop\n" : "Stop faktureringen fra næste måned.\n")
        : "{$b['email']} har bestilt {$P['navn']} til {$P['pris']} kr. pr. måned inkl. moms" . ($nu !== 'gratis' ? " (før {$F['navn']})" : '') . ".\n"
          . "Kommuner: {$kommuner}\n"
          . ($kort
            ? "Betaler med MobilePay. "
              . ($skift && !$fristLoeber ? "Skift fra {$F['navn']}: det betalte følger med, og den nye pris trækkes fra næste betalingsdag." : "Første træk " . pakke_dato($foersteTraek) . ", når fortrydelsesretten er udløbet, og derefter hver måned.")
              . " Der skal ikke sendes faktura.\n"
            : "Faktura til: " . ($fakturaTil !== '' ? $fakturaTil : (($b['faktura_til'] ?? '') ?: $b['email'])) . "\n"
              . ($skift
                ? "Skift fra {$F['navn']}: den nye pris gælder fra næste faktura, som stadig regnes fra " . pakke_dato($b['pakke_fra']) . ". " . ($fristLoeber ? "Fortrydelsesretten løber til og med " . pakke_dato($fristTil) . "." : '') . "\n"
                : "Fortrydelsesretten løber til og med " . pakke_dato($fristTil) . ". Send fakturaen, når den er udløbet; den regnes fra i dag. Admin-siden viser alle, der skal faktureres.\n"))));
    @send_mail(TILMELDINGER_TIL, ($fortrudt ? 'Fortrudt' : ($ny === 'gratis' ? 'Opsagt' : 'Ny bestilling')) . ': ' . ($ny === 'gratis' ? $F['navn'] : $P['navn']) . " til {$b['email']}",
        '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($linjer, ENT_QUOTES, 'UTF-8') . '</pre>', $linjer, $b['email']);
    $betaling = $kort
        ? "Du betaler {$P['pris']} kr. pr. måned inkl. moms med MobilePay. "
          . ($skift && !$fristLoeber ? "Det, du har betalt for {$F['navn']}, gælder resten af perioden, og {$P['pris']} kr. trækkes fra næste betalingsdag." : "Første gang trækkes beløbet " . pakke_dato($foersteTraek) . ", når fortrydelsesfristen er udløbet, og derefter hver måned.")
        : ($skift ? "Du får en faktura på {$P['pris']} kr. pr. måned inkl. moms på mail fra næste faktura." : "Du får en faktura på {$P['pris']} kr. pr. måned inkl. moms på mail.");
    // Fortrydelsesretten nævnes kun, mens den løber (ved et skift er det den fra den første bestilling)
    $fortryd = $fristLoeber ? "\n\nDu har 14 dages fortrydelsesret. Fortryder du senest " . pakke_dato($fristTil) . ", betaler du ingenting: tryk Opsig under Tilpas i Min avis, eller svar på denne mail." : '';
    [$html, $tekst] = $fortrudt
        ? mail_skabelon('Du har fortrudt ' . $F['navn'], "Du har fortrudt inden for de 14 dage, så du betaler ingenting. Du følger nu {$kommuner} gratis.\n\nVil du have flere kommuner igen, kan du bestille under Tilpas i Min avis.",
            'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du har fortrudt {$F['navn']} på Sagsvagt.")
        : ($ny === 'gratis' && $slut
        ? mail_skabelon('Du har opsagt ' . $F['navn'], "Du har {$F['navn']} til og med " . pakke_dato($slut) . ", fordi den periode er betalt. Derefter følger du {$kommuner} gratis. " . ($kort ? 'Vi har stoppet din betalingsaftale, så der trækkes ikke flere penge.' : 'Du får ikke flere fakturaer.') . "\n\nFortryder du opsigelsen, kan du fortsætte {$F['navn']} under Tilpas i Min avis.",
            'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du har opsagt {$F['navn']} på Sagsvagt.")
        : ($ny === 'gratis'
        ? mail_skabelon('Du har opsagt ' . $F['navn'], "Du følger nu {$kommuner} gratis. " . ($kort ? 'Vi har stoppet din betalingsaftale, så der trækkes ikke flere penge.' : 'Du betaler ikke mere fra næste måned.') . "\n\nVil du have flere kommuner igen, kan du bestille under Tilpas i Min avis.",
            'Gå til Min avis', $K['site_url'] . 'min/', "Du får denne mail, fordi du har opsagt {$F['navn']} på Sagsvagt.")
        : mail_skabelon('Tak for din bestilling', "Du har nu Sagsvagt {$P['navn']} med {$kommuner}. $betaling\n\nDu kan skifte kommuner og opsige når som helst under Tilpas i Min avis.$fortryd",
            'Vælg dine kommuner', $K['site_url'] . 'min/#kommuner', "Du får denne mail, fordi du har bestilt {$P['navn']} på Sagsvagt.")));
    @send_mail($b['email'], $fortrudt ? "Du har fortrudt Sagsvagt {$F['navn']}" : ($ny === 'gratis' ? "Du har opsagt Sagsvagt {$F['navn']}" : "Tak for din bestilling af Sagsvagt {$P['navn']}"), $html, $tekst);
}
