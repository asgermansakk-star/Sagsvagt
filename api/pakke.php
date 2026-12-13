<?php
// Min avis: bestil Plus eller Pro, skift kommuner inden for pakken, eller opsig og gå tilbage til Gratis.
// Gratis kan ikke selv skifte kommune (det gør redaktionen). Nye bestillinger kræver, at bestilling er åben (_pakker.php);
// skift inden for pakken og opsigelse virker altid. Ved bestilling og opsigelse får redaktionen en mail om fakturaen,
// og læseren får en kvittering. Opsiger læseren inden for de 14 dages fortrydelsesret, har de fortrudt og betaler ingenting.
// Er betaling med MobilePay slået til (api/_betaling.php), sendes en bestilling til MobilePay i stedet: svaret har betal_url,
// og pakken skifter først, når MobilePay siger, at aftalen er godkendt. nyt_kort: Skift betaling (en ny aftale).
declare(strict_types=1);
require __DIR__ . '/_pakker.php';
require __DIR__ . '/_betaling.php';

$d = kraev_post();
$db = db(); pakker_tabeller($db);
$b = bruger();
if (!$b) fejl(401, 'Log ind først.');
// Kvitteringen og fakturaen går til e-mailen, så den skal være bekræftet først
if ($b['bekraeftet'] === null) fejl(403, 'Bekræft din e-mail først. Tryk på knappen øverst på siden, hvis du ikke har fået mailen.');
$ny = (string)($d['pakke'] ?? '');
if (!isset(PAKKER[$ny])) fejl(400, 'Ukendt pakke.');
$nu = pakke_af($b);
if ($nu === 'gratis' && $ny === 'gratis') fejl(403, 'Vil du skifte kommune, så skriv til mansa@sagsvagt.dk.');
if ($ny !== 'gratis' && $ny !== $nu && !pakker_aaben($db)) fejl(403, 'Du kan ikke bestille endnu. Skriv til mansa@sagsvagt.dk.');
begraens('pakke:' . $b['id'], 30, 3600);

$aabne = pakker_kommuner();
$slugs = array_values(array_unique(array_filter(array_map('strval', is_array($d['kommuner'] ?? null) ? $d['kommuner'] : []), fn($s) => isset($aabne[$s]))));
$maks = PAKKER[$ny]['kommuner'];
// Pro: læseren vælger en region (region) og får alle dens åbne kommuner. Uden region (Skift betaling, Fortsæt, eller en Pro fra
// før regionerne) må listen kun være kommuner, læseren allerede har, eller kommuner i én region. Kan regionerne ikke læses,
// gælder grænsen i PAKKER som før
$iRegionen = false;
if (!empty(PAKKER[$ny]['region']) && ($regioner = pakker_regioner())) {
    $region = (string)($d['region'] ?? '');
    if ($region !== '') {
        if (!isset($regioner[$region])) fejl(400, 'Vælg en region.');
        $slugs = $regioner[$region]['kommuner'];
    } elseif ($slugs) {
        $har = array_map('trim', explode(',', (string)$b['kommuner']));
        $iEn = array_filter($regioner, fn($r) => !array_diff($slugs, $r['kommuner']));
        if (array_diff(array_map(fn($s) => $aabne[$s], $slugs), $har) && !$iEn) fejl(400, PAKKER[$ny]['navn'] . ' giver alle kommuner i én region. Vælg en region.');
    }
    $iRegionen = true;
}
if (!$slugs) fejl(400, 'Vælg mindst én kommune.');
if (!$iRegionen && count($slugs) > $maks) fejl(400, PAKKER[$ny]['navn'] . " giver op til $maks " . ($maks === 1 ? 'kommune' : 'kommuner') . '.');
$kommuner = implode(', ', array_map(fn($s) => $aabne[$s], $slugs));
$fakturaTil = mb_substr(trim((string)($d['faktura_til'] ?? '')), 0, 200);
$fortrudt = $ny === 'gratis' && pakke_kan_fortryde($b);
// Ved et skift mellem Plus og Pro løber fristen fra den første bestilling videre (pakke_er_skift i _pakker.php)
$fristTil = pakke_fortryd_til(pakke_er_skift($nu, $ny) && $b['pakke_fra'] ? $b['pakke_fra'] : i_dag());
$aftale = betal_aktiv($db, (int)$b['id']);
// En gratis pakke fra redaktionen: læseren kan skifte kommuner eller gå tilbage til Gratis (uden mails om faktura og
// betaling), men et skift til en anden pakke går gennem redaktionen
if (!empty($b['pakke_gave']) && $ny !== $nu) {
    if ($ny !== 'gratis') fejl(403, 'Du har ' . PAKKER[$nu]['navn'] . ' gratis. Skriv til mansa@sagsvagt.dk, hvis du vil skifte.');
    $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, pakke_gave = NULL, kommuner = ? WHERE id = ?')->execute([$kommuner, $b['id']]);
    svar(200, ['ok' => true, 'pakke' => 'gratis', 'kommuner' => $kommuner, 'fortrudt' => false, 'fortryd_til' => null, 'pakke_slut' => null, 'pakke_gave' => false]);
}
// Opsagt, men stadig i den betalte periode (pakke_slut): "Fortsæt" (fortsaet) eller et skift mellem Plus og Pro gør
// opsigelsen om. Skifter læseren bare kommuner inden for pakken, forbliver den opsagt.
$fortsaet = !empty($b['pakke_slut']) && $ny !== 'gratis' && ($ny !== $nu || !empty($d['fortsaet']));

// En opsagt pakke, der fortsættes, får en ny aftale hos MobilePay, fordi den gamle er stoppet
if (betal_slaaet_til() && $ny !== 'gratis' && ($ny !== $nu || !empty($d['nyt_kort']) || $fortsaet)) {
    try { $url = betal_start($db, $b, $ny, $kommuner); }
    catch (Throwable $e) { error_log('Sagsvagt betaling: ' . $e->getMessage()); fejl(502, 'Betalingen kunne ikke startes lige nu. Prøv igen om lidt, eller skriv til mansa@sagsvagt.dk.'); }
    svar(200, ['ok' => true, 'betal_url' => $url]);
}
// Opsiger man efter fortrydelsesfristen, beholder man pakken resten af den betalte periode (Asger 10/12-2026,
// salgsbetingelser.html). Udregnes før aftalen stoppes, fordi den betalte periode står på aftalen.
$slut = $ny === 'gratis' && !$fortrudt ? pakke_slutdato($b, $aftale) : null;
// Opsiger man, eller skifter man pakke med faktura, stopper aftalen hos MobilePay, så der ikke trækkes mere
if ($aftale && $ny !== $nu) betal_opsig_aftale($db, $aftale);
if ($slut) {
    $db->prepare('UPDATE abonnenter SET pakke_slut = ?, slut_kommune = ? WHERE id = ?')->execute([$slut, $kommuner, $b['id']]);
    if (empty($b['pakke_slut'])) pakke_mails($b, $nu, 'gratis', $kommuner, '', false, $aftale !== null, $slut);
    svar(200, ['ok' => true, 'pakke' => $nu, 'kommuner' => $b['kommuner'], 'fortrudt' => false, 'fortryd_til' => null, 'pakke_slut' => $slut]);
}

if ($ny === 'gratis') {
    // Fakturaoplysningerne slettes; de sendte fakturaer ligger i regnskabet (privatliv.html)
    $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, pakke_slut = NULL, slut_kommune = NULL, kommuner = ? WHERE id = ?')->execute([$kommuner, $b['id']]);
} else {
    // pakke_fra sættes kun, når læseren kommer fra Gratis (står før pakke, fordi MySQL bruger de nye værdier i resten af SET)
    // Fortsætter læseren en opsagt pakke (med faktura), er den ikke opsagt længere
    $db->prepare('UPDATE abonnenter SET ' . pakke_fra_sql() . ", pakke = ?, faktura_til = COALESCE(NULLIF(?, ''), faktura_til), kommuner = ?"
        . ($fortsaet ? ', pakke_slut = NULL, slut_kommune = NULL' : '') . ' WHERE id = ?')
       ->execute([i_dag(), $ny, $fakturaTil, $kommuner, $b['id']]);
    if ($fortsaet && $ny === $nu) {
        $linjer = "{$b['email']} har gjort opsigelsen af " . PAKKER[$ny]['navn'] . " om og fortsætter. Fakturér videre som før.\n";
        @send_mail(TILMELDINGER_TIL, 'Fortsætter: ' . PAKKER[$ny]['navn'] . " til {$b['email']}", '<pre style="font:14px/1.5 Arial,sans-serif">' . htmlspecialchars($linjer, ENT_QUOTES, 'UTF-8') . '</pre>', $linjer, $b['email']);
    }
}

// Mails kun, når pakken skifter (ikke når en betalende bare skifter kommuner)
if ($ny !== $nu) pakke_mails($b, $nu, $ny, $kommuner, $fakturaTil, $fortrudt, $aftale !== null && $ny === 'gratis');
svar(200, ['ok' => true, 'pakke' => $ny, 'kommuner' => $kommuner, 'fortrudt' => $fortrudt,
    'pakke_slut' => $ny !== 'gratis' && !$fortsaet ? ($b['pakke_slut'] ?? null) : null, 'fortsat' => $fortsaet,
    'fortryd_til' => $ny !== 'gratis' ? ($nu === 'gratis' ? $fristTil : (pakke_kan_fortryde($b) ? pakke_fortryd_til($b['pakke_fra']) : null)) : null]);
