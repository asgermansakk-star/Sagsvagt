<?php
// "Send mailen igen" i linjen øverst på siderne (assets/konto.js): en ny mail med bekræftelseslinket til den, der er
// logget ind og ikke har bekræftet sin e-mail endnu. Til fx højskolen, hvor den første mail aldrig nåede frem (Asger 2/12-2026).
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';

kraev_post();
$b = bruger();
if (!$b) fejl(401, 'Log ind først.');
if ($b['bekraeftet'] !== null) svar(200, ['ok' => true, 'bekraeftet' => true]);
// Højst tre mails i timen og fem i døgnet, så knappen ikke kan bruges til at fylde en indbakke
begraens('send-bekraeft:' . $b['id'], 3, 3600);
begraens('send-bekraeft-dag:' . $b['id'], 5, 86400);
if (!send_bekraeftelse((int)$b['id'], (string)$b['email'], true, $b['bekraeft_senest'] ?: bekraeft_frist())) fejl(502, 'Mailen kunne ikke sendes lige nu. Prøv igen om lidt.');
svar(200, ['ok' => true]);
