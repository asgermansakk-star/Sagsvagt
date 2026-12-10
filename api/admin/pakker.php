<?php
// Redaktionen: Plus og Pro. Åbn eller luk for bestilling, sæt en læsers pakke i hånden, og se dem, der skal faktureres.
//   status (standard): om bestilling er åben, og alle med Plus eller Pro (til fakturagrundlaget)
//   aaben:  åbn ({til: true}) eller luk for bestilling i Min avis og på priser.html
//   saet:   sæt en læsers pakke ({id, pakke: gratis|plus|pro}); går de til Gratis, beholdes kun den første kommune
//   betaling: slå MobilePay til ({til: true}) eller fra for nye bestillinger (api/_betaling.php). Kræver nøglerne i
//            _konfig.php; første gang registreres webhooken hos MobilePay. Slås det fra, trækkes der stadig på de aftaler, der findes.
//   traek:  kør dagens træk nu i stedet for at vente på næste besøg
//   gave:   giv en pakke gratis ud fra e-mailen ({email, pakke: plus|pro, note}); findes kontoen ikke, venter gaven (_pakker.php)
//   gave_fjern: tag gaven tilbage ({email})
declare(strict_types=1);
require __DIR__ . '/../_pakker.php';
require __DIR__ . '/../_betaling.php';

$d = kraev_post();
kraev_admin();
$db = db(); pakker_tabeller($db);
$handling = (string)($d['handling'] ?? 'status');

if ($handling === 'aaben') pakker_saet_aaben($db, !empty($d['til']));
if ($handling === 'betaling') {
    if (!betal_konfig()) fejl(400, 'Skriv MobilePay-nøglerne i api/_konfig.php først (se konfig.eksempel.php).');
    if (!empty($d['til'])) { try { betal_webhook_registrer(); } catch (Throwable $e) { fejl(502, 'MobilePay svarede ikke: ' . $e->getMessage()); } }
    indst_saet('betaling:kort', empty($d['til']) ? '0' : '1');
}
$koersel = null;
if ($handling === 'traek') { try { $koersel = betal_maaske_traek(true); } catch (Throwable $e) { $koersel = ['fejl' => [$e->getMessage()]]; } }
$gave = null;
if ($handling === 'gave') $gave = pakke_gave_giv($db, (string)($d['email'] ?? ''), (string)($d['pakke'] ?? 'pro'), (string)($d['note'] ?? '')) ? 'givet' : 'venter';
if ($handling === 'gave_fjern') pakke_gave_fjern($db, (string)($d['email'] ?? ''));
if ($handling === 'saet') {
    $id = (int)($d['id'] ?? 0); $pakke = (string)($d['pakke'] ?? '');
    if (!isset(PAKKER[$pakke])) fejl(400, 'Ukendt pakke.');
    if ($pakke === 'gratis') {
        betal_opsig_alle($db, $id); // betaler de med MobilePay, stopper aftalen
        $q = $db->prepare('SELECT kommuner FROM abonnenter WHERE id = ?'); $q->execute([$id]);
        $foerste = trim((string)(preg_split('/,|\/|\s+og\s+/iu', (string)$q->fetchColumn())[0] ?? ''));
        $db->prepare('UPDATE abonnenter SET pakke = NULL, pakke_fra = NULL, faktura_til = NULL, pakke_gave = NULL, kommuner = ? WHERE id = ?')->execute([$foerste, $id]);
    } else {
        // Som når læseren selv skifter: fra Gratis er det en ny bestilling (dansk dato), mellem Plus og Pro bliver pakke_fra stående
        $db->prepare('UPDATE abonnenter SET ' . pakke_fra_sql() . ', pakke = ? WHERE id = ?')->execute([i_dag(), $pakke, $id]);
    }
}
$betalende = $db->query("SELECT id, email, pakke, pakke_fra, faktura_til, kommuner, pakke_slut, pakke_gave FROM abonnenter WHERE pakke IS NOT NULL AND status <> 'afmeldt' ORDER BY pakke_fra")->fetchAll();
// Betaling pr. læser: faktura, eller kort/MobilePay med status, betalt til og afviste træk
betal_tabeller($db);
$aftaler = [];
foreach ($db->query("SELECT abonnent_id, metode, betalt_til, fejl, sidste_fejl, test FROM betal_aftaler WHERE status = 'aktiv'")->fetchAll() as $a) $aftaler[$a['abonnent_id']] = $a;
foreach ($betalende as &$r) {
    $r['gave'] = !empty($r['pakke_gave']); unset($r['pakke_gave']);
    $r['pris'] = $r['gave'] ? 0 : (PAKKER[$r['pakke']]['pris'] ?? 0);
    $a = $aftaler[$r['id']] ?? null;
    $r['betaling'] = $a ? ['metode' => $a['metode'], 'betalt_til' => $a['betalt_til'], 'foerste_traek' => betal_foerste_traek((string)$r['pakke_fra']),
        'fejl' => (int)$a['fejl'], 'sidste_fejl' => $a['sidste_fejl'], 'test' => (bool)$a['test']] : null;
}
unset($r);
$md = $db->prepare("SELECT COUNT(*) n, COALESCE(SUM(beloeb), 0) sum FROM betal_traek WHERE status = 'betalt' AND afgjort >= ?"); $md->execute([gmdate('Y-m-01')]);
// Gaverne: venter (ingen konto endnu, eller ikke bekræftet) eller givet
$gaver = $db->query("SELECT g.email, g.pakke, g.note, g.oprettet, g.brugt, a.id IS NOT NULL konto FROM pakke_gaver g
    LEFT JOIN abonnenter a ON LOWER(a.email) = g.email AND a.status <> 'afmeldt' ORDER BY g.oprettet DESC")->fetchAll();
svar(200, ['aaben' => pakker_aaben($db), 'pakker' => PAKKER, 'betalende' => $betalende, 'gaver' => $gaver, 'gave' => $gave,
    'kort' => ['sat_op' => betal_konfig() !== null, 'slaaet_til' => betal_slaaet_til(), 'test' => !empty(betal_konfig()['test']), 'webhook' => betal_konfig() !== null && mp_webhook_hemmelighed() !== '',
        'denne_maaned' => $md->fetch(), 'sidst_koert' => indst_hent('drift:betaling'), 'fejl' => indst_hent('fejl:betaling'), 'koersel' => $koersel]]);
