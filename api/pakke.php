<?php
// Min avis: bestil Plus eller Pro, skift kommuner inden for pakken, eller opsig og gå tilbage til Gratis.
// Gratis kan ikke selv skifte kommune (det gør redaktionen). Nye bestillinger kræver, at bestilling er åben (_pakker.php);
// skift inden for pakken og opsigelse virker altid. Ved bestilling og opsigelse får redaktionen en mail om fakturaen,
// og læseren får en kvittering. Opsiger læseren inden for de 14 dages fortrydelsesret, har de fortrudt og betaler ingenting.
// Er betaling med kort og MobilePay slået til (api/_betaling.php), sendes en bestilling til QuickPays betalingsside i stedet:
// svaret har betal_url, og pakken skifter først, når QuickPay melder, at aftalen er godkendt. nyt_kort: Skift betaling.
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
if (!$slugs) fejl(400, 'Vælg mindst én kommune.');
if (count($slugs) > $maks) fejl(400, PAKKER[$ny]['navn'] . " giver op til $maks " . ($maks === 1 ? 'kommune' : 'kommuner') . '.');
$kommuner = implode(', ', array_map(fn($s) => $aabne[$s], $slugs));
$fakturaTil = mb_substr(trim((string)($d['faktura_til'] ?? '')), 0, 200);
$fortrudt = $ny === 'gratis' && pakke_kan_fortryde($b);
// Ved et skift mellem Plus og Pro løber fristen fra den første bestilling videre (pakke_er_skift i _pakker.php)
$fristTil = pakke_fortryd_til(pakke_er_skift($nu, $ny) && $b['pakke_fra'] ? $b['pakke_fra'] : i_dag());
$aftale = betal_aktiv($db, (int)$b['id']);

if (betal_slaaet_til() && $ny !== 'gratis' && ($ny !== $nu || !empty($d['nyt_kort']))) {
    try { $url = betal_start($db, $b, $ny, $kommuner); }
    catch (Throwable $e) { error_log('Sagsvagt betaling: ' . $e->getMessage()); fejl(502, 'Betalingen kunne ikke startes lige nu. Prøv igen om lidt, eller skriv til mansa@sagsvagt.dk.'); }
    svar(200, ['ok' => true, 'betal_url' => $url]);
}
// Opsiger man, eller skifter man pakke med faktura, stopper aftalen hos QuickPay, så der ikke trækkes mere
if ($aftale && $ny !== $nu) betal_opsig_aftale($db, $aftale);

if ($ny === 'gratis') {
    // Fakturaoplysningerne slettes; de sendte fakturaer ligger i regnskabet (privatliv.html)
    $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, kommuner = ? WHERE id = ?')->execute([$kommuner, $b['id']]);
} else {
    // pakke_fra sættes kun, når læseren kommer fra Gratis (står før pakke, fordi MySQL bruger de nye værdier i resten af SET)
    $db->prepare('UPDATE abonnenter SET ' . pakke_fra_sql() . ", pakke = ?, faktura_til = COALESCE(NULLIF(?, ''), faktura_til), kommuner = ? WHERE id = ?")
       ->execute([i_dag(), $ny, $fakturaTil, $kommuner, $b['id']]);
}

// Mails kun, når pakken skifter (ikke når en betalende bare skifter kommuner)
if ($ny !== $nu) pakke_mails($b, $nu, $ny, $kommuner, $fakturaTil, $fortrudt, $aftale !== null && $ny === 'gratis');
svar(200, ['ok' => true, 'pakke' => $ny, 'kommuner' => $kommuner, 'fortrudt' => $fortrudt,
    'fortryd_til' => $ny !== 'gratis' ? ($nu === 'gratis' ? $fristTil : (pakke_kan_fortryde($b) ? pakke_fortryd_til($b['pakke_fra']) : null)) : null]);
