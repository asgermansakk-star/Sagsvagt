<?php
// Slår en del af Sagsvagt til eller fra på kontoen (api/_dele.php). POST {"del": "erhverv", "til": true}.
// Resten af profilen røres ikke. Svarer med den nye liste.
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_dele.php';

$d = kraev_post();
$b = bruger();
if (!$b) fejl(401, 'Ikke logget ind');
$del = strtolower(trim((string)($d['del'] ?? '')));
if (!in_array($del, DELE, true)) fejl(400, 'Ukendt del.');
$til = !array_key_exists('til', $d) || filter_var($d['til'], FILTER_VALIDATE_BOOLEAN);
begraens('dele:' . $b['id'], 30, 3600);

$db = db();
$q = $db->prepare('SELECT profil FROM abonnenter WHERE id = ?'); $q->execute([$b['id']]);
$profil = json_decode((string)($q->fetchColumn() ?: ''), true);
if (!is_array($profil)) $profil = [];
$dele = dele_rens($profil['dele'] ?? []);
$dele = dele_rens($til ? array_merge($dele, [$del]) : array_diff($dele, [$del]));
$profil['dele'] = $dele;
$db->prepare('UPDATE abonnenter SET profil = ? WHERE id = ?')->execute([json_encode($profil, JSON_UNESCAPED_UNICODE), $b['id']]);
svar(200, ['ok' => true, 'dele' => $dele]);
