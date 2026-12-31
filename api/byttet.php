<?php
// De forsider, Asger har byttet om på, til avisens forside (assets/avisen.js). Kun hvilke sager der står hvor; intet om læserne
declare(strict_types=1);
require __DIR__ . '/_byttet.php';
if (!in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD'], true)) { http_response_code(405); exit; }
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$ud = [];
foreach (byt_laes() as $fra => $r) $ud[$fra] = array_intersect_key((array)$r, array_flip(BYT_FELTER));
echo json_encode($ud ?: new stdClass(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
