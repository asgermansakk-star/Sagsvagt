<?php
// Sagsvagt Erhverv på serveren: kunderne, deres private rapportlink, signalerne pr. kunde og den ugentlige erhvervsmail.
// Kunderne ligger kun i databasen (aldrig i repoet). Signalerne kommer fra api/_erhverv-signaler.json, som robotten bygger
// hver dag (node avis/signaler.mjs --indeks). Kundens egne søgeord findes i kommunernes sager.json, som avisen lægger på siden.
//
// Kundens link er erhverv/overblik.html#k=<id>-<version>-<signatur> (kortsiden; før 7/12-2026 rapport.html, som nu sender videre).
// Nøglen står efter #, så den aldrig sendes til serveren
// i adressen (og ikke havner i logfiler); siden sender den i et POST. "Nyt link" på admin-siden hæver versionen, så gamle
// links holder op med at virke. Mailen kan altid lave linket, fordi det er signeret og ikke gemt.
//
// Mailen følger mandagsmailens mønster (api/_mandagsmail.php): søndag fra kl. 18 lægges ugens mails i kø til mandag kl. 7,
// og redaktionen får en prøvemail med en stop-knap. Køen sendes ved besøg, fordi Simply spærrer for robotter.
declare(strict_types=1);
require_once __DIR__ . '/_mandagsmail.php';
require_once __DIR__ . '/_mandagsmail_lav.php';

const ER_PRODUKTER = ['signaler' => 'Tidlige signaler', 'energi' => 'Energiradar', 'begge' => 'Tidlige signaler og Energiradar'];
const ER_STATUS = ['venter' => 'Venter på bekræftelse', 'proeve' => 'Pilot', 'aktiv' => 'Aktiv', 'pause' => 'Pause', 'stoppet' => 'Stoppet'];
// Kundens pipeline: hvor langt de er med et signal eller et udbud
// Kundens brancher; samme liste som projektkortets "muligheder" (avis/erhverv-fakta.mjs), som Claude Haiku udfylder pr. signal
const ER_BRANCHER = ['entreprenør', 'håndværker', 'rådgiver', 'arkitekt', 'developer', 'investor', 'mægler', 'leverandør', 'energi', 'drift og service'];
const ER_PIPELINE = ['undersoeger' => 'Undersøger', 'kontakt' => 'I kontakt', 'byder' => 'Byder', 'vundet' => 'Vundet', 'tabt' => 'Tabt', 'droppet' => 'Droppet'];
// Kun piloter og aktive kunder kan åbne rapporten og få mail; en pilot kun til og med sin slutdato (admin kan forlænge den)
function er_kan(): string { $idag = (new DateTimeImmutable('now', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d'); return "(status = 'aktiv' OR (status = 'proeve' AND (proeve_slut IS NULL OR proeve_slut >= '$idag')))"; }
const ER_PROEVE_DAGE = 30;
// Er Erhverv åben for nye kunder (avis/erhverv-aaben.json, skrevet hertil af avis/erhverv-kontakt.mjs)? Mangler filen, er der lukket.
// Gælder kun nye prøver og bookinger. Kundernes login og rapport og Redaktionens Erhverv spørger ikke her.
const ER_LUKKET = 'Sagsvagt Erhverv er lukket for nu. Skriv til mansa@sagsvagt.dk.';
function er_tager_nye(): bool { $j = json_decode((string)@file_get_contents(__DIR__ . '/_erhverv-aaben.json'), true); return ($j['aaben'] ?? false) === true; }

function er_tabeller(PDO $db): void {
    $id = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $tekst = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    $db->exec("CREATE TABLE IF NOT EXISTS erhverv_kunder (
        id $id, firma VARCHAR(120) NOT NULL, kontakt VARCHAR(100) NOT NULL DEFAULT '', email VARCHAR(254) NOT NULL,
        modtagere VARCHAR(1000) NOT NULL DEFAULT '', produkt VARCHAR(20) NOT NULL DEFAULT 'signaler', kommuner VARCHAR(1500) NOT NULL DEFAULT '',
        ord VARCHAR(1000) NOT NULL DEFAULT '', status VARCHAR(12) NOT NULL DEFAULT 'proeve', proeve_slut VARCHAR(10) NULL, pris INT NULL,
        noter $tekst NULL, mail INT NOT NULL DEFAULT 1, version INT NOT NULL DEFAULT 1, oprettet VARCHAR(25) NOT NULL,
        sidst_set VARCHAR(25) NULL, forrige_set VARCHAR(25) NULL, besoeg INT NOT NULL DEFAULT 0)");
    // Kom til senere: CVR og hvornår kunden blev betalende (til fakturalisten)
    // varsel: 1 = mail, så snart der er nyt (efter hver robotkørsel), 0 = én samlet mail hver mandag
    // tlf: kunder, Asger har sendt linket til som sms fra salgssiden (min/saelg.html)
    foreach (['cvr' => 'VARCHAR(8) NULL', 'aktiv_fra' => 'VARCHAR(10) NULL', 'brancher' => 'VARCHAR(300) NULL', 'varsel' => 'INT NOT NULL DEFAULT 1', 'tlf' => "VARCHAR(20) NOT NULL DEFAULT ''"] as $kol => $type) {
        try { $db->query("SELECT $kol FROM erhverv_kunder LIMIT 1"); } catch (PDOException $e) { $db->exec("ALTER TABLE erhverv_kunder ADD COLUMN $kol $type"); }
    }
    // Kundens vurdering af hvert signal (relevant eller ej): det, piloten skal lære os
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_vurderinger (kunde_id INT NOT NULL, signal_id VARCHAR(160) NOT NULL, vurdering VARCHAR(4) NOT NULL,
        tid VARCHAR(25) NOT NULL, PRIMARY KEY (kunde_id, signal_id))');
    // Sager, kunden følger: nøglen er kommune|titel (som robottens n), dato er den behandling, kunden sidst så
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_foelger (kunde_id INT NOT NULL, noegle VARCHAR(200) NOT NULL, titel VARCHAR(300) NOT NULL,
        dato VARCHAR(10) NOT NULL, tid VARCHAR(25) NOT NULL, PRIMARY KEY (kunde_id, noegle))');
    // Pipelinen: ref er "s:<sagsnøgle>" for et signal eller "u:<TED-nummer>" for et udbud
    $db->exec("CREATE TABLE IF NOT EXISTS erhverv_pipeline (kunde_id INT NOT NULL, ref VARCHAR(220) NOT NULL, titel VARCHAR(300) NOT NULL,
        status VARCHAR(20) NOT NULL, note $tekst NULL, ansvarlig VARCHAR(80) NOT NULL DEFAULT '', opdateret VARCHAR(25) NOT NULL, PRIMARY KEY (kunde_id, ref))");
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_sendt (kunde_id INT NOT NULL, uge VARCHAR(10) NOT NULL, sendt VARCHAR(25) NOT NULL, antal INT NOT NULL DEFAULT 0,
        PRIMARY KEY (kunde_id, uge))');
    // Det, kunden har fået varsel om: "s:<signal>", "u:<udbud>" og "f:<sag>:<dato>" for sager, de følger
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_varslet (kunde_id INT NOT NULL, noegle VARCHAR(220) NOT NULL, tid VARCHAR(25) NOT NULL, PRIMARY KEY (kunde_id, noegle))');
    $db->exec("CREATE TABLE IF NOT EXISTS erhverv_koe (kunde_id INT NOT NULL, uge VARCHAR(10) NOT NULL, emne VARCHAR(255) NOT NULL, html $tekst NOT NULL,
        tekst $tekst NOT NULL, antal INT NOT NULL DEFAULT 0, send_efter VARCHAR(25) NOT NULL, forsoeg INT NOT NULL DEFAULT 0, PRIMARY KEY (kunde_id, uge))");
    // "Book en gennemgang" fra salgssiden (api/erhverv-book.php)
    $db->exec("CREATE TABLE IF NOT EXISTS erhverv_henvendelser (id $id, firma VARCHAR(120) NOT NULL, navn VARCHAR(100) NOT NULL DEFAULT '',
        email VARCHAR(254) NOT NULL, tlf VARCHAR(30) NOT NULL DEFAULT '', produkt VARCHAR(40) NOT NULL, besked $tekst NULL, oprettet VARCHAR(25) NOT NULL)");
    // "Vi vil gerne fortsætte" med faktureringsoplysninger (api/erhverv.php, handling fortsaet). Én række pr. kunde: et nyt tryk
    // erstatter den. Hjernen på Mac'en henter dem (api/admin/bestillinger.php) og laver salgskladderne med salg.py.
    $db->exec("CREATE TABLE IF NOT EXISTS erhverv_bestillinger (kunde_id INT NOT NULL PRIMARY KEY, firma VARCHAR(120) NOT NULL, cvr VARCHAR(8) NOT NULL,
        fakturamail VARCHAR(254) NOT NULL, ean VARCHAR(13) NOT NULL DEFAULT '', reference VARCHAR(60) NOT NULL DEFAULT '', kontakt VARCHAR(100) NOT NULL DEFAULT '',
        betaling VARCHAR(3) NOT NULL DEFAULT 'md', kommentar VARCHAR(1000) NOT NULL DEFAULT '', oprettet VARCHAR(25) NOT NULL)");
    // Kontakter på udbud, der har bedt om ikke at stå i rapporten (se er_uden_fjernede). Kun et aftryk af mailen eller nummeret gemmes
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_kontakt_fjernet (aftryk VARCHAR(64) NOT NULL PRIMARY KEY, tid VARCHAR(25) NOT NULL)');
    $db->exec('CREATE TABLE IF NOT EXISTS erhverv_uger (uge VARCHAR(10) NOT NULL PRIMARY KEY, planlagt VARCHAR(25) NOT NULL, antal INT NOT NULL DEFAULT 0, stoppet VARCHAR(25) NULL)');
}

// ---------- Link og adgang ----------
function er_noegle(array $kunde): string { $id = (int)$kunde['id']; $v = (int)$kunde['version']; return "$id-$v-" . signatur("erhverv:$id:$v"); }
function er_link(array $kunde): string { global $K; return $K['site_url'] . 'erhverv/overblik.html#k=' . er_noegle($kunde); }
// Flisenøglen til kortsidens natkort: kunden henter kortets fliser gennem api/flise.php (så OpenStreetMap ikke ser kunden).
// Den er kortlivet (12 timer) og står i flisernes adresse, så selve kundenøglen aldrig kommer i en adresse eller en log.
function er_flise_noegle(array $kunde): string { $id = (int)$kunde['id']; $udl = time() + 12 * 3600; return "$id.$udl." . signatur("erhverv-flise:$id:$udl"); }
function er_flise_kunde(string $t): ?int {
    if (!preg_match('/^(\d{1,9})\.(\d{10})\.([a-f0-9]{32})$/', $t, $m) || (int)$m[2] < time() || !signatur_ok("erhverv-flise:{$m[1]}:{$m[2]}", $m[3])) return null;
    return (int)$m[1];
}
// Kunden bag en nøgle, hvis nøglen er gyldig og ikke erstattet af et nyere link. Stoppede kunder og kunder på pause får null.
function er_kunde(PDO $db, string $noegle, bool $kunAktive = true): ?array {
    if (!preg_match('/^(\d{1,9})-(\d{1,6})-([a-f0-9]{32})$/', $noegle, $m) || !signatur_ok("erhverv:{$m[1]}:{$m[2]}", $m[3])) return null;
    $q = $db->prepare('SELECT * FROM erhverv_kunder WHERE id = ? AND version = ?' . ($kunAktive ? ' AND ' . er_kan() : '')); $q->execute([(int)$m[1], (int)$m[2]]);
    return $q->fetch() ?: null;
}
// Login (api/erhverv.php, handling login): en bekræftet konto, hvis e-mail er kundens eller en af modtagerne, åbner kundens side
// uden linket. Redaktionen (admins i _konfig.php) får første gang en intern kunde med alle åbne kommuner og begge produkter.
// Den får ingen mails (mail = 0) og kommer ikke på fakturaen (ingen pris). Sættes den på pause eller stoppes i admin, oprettes
// den ikke igen.
function er_kunde_for_konto(PDO $db, array $b): ?array {
    if (empty($b['bekraeftet'])) return null;
    $email = ren_email((string)$b['email']);
    if ($email === '') return null;
    foreach ($db->query('SELECT * FROM erhverv_kunder WHERE ' . er_kan() . " ORDER BY status = 'aktiv' DESC, id")->fetchAll() as $k)
        if (in_array($email, er_modtagere($k), true)) return $k;
    if (!er_admin($b)) return null;
    $q = $db->prepare('SELECT COUNT(*) FROM erhverv_kunder WHERE email = ?'); $q->execute([$email]);
    if ((int)$q->fetchColumn() > 0) return null;
    $kommuner = implode(',', array_map(fn($x) => (string)$x['slug'], er_indeks()['kommuner'] ?? []));
    $db->prepare('INSERT INTO erhverv_kunder (firma, kontakt, email, produkt, kommuner, ord, status, noter, mail, varsel, oprettet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)')
        ->execute(['Sagsvagt (redaktionen)', '', $email, 'begge', $kommuner, '', 'aktiv', 'Intern adgang for redaktionen, oprettet ved login på Erhverv. Ingen mails, ingen faktura.', nu()]);
    $q = $db->prepare('SELECT * FROM erhverv_kunder WHERE id = ?'); $q->execute([(int)$db->lastInsertId()]);
    return $q->fetch() ?: null;
}
function er_afmeld_link(int $id): string { global $K; return $K['site_url'] . "api/erhverv-afmeld.php?id=$id&t=" . signatur("erhverv-afmeld:$id"); }
function er_liste(string $s): array { return array_values(array_filter(array_map('trim', explode(',', $s)), fn($x) => $x !== '')); }

// ---------- Dækningen: kommuner, en region eller hele landet ----------
// kommuner i erhverv_kunder kan ud over kommunernes slugs have "region:<slug>" (alle regionens åbne kommuner) og "alle"
// (hele landet). De foldes ud til de åbne kommuner, hver gang de læses, så en kommune, robotten åbner, kommer med af sig
// selv (Asger 28/12-2026, loop #5). Regionerne og kommunernes region står i assets/niveauer.json, som Pro bruger.
const ER_ALLE = 'alle';
function er_regioner(): array {
    static $r = null;
    if ($r !== null) return $r;
    $n = json_decode((string)@file_get_contents(__DIR__ . '/../assets/niveauer.json'), true) ?: [];
    $r = [];
    foreach ($n['regioner'] ?? [] as $x) $r[(string)$x['slug']] = ['navn' => (string)$x['navn'], 'kommuner' => []];
    foreach (er_indeks()['kommuner'] ?? [] as $k) {
        $reg = $n['kommuner'][(string)$k['slug']] ?? null;
        if ($reg !== null && isset($r[$reg])) $r[$reg]['kommuner'][] = (string)$k['slug'];
    }
    return $r = array_filter($r, fn($x) => $x['kommuner']);
}
// Kundens kommuner som slugs, med regioner og hele landet foldet ud
function er_kunde_kommuner(array $kunde): array {
    $ud = [];
    foreach (er_liste((string)($kunde['kommuner'] ?? '')) as $x) {
        if ($x === ER_ALLE) foreach (er_indeks()['kommuner'] ?? [] as $k) $ud[] = (string)$k['slug'];
        elseif (str_starts_with($x, 'region:')) foreach (er_regioner()[substr($x, 7)]['kommuner'] ?? [] as $k) $ud[] = $k;
        else $ud[] = $x;
    }
    return array_values(array_unique($ud));
}
// Dækningen i ord til mails, admin og hjernen: ["Hele landet"], ["Region Midtjylland"] eller kommunernes navne
function er_daekning_navne(array $kunde): array {
    $navne = array_column(er_indeks()['kommuner'] ?? [], 'navn', 'slug');
    return array_map(fn($x) => $x === ER_ALLE ? 'Hele landet' : (str_starts_with($x, 'region:') ? (er_regioner()[substr($x, 7)]['navn'] ?? $x) : ($navne[$x] ?? $x)),
        er_liste((string)($kunde['kommuner'] ?? '')));
}
// Det, admin og prøven gemmer: "alle", én region eller åbne kommuner (højst $max). Tom liste = ugyldigt valg
function er_rens_daekning($v, int $max = 0): array {
    $v = array_values(array_unique(array_map('strval', (array)$v)));
    if (in_array(ER_ALLE, $v, true)) return [ER_ALLE];
    foreach ($v as $x) if (str_starts_with($x, 'region:') && isset(er_regioner()[substr($x, 7)])) return [$x];
    $k = array_values(array_intersect($v, array_column(er_indeks()['kommuner'] ?? [], 'slug')));
    return $max > 0 ? array_slice($k, 0, $max) : $k;
}
function er_brancher(array $kunde): array { return array_values(array_intersect(er_liste((string)($kunde['brancher'] ?? '')), ER_BRANCHER)); }
function er_rens_brancher($v): string { return implode(',', array_values(array_intersect(array_map('strval', is_array($v) ? $v : explode(',', (string)$v)), ER_BRANCHER))); }
// "Til jer": projektkortet siger, at kundens branche kan få forretning ud af signalet
function er_til_jer(array $kunde, array $s): bool { return (bool)array_intersect($s['f']['muligheder'] ?? [], er_brancher($kunde)); }
function er_modtagere(array $kunde): array { return array_values(array_unique(array_filter(array_map('ren_email', array_merge([$kunde['email']], er_liste((string)$kunde['modtagere'])))))); }

// ---------- Signalerne ----------
function er_indeks(): array {
    static $i = null;
    return $i ??= (json_decode((string)@file_get_contents(__DIR__ . '/_erhverv-signaler.json'), true) ?: ['signaler' => [], 'typer' => [], 'stadier' => [], 'kommuner' => [], 'raekke' => []]);
}
function er_segmenter(string $produkt): array { return $produkt === 'begge' ? ['signaler', 'energi'] : [$produkt === 'energi' ? 'energi' : 'signaler']; }
function er_idag(): string { return (new DateTimeImmutable('now', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d'); }

// Kundens signaler: indeksets signaler i kundens kommuner og segmenter, plus sager med kundens egne ord ("ord" i ty)
function er_signaler_til(array $kunde): array {
    $i = er_indeks();
    $kommuner = array_flip(er_kunde_kommuner($kunde));
    $seg = er_segmenter((string)$kunde['produkt']);
    $ud = [];
    foreach ($i['signaler'] as $s) {
        if (!isset($kommuner[$s['k']])) continue;
        $ty = array_intersect_key($s['ty'], array_flip($seg));
        if (!$ty) continue;
        $ud[$s['id']] = ['ty' => $ty] + $s;
    }
    $ord = er_liste(mb_strtolower((string)$kunde['ord']));
    // Samme sag behandles ofte i flere udvalg: én linje pr. sag (kommune + titel uden "Forslag til" o.l.), den nyeste behandling
    $noegle = fn(string $k, string $t) => $k . '|' . mb_substr(preg_replace('/^(forslag til|endelig vedtagelse af|vedtagelse af)\s+/u', '', preg_replace('/\s+/u', ' ', mb_strtolower($t))), 0, 90);
    $prSag = [];
    foreach ($ud as $id => $s) foreach (array_merge([$noegle($s['k'], $s['t'])], $s['gn'] ?? []) as $n) $prSag[$n] = $id;
    if ($ord) {
        $idag = er_idag();
        $navne = array_column($i['kommuner'], 'navn', 'slug');
        $graense = date('Y-m-d', strtotime($idag) - (($i['dage'] ?? 90) * 86400));
        foreach (array_keys($kommuner) as $slug) {
            foreach ((mm_hent_kommune((string)$slug)['sager'] ?? []) as $s) {
                $kommer = ($s['st'] ?? '') === 'kommer';
                if ($kommer ? $s['dato'] < $idag : $s['dato'] < $graense) continue;
                $tekst = mb_strtolower(($s['t'] ?? '') . ' ' . ($s['kt'] ?? '') . ' ' . ($s['d'] ?? ''));
                $fundet = null;
                foreach ($ord as $o) if (mb_strpos($tekst, $o) !== false) { $fundet = $o; break; }
                if ($fundet === null) continue;
                $id = $s['id'] ?? $s['url'];
                $n = $noegle((string)$slug, (string)($s['kt'] ?? $s['t']));
                if (isset($prSag[$n])) $id = $prSag[$n];
                if (isset($ud[$id])) {
                    $ud[$id]['ty']['ord'] = $fundet;
                    // Et rent søgeordsfund flyttes til den nyeste behandling; de andre står som sagens vej
                    if (count($ud[$id]['ty']) === 1 && $s['dato'] !== $ud[$id]['dato']) {
                        $vej = $ud[$id]['vej'] ?: [[$ud[$id]['u'], $ud[$id]['dato'], $ud[$id]['url']]];
                        $vej[] = [$s['u'] ?? '', $s['dato'], $s['url']];
                        usort($vej, fn($a, $b) => strcmp($a[1], $b[1]));
                        if ($s['dato'] > $ud[$id]['dato']) $ud[$id] = ['dato' => $s['dato'], 'u' => $s['u'] ?? '', 'url' => $s['url'], 'kom' => $kommer ? 1 : 0, 'kl' => $s['k'] ?? ''] + $ud[$id];
                        $ud[$id]['vej'] = $vej;
                    }
                    continue;
                }
                $prSag[$n] = $id;
                $d = (string)($s['d'] ?? '');
                // Dagsordener kommer typisk en uge før mødet; uden robottens "første gang set" bruges det som bud
                $set = $kommer ? min($idag, date('Y-m-d', strtotime($s['dato']) - 7 * 86400)) : $s['dato'];
                $ud[$id] = ['id' => $id, 'k' => $slug, 'kn' => $navne[$slug] ?? $slug, 't' => $s['kt'] ?? $s['t'], 'u' => $s['u'] ?? '', 'dato' => $s['dato'],
                    'kom' => $kommer ? 1 : 0, 'd' => mm_klip($d, 320), 'ud' => $kommer ? '' : mm_klip((string)($s['ud'] ?? ''), 140), 'url' => $s['url'],
                    'kl' => $s['k'] ?? '', 'b' => $s['b'] ?? 'assets/emner/generel.svg', 'sd' => '', 'ty' => ['ord' => $fundet], 'vej' => [], 'set' => $set];
            }
        }
    }
    $ud = array_values($ud);
    usort($ud, fn($a, $b) => strcmp($b['dato'], $a['dato']));
    return $ud;
}

// Kommunernes EU-udbud (TED) i kundens kommuner, nyeste først. "grupper" er de udbudsgrupper, der passer til produktet,
// så siden og mailen kan vise dem først (Tidlige signaler: bygge, rådgivning og ejendomme; Energiradar: energi).
function er_udbud_til(array $kunde): array {
    $kommuner = array_flip(er_kunde_kommuner($kunde));
    return er_uden_fjernede(array_values(array_filter(er_indeks()['udbud'] ?? [], fn($u) => (bool)array_intersect_key(array_flip($u['k']), $kommuner))));
}
// Kontakten på et udbud (ko: mail og tlf) kommer fra TED, og robotten henter den igen ved hver kørsel. Har en medarbejder bedt om ikke
// at stå der, fjernes hele kontakten her, når rapporten sendes, både på mailen og på nummeret. Lovet i privatliv.html ("Når du står som
// kontakt på et udbud"). Fjernes i Redaktionen (api/admin/erhverv.php, handling kontakt_fjern)
function er_kontakt_aftryk(string $s): ?string {
    // Samme krav til mailen som kontakt() i avis/udbud.mjs, så alt, der kan stå i rapporten, også kan fjernes
    if (str_contains($s, '@')) { $m = mb_strtolower(trim($s)); return preg_match('/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/u', $m) ? hash('sha256', $m) : null; }
    $n = preg_replace('/^(00)?45(?=\d{8}$)/', '', (string)preg_replace('/\D/', '', $s));
    return preg_match('/^\d{8}$/', $n) ? hash('sha256', $n) : null;
}
function er_kontakt_ramt(array $u, array $aftryk): bool {
    foreach ($u['ko'] ?? [] as $v) { $a = er_kontakt_aftryk((string)$v); if ($a !== null && isset($aftryk[$a])) return true; }
    return false;
}
function er_uden_fjernede(array $udbud): array {
    $v = array_flip(db()->query('SELECT aftryk FROM erhverv_kontakt_fjernet')->fetchAll(PDO::FETCH_COLUMN));
    if ($v) foreach ($udbud as $i => $u) if (er_kontakt_ramt($u, $v)) unset($udbud[$i]['ko']);
    return $udbud;
}
function er_udbud_grupper(string $produkt): array {
    return match ($produkt) { 'energi' => ['energi'], 'begge' => ['bygge', 'raadgivning', 'ejendom', 'energi'], default => ['bygge', 'raadgivning', 'ejendom'] };
}

// Flere sager om det samme projekt er samlet til ét signal (samlProjekter i avis/signaler.mjs). Fulgte kunden en af dem før, slås den
// gamle nøgle op her. Svarer nøgle => alle projektets nøgler, den nuværende først
function er_noegler(array $signaler): array {
    $ud = [];
    foreach ($signaler as $s) if (isset($s['n'])) { $l = array_values(array_unique(array_merge([$s['n']], $s['gn'] ?? []))); foreach ($l as $n) $ud[$n] ??= $l; }
    return $ud;
}
// Overskriften, en virksomhed kan forstå (projektkortet), ellers kommunens titel
function er_titel(array $s): string { return (string)($s['f']['overskrift'] ?? '') ?: (string)$s['t']; }

// De sager, kunden følger, med den nyeste behandling robotten kender. "ny" = behandlet eller på dagsordenen efter den
// behandling, kunden fulgte (eller sidst så).
function er_foelger(PDO $db, array $kunde, ?array $signaler = null): array {
    $q = $db->prepare('SELECT noegle, titel, dato, tid FROM erhverv_foelger WHERE kunde_id = ? ORDER BY tid DESC'); $q->execute([(int)$kunde['id']]);
    $nyeste = []; $signaler ??= er_signaler_til($kunde); $noegler = er_noegler($signaler);
    foreach ($signaler as $s) if (isset($s['n']) && (!isset($nyeste[$s['n']]) || $s['dato'] > $nyeste[$s['n']]['dato'])) $nyeste[$s['n']] = $s;
    $ud = [];
    foreach ($q->fetchAll() as $f) {
        $n = $noegler[$f['noegle']][0] ?? $f['noegle']; $s = $nyeste[$n] ?? null;
        $ud[$n] ??= ['noegle' => $n] + $f + ['id' => $s['id'] ?? null, 'seneste' => $s['dato'] ?? null, 'ny' => $s && $s['dato'] > $f['dato']];
    }
    return array_values($ud);
}

// Navnene på typer og stadier fra indekset (som robotten skrev dem), så siden og mailen bruger de samme ord
// Typerne har nøglen "segment:id" ("energi:plan" er energiplaner, "signaler:plan" lokalplaner)
function er_navne(): array {
    $i = er_indeks(); $typer = ['ord' => 'Dine søgeord'];
    foreach ($i['typer'] as $seg => $l) foreach ($l as $t) $typer["$seg:{$t['id']}"] = $t['navn'];
    return ['typer' => $typer, 'stadier' => array_column($i['stadier'], 'navn', 'id')];
}

// ---------- Overblikket (rapportens forside) ----------
// Reglerne fra skitserne (lav-data.mjs), her for én kundes egne kommuner, produkt og brancher. Alle fire tager kundens
// signaler fra er_signaler_til(), så kundens egne søgeord er med.
const ER_TIDLIG = ['ide', 'forslag', 'hoering', 'endelig'];
// Ord i titlen, der plejer at betyde byggeri eller anlæg (point og ordet, siden viser), og ord, der plejer at betyde drift
const ER_MAASKE_ORD = [
    ['/skema a\b/iu', 3, 'skema A'], ['/byggekredit/iu', 3, 'byggekredit'], ['/lokalplan[^,]*bolig|bolig[^,]*lokalplan/iu', 3, 'lokalplan for boliger'],
    ['/forslag til lokalplan|igangsætning af lokalplan/iu', 2, 'nyt lokalplanforslag'], ['/anlægsbevilling/iu', 2, 'anlægsbevilling'], ['/helhedsplan/iu', 2, 'helhedsplan'],
    ['/plejehjem|plejecent|ældrebolig|daginstitution|skole/iu', 1, 'institution'], ['/udvidelse|nybyggeri|ombygning|renovering/iu', 1, 'udvidelse eller ombygning'],
    ['/solcelleanlæg|vindmølle|fjernvarme/iu', 2, 'energianlæg'], ['/byggemodning|grundsalg|salg af grund/iu', 2, 'byggemodning eller grundsalg'],
];
const ER_MAASKE_MINUS = '/ophævelse|ejerstrategi|bidrag|kommunegaranti|principper|takst|budgetopfølgning|regnskab|status/iu';
function er_plus(string $dato, int $dage): string { return (new DateTimeImmutable($dato))->modify("$dage days")->format('Y-m-d'); }
function er_tidlig(array $s): bool { return in_array($s['sd'] ?? '', ER_TIDLIG, true); }
// Kommende: mødet er efter i dag (som skitserne; indeksets "kom" kan være en dag gammelt)
function er_kommer(array $s, string $idag): bool { return $s['dato'] > $idag; }

// "Til jer": højst tre sager. Både Haiku (rv) og projektkortet siger relevans 3, sagen passer til kundens brancher, og den er
// tidlig eller på et møde inden for 21 dage. Én pr. sag (kommune + titel uden "Forslag til" o.l.). Kommende møder først
// (nærmeste først), derefter det største beløb og de tidlige stadier. Svarer [{id, udsagn}].
function er_til_jer_liste(array $kunde, array $signaler): array {
    $idag = er_idag(); $til21 = er_plus($idag, 21);
    $kand = array_values(array_filter($signaler, fn($s) => (int)($s['rv'] ?? 0) === 3 && (string)($s['f']['relevans'] ?? '') === '3'
        && er_til_jer($kunde, $s) && (er_tidlig($s) || (er_kommer($s, $idag) && $s['dato'] <= $til21))));
    // Skitsernes vægt: dage til mødet for kommende, ellers 1e6; minus beløb i mia. og en halv for tidligt stadie. Lavest først.
    $vaegt = fn($s) => (er_kommer($s, $idag) ? (new DateTimeImmutable($idag))->diff(new DateTimeImmutable($s['dato']))->days : 1e6)
        - (float)($s['f']['beloeb_kr'] ?? 0) / 1e9 - (er_tidlig($s) ? 0.5 : 0);
    usort($kand, fn($a, $b) => $vaegt($a) <=> $vaegt($b));
    $set = []; $ud = [];
    foreach ($kand as $s) {
        $n = $s['k'] . '|' . preg_replace('/^(forslag til|endelig vedtagelse af|vedtagelse af)\s+/u', '', mb_strtolower(trim($s['t'])));
        if (isset($set[$n])) continue;
        $set[$n] = true;
        $udsagn = preg_match('/udbud|licitation|kontrakt|entreprise/iu', (string)($s['f']['naeste'] ?? '')) ? 'Se efter udbuddet' : (er_kommer($s, $idag) ? 'Læs før mødet' : 'Følg sagen');
        $ud[] = ['id' => $s['id'], 'udsagn' => $udsagn];
        if (count($ud) === 3) break;
    }
    return $ud;
}

// "Måske til jer": kommende sager de næste 14 dage uden projektkort (robotten har kun titlen). Titlen vægtes med ordene
// ovenfor, minus 4 for driftsord og plus 1 for tidligt stadie, og skal give mindst 3 point. Helst én pr. kommune, så kunden
// ser bredden, derefter de næstbedste; højst tre. $tilJer er listen fra er_til_jer_liste (de står ikke to gange).
function er_maaske(array $kunde, array $signaler, array $tilJer): array {
    $idag = er_idag(); $til14 = er_plus($idag, 14);
    $ude = array_flip(array_map(fn($x) => is_array($x) ? $x['id'] : $x, $tilJer));
    $l = [];
    foreach ($signaler as $s) {
        if (!er_kommer($s, $idag) || $s['dato'] > $til14 || !empty($s['f']['hvad']) || isset($ude[$s['id']])) continue;
        $hit = array_values(array_filter(ER_MAASKE_ORD, fn($o) => preg_match($o[0], $s['t'])));
        $p = array_sum(array_column($hit, 1)) - (preg_match(ER_MAASKE_MINUS, $s['t']) ? 4 : 0) + (er_tidlig($s) ? 1 : 0);
        if ($p >= 3) $l[] = ['s' => $s, 'p' => $p, 'grund' => implode(' og ', array_slice(array_column($hit, 2), 0, 2))];
    }
    usort($l, fn($a, $b) => ($b['p'] <=> $a['p']) ?: strcmp($a['s']['dato'], $b['s']['dato']));
    $foerst = []; $siden = []; $kom = [];
    foreach ($l as $x) { if (isset($kom[$x['s']['k']])) $siden[] = $x; else { $kom[$x['s']['k']] = true; $foerst[] = $x; } }
    return array_map(fn($x) => ['id' => $x['s']['id'], 'grund' => 'Titlen nævner ' . $x['grund']], array_slice(array_merge($foerst, $siden), 0, 3));
}

// "Åbent for jer": tidlige sager i kundens brancher med beløb fra projektkortet. Beløb fundet med tekstsøgning (kilde regex)
// og byggeregnskaber (skema C) tæller ikke. tidlige = alle kundens sager på et tidligt stadie.
function er_aaben(array $kunde, array $signaler): array {
    $aabne = array_values(array_filter($signaler, fn($s) => er_tidlig($s) && er_til_jer($kunde, $s) && !empty($s['f']['beloeb_kr'])
        && ($s['f']['kilde'] ?? '') !== 'regex' && !preg_match('/skema c/iu', $s['t'])));
    return ['antal' => count($aabne), 'kr' => array_sum(array_map(fn($s) => (float)$s['f']['beloeb_kr'], $aabne)),
        'ids' => array_column($aabne, 'id'), 'tidlige' => count(array_filter($signaler, 'er_tidlig'))];
}

// Dækningen: én række pr. kommune i kundens liste. "laest" er, hvornår robotten sidst lagde kommunens sager op:
// data/<kommune>.json (med "opdateret") kommer ikke på serveren, så det er sager.json's tid (samme fil som mm_hent_kommune).
// En kommune, robotten ikke læser (ikke i indeksets kommuneliste), får laest null. Næste møde er det første kommende møde;
// råd uden for byrådet (ældreråd, handicapråd o.l.) springes over.
function er_kommune_fil(string $slug): string {
    $rod = dirname(__DIR__);
    return $slug === 'koebenhavn' ? "$rod/assets/sager.json" : "$rod/kommune/" . preg_replace('/[^a-z0-9-]/', '', $slug) . '/sager.json';
}
function er_daekning(array $kunde, array $signaler): array {
    $idag = er_idag();
    $navne = array_column(er_indeks()['kommuner'] ?? [], 'navn', 'slug');
    $ud = [];
    foreach (er_kunde_kommuner($kunde) as $slug) {
        $laest = null; $naeste = null;
        if (isset($navne[$slug])) {
            $m = mm_hent_kommune($slug);
            $tid = isset($m['opdateret']) ? strtotime((string)$m['opdateret']) : @filemtime(er_kommune_fil($slug));
            if ($tid) $laest = (new DateTimeImmutable("@$tid"))->setTimezone(new DateTimeZone('Europe/Copenhagen'))->format('Y-m-d');
            $moeder = array_values(array_filter($m['moeder'] ?? [], fn($x) => ($x['dato'] ?? '') > $idag
                && (!preg_match('/r[åa]d(et)?$/iu', (string)($x['u'] ?? '')) || preg_match('/byr[åa]d/iu', (string)($x['u'] ?? '')))));
            usort($moeder, fn($a, $b) => strcmp($a['dato'], $b['dato']));
            if ($moeder) $naeste = ['dato' => $moeder[0]['dato'], 'udvalg' => (string)($moeder[0]['u'] ?? '')];
        }
        $mine = array_values(array_filter($signaler, fn($s) => $s['k'] === $slug));
        $ud[] = ['slug' => $slug, 'navn' => $navne[$slug] ?? $slug, 'laest' => $laest, 'naesteMoede' => $naeste,
            'antal' => count($mine), 'tidlige' => count(array_filter($mine, 'er_tidlig')),
            'besluttet' => count(array_filter($mine, fn($s) => in_array($s['sd'] ?? '', ['vedtaget', 'igang'], true))),
            'behandlet' => count(array_filter($mine, fn($s) => ($s['sd'] ?? '') === 'behandlet')),
            'kommer' => count(array_filter($mine, fn($s) => er_kommer($s, $idag))),
            'tilJer' => count(array_filter($mine, fn($s) => er_til_jer($kunde, $s)))];
    }
    return $ud;
}

// ---------- Mailen ----------
function er_kr(float $kr): string {
    if ($kr >= 1e9) return str_replace('.', ',', (string)round($kr / 1e9, 1)) . ' mia. kr.';
    if ($kr >= 1e6) return str_replace('.', ',', (string)round($kr / 1e6, 1)) . ' mio. kr.';
    return number_format($kr, 0, ',', '.') . ' kr.';
}
// De vigtigste tal fra projektkortet som korte mærker: beløb, boliger, areal og frist
function er_fakta_chips(array $f): array {
    return [
        !empty($f['beloeb_kr']) ? er_kr((float)$f['beloeb_kr']) : '',
        !empty($f['boliger']) ? (int)$f['boliger'] . ' boliger' : '',
        !empty($f['areal_m2']) ? number_format((float)$f['areal_m2'], 0, ',', '.') . ' m²' : (!empty($f['areal_ha']) ? str_replace('.', ',', (string)$f['areal_ha']) . ' ha' : ''),
        !empty($f['frist']) ? 'frist ' . mm_dato($f['frist']) : '',
    ];
}
// Ugens mail til en kunde: nye signaler i ugen op til mandag $uge (efter stadie, tidligste først) og kommende møder de næste
// 14 dage. Svarer null, hvis der intet er at sende.
// $varsel: mailen, der går ud, så snart der er nyt (er_maaske_varsl): kun de signaler, udbud og fulgte sager, hvis nøgler står
// i $varsel['noegler'], og $uge er dagens dato.
function er_mail_til(array $kunde, string $uge, ?array $varsel = null): ?array {
    global $K;
    $site = $K['site_url'];
    $alle = er_signaler_til($kunde);
    $fra = date('Y-m-d', strtotime($uge) - 7 * 86400);
    $til14 = date('Y-m-d', strtotime($uge) + 14 * 86400);
    $raekke = array_flip(er_indeks()['raekke'] ?: []);
    // Relevansen (rv, 1–3) er Claude Haiku 5.5's bedømmelse. Mailen tager kun 2–3 med; signaler, der ikke er bedømt endnu,
    // og kundens egne søgeord kommer altid med.
    $relevant = fn($s) => isset($s['ty']['ord']) || !isset($s['rv']) || $s['rv'] >= 2;
    $tilJer = fn($s) => er_til_jer($kunde, $s);
    $med = $varsel ? array_flip($varsel['noegler']) : null;
    $nye = array_values(array_filter($alle, fn($s) => ($med ? isset($med["s:{$s['id']}"]) : $s['set'] >= $fra && $s['set'] < $uge) && !$s['kom'] && $relevant($s)));
    // De største projekter først (projektkortets relevans), derefter de tidligste stadier
    usort($nye, fn($a, $b) => ($tilJer($b) <=> $tilJer($a)) ?: (($b['rv'] ?? 2) <=> ($a['rv'] ?? 2)) ?: (($raekke[$a['sd']] ?? 9) <=> ($raekke[$b['sd']] ?? 9)) ?: strcmp($b['dato'], $a['dato']));
    $kommer = array_values(array_filter($alle, fn($s) => $s['kom'] && ($med ? isset($med["s:{$s['id']}"]) && $s['dato'] >= $uge : $s['dato'] >= $uge && $s['dato'] < $til14) && $relevant($s)));
    usort($kommer, fn($a, $b) => strcmp($a['dato'], $b['dato']) ?: (($b['rv'] ?? 2) <=> ($a['rv'] ?? 2)));
    // Sager, kunden følger, der er kommet på en dagsorden eller er behandlet igen siden sidste mandag
    $foelgerNye = array_values(array_filter(er_foelger(db(), $kunde, $alle), fn($f) => $f['ny'] && ($med ? isset($med["f:{$f['id']}:{$f['seneste']}"]) : $f['seneste'] >= $fra)));
    $fulgte = array_column($foelgerNye, 'id');
    $foelger = array_values(array_filter($alle, fn($s) => in_array($s['id'], $fulgte, true)));
    // Nye udbud i ugen fra kundens kommuner, de udbudsgrupper, der passer til produktet
    $grupper = er_udbud_grupper((string)$kunde['produkt']);
    $udbud = array_values(array_filter(er_udbud_til($kunde), fn($u) => ($med ? isset($med["u:{$u['id']}"]) : $u['dato'] >= $fra && $u['dato'] < $uge) && array_intersect($u['g'], $grupper)));
    if (!$nye && !$kommer && !$foelger && !$udbud) return null;
    // Ugens tre vigtigste: relevans 3 med projektkort, kundens brancher først, derefter det største beløb og de kommende møder.
    // De står øverst og tages ud af listerne nedenfor, så intet står to gange.
    $vigtige = array_values(array_filter(array_merge($nye, $kommer), fn($s) => ($s['rv'] ?? 0) === 3 && !empty($s['f']['hvad'])));
    usort($vigtige, fn($a, $b) => ($tilJer($b) <=> $tilJer($a)) ?: ((float)($b['f']['beloeb_kr'] ?? 0) <=> (float)($a['f']['beloeb_kr'] ?? 0)) ?: ($b['kom'] <=> $a['kom']));
    $vigtige = array_slice($vigtige, 0, 3);
    $vigtigeId = array_column($vigtige, 'id');
    $udenVigtige = fn(array $l) => array_values(array_filter($l, fn($s) => !in_array($s['id'], $vigtigeId, true)));

    $n = er_navne(); $C = MM_C; $F = MM_SANS; $e = 'mm_esc';
    $kommuner = array_values(array_unique(array_map(fn($s) => $s['kn'], $varsel ? array_merge($nye, $kommer, $foelger) : $alle)));
    $hvor = count($kommuner) > 3 ? count($kommuner) . ' kommuner' : preg_replace('/, ([^,]*)$/u', ' og $1', implode(', ', $kommuner));
    $ugenr = mm_ugenr($uge);
    $antalNyt = count($nye) + count($kommer) + count($foelger) + count($udbud);
    $sag1 = fn(array $l) => isset($l[0]) ? er_titel($l[0]) : null;
    $eneste = $antalNyt === 1 ? ($sag1($nye) ?? $sag1($kommer) ?? $sag1($foelger) ?? $udbud[0]['titel']) : null;
    $emne = $varsel ? ($eneste !== null ? 'Nyt' . ($hvor ? " fra $hvor" : '') . ': ' . $eneste
            : "$antalNyt nye sager" . ($hvor ? " fra $hvor" : ''))
        : 'Sagsvagt Erhverv uge ' . $ugenr . ': ' . (count($nye) ? count($nye) . (count($nye) === 1 ? ' nyt signal' : ' nye signaler') : (count($udbud) ? count($udbud) . (count($udbud) === 1 ? ' nyt udbud' : ' nye udbud') : 'kommende møder')) . ($hvor ? " i $hvor" : '');
    $rapport = er_link($kunde);

    // Samme form som mandagsmailen (api/_mandagsmail_lav.php): logo og uge øverst, lyngbølgen, de vigtigste som store kort
    // med emnetegningen, resten centreret med en blød streg imellem og rosenbølgen i bunden
    $kicker = function (array $s) use ($n): string {
        $ty = array_map(fn($seg, $t) => $seg === 'ord' ? 'Dine søgeord' : ($n['typer']["$seg:$t"] ?? $t), array_keys($s['ty']), $s['ty']);
        $dele = [$s['kn'], implode(' / ', array_unique($ty))];
        if ($s['sd'] !== '') $dele[] = $n['stadier'][$s['sd']] ?? $s['sd'];
        return implode(' · ', $dele);
    };
    $mere = fn(string $href, string $t) => '<p style="margin:12px 0 0;"><a href="' . $e($href) . '" style="font:700 14px/1.4 ' . $F . ';color:' . $C['indigo'] . ';text-decoration:none;">' . $t . ' ›</a></p>';
    $skille = '<tr><td style="padding:0 70px;font-size:0;line-height:0;"><img src="' . MM_MAIL . 'skille.png" width="460" height="12" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>';
    // Linjen over overskriften: "Til jer" i vin, derefter kommune, type, stadie og hvornår
    $over = function (array $s) use ($C, $e, $kicker, $kunde): string {
        $k = $kicker($s);
        // Stadiet "Behandlet" står allerede i linjen, så kun datoen
        $naar = $s['kom'] ? 'møde ' . mm_dato($s['dato'], true) : (str_ends_with($k, 'Behandlet') ? '' : 'behandlet ') . mm_dato($s['dato']);
        return (er_til_jer($kunde, $s) ? '<b style="color:' . $C['vin'] . ';">Til jer</b> · ' : '') . $e($k . ' · ' . $naar);
    };
    $stor = function (array $s) use ($site, $C, $F, $e, $over, $mere): string {
        $f = $s['f'] ?? [];
        $chips = implode(' · ', array_filter(er_fakta_chips($f)));
        $hvad = ($f['hvad'] ?? '') !== '' ? $f['hvad'] : $s['d'];
        // Emnetegningen fra sagssiden (assets/emner/<emne>.svg) i mailens jpg-udgave
        $billede = mm_billede(['id' => $s['id'], 'e' => [pathinfo((string)($s['b'] ?? ''), PATHINFO_FILENAME)]]);
        return '<tr><td style="padding:14px 22px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' . $C['kalkLys'] . ';border-radius:16px;"><tr><td align="center" style="padding:22px 22px 26px;">'
            . '<a href="' . $e($site . $s['url']) . '" style="text-decoration:none;"><img src="' . $billede . '" width="512" height="288" alt="" style="display:block;width:100%;max-width:512px;height:auto;margin:0 auto;border:0;border-radius:14px;"></a>'
            . '<p style="margin:18px 0 6px;font:600 12px/1.45 ' . $F . ';color:' . $C['muted'] . ';">' . $over($s) . '</p>'
            . '<a href="' . $e($site . $s['url']) . '" style="font:800 22px/1.25 ' . $F . ';color:' . $C['nat'] . ';text-decoration:none;">' . $e(er_titel($s)) . '</a>'
            . ($chips !== '' ? '<p style="margin:10px 0 0;font:700 14px/1.5 ' . $F . ';color:' . $C['vin'] . ';">' . $e($chips) . '</p>' : '')
            . ($hvad !== '' ? '<p style="margin:10px 0 0;font:15px/1.55 ' . $F . ';color:' . $C['brod'] . ';">' . $e(mm_klip($hvad, 220)) . '</p>' : '')
            . (($f['naeste'] ?? '') !== '' ? '<p style="margin:10px 0 0;font:14px/1.5 ' . $F . ';color:' . $C['nat'] . ';"><b style="color:' . $C['indigo'] . ';">Næste skridt:</b> ' . $e($f['naeste']) . '</p>' : '')
            . $mere($site . $s['url'], 'Læs hele sagen')
            . '</td></tr></table></td></tr>';
    };
    $kort = function (array $s) use ($site, $C, $F, $e, $over, $mere): string {
        $f = $s['f'] ?? [];
        $chips = implode(' · ', array_filter(er_fakta_chips($f)));
        $hvad = ($f['hvad'] ?? '') !== '' ? $f['hvad'] : $s['d'];
        return '<tr><td align="center" style="padding:18px 36px;">'
            . '<p style="margin:0 0 6px;font:600 12px/1.45 ' . $F . ';color:' . $C['muted'] . ';">' . $over($s) . '</p>'
            . '<a href="' . $e($site . $s['url']) . '" style="font:700 17px/1.35 ' . $F . ';color:' . $C['nat'] . ';text-decoration:none;">' . $e(er_titel($s)) . '</a>'
            . ($chips !== '' ? '<p style="margin:6px 0 0;font:700 13px/1.5 ' . $F . ';color:' . $C['vin'] . ';">' . $e($chips) . '</p>' : '')
            . ($hvad !== '' ? '<p style="margin:6px 0 0;font:14px/1.5 ' . $F . ';color:' . $C['brod'] . ';">' . $e(mm_klip($hvad, 160)) . '</p>' : '')
            . $mere($site . $s['url'], 'Læs mere')
            . '</td></tr>';
    };
    $mereIRapporten = fn(int $n) => $n > 0 ? '<tr><td align="center" style="padding:6px 28px;font:13px/1.5 ' . $F . ';color:' . $C['muted'] . ';">Og ' . $n . ' mere. <a href="' . $e($rapport) . '" style="color:' . $C['indigo'] . ';font-weight:600;">Se dem i rapporten</a></td></tr>' : '';
    $afsnit = function (string $titel, array $liste, int $max, bool $store = false) use ($C, $F, $e, $stor, $kort, $skille, $mereIRapporten): string {
        if (!$liste) return '';
        $h = '<tr><td align="center" style="padding:34px 28px 8px;"><h2 style="margin:0;font:800 22px/1.25 ' . $F . ';color:' . $C['nat'] . ';">' . $e($titel) . '</h2></td></tr>';
        foreach (array_slice($liste, 0, $max) as $i => $s) $h .= $store ? $stor($s) : (($i ? $skille : '') . $kort($s));
        return $h . $mereIRapporten(count($liste) - $max);
    };
    $dele = array_filter([count($nye) ? count($nye) . (count($nye) === 1 ? ' nyt signal' : ' nye signaler') : '',
        count($kommer) ? count($kommer) . (count($kommer) === 1 ? ' sag' : ' sager') . ($varsel ? ' på en ny dagsorden' : ' på møder de næste 14 dage') : '',
        count($udbud) ? count($udbud) . (count($udbud) === 1 ? ' nyt udbud' : ' nye udbud') : '',
        count($foelger) ? count($foelger) . (count($foelger) === 1 ? ' sag, I følger, er' : ' sager, I følger, er') . ' rykket' : '']);
    $intro = $dele ? mm_stor(preg_replace('/, ([^,]*)$/u', ' og $1', implode(', ', $dele))) . '.' : '';
    $udbudRk = '';
    foreach (array_slice($udbud, 0, 8) as $i => $u) {
        $art = !empty($u['uv']) ? 'Sluttede uden vinder' : ['kommer' => 'Udbud på vej', 'aaben' => 'Åbent udbud', 'vundet' => 'Tildelt'][$u['art']];
        $info = array_filter([$u['vaerdi'] ? er_kr((float)$u['vaerdi']) : '', $u['frist'] ? (!empty($u['soeg']) ? 'søg om at byde senest ' : 'frist ') . mm_dato($u['frist']) : '', $u['vinder'] ? 'vundet af ' . implode(', ', $u['vinder']) : '']);
        $udbudRk .= ($i ? $skille : '') . '<tr><td align="center" style="padding:18px 36px;">'
            . '<p style="margin:0 0 6px;font:600 12px/1.45 ' . $F . ';color:' . $C['muted'] . ';"><b style="color:' . $C['indigo'] . ';">' . $art . '</b> · ' . $e(implode(', ', array_slice($u['ordregivere'], 0, 2))) . ' · ' . mm_dato($u['dato']) . '</p>'
            . '<a href="' . $e($u['url']) . '" style="font:700 17px/1.35 ' . $F . ';color:' . $C['nat'] . ';text-decoration:none;">' . $e($u['titel']) . '</a>'
            . ($info ? '<p style="margin:6px 0 0;font:700 13px/1.5 ' . $F . ';color:' . $C['vin'] . ';">' . $e(implode(' · ', $info)) . '</p>' : '')
            . '<p style="margin:6px 0 0;font:14px/1.5 ' . $F . ';color:' . $C['brod'] . ';">' . $e($u['kategori']) . '</p>'
            . $mere($u['url'], 'Se udbuddet')
            . '</td></tr>';
    }
    $afmeld = er_afmeld_link((int)$kunde['id']);
    $link = fn($href, $tekst) => '<a href="' . $e($href) . '" style="display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:' . $C['indigo'] . ';">' . $tekst . '</a>';
    // Varslets overskrift er kort: "Ny sag fra Aarhus." eller "3 nye sager fra Aarhus og Odense."
    $foerste = $varsel ? ($antalNyt === 1 ? 'Ny sag' : "$antalNyt nye sager") : ($dele ? mm_stor(array_values($dele)[0]) : 'Ugens sager');
    $preheader = ($sag1($vigtige) ?? $sag1($nye) ?? $sag1($kommer) ?? $udbud[0]['titel'] ?? $intro);
    $html = mm_mail_top($emne, $preheader, $ugenr, $uge, MM_MAIL . 'logo.png')
        . '<tr><td align="center" style="padding:12px 28px 0;">'
        . '<h1 style="margin:0;font:800 34px/1.12 ' . $F . ';color:' . $C['nat'] . ';">' . ($varsel ? $e($foerste) . ($hvor ? '<br>fra ' . $e($hvor) : '') : 'God morgen.<br>' . $e($foerste)) . '.</h1>'
        . '<p style="margin:14px 0 0;font:600 13px/1.5 ' . $F . ';color:' . $C['muted'] . ';">' . $e(implode(' · ', array_filter([ER_PRODUKTER[$kunde['produkt']] ?? 'Tidlige signaler', $varsel ? '' : $hvor, $kunde['firma']]))) . '</p>'
        . '</td></tr>'
        . '<tr><td style="padding:22px 0 0;font-size:0;line-height:0;"><img src="' . MM_MAIL . 'boelge-lyng.png" width="600" height="70" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>'
        . $afsnit($varsel ? (er_brancher($kunde) ? 'Det vigtigste for jer' : 'Det vigtigste') : (er_brancher($kunde) ? 'Ugens vigtigste for jer' : 'Ugens vigtigste'), $vigtige, 3, true)
        . $afsnit('Sager, I følger', $foelger, 10)
        . $afsnit($varsel ? 'Nye signaler' : 'Nyt i ugen', $udenVigtige($nye), 12)
        . $afsnit($varsel ? 'Nyt på dagsordenen' : 'På kommende møder', $udenVigtige($kommer), 10)
        . ($udbud ? '<tr><td align="center" style="padding:34px 28px 8px;"><h2 style="margin:0;font:800 22px/1.25 ' . $F . ';color:' . $C['nat'] . ';">Nye udbud fra kommunerne</h2></td></tr>' . $udbudRk . $mereIRapporten(count($udbud) - 8) : '')
        . '<tr><td align="center" style="padding:34px 28px 0;"><a href="' . $e($rapport) . '" style="display:inline-block;background:' . $C['nat'] . ';color:' . $C['kalk'] . ';font:700 15px ' . $F . ';text-decoration:none;padding:14px 28px;border-radius:99px;">Åbn hele rapporten</a>'
        . '<p style="margin:14px 0 0;font:14px/1.55 ' . $F . ';color:' . $C['brod'] . ';">Filtrér, eksportér til regneark og markér, hvad der er relevant for jer.</p></td></tr>'
        . '<tr><td style="padding:34px 0 0;font-size:0;line-height:0;"><img src="' . MM_MAIL . 'boelge-rosen.png" width="600" height="70" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>'
        . '<tr><td align="center" style="padding:18px 32px 30px;font:12px/1.6 ' . $F . ';color:' . $C['muted'] . ';">'
        . '<img src="' . MM_MAIL . 'symbol.png" width="23" height="28" alt="" style="display:block;border:0;margin:0 auto 14px;">'
        . 'Til ' . $e($kunde['firma']) . '. Sagerne er fra kommunernes egne dagsordener og referater; Sagsvagt refererer kort og linker til kilden. Svar på mailen, hvis noget mangler.<br>'
        . $link('mailto:' . MM_REDAKTION . '?subject=' . rawurlencode('Sagsvagt Erhverv'), 'Skriv til os') . $link($afmeld, 'Stop mailene') . $link($site . 'privatliv.html', 'Privatliv')
        . '<br>Sagsvagt · CVR 46841514 · Ørestads Boulevard 59C, 2. 226, 2300 København S</td></tr>'
        . "</table>\n</td></tr></table>\n</body></html>";

    $linje = fn(array $s) => '• ' . er_titel($s) . "\n  " . $kicker($s) . ' · ' . ($s['kom'] ? 'møde ' : '') . mm_dato($s['dato']) . "\n  " . $site . $s['url'];
    $tekst = ($varsel ? 'Sagsvagt Erhverv · ' . mm_dato($uge, true) : "Sagsvagt Erhverv uge $ugenr") . "\n$intro\n\n"
        . ($vigtige ? ($varsel ? "DET VIGTIGSTE\n" : "UGENS VIGTIGSTE\n") . implode("\n", array_map(fn($s) => $linje($s) . "\n  " . $s['f']['hvad'], $vigtige)) . "\n\n" : '')
        . ($foelger ? "SAGER, I FØLGER\n" . implode("\n", array_map($linje, array_slice($foelger, 0, 10))) . "\n\n" : '')
        . ($udenVigtige($nye) ? ($varsel ? "NYE SIGNALER\n" : "NYT I UGEN\n") . implode("\n", array_map($linje, array_slice($udenVigtige($nye), 0, 12))) . "\n\n" : '')
        . ($udenVigtige($kommer) ? ($varsel ? "NYT PÅ DAGSORDENEN\n" : "PÅ KOMMENDE MØDER\n") . implode("\n", array_map($linje, array_slice($udenVigtige($kommer), 0, 10))) . "\n\n" : '')
        . ($udbud ? "NYE UDBUD\n" . implode("\n", array_map(fn($u) => '• ' . $u['titel'] . ($u['frist'] ? (!empty($u['soeg']) ? ' (søg om at byde senest ' : ' (frist ') . mm_dato($u['frist']) . ')' : '') . "\n  " . $u['url'], array_slice($udbud, 0, 8))) . "\n\n" : '')
        . "Hele rapporten: $rapport\n\n--\nTil {$kunde['firma']}. Stop mailene: $afmeld\nSagsvagt · CVR 46841514";
    return ['emne' => $emne, 'html' => mm_moerk($html), 'tekst' => $tekst, 'antal' => count($nye) + count($kommer) + count($udbud) + count($foelger)];
}

// Sender én kundes mail til alle modtagere og husker det. Svarer 'sendt', 'allerede' eller 'fejl'.
function er_send_en(PDO $db, array $kunde, string $uge, array $mail): string {
    try { $db->prepare('INSERT INTO erhverv_sendt (kunde_id, uge, sendt, antal) VALUES (?, ?, ?, ?)')->execute([(int)$kunde['id'], $uge, nu(), (int)$mail['antal']]); }
    catch (PDOException $e) { return 'allerede'; }
    $hoveder = ['List-Unsubscribe' => '<' . er_afmeld_link((int)$kunde['id']) . '>', 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click'];
    $ok = 0;
    foreach (er_modtagere($kunde) as $til) if (send_mail($til, $mail['emne'], $mail['html'], $mail['tekst'], MM_REDAKTION, $hoveder)) $ok++;
    if ($ok) return 'sendt';
    $db->prepare('DELETE FROM erhverv_sendt WHERE kunde_id = ? AND uge = ?')->execute([(int)$kunde['id'], $uge]);
    return 'fejl';
}

// Kaldes ved besøg (api/besoeg.php): søndag fra kl. 18 lægges ugens erhvervsmails i kø én gang, og redaktionen får en prøvemail
function er_maaske_planlaeg(?DateTimeImmutable $nu = null): void {
    global $K;
    $uge = mm_planlaeg_uge($nu);
    if ($uge === null) return;
    $db = db(); er_tabeller($db);
    try { $db->prepare('INSERT INTO erhverv_uger (uge, planlagt) VALUES (?, ?)')->execute([$uge, nu()]); } catch (PDOException $e) { return; }
    @set_time_limit(120);
    $tid = max(mm_kl7($uge), nu());
    // Kun kunder, der vil have én samlet mail om mandagen; de andre får varsler (er_maaske_varsl)
    $q = $db->query('SELECT * FROM erhverv_kunder WHERE ' . er_kan() . ' AND mail = 1 AND varsel = 0 ORDER BY firma');
    $ind = $db->prepare('INSERT INTO erhverv_koe (kunde_id, uge, emne, html, tekst, antal, send_efter) VALUES (?, ?, ?, ?, ?, ?, ?)');
    $linjer = []; $antal = 0; $proeve = null;
    foreach ($q->fetchAll() as $k) {
        $m = er_mail_til($k, $uge);
        if (!$m) { $linjer[] = "• {$k['firma']}: intet nyt, ingen mail"; continue; }
        try { $ind->execute([(int)$k['id'], $uge, $m['emne'], $m['html'], $m['tekst'], $m['antal'], $tid]); } catch (PDOException $e) { continue; }
        $m['kunde_id'] = (int)$k['id'];
        $antal++; $linjer[] = "• {$k['firma']}: {$m['antal']} signaler til " . implode(', ', er_modtagere($k));
        if ($proeve === null || $m['antal'] > $proeve['antal']) $proeve = $m;
    }
    $db->prepare('UPDATE erhverv_uger SET antal = ? WHERE uge = ?')->execute([$antal, $uge]);
    if (!$linjer) return; // ingen kunder endnu: ingen prøvemail
    $kl = (new DateTimeImmutable(mm_kl7($uge)))->setTimezone(new DateTimeZone('Europe/Copenhagen'))->format('j/n') . ' kl. 7';
    $stop = $K['site_url'] . "api/erhverv-stop.php?uge=$uge&t=" . signatur("erhverv-stop:$uge");
    [$html, $txt] = mail_skabelon($antal ? "Erhvervsmailen er klar: $antal " . ($antal === 1 ? 'kunde' : 'kunder') : 'Ingen erhvervsmail i denne uge',
        ($antal ? "Mails sendes mandag $kl.\n\n" : '') . implode("\n", $linjer) . ($antal ? "\n\nDu behøver ikke gøre noget. Vil du stoppe ugens erhvervsmail, så tryk på knappen." . ($proeve ? "\n\nI næste mail ser du den største af ugens mails." : '') : ''),
        'Stop ugens erhvervsmail', $stop, 'Prøvemail til redaktionen fra Sagsvagt Erhverv.');
    foreach ($K['admins'] as $til) {
        @send_mail($til, $antal ? "Prøve: erhvervsmailen $kl ($antal)" : 'Prøve: ingen erhvervsmail i denne uge', $html, $txt);
        if ($proeve) { [$h, $t] = er_uden_afmeld($proeve); @send_mail($til, '[Prøve] ' . $proeve['emne'], $h, $t); }
    }
}

// Redaktionens kopi af en kundemail må ikke kunne stoppe kundens mail: afmeldingslinket peger på erhverv.html i stedet
function er_uden_afmeld(array $m): array {
    global $K;
    $l = er_afmeld_link((int)$m['kunde_id']); $ny = $K['site_url'] . 'erhverv.html';
    $erstat = [$l => $ny, htmlspecialchars($l, ENT_COMPAT, 'UTF-8') => $ny];
    return [strtr($m['html'], $erstat), strtr($m['tekst'], $erstat)];
}

// Kaldes ved besøg: sender op til 10 planlagte kundemails, når tiden er kommet. Fejler en tre gange, opgives den.
// Samme lås som mandagsmailen (api/_mandagsmail.php): kun ét besøg ad gangen sender, så ingen kunde får ugens mail to gange.
function er_maaske_send(): void {
    if (!mm_forfaldne(db(), 'erhverv_koe')) return;
    if (!indst_laas('laas:erhverv-send', 300)) return;
    try { er_send_nu(); } finally { indst_slip('laas:erhverv-send'); }
}
function er_send_nu(): void {
    $db = db();
    try {
        $q = $db->prepare('SELECT k.uge, k.emne, k.html, k.tekst, k.antal, c.* FROM erhverv_koe k JOIN erhverv_kunder c ON c.id = k.kunde_id
            WHERE k.send_efter <= ? AND k.forsoeg < 3 ORDER BY k.send_efter LIMIT 10');
        $q->execute([nu()]);
        $raekker = $q->fetchAll();
    } catch (PDOException $e) { return; }
    if (!$raekker) return;
    $slet = $db->prepare('DELETE FROM erhverv_koe WHERE kunde_id = ? AND uge = ?');
    $fejlet = $db->prepare('UPDATE erhverv_koe SET forsoeg = forsoeg + 1 WHERE kunde_id = ? AND uge = ?');
    foreach ($raekker as $r) {
        // Sat på pause, stoppet eller afmeldt mailen siden planlægningen: mailen sendes ikke
        if (!in_array($r['status'], ['proeve', 'aktiv'], true) || !(int)$r['mail']) { $slet->execute([(int)$r['id'], $r['uge']]); continue; }
        $svar = er_send_en($db, $r, (string)$r['uge'], ['emne' => $r['emne'], 'html' => $r['html'], 'tekst' => $r['tekst'], 'antal' => (int)$r['antal']]);
        if ($svar === 'fejl') { $fejlet->execute([(int)$r['id'], $r['uge']]); error_log('Sagsvagt Erhverv: kunne ikke sende til kunde ' . $r['id']); }
        else $slet->execute([(int)$r['id'], $r['uge']]);
    }
}

// ---------- Varsler: en mail, så snart der er nyt ----------
// Kaldes ved besøg (api/besoeg.php) ligesom push-beskederne: når robotten har lagt et nyt signalindeks op
// (api/_erhverv-signaler.json, efter hver kørsel), får hver kunde med varsel = 1 én mail med det, de ikke har fået
// varsel om før: nye signaler og dagsordenspunkter, nye udbud og sager, de følger, der er rykket. Første gang huskes alt
// kun, så en ny kunde ikke får en lavine af gamle sager. Sagssiderne lægges op efter indekset (uploaden tager tid), så
// et signal, hvis side ikke findes endnu, venter til et senere besøg.
const ER_VARSEL_DAGE = 7; // ældre signaler og udbud huskes kun
function er_varsel_noegler(PDO $db, array $kunde, bool $tjekSider = true): array {
    $graense = date('Y-m-d', time() - ER_VARSEL_DAGE * 86400);
    $rod = dirname(__DIR__) . '/';
    $q = $db->prepare('SELECT noegle FROM erhverv_varslet WHERE kunde_id = ?'); $q->execute([(int)$kunde['id']]);
    $kendte = array_flip($q->fetchAll(PDO::FETCH_COLUMN));
    $alle = er_signaler_til($kunde);
    $nye = []; $husk = []; $venter = false;
    $tag = function (string $n, bool $gammel, bool $klar = true) use (&$nye, &$husk, &$venter, $kendte) {
        if (isset($kendte[$n])) return;
        if (!$klar && !$gammel) { $venter = true; return; }
        $husk[] = $n;
        if (!$gammel) $nye[] = $n;
    };
    // En side, der stadig mangler dagen efter, venter vi ikke længere på
    $igaar = date('Y-m-d', time() - 86400);
    foreach ($alle as $s) $tag("s:{$s['id']}", $s['set'] < $graense, !$tjekSider || is_file($rod . $s['url']) || $s['set'] < $igaar);
    $grupper = er_udbud_grupper((string)$kunde['produkt']);
    foreach (er_udbud_til($kunde) as $u) if (array_intersect($u['g'], $grupper)) $tag("u:{$u['id']}", $u['dato'] < $graense);
    foreach (er_foelger($db, $kunde, $alle) as $f) if ($f['ny']) $tag("f:{$f['id']}:{$f['seneste']}", $f['seneste'] < $graense);
    // kandidater: det, der ville komme med, hvis det ikke var første gang (admin-sidens forhåndsvisning)
    return ['nye' => $kendte ? $nye : [], 'kandidater' => $nye, 'husk' => $husk, 'foerste' => !$kendte, 'venter' => $venter];
}
function er_maaske_varsl(bool $tving = false): array {
    $fil = __DIR__ . '/_erhverv-signaler.json';
    $db = db(); er_tabeller($db);
    $mtime = (string)@filemtime($fil);
    if (!$tving && indst_hent('erhverv:varsel_mtime') === $mtime && indst_hent('erhverv:varsel_venter') !== '1') return ['koert' => false];
    if (!$tving && time() - (int)indst_hent('erhverv:varsel_sidst') < 1800) return ['koert' => false, 'venter' => true];
    if (!indst_laas('erhverv:varsel_laas')) return ['koert' => false, 'laast' => true];
    try {
        @set_time_limit(120);
        indst_saet('erhverv:varsel_sidst', (string)time());
        $idag = er_idag(); $sendt = 0; $venter = false;
        $ins = $db->prepare('INSERT INTO erhverv_varslet (kunde_id, noegle, tid) VALUES (?, ?, ?)');
        foreach ($db->query('SELECT * FROM erhverv_kunder WHERE ' . er_kan() . ' AND mail = 1 AND varsel = 1 ORDER BY id')->fetchAll() as $k) {
            $v = er_varsel_noegler($db, $k);
            $venter = $venter || $v['venter'];
            $db->beginTransaction();
            foreach ($v['husk'] as $n) { try { $ins->execute([(int)$k['id'], $n, nu()]); } catch (PDOException $e) {} }
            $db->commit();
            if (!$v['nye'] || !($m = er_mail_til($k, $idag, ['noegler' => $v['nye']]))) continue;
            $hoveder = ['List-Unsubscribe' => '<' . er_afmeld_link((int)$k['id']) . '>', 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click'];
            $ok = 0;
            foreach (er_modtagere($k) as $til) if (send_mail($til, $m['emne'], $m['html'], $m['tekst'], MM_REDAKTION, $hoveder)) $ok++;
            if (!$ok) continue;
            $sendt++;
            // Til admin-sidens tal: én række pr. kunde og dag
            try { $db->prepare('INSERT INTO erhverv_sendt (kunde_id, uge, sendt, antal) VALUES (?, ?, ?, ?)')->execute([(int)$k['id'], $idag, nu(), (int)$m['antal']]); }
            catch (PDOException $e) { $db->prepare('UPDATE erhverv_sendt SET sendt = ?, antal = antal + ? WHERE kunde_id = ? AND uge = ?')->execute([nu(), (int)$m['antal'], (int)$k['id'], $idag]); }
        }
        indst_saet('erhverv:varsel_mtime', $mtime);
        indst_saet('erhverv:varsel_venter', $venter ? '1' : '0');
        return ['koert' => true, 'sendt' => $sendt, 'venter' => $venter];
    } finally { indst_slip('erhverv:varsel_laas'); }
}

function er_stop(PDO $db, string $uge): int {
    er_tabeller($db);
    $q = $db->prepare('DELETE FROM erhverv_koe WHERE uge = ?'); $q->execute([$uge]);
    try { $db->prepare('INSERT INTO erhverv_uger (uge, planlagt, stoppet) VALUES (?, ?, ?)')->execute([$uge, nu(), nu()]); }
    catch (PDOException $e) { $db->prepare('UPDATE erhverv_uger SET stoppet = ? WHERE uge = ?')->execute([nu(), $uge]); }
    return $q->rowCount();
}

// Bestillingerne til hjernen (api/admin/bestillinger.php): faktureringsoplysningerne plus det, salg.py skal bruge fra kunden
// (produkt, kommunernes navne, prøvens slutdato og status). Kun kunder, der stadig er i prøve eller lige er blevet aktive.
function er_bestillinger(PDO $db): array {
    $navne = array_column(er_indeks()['kommuner'] ?? [], 'navn', 'slug');
    $ud = [];
    foreach ($db->query('SELECT b.*, k.produkt, k.kommuner, k.status, k.proeve_slut, k.email AS kunde_email FROM erhverv_bestillinger b
                         JOIN erhverv_kunder k ON k.id = b.kunde_id ORDER BY b.oprettet') as $r) {
        if (!in_array($r['status'], ['proeve', 'aktiv'], true)) continue;
        $ud[] = ['kunde_id' => (int)$r['kunde_id'], 'firma' => $r['firma'], 'cvr' => $r['cvr'], 'fakturamail' => $r['fakturamail'], 'ean' => $r['ean'],
            'reference' => $r['reference'], 'kontakt' => $r['kontakt'], 'betaling' => $r['betaling'], 'kommentar' => $r['kommentar'], 'oprettet' => $r['oprettet'],
            'produkt' => $r['produkt'], 'kommuner' => er_daekning_navne($r),
            'status' => $r['status'], 'proeve_slut' => $r['proeve_slut']];
    }
    return $ud;
}
