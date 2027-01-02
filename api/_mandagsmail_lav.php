<?php
// Mandagsmailen lavet på serveren: samme udvælgelse og samme mail som assets/mandagsmail.js og assets/profil.js
// (linje for linje oversat), så den automatiske udsendelse ikke kræver en browser, og profilerne aldrig forlader serveren.
// Ændrer du mailen, så ret begge filer; avis/tjek-mandagsmail.mjs sammenligner dem.
//
//   mm_profil($abonnent, $EMNER, $aabneSlugs)                          → profilen (som profilFor)
//   mm_lav_mandagsmail($data, $profil, $idag, $modtager, $afmeld)      → ['emne', 'preheader', 'html', 'tekst', 'antal']
//   mm_lav_ventemail($kommuner, $aabne, $idag, $navn, $modtager, $afmeld)
//   mm_vaelg_niveauer($niveauer, …)                                    → Folketinget og regionerne (som assets/niveauvalg.js)
// $data['niveauer'] (valgfri): indholdet af assets/niveauer.json; så får mailen afsnit for Folketinget og læserens region(er).
// $spoerg (sidste parameter): link til spørgeskemaet. Boksen findes kun her på serveren (ikke i JavaScript-udgaven), så
// uden link er mailen tegn for tegn som før.
declare(strict_types=1);
require_once __DIR__ . '/_ord.php';

const MM_C = [
    'nat' => '#0E0F14', 'kalk' => '#E6DFD3', 'kalkLys' => '#EEE8DE', 'kalkMoerk' => '#D9D1C3', 'muted' => '#56535A', 'rule' => '#CFC6B8', 'brod' => '#3E3B40',
    'vin' => '#8A2430', 'bordeaux' => '#3E0E14', 'rosen' => '#DCA9A5', 'indigo' => '#28377A', 'blaek' => '#0C1430', 'lyng' => '#B7BBD8', 'sten' => '#8D8A86', 'rubin' => '#B04A50', 'grafit' => '#2A2B33',
];
const MM_SANS = "Montserrat, 'Segoe UI', Arial, sans-serif";
const MM_SITE = 'https://sagsvagt.dk/';
const MM_REDAKTION = 'mansa@sagsvagt.dk';
// Mailens billeder (logoet og symbolet i bunden). Mailen skal give mening uden dem.
const MM_MAIL = MM_SITE . 'assets/mail/';
// Tre sager pr. sektion: den vigtigste fuldt ud, de næste to kort (kun overskriften). Asger 1/12: "for meget tekst".
const MM_VIS = 3;
// Folketinget og regionerne: højst tre sager pr. niveau fra ugen der gik og de næste to uger (som NIVEAU_VIS i JS)
const MM_NIVEAU_VIS = 3; const MM_NIVEAU_FRA = 7; const MM_NIVEAU_TIL = 14;
// Faste punkter, der springes over i bydelen
const MM_RUTINE = '/^(?:spørgsmål fra borgere|borgerhenvendelser|godkendelse af (?:dagsorden|referat)|meddelelser|eventuelt|evt\.|valg af ordstyrer|næste møde)/iu';
// Emnetegningen til den store sag i hver sektion: samme valg som på sagsvagt.dk (avis/emnebilleder.mjs)
const MM_VARIANTER = ['trafik' => 3, 'bolig' => 3, 'byggeri' => 3, 'klima' => 3, 'skole' => 3, 'budget' => 2, 'affald' => 2, 'social' => 2, 'kultur' => 2, 'aeldre' => 2, 'unge' => 2, 'erhverv' => 2, 'generel' => 4];
function mm_billede(array $s): string {
    $id = 'generel';
    foreach (array_merge($s['et'] ?? [], $s['e'] ?? []) as $e) if (is_string($e) && isset(MM_VARIANTER[$e])) { $id = $e; break; }
    $h = 7;
    foreach (mb_str_split((string)$s['id']) as $c) $h = ($h * 31 + mb_ord($c)) & 0xFFFFFFFF;
    $n = $h % MM_VARIANTER[$id];
    return MM_SITE . "assets/emner/{$id}" . ($n ? '-' . ($n + 1) : '') . '.jpg';
}
// Mørk tilstand: mailprogrammer i mørk tilstand (Apple Mail, Outlook-apps) viser mailen med disse farver i stedet for at farve
// om på egen hånd. mm_moerk() giver hvert element en klasse ud fra dets egne farver; [data-ogsb]/[data-ogsc] er Outlooks markering
// af elementer, den har farvet om. Samme tekst og regler som i assets/mandagsmail.js.
const MM_MOERK_CSS = '<style>:root{color-scheme:light dark;supported-color-schemes:light dark}@media (prefers-color-scheme:dark){.mm-bg{background:#16171D!important}.mm-kort{background:#23242C!important}.mm-kort2{background:#1D1E25!important}.mm-streg{background:#3A3B44!important}.mm-lys{background:#E6DFD3!important}.mm-knap{background:#E6DFD3!important;color:#0E0F14!important}.mm-tx{color:#E6DFD3!important}.mm-tx2{color:#CFC7BA!important}.mm-mu{color:#A29CA3!important}.mm-vin{color:#DCA9A5!important}.mm-ind{color:#B7BBD8!important}.mm-vinkant{border-color:#DCA9A5!important}.mm-dag{display:none!important}.mm-nat{display:block!important}}[data-ogsb] .mm-bg{background:#16171D!important}[data-ogsb] .mm-kort{background:#23242C!important}[data-ogsb] .mm-kort2{background:#1D1E25!important}[data-ogsb] .mm-streg{background:#3A3B44!important}[data-ogsb] .mm-lys{background:#E6DFD3!important}[data-ogsb] .mm-knap{background:#E6DFD3!important}[data-ogsc] .mm-knap{color:#0E0F14!important}[data-ogsc] .mm-tx{color:#E6DFD3!important}[data-ogsc] .mm-tx2{color:#CFC7BA!important}[data-ogsc] .mm-mu{color:#A29CA3!important}[data-ogsc] .mm-vin{color:#DCA9A5!important}[data-ogsc] .mm-ind{color:#B7BBD8!important}[data-ogsc] .mm-vinkant{border-color:#DCA9A5!important}</style>';
function mm_moerk(string $html): string {
    return preg_replace_callback('/ style="([^"]*)"/', function (array $m): string {
        $s = $m[1]; $k = [];
        $bg = preg_match('/(?:^|;)background(?:-color)?:(#[0-9A-F]{6})/', $s, $x) ? $x[1] : '';
        $fg = preg_match('/(?:^|;)color:(#[0-9A-F]{6})/', $s, $x) ? $x[1] : '';
        $knap = $bg === MM_C['nat'] && $fg === MM_C['kalk'];
        if ($bg !== '' && !str_contains($s, 'background-image')) {
            $b = [MM_C['kalk'] => 'mm-bg', MM_C['kalkLys'] => 'mm-kort', MM_C['kalkMoerk'] => 'mm-kort2', MM_C['rule'] => 'mm-streg', MM_C['nat'] => $knap ? 'mm-knap' : 'mm-lys'][$bg] ?? '';
            if ($b !== '') $k[] = $b;
        }
        if ($fg !== '' && !$knap) {
            $f = [MM_C['nat'] => 'mm-tx', MM_C['brod'] => 'mm-tx2', MM_C['muted'] => 'mm-mu', MM_C['vin'] => 'mm-vin', MM_C['indigo'] => 'mm-ind'][$fg] ?? '';
            if ($f !== '') $k[] = $f;
        }
        if (preg_match('/border[a-z-]*:[^;]*' . MM_C['vin'] . '/', $s)) $k[] = 'mm-vinkant';
        return ($k ? ' class="' . implode(' ', $k) . '"' : '') . $m[0];
    }, $html);
}

// ---------- Små hjælpere (som i JS) ----------
function mm_esc(?string $s): string { return htmlspecialchars((string)$s, ENT_COMPAT | ENT_SUBSTITUTE, 'UTF-8'); }
function mm_dag(string $iso): int { return (int)gmmktime(12, 0, 0, (int)substr($iso, 5, 2), (int)substr($iso, 8, 2), (int)substr($iso, 0, 4)); }
function mm_dato(string $iso, bool $ugedag = false): string {
    static $dage = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
    static $mdr = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
    $t = mm_dag($iso);
    return ($ugedag ? $dage[(int)gmdate('w', $t)] . ' ' : '') . (int)gmdate('j', $t) . '. ' . $mdr[(int)gmdate('n', $t) - 1];
}
function mm_kort(string $iso): string { return mm_dato($iso); }
function mm_stor(string $t): string { return mb_strtoupper(mb_substr($t, 0, 1)) . mb_substr($t, 1); }
function mm_alder(string $idag, string $iso): float { return (mm_dag($idag) - mm_dag($iso)) / 86400; }
function mm_ugenr(string $iso): int { return (int)gmdate('W', mm_dag($iso)); }
function mm_klip(?string $t, int $n): string {
    $t = (string)$t;
    return mb_strlen($t) > $n ? preg_replace('/\s+\S*$/u', '', mb_substr($t, 0, $n)) . ' …' : $t;
}
function mm_hvor(string $u): string { return preg_match('/Lokaludvalg$/u', $u) ? preg_replace('/\s*Lokaludvalg$/u', '', $u) . ' Lokaludvalg' : $u; }
function mm_lower(string $s): string { return mb_strtolower($s, 'UTF-8'); }
// En beslutningslinje uden indhold: kun et navn og et udsagnsord ("Teknik- og Miljøudvalget beslutter.", "Økonomiudvalget
// anbefaler."), som referatet har som overskrift over en tom beslutning, eller næsten ingen bogstaver (":", "1.").
function mm_tom_beslutning(string $t): bool {
    $t = trim($t);
    return preg_match_all('/\p{L}/u', $t) < 3
        || (bool)preg_match('/^[\p{L}\s,\-–]{0,80}\s(?:beslutter|anbefaler|indstiller|godkender|tiltræder|vedtager|drøfter|orienteres)\s*[.:]?$/iu', $t);
}
// Links fra mailen til sagsvagt.dk får ?fra=mm, så besøgstælleren (api/besoeg.php) kan se, at klikket kom fra mandagsmailen.
// Mailprogrammer sender ikke, hvor man kom fra, så uden den tælles klikket som "direkte". Forsiden (sagsvagt.dk/) får den
// ikke: med ?… bliver en logget ind læser på den åbne forside i stedet for at komme til sin avis (vagt.html).
function mm_fra(string $url): string {
    $dele = explode('#', $url, 2);
    return $dele[0] . (str_contains($dele[0], '?') ? '&' : '?') . 'fra=mm' . (isset($dele[1]) ? '#' . $dele[1] : '');
}

// ---------- Profilen (assets/profil.js) ----------
const MM_NOEGLEORD = ['trafik' => '/trafik|cykl|parkering/u', 'klima' => '/klima|grøn|miljø|solcelle/u', 'affald' => '/affald|genbrug/u', 'bolig' => '/bolig/u',
    'byggeri' => '/bygg|lokalplan|byplan/u', 'skole' => '/skole|børn|dagtilbud|uddannelse/u', 'aeldre' => '/ældre|sundhed|pleje/u', 'social' => '/social|udsat|hjemløs/u',
    'budget' => '/budget|økonomi/u', 'kultur' => '/kultur|fritid|idræt|bibliotek/u', 'erhverv' => '/erhverv|job|arbejdsmarked/u'];
function mm_emner_fra_tekst(?string $tekst, array $EMNER): array {
    $t = mm_lower((string)$tekst);
    return array_values(array_filter(array_keys($EMNER), fn($id) => str_contains($t, mm_lower($EMNER[$id]['navn'])) || (isset(MM_NOEGLEORD[$id]) && preg_match(MM_NOEGLEORD[$id], $t))));
}
// Søgeord ud fra tilmeldingens fritekst: de dele, der ikke er et emne. Fx gaden, som en stedside sender med
// (vagt.html?emne=Fuglevadsvej): siden lover "Få besked, når Fuglevadsvej er på dagsordenen", så gaden skal være et søgeord.
// Dele under 4 tegn springes over, så "vej" ikke finder alt. Højst 5. Samme regel som ordFraTekst i assets/profil.js.
function mm_ord_fra_tekst(?string $tekst, array $EMNER = []): array {
    $ud = [];
    foreach (preg_split('/,|\/|;|\n|\s+og\s+/iu', (string)$tekst) as $t) {
        $t = trim(preg_replace('/\s+/u', ' ', $t), ' .');
        $l = mm_lower($t);
        if (mb_strlen($t) < 4 || mb_strlen($t) > 60 || mm_emner_fra_tekst($t, $EMNER)) continue;
        foreach (MM_NOEGLEORD as $re) if (preg_match($re, $l)) continue 2;
        if (!in_array($l, array_map('mm_lower', $ud), true)) $ud[] = $t;
        if (count($ud) === 5) break;
    }
    return $ud;
}
function mm_slug_af(string $t): string {
    $t = preg_replace('/\s+kommunes?$/u', '', mm_lower($t));
    $t = str_replace(['æ', 'ø', 'å'], ['ae', 'oe', 'aa'], $t);
    return trim(preg_replace('/[^a-z0-9]+/', '-', $t), '-');
}
function mm_kommuner_fra_tekst(?string $tekst, array $aabne): array {
    static $alias = ['kbh' => 'koebenhavn', 'koebenhavns' => 'koebenhavn', 'lyngby' => 'lyngby-taarbaek', 'taastrup' => 'hoeje-taastrup'];
    $ud = [];
    foreach (preg_split('/,|\/|\s+og\s+/iu', (string)$tekst) as $t) {
        $s = mm_slug_af($t); $s = $alias[$s] ?? $s;
        if (in_array($s, $aabne, true) && !in_array($s, $ud, true)) $ud[] = $s;
    }
    return $ud;
}
function mm_profil(array $a, array $EMNER, array $aabne): array {
    $p = json_decode((string)($a['profil'] ?? ''), true);
    if (!is_array($p)) $p = [];
    $emner = array_values(array_filter((array)($p['emner'] ?? []), fn($id) => is_string($id) && isset($EMNER[$id])));
    return [
        'navn' => trim((string)($p['navn'] ?? '')),
        'emner' => $emner ?: mm_emner_fra_tekst($a['emner'] ?? '', $EMNER),
        // Egne ord fra Min avis; har profilen ingen (en tilmelding fra før 9/12-2026), så ordene i tilmeldingens fritekst
        'ord' => is_array($p['ord'] ?? null) ? array_values($p['ord']) : mm_ord_fra_tekst($a['emner'] ?? '', $EMNER),
        'bydel' => (string)($p['bydel'] ?? ''),
        // Kun tilmeldingens kommuner (som profilFor i assets/profil.js): Plus og Pro sættes på admin-siden
        'kommuner' => mm_kommuner_fra_tekst($a['kommuner'] ?? '', $aabne),
        // Pakken (abonnenter.pakke, som pakke_af i _pakker.php): afgør, hvor mange regioner mailen har med (mm_vaelg_niveauer)
        'pakke' => in_array($a['pakke'] ?? '', ['plus', 'pro'], true) ? (string)$a['pakke'] : 'gratis',
    ];
}
// De kommuner, en tilmeldt skrev, med pænt navn ("aarhus kommune" → "Aarhus"), som skrevne() på admin-siden
function mm_skrevne(?string $t): array {
    $ud = [];
    foreach (preg_split('/,|\/|\s+og\s+/iu', (string)$t) as $x) {
        $x = preg_replace('/\s+kommunes?$/iu', '', trim($x));
        if ($x !== '') $ud[] = mm_stor($x);
    }
    return $ud;
}

// ---------- Udvælgelse (vaelgSager) ----------
function mm_vaelg_sager(array $data, array $profil, string $idag): array {
    $ord = array_values(array_filter(array_map('trim', $profil['ord'] ?? []), fn($o) => $o !== ''));
    $emner = array_values(array_filter($profil['emner'] ?? [], fn($id) => isset($data['emner'][$id])));
    $fund = $data['fund'] ?? []; // søgeord → sager (id), der nævner det i hele teksten (api/_ord.php)
    $vurder = function (array $s) use ($ord, $emner, $idag, $fund): array {
        $tekst = mm_lower(($s['t'] ?? '') . ' ' . ($s['d'] ?? ''));
        $titel = mm_lower($s['t'] ?? '');
        $mE = array_values(array_filter($emner, fn($id) => in_array($id, $s['e'] ?? [], true)));
        $mO = array_values(array_filter($ord, fn($o) => str_contains($tekst, mm_lower($o)) || isset($fund[mm_lower($o)][$s['id']])));
        $iTitel = count(array_filter($emner, fn($id) => in_array($id, $s['et'] ?? [], true))) + count(array_filter($ord, fn($o) => str_contains($titel, mm_lower($o))));
        $hits = count($mE) + count($mO) * 2;
        return $s + ['mE' => $mE, 'mO' => $mO, 'hits' => $hits,
            'score' => ($s['v'] ?? 0) * 6 + $hits * 4 + $iTitel * 8 - max(0, mm_alder($idag, $s['dato'])) * 0.35 - ($s['r'] ?? 0) * 25];
    };
    $mine = [];
    foreach ($data['sager'] as $s) { if (!empty($s['r'])) continue; $v = $vurder($s); if ($v['hits'] > 0) $mine[] = $v; }
    // Samme sag i flere møder (fx et udvalg, der anbefaler, og Økonomiudvalget, der behandler den bagefter) har samme
    // overskrift i samme kommune: den står kun én gang i mailen. Kommer den på igen, står den under det, der kommer, for så
    // er den ikke færdigbehandlet.
    $noegle = fn(array $s) => ($s['ks'] ?? '') . '|' . mm_lower(preg_replace('/\s+/u', ' ', trim((string)($s['t'] ?? ''))));
    $unik = function (array $l) use ($noegle): array {
        $set = []; $ud = [];
        foreach ($l as $s) { $k = $noegle($s); if (isset($set[$k])) continue; $set[$k] = true; $ud[] = $s; }
        return $ud;
    };
    $orient = fn($s) => preg_match('/^(?:[A-Z]-sag\s*-\s*)?orientering/iu', $s['t']) ? 1 : 0;
    $kommer = array_values(array_filter($mine, fn($s) => $s['st'] === 'kommer' && -mm_alder($idag, $s['dato']) >= 0 && -mm_alder($idag, $s['dato']) <= 14));
    usort($kommer, fn($a, $b) => ($orient($a) - $orient($b)) ?: (strcmp($a['dato'], $b['dato']) ?: $b['score'] <=> $a['score']));
    $kommer = $unik($kommer);
    $paaVej = array_flip(array_map($noegle, $kommer));
    // Kun det, der er besluttet, står under "Besluttet" (før kom "behandlet" med, fx sager uden beslutning)
    $sketI = function (int $dage) use ($mine, $idag, $paaVej, $noegle, $unik): array {
        $l = array_values(array_filter($mine, fn($s) => $s['st'] === 'besluttet' && !isset($paaVej[$noegle($s)]) && mm_alder($idag, $s['dato']) >= 0 && mm_alder($idag, $s['dato']) <= $dage));
        usort($l, fn($a, $b) => $b['score'] <=> $a['score']);
        return $unik($l);
    };
    $dage = 7; $sket = $sketI($dage);
    if (count($sket) < 3) { $dage = 14; $sket = $sketI($dage); }
    $vist = array_merge(array_slice($sket, 0, MM_VIS), array_slice($kommer, 0, MM_VIS));
    $brugt = array_column($vist, 'id');
    $set = array_flip(array_map($noegle, $vist));
    $bydel = [];
    if (!empty($profil['bydel'])) {
        foreach ($data['sager'] as $s) {
            if (($s['u'] ?? '') === $profil['bydel'] && empty($s['r']) && !preg_match(MM_RUTINE, (string)($s['t'] ?? '')) && !in_array($s['id'], $brugt, true) && !isset($set[$noegle($s)]) && abs(mm_alder($idag, $s['dato'])) <= 14) { $set[$noegle($s)] = true; $bydel[] = $vurder($s); }
            if (count($bydel) === 2) break;
        }
    }
    return ['besluttet' => array_slice($sket, 0, MM_VIS), 'flereBesluttet' => max(0, count($sket) - MM_VIS), 'alleSket' => $sket,
        'kommer' => array_slice($kommer, 0, MM_VIS), 'flereKommer' => max(0, count($kommer) - MM_VIS), 'alleKommer' => $kommer,
        'bydel' => $bydel, 'dage' => $dage, 'emner' => $emner, 'ord' => $profil['ord'] ?? []];
}

// ---------- Folketinget og regionerne (assets/niveauvalg.js) ----------
// Regionerne for læseren: Gratis får regionen for den første kommune, Plus og Pro regionerne for alle de kommuner, de følger
// (Asger 12/12-2026). $niveauer['kommuner']: kommunens slug → regionens slug (avis/niveauer.mjs).
function mm_regioner_for(array $niveauer, array $kommuner, string $pakke): array {
    $k = in_array($pakke, ['plus', 'pro'], true) ? $kommuner : array_slice($kommuner, 0, 1);
    $ud = [];
    foreach ($k as $slug) {
        $r = $niveauer['kommuner'][$slug] ?? null;
        if (!is_string($r) || isset($ud[$r])) continue;
        foreach ($niveauer['regioner'] ?? [] as $x) if (($x['slug'] ?? '') === $r) { $ud[$r] = $x; break; }
    }
    return array_values($ud);
}
// Sager om læserens emner eller ord (i overskrift og resumé), ingen rutine, nyeste først, højst $max pr. niveau.
// Folketinget først, derefter regionerne; et niveau uden sager er ikke med. $fra/$til: dage før og efter $idag (null: alle).
function mm_vaelg_niveauer(array $niveauer, array $emner, array $ord, array $kommuner, string $pakke, int $max, string $idag = '', ?int $fra = null, ?int $til = null): array {
    if (empty($niveauer['sager'])) return [];
    $o = array_values(array_filter(array_map(fn($x) => mm_lower(trim((string)$x)), $ord), fn($x) => $x !== ''));
    $efter = $fra === null ? '' : gmdate('Y-m-d', mm_dag($idag) - $fra * 86400);
    $foer = $til === null ? '' : gmdate('Y-m-d', mm_dag($idag) + $til * 86400);
    $mine = function (string $n, ?string $rg = null) use ($niveauer, $emner, $o, $efter, $foer, $max): array {
        $l = [];
        foreach ($niveauer['sager'] as $s) {
            if (($s['n'] ?? '') !== $n || ($rg !== null && ($s['rg'] ?? '') !== $rg) || !empty($s['r'])) continue;
            if (($efter !== '' && $s['dato'] < $efter) || ($foer !== '' && $s['dato'] > $foer)) continue;
            $tekst = mm_lower(($s['t'] ?? '') . ' ' . ($s['d'] ?? ''));
            $mE = array_values(array_filter($emner, fn($id) => in_array($id, $s['e'] ?? [], true)));
            $mO = array_values(array_filter($o, fn($x) => str_contains($tekst, $x)));
            if ($mE || $mO) $l[] = $s + ['mE' => $mE, 'mO' => $mO];
        }
        usort($l, fn($a, $b) => strcmp($b['dato'], $a['dato'])); // nyeste først
        return array_slice($l, 0, $max);
    };
    $ud = [['slug' => 'ft', 'navn' => 'Folketinget', 'url' => 'folketinget/', 'sager' => $mine('ft')]];
    foreach (mm_regioner_for($niveauer, $kommuner, $pakke) as $r) $ud[] = ['slug' => $r['slug'], 'navn' => $r['navn'], 'url' => $r['url'], 'sager' => $mine('region', $r['slug'])];
    return array_values(array_filter($ud, fn($x) => count($x['sager']) > 0));
}

// ---------- Top og bund ----------
// Designet er farveblokke (Asger 30/11: "pænere opdelinger, eventuelt med blokfarver"): et hoved i Blæk, hver sektion som sin
// egen blok med et farvet bånd (Vin for besluttet, Indigo for det, der kommer, Grafit for bydelen) og lige hårstreger mellem sagerne.
// Toppen: det lyse logo og ugen på Blæk. Blæk, Vin, Indigo og Grafit farves ikke om i mørk tilstand.
// Erhverv har sit eget ordmærke i toppen, alle andre mails avisens
function mm_mail_top(string $emne, string $preheader, int $uge, string $idag, bool $erhverv = false): string {
    $C = MM_C; $S = MM_SANS;
    $navn = $erhverv ? 'erhverv-navn-kalk.png" width="121" height="42" alt="Sagsvagt Erhverv"' : 'navn-kalk.png" width="120" height="26" alt="Sagsvagt"';
    return "<!doctype html>\n"
      . '<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no, date=no, address=no"><title>' . mm_esc($emne) . '</title>' . MM_MOERK_CSS . "</head>\n"
      . "<body style=\"margin:0;padding:0;background:{$C['kalk']};\">\n"
      . '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' . mm_esc($preheader) . "</div>\n"
      . "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['kalk']}\" style=\"background:{$C['kalk']};\"><tr><td align=\"center\" style=\"padding:24px 12px 40px;\">\n"
      . "<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;max-width:600px;\">\n"
      . "<tr><td bgcolor=\"{$C['blaek']}\" style=\"background:{$C['blaek']};border-radius:16px 16px 0 0;padding:28px 28px 0;\">\n"
      . '  <a href="' . MM_SITE . '" style="text-decoration:none;"><img src="' . MM_MAIL . $navn . ' style="display:block;border:0;"></a>' . "\n"
      . "  <p style=\"margin:22px 0 0;font:600 13px/1.4 {$S};color:{$C['lyng']};\">Uge {$uge}, " . mm_esc(mm_dato($idag, true)) . "</p>\n"
      . "</td></tr>\n";
}
// Resten af hovedet: hilsenen og det, der står under den, på samme Blæk-flade med runde hjørner forneden
function mm_mail_hoved(string $navn, string $under = ''): string {
    $C = MM_C; $S = MM_SANS;
    return "<tr><td bgcolor=\"{$C['blaek']}\" style=\"background:{$C['blaek']};border-radius:0 0 16px 16px;padding:10px 28px 28px;\">\n"
      . "  <h1 style=\"margin:0;font:800 32px/1.15 {$S};color:{$C['kalk']};\">God morgen" . ($navn !== '' ? ', ' . mm_esc($navn) : '') . ".</h1>{$under}\n"
      . "</td></tr>\n";
}
// En sektion som blok: farvet bånd med titel og antal, lys flade under. $indhold er rækker (<tr>) til fladen.
function mm_blok(string $farve, string $titel, string $antal, string $indhold): string {
    $C = MM_C; $S = MM_SANS;
    return "<tr><td style=\"padding:16px 0 0;\">\n"
      . "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['kalkLys']}\" style=\"background:{$C['kalkLys']};border-radius:16px;overflow:hidden;\">\n"
      . "<tr><td bgcolor=\"{$farve}\" style=\"background:{$farve};padding:16px 24px;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td style=\"font:800 19px/1.25 {$S};color:{$C['kalk']};\">" . mm_esc($titel) . '</td>'
      . ($antal !== '' ? "<td align=\"right\" style=\"font:600 13px/1.25 {$S};color:{$C['kalk']};white-space:nowrap;\">" . mm_esc($antal) . '</td>' : '') . "</tr></table></td></tr>\n"
      . $indhold . "</table>\n"
      . "</td></tr>\n";
}
// Lige hårstreg mellem to sager i en blok (Rule; i mørk tilstand mm-streg)
const MM_HAARSTREG = '<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#CFC6B8" style="background:#CFC6B8;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>' . "\n";
// Bunden: logosymbolet og den samme tekst centreret på kalk. $afmeld: personligt link til afmelding (api/afmeld.php);
// uden link (fx forhåndsvisning) står redaktionens mail.
function mm_mail_bund(string $modtager, string $afmeld = ''): string {
    $C = MM_C; $S = MM_SANS;
    $link = fn($href, $tekst) => '<a href="' . $href . "\" style=\"display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:{$C['indigo']};\">{$tekst}</a>";
    return "<tr><td align=\"center\" style=\"padding:30px 32px 30px;font:12px/1.6 {$S};color:{$C['muted']};\">\n"
      . '  <img src="' . MM_MAIL . "ikon.png\" width=\"32\" height=\"32\" alt=\"\" style=\"display:block;border:0;margin:0 auto 14px;\">\n"
      . "  Sagsvagt er partineutral og bygger på kommunernes egne dagsordener og referater.<br>\n"
      . '  Sendt til ' . ($modtager !== '' ? mm_esc($modtager) : 'dig') . ", fordi du er skrevet op til Sagsvagt.\n"
      . "  <!-- Linkene på deres egen linje med luft, så de er nemme at ramme med en finger -->\n"
      . '  <br>' . $link('mailto:' . MM_REDAKTION . '?subject=' . rawurlencode('Ret mine emner'), 'Ret dine emner')
      . $link($afmeld !== '' ? mm_esc($afmeld) : 'mailto:' . MM_REDAKTION . '?subject=' . rawurlencode('Afmeld Sagsvagt'), 'Afmeld')
      . $link(MM_SITE . 'privatliv.html', 'Privatliv') . "\n"
      . "</td></tr>\n</table>\n</td></tr></table>\n</body></html>";
}
// Boksen med spørgeskemaet (api/_spoergeskema.php) lige før bunden, til dem, der har brugt Sagsvagt i over en måned
function mm_spoerg_boks(string $link): string {
    $C = MM_C; $S = MM_SANS;
    return "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"background:{$C['lyng']};border-radius:16px;\"><tr><td style=\"padding:22px 24px 24px;\">\n"
      . "  <p style=\"margin:0;font:800 20px/1.25 {$S};color:{$C['blaek']};\">Hvad synes du om Sagsvagt?</p>\n"
      . "  <p style=\"margin:8px 0 16px;font:15px/1.55 {$S};color:{$C['blaek']};\">Du har været med i over en måned. Fortæl os, hvad der virker, og hvad der mangler. 9 korte spørgsmål, ca. 3 minutter.</p>\n"
      . '  <a href="' . mm_esc($link) . "\" style=\"display:inline-block;padding:12px 20px;border-radius:8px;background:{$C['blaek']};color:{$C['kalk']};font:700 15px/1.2 {$S};text-decoration:none;\">Svar på spørgsmålene</a>\n"
      . "</td></tr></table></td></tr>\n";
}
function mm_spoerg_tekst(string $link): string {
    return $link === '' ? '' : "\n\nHVAD SYNES DU OM SAGSVAGT?\n\nDu har været med i over en måned. Fortæl os, hvad der virker, og hvad der mangler. 9 korte spørgsmål, ca. 3 minutter:\n{$link}";
}
// ---------- Linjen om Erhverv (loop #6, Asger 28/12-2026) ----------
// Læsere, der i spørgeskemaet har svaret, at de arbejder i erhverv, får én gang en kort linje om Sagsvagt Erhverv nederst i
// mandagsmailen, med deres første kommune udfyldt i prøven. Kun når Erhverv tager nye kunder (api/_erhverv-aaben.json).
// api/_mandagsmail.php vælger læserne og husker, hvem der har fået linjen (erhverv_henvist).
function mm_erhverv_boks(string $link): string {
    $C = MM_C; $S = MM_SANS; $N = MM_N;
    return "<tr><td style=\"padding:18px 32px 0;\"><p style=\"margin:0;font:15px/1.55 {$S};color:{$N['tx2']};\">Bruger du Sagsvagt i dit arbejde med byggeri eller energi? "
      . '<a href="' . mm_esc($link) . "\" style=\"color:{$C['rosen']};font-weight:700;\">Prøv Sagsvagt Erhverv gratis i 30 dage</a></p></td></tr>\n";
}
function mm_erhverv_tekst(string $link): string {
    return $link === '' ? '' : "\n\nBruger du Sagsvagt i dit arbejde med byggeri eller energi? Prøv Sagsvagt Erhverv gratis i 30 dage:\n{$link}";
}
// ---------- Lanceringen af den færdige Sagsvagt (Asger 6/12-2026) ----------
// "Jeg vil gerne have at der i mandagsmailen lanceres den nye side, lancering af det endelige produkt og et feedback boks."
// Mails til mandagene i vinduet får en lanceringsblok øverst (efter hilsenen) og en feedbackboks i stedet for spørgeskemaet.
// Flyttes lanceringen, så ret datoerne. Boksene findes kun her på serveren (som spørgeskemaet), så forhåndsvisningen i
// Min avis og avis/tjek-mandagsmail.mjs (der bruger uger i oktober) er uændrede.
const MM_LANCERING_FRA = '2026-12-07';
const MM_LANCERING_TIL = '2026-12-07'; // Asger 6/12: lanceringen kommer med i mailen mandag 7/12, ikke igen 14/12
function mm_lancering(string $idag): bool { return $idag >= MM_LANCERING_FRA && $idag <= MM_LANCERING_TIL; }
const MM_NYT = ['Din avis er forsiden: dagens sag, det besluttede og de næste møder i din kommune',
    'Avisen og Min avis i én menu, også på telefonen', 'Nattilstand til aftenlæsningen'];
// Lanceringen: et mørkt kort med kommunen om natten øverst, én tynd overskrift, tre linjer om det nye og én knap
function mm_lancering_blok(string $kort): string {
    $C = MM_C; $S = MM_SANS; $N = MM_N;
    $billede = $kort !== '' ? '<tr><td style="font-size:0;line-height:0;"><a href="' . MM_SITE . '" style="text-decoration:none;"><img src="' . MM_MAIL . 'natkort/' . mm_esc($kort) . '.jpg" width="600" height="220" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;"></a></td></tr>' . "\n" : '';
    $punkt = fn(string $t) => "<tr><td width=\"22\" valign=\"top\" style=\"padding:7px 0 0;\"><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td width=\"8\" height=\"8\" bgcolor=\"{$C['rosen']}\" style=\"background:{$C['rosen']};border-radius:4px;font-size:0;line-height:0;\">&nbsp;</td></tr></table></td>"
        . "<td valign=\"top\" style=\"padding:0 0 10px;font:15px/1.5 {$S};color:{$N['tx2']};\">" . mm_esc($t) . '</td></tr>';
    return "<tr><td style=\"padding:16px 0 0;\">\n"
      . "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$N['flade']}\" style=\"background:{$N['flade']};border-radius:22px 6px;overflow:hidden;\">\n"
      . $billede
      . "<tr><td style=\"padding:28px 24px 30px;\">\n"
      . "  <p style=\"margin:0;font:600 12px/1.4 {$S};color:{$C['rosen']};\">Nyt fra Sagsvagt</p>\n"
      . "  <h2 style=\"margin:8px 0 0;font:300 30px/1.15 {$S};color:{$C['kalkLys']};\">Den nye Sagsvagt er\u{00A0}her</h2>\n"
      . "  <p style=\"margin:14px 0 18px;font:15px/1.55 {$S};color:{$N['tx2']};\">Testperioden er slut, og Sagsvagt er færdig. Når du er logget ind, er din egen avis nu det første, du ser, i et nyt og roligere design.</p>\n"
      . '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' . implode('', array_map($punkt, MM_NYT)) . "</table>\n"
      . '  <p style="margin:16px 0 0;"><a href="' . MM_SITE . "\" style=\"display:inline-block;padding:14px 22px;border-radius:8px;background:{$C['kalkLys']};color:{$C['nat']};font:700 15px/1.2 {$S};text-decoration:none;\">Åbn din avis ›</a></p>\n"
      . "</td></tr></table>\n</td></tr>\n";
}
// Feedbackboksen: hver knap åbner feedbacken i Min avis med vurderingen sat (samme tre som der), så man kun mangler at skrive
// et par ord. Mailprogrammer kan ikke sende formularer, så knapperne er links. Svar på mailen går til redaktionen.
const MM_VURDERING = ['godt' => 'Godt', 'blandet' => 'Blandet', 'daarligt' => 'Dårligt'];
function mm_feedback_boks(): string {
    $C = MM_C; $S = MM_SANS;
    $knap = fn(string $v, string $t, bool $sidst) => '<td width="33%" valign="top" style="padding:0 ' . ($sidst ? 0 : 8) . 'px 0 0;"><a href="' . mm_fra(MM_SITE . "min/?feedback={$v}") . "\" style=\"display:block;padding:14px 4px;border-radius:8px;background:{$C['nat']};color:{$C['kalkLys']};font:700 15px/1.2 {$S};text-align:center;text-decoration:none;\">{$t}</a></td>";
    $k = array_keys(MM_VURDERING);
    return "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['lyng']}\" style=\"background:{$C['lyng']};border-radius:22px 6px;\"><tr><td style=\"padding:28px 24px 26px;\">\n"
      . "  <h2 style=\"margin:0;font:300 26px/1.2 {$S};color:{$C['nat']};\">Hvad synes du om den nye Sagsvagt?</h2>\n"
      . "  <p style=\"margin:10px 0 18px;font:15px/1.55 {$S};color:{$C['nat']};\">Vælg et svar, og skriv et par ord om, hvad der virker, og hvad der mangler.</p>\n"
      . '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' . implode('', array_map(fn($v, $i) => $knap($v, MM_VURDERING[$v], $i === count($k) - 1), $k, array_keys($k))) . "</tr></table>\n"
      . "  <p style=\"margin:16px 0 0;font:12px/1.5 {$S};color:{$C['blaek']};\">Du kan også bare svare på denne mail. Den går direkte til redaktionen.</p>\n"
      . "</td></tr></table></td></tr>\n";
}
function mm_lancering_tekst(): string {
    return "\n\nDEN NYE SAGSVAGT ER HER\n\nTestperioden er slut, og Sagsvagt er færdig. Når du er logget ind, er din egen avis nu det første, du ser, i et nyt og roligere design.\n\n- "
      . implode("\n- ", MM_NYT) . "\n\nÅbn din avis: " . MM_SITE;
}
function mm_feedback_tekst(): string {
    return "\n\nHVAD SYNES DU OM DEN NYE SAGSVAGT?\n\nVælg et svar, og skriv et par ord om, hvad der virker, og hvad der mangler. Du kan også bare svare på denne mail.\n"
      . implode("\n", array_map(fn($v, $t) => "{$t}: " . mm_fra(MM_SITE . "min/?feedback={$v}"), array_keys(MM_VURDERING), MM_VURDERING));
}
function mm_tekst_bund(string $afmeld, bool $ret = true): string {
    if ($afmeld !== '') return "\n\n--\nDu får denne mail, fordi du har skrevet dig op til Sagsvagt.\nAfmeld: {$afmeld}" . ($ret ? "\nRet dine emner: " . MM_REDAKTION : '') . "\n";
    return "\n\n--\nDu får denne mail, fordi du har skrevet dig op til Sagsvagt. " . ($ret ? 'Afmeld eller ret dine emner: ' : 'Afmeld: ') . MM_REDAKTION . "\n";
}

// ---------- Den mørke mail (som i assets/mandagsmail.js) ----------
// Asger 30/11: mørk mail med tynde overskrifter, inspireret af et nyhedsbrev, han fandt på Pinterest. Nat som bund, Mødet-fladen
// i toppen, én lys blok (det besluttede) og mørke blokke til det, der kommer, og bydelen. En mørk mail bliver sjældent farvet om.
// mm_nat() giver hvert element en klasse ud fra dets egne farver, og MM_NAT_CSS sætter de samme farver igen i mørk tilstand og der,
// hvor Outlook har farvet om. mm_mail_top, mm_mail_bund og mm_moerk ovenfor bruges stadig af Erhverv-, tips- og systemmails.
const MM_N = ['flade' => '#16171E', 'flade2' => '#1D1E26', 'haar' => '#2E2F38', 'tx2' => '#C9C4BC', 'mu' => '#A29CA3'];
const MM_NAT_CSS = '<style>@font-face{font-family:Montserrat;font-style:normal;font-weight:300 800;src:url(https://sagsvagt.dk/assets/fonts/montserrat-latin.woff2) format("woff2")}:root{color-scheme:light dark;supported-color-schemes:light dark}@media (prefers-color-scheme:dark){.mn-bg{background-color:#0E0F14!important}.mn-f{background-color:#16171E!important}.mn-f2{background-color:#1D1E26!important}.mn-h{background-color:#2E2F38!important}.mn-l{background-color:#EEE8DE!important}.mn-r{background-color:#CFC6B8!important}.mn-ly{background-color:#B7BBD8!important}.mn-ro{background-color:#DCA9A5!important}.mn-v{background-color:#8A2430!important}.mn-tn{color:#0E0F14!important}.mn-tb{color:#3E3B40!important}.mn-tm{color:#56535A!important}.mn-tv{color:#8A2430!important}.mn-ti{color:#28377A!important}.mn-tk{color:#EEE8DE!important}.mn-t2{color:#C9C4BC!important}.mn-tu{color:#A29CA3!important}.mn-tr{color:#DCA9A5!important}.mn-tl{color:#B7BBD8!important}.mn-tbl{color:#0C1430!important}.mn-kn{border-color:#0E0F14!important}.mn-kk{border-color:#EEE8DE!important}}[data-ogsb] .mn-bg{background-color:#0E0F14!important}[data-ogsb] .mn-f{background-color:#16171E!important}[data-ogsb] .mn-f2{background-color:#1D1E26!important}[data-ogsb] .mn-h{background-color:#2E2F38!important}[data-ogsb] .mn-l{background-color:#EEE8DE!important}[data-ogsb] .mn-r{background-color:#CFC6B8!important}[data-ogsb] .mn-ly{background-color:#B7BBD8!important}[data-ogsb] .mn-ro{background-color:#DCA9A5!important}[data-ogsb] .mn-v{background-color:#8A2430!important}[data-ogsc] .mn-tn{color:#0E0F14!important}[data-ogsc] .mn-tb{color:#3E3B40!important}[data-ogsc] .mn-tm{color:#56535A!important}[data-ogsc] .mn-tv{color:#8A2430!important}[data-ogsc] .mn-ti{color:#28377A!important}[data-ogsc] .mn-tk{color:#EEE8DE!important}[data-ogsc] .mn-t2{color:#C9C4BC!important}[data-ogsc] .mn-tu{color:#A29CA3!important}[data-ogsc] .mn-tr{color:#DCA9A5!important}[data-ogsc] .mn-tl{color:#B7BBD8!important}[data-ogsc] .mn-tbl{color:#0C1430!important}[data-ogsc] .mn-kn{border-color:#0E0F14!important}[data-ogsc] .mn-kk{border-color:#EEE8DE!important}</style>';
const MM_NAT_BG = ['#0E0F14' => 'mn-bg', '#16171E' => 'mn-f', '#1D1E26' => 'mn-f2', '#2E2F38' => 'mn-h', '#EEE8DE' => 'mn-l', '#CFC6B8' => 'mn-r', '#B7BBD8' => 'mn-ly', '#DCA9A5' => 'mn-ro', '#8A2430' => 'mn-v'];
const MM_NAT_FG = ['#0E0F14' => 'mn-tn', '#3E3B40' => 'mn-tb', '#56535A' => 'mn-tm', '#8A2430' => 'mn-tv', '#28377A' => 'mn-ti', '#EEE8DE' => 'mn-tk', '#C9C4BC' => 'mn-t2', '#A29CA3' => 'mn-tu', '#DCA9A5' => 'mn-tr', '#B7BBD8' => 'mn-tl', '#0C1430' => 'mn-tbl'];
const MM_NAT_KANT = ['#0E0F14' => 'mn-kn', '#EEE8DE' => 'mn-kk'];
function mm_nat(string $html): string {
    return preg_replace_callback('/ style="([^"]*)"/', function (array $m): string {
        $s = $m[1];
        $bg = preg_match('/(?:^|;)background(?:-color)?:(#[0-9A-F]{6})/', $s, $x) ? $x[1] : '';
        $fg = preg_match('/(?:^|;)color:(#[0-9A-F]{6})/', $s, $x) ? $x[1] : '';
        $kant = preg_match('/(?:^|;)border:[^;]*(#[0-9A-F]{6})/', $s, $x) ? $x[1] : '';
        $k = array_values(array_filter([MM_NAT_BG[$bg] ?? '', MM_NAT_FG[$fg] ?? '', MM_NAT_KANT[$kant] ?? '']));
        return ($k ? ' class="' . implode(' ', $k) . '"' : '') . $m[0];
    }, $html);
}
// Farverne i en lys og en mørk blok
const MM_LYS = ['tx' => '#0E0F14', 't2' => '#3E3B40', 'mu' => '#56535A', 'besl' => '#8A2430', 'kom' => '#28377A', 'link' => '#28377A', 'for' => '#0E0F14', 'undl' => '#CFC6B8'];
const MM_MRK = ['tx' => '#EEE8DE', 't2' => '#C9C4BC', 'mu' => '#A29CA3', 'besl' => '#DCA9A5', 'kom' => '#B7BBD8', 'link' => '#DCA9A5', 'for' => '#EEE8DE', 'undl' => '#2E2F38'];
// Toppen: Mødet-fladen (Blæk, hvis billedet ikke vises) med logoet og ugen og derunder modtagerens kommune om natten som et
// billede over hele kommunen med kommunegrænsen (avis/kommunekort.mjs). Kortet står ikke bag teksten, så overskriften kan læses.
// mm_nat_hoved lukker den samme flade.
function mm_nat_top(string $emne, string $preheader, int $uge, string $idag, string $kort = ''): string {
    $C = MM_C; $S = MM_SANS; $M = MM_MAIL; $bg = $M . 'moedet.jpg';
    return "<!doctype html>\n"
      . '<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no, date=no, address=no"><title>' . mm_esc($emne) . '</title>' . MM_NAT_CSS . "</head>\n"
      . "<body style=\"margin:0;padding:0;background:{$C['nat']};\">\n"
      . '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' . mm_esc($preheader) . "</div>\n"
      . "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['nat']}\" style=\"background:{$C['nat']};\"><tr><td align=\"center\" style=\"padding:24px 12px 40px;\">\n"
      . "<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;max-width:600px;\">\n"
      . "<tr><td bgcolor=\"{$C['blaek']}\" background=\"{$bg}\" style=\"background:{$C['blaek']} url({$bg}) center/cover no-repeat;border-radius:22px 6px;padding:28px 28px 30px;\">\n"
      . '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle"><a href="' . MM_SITE . '" style="text-decoration:none;"><img src="' . $M . 'navn-kalk.png" width="120" height="26" alt="Sagsvagt" style="display:block;border:0;"></a></td>'
      . "<td align=\"right\" valign=\"middle\" style=\"font:600 12px/1.45 {$S};color:{$C['lyng']};\">Uge {$uge}<br>" . mm_esc(mm_stor(mm_dato($idag, true))) . "</td></tr></table>\n"
      . ($kort !== '' ? '  <img src="' . $M . "kommunekort/{$kort}.jpg\" width=\"544\" height=\"199\" alt=\"Kort over kommunen\" style=\"display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:14px 4px;margin:24px 0 0;\">\n" : '');
}
// Hilsenen og den store, tynde overskrift. Uden titel er hilsenen overskriften.
function mm_nat_hoved(string $hilsen, string $titel = '', string $under = ''): string {
    $C = MM_C; $S = MM_SANS;
    return ($titel !== ''
        ? "  <p style=\"margin:34px 0 0;font:600 15px/1.4 {$S};color:{$C['kalkLys']};\">" . mm_esc($hilsen) . "</p>\n"
          . "  <h1 style=\"margin:10px 0 0;font:300 34px/1.15 {$S};color:{$C['kalkLys']};\">" . mm_esc($titel) . '</h1>'
        : "  <h1 style=\"margin:34px 0 0;font:300 34px/1.15 {$S};color:{$C['kalkLys']};\">" . mm_esc($hilsen) . '</h1>')
      . "{$under}\n</td></tr>\n";
}
// En sektion som blok: lys (kalk) eller mørk flade, tynd overskrift og antal. $label: det revne vin-mærkat over overskriften
// (mailens ene collage-greb). $ikon: et lille ikon over overskriften. $indhold er rækker (<tr>) til blokken.
function mm_nat_blok(bool $lys, string $titel, string $antal, string $indhold, string $label = '', string $ikon = ''): string {
    $C = MM_C; $S = MM_SANS; $N = MM_N; $M = MM_MAIL;
    $bg = $lys ? $C['kalkLys'] : $N['flade'];
    return "<tr><td style=\"padding:16px 0 0;\">\n"
      . "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$bg}\" style=\"background:{$bg};border-radius:22px 6px;overflow:hidden;\">\n"
      . '<tr><td style="padding:30px 24px 4px;">'
      . ($ikon !== '' ? '<img src="' . $ikon . '" width="32" height="32" alt="" style="display:block;border:0;margin:0 0 14px;">' : '')
      . ($label !== '' ? "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td background=\"{$M}label-vin.png\" style=\"background:url({$M}label-vin.png) center/100% 100% no-repeat;padding:8px 16px 9px 14px;font:700 12px/1 {$S};color:{$C['kalkLys']};\">" . mm_esc($label) . '</td></tr></table>' : '') . "\n"
      . '  <h2 style="margin:' . ($label !== '' ? 14 : 0) . "px 0 0;font:300 28px/1.15 {$S};color:" . ($lys ? $C['nat'] : $C['kalkLys']) . ';">' . mm_esc($titel) . '</h2>'
      . ($antal !== '' ? "<p style=\"margin:6px 0 0;font:600 12px/1.4 {$S};color:" . ($lys ? $C['muted'] : $N['mu']) . ';">' . mm_esc($antal) . '</p>' : '') . "\n"
      . "</td></tr>\n"
      . $indhold . "</table>\n"
      . "</td></tr>\n";
}
// Lige hårstreg mellem to sager i en blok
function mm_nat_haar(bool $lys): string {
    $f = $lys ? MM_C['rule'] : MM_N['haar'];
    return "<tr><td style=\"padding:0 24px;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td height=\"1\" bgcolor=\"{$f}\" style=\"background:{$f};font-size:0;line-height:0;\">&nbsp;</td></tr></table></td></tr>\n";
}
// "Og N sager mere": linket skal kunne åbnes uden login. Har man skrevet sig op med kun sin e-mail, har man ingen adgangskode,
// og min/#sager er bag login. Én sag mere: selve sagen. Flere: emnesiden for den første af dem i dens kommune (emne/ i
// København, ellers kommune/<slug>/emne/), som også er åben. Uden emne eller kommune: den første sag.
function mm_flere_link(array $rest, callable $linkTil): string {
    $s = $rest[0];
    $e = (string)(($s['mE'] ?? [])[0] ?? ($s['e'] ?? [])[0] ?? '');
    if (count($rest) === 1 || $e === '' || empty($s['ks'])) return $linkTil($s);
    return mm_fra(MM_SITE . ($s['ks'] === 'koebenhavn' ? '' : "kommune/{$s['ks']}/") . "emne/{$e}.html");
}
// "Og N sager mere" som knap med streg (8 px hjørner). $rest: sagerne, der ikke er plads til
function mm_nat_flere(bool $lys, array $rest, callable $linkTil): string {
    $f = $lys ? MM_C['nat'] : MM_C['kalkLys']; $S = MM_SANS; $n = count($rest);
    return "<tr><td style=\"padding:4px 24px 28px;\"><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td style=\"border:1px solid {$f};border-radius:8px;\"><a href=\"" . mm_esc(mm_flere_link($rest, $linkTil)) . "\" style=\"display:inline-block;padding:14px 20px;font:700 15px/1 {$S};color:{$f};text-decoration:none;\">Og {$n} " . ($n === 1 ? 'sag' : 'sager') . " mere om dine emner ›</a></td></tr></table></td></tr>\n";
}
// Bunden på Nat: logosymbolet og den samme tekst centreret
function mm_nat_bund(string $modtager, string $afmeld = ''): string {
    $C = MM_C; $S = MM_SANS; $N = MM_N;
    $link = fn($href, $tekst) => '<a href="' . $href . "\" style=\"display:inline-block;padding:12px 9px;line-height:20px;font-weight:600;color:{$C['rosen']};\">{$tekst}</a>";
    return "<tr><td align=\"center\" style=\"padding:34px 32px 30px;font:12px/1.6 {$S};color:{$N['mu']};\">\n"
      . '  <img src="' . MM_MAIL . "ikon.png\" width=\"32\" height=\"32\" alt=\"\" style=\"display:block;border:0;margin:0 auto 14px;\">\n"
      . "  Sagsvagt er partineutral og bygger på kommunernes egne dagsordener og referater.<br>\n"
      . '  Sendt til ' . ($modtager !== '' ? mm_esc($modtager) : 'dig') . ", fordi du er skrevet op til Sagsvagt.\n"
      . "  <!-- Linkene på deres egen linje med luft, så de er nemme at ramme med en finger -->\n"
      . '  <br>' . $link('mailto:' . MM_REDAKTION . '?subject=' . rawurlencode('Ret mine emner'), 'Ret dine emner')
      . $link($afmeld !== '' ? mm_esc($afmeld) : 'mailto:' . MM_REDAKTION . '?subject=' . rawurlencode('Afmeld Sagsvagt'), 'Afmeld')
      . $link(mm_fra(MM_SITE . 'privatliv.html'), 'Privatliv') . "\n"
      . "</td></tr>\n</table>\n</td></tr></table>\n</body></html>";
}

// ---------- Mailen (lavMandagsmail) ----------
function mm_lav_mandagsmail(array $data, array $profil, string $idag, string $modtager = '', string $afmeld = '', string $logo = MM_MAIL . 'logo.png', string $spoerg = '', string $erhverv = '', string $stadig = ''): array {
    $C = MM_C; $S = MM_SANS; $N = MM_N;
    $v = mm_vaelg_sager($data, $profil, $idag);
    $uge = mm_ugenr($idag);
    $linkTil = fn($s) => mm_fra(MM_SITE . $s['url']);
    $ks = [];
    foreach ($data['sager'] as $s) if (!empty($s['ks'])) $ks[$s['ks']] = true;
    $flere = count($ks) > 1;
    $hvorSag = fn($s) => mm_hvor($s['u']) . ($flere && !empty($s['kn']) && !str_contains($s['u'], $s['kn']) ? ', ' . $s['kn'] : '');
    $nB = count($v['besluttet']) + $v['flereBesluttet']; $nK = count($v['kommer']) + $v['flereKommer'];
    $navn = trim((string)($profil['navn'] ?? ''));
    $tal = fn(int $n, string $en, string $fl) => ($n === 0 ? 'Ingen' : (string)$n) . ' ' . ($n === 1 ? $en : $fl);
    $dele = array_values(array_filter([$nB ? $tal($nB, 'beslutning', 'beslutninger') : '', $nK ? $tal($nK, 'sag', 'sager') . ' på vej' : '']));
    $emne = $dele ? "Uge {$uge}: " . implode(' og ', $dele) . ' om dine emner' : "Uge {$uge}: Ingen nye sager om dine emner";
    // Lanceringsugen: nyheden står først i emnelinjen
    $lancer = mm_lancering($idag);
    if ($lancer) $emne = 'Den nye Sagsvagt er her · ' . $emne;
    $top = $v['besluttet'][0] ?? $v['kommer'][0] ?? null;
    $preheader = $top ? $top['t'] . ($nB + $nK > 1 ? ' og ' . ($nB + $nK === 2 ? 'én sag' : ($nB + $nK - 1) . ' sager') . ' mere' : '') . '.' : 'Der er ingen nye sager om dine emner i denne uge.';

    $stemmer = fn($s) => !empty($s['tal']['undlod']) ? ' <b style="white-space:nowrap;">' . $s['tal']['undlod'] . ' undlod.</b>' : '';
    // Afstemningen som bjælke, neutral som på sitet: for i blokkens tekstfarve, imod i sten, undlod i stregfarven
    $afst = function (array $s, array $P) use ($C, $S): string {
        $t = $s['tal'] ?? null; $ialt = $t ? $t['for'] + $t['imod'] + ($t['undlod'] ?? 0) : 0;
        if ($s['st'] !== 'besluttet' || !$ialt) return '';
        $dele = array_values(array_filter([[$t['for'], $P['for']], [$t['imod'], $C['sten']], [$t['undlod'] ?? 0, $P['undl']]], fn($d) => $d[0] > 0));
        return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:240px;margin:12px 0 0;border-radius:5px;overflow:hidden;"><tr>'
          . implode('<td width="2" style="font-size:0;line-height:0;">&nbsp;</td>', array_map(fn($d) => '<td width="' . (int)round(100 * $d[0] / $ialt) . "%\" height=\"4\" bgcolor=\"{$d[1]}\" style=\"background:{$d[1]};font-size:0;line-height:0;\">&nbsp;</td>", $dele)) . "</tr></table>\n"
          . "  <p style=\"margin:6px 0 0;font:12px/1.4 {$S};color:{$P['mu']};\"><b style=\"color:{$P['tx']};\">{$t['for']}</b> for · <b style=\"color:{$P['tx']};\">{$t['imod']}</b> imod" . (!empty($t['undlod']) ? " · <b style=\"color:{$P['tx']};\">{$t['undlod']}</b> undlod" : '') . '</p>';
    };

    // Beslutningen, som den står i mailen: udfaldet, ellers kommunens beslutningstekst. Tom, når der ikke står andet end
    // udvalget og et udsagnsord (mm_tom_beslutning), så mailen aldrig skriver "Beslutning: Teknik- og Miljøudvalget beslutter."
    $beslutning = function (array $s): string {
        $ud = (string)($s['ud'] ?? ''); $kb = (string)($s['kb'] ?? '');
        if ($s['st'] !== 'besluttet' || mm_tom_beslutning($ud !== '' ? $ud : $kb)) return '';
        return $ud !== '' ? $ud : mm_klip($kb, 220);
    };
    // Status og sted over overskriften
    $status = fn(array $s, bool $lang, array $P) => $s['st'] === 'besluttet' ? "<span style=\"color:{$P['besl']};font-weight:700;\">Besluttet " . mm_kort($s['dato']) . '</span>'
        : ($s['st'] === 'kommer' ? "<span style=\"color:{$P['kom']};font-weight:700;\">" . mm_esc(mm_stor(mm_dato($s['dato'], true))) . '</span>'
        : '<span style="font-weight:700;">Behandlet ' . mm_kort($s['dato']) . '</span>');
    // Links som tekst med pil i stedet for knapper
    $mere = fn(array $s, string $t, array $P) => '<p style="margin:12px 0 0;"><a href="' . mm_esc($linkTil($s)) . "\" style=\"font:700 15px/1.4 {$S};color:{$P['link']};text-decoration:none;\">{$t} ›</a></p>";
    // Kort sag: en lille emnetegning til venstre, derefter status, overskrift og afstemningen. Billede og overskrift er linket.
    $kortSag = function (array $s, array $P) use ($S, $linkTil, $hvorSag, $afst, $status): string {
        return "<tr><td style=\"padding:20px 24px;\">\n"
          . '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="88" valign="top" style="padding:3px 16px 0 0;"><a href="' . mm_esc($linkTil($s)) . '" style="text-decoration:none;"><img src="' . mm_billede($s) . '" width="88" height="50" alt="" style="display:block;width:88px;height:50px;border:0;border-radius:8px 2px;"></a></td><td valign="top">' . "\n"
          . "  <p style=\"margin:0 0 6px;font:600 12px/1.45 {$S};color:{$P['mu']};\">" . $status($s, false, $P) . ' · ' . mm_esc($hvorSag($s)) . "</p>\n"
          . '  <a href="' . mm_esc($linkTil($s)) . "\" style=\"font:700 15px/1.4 {$S};color:{$P['tx']};text-decoration:none;\">" . mm_esc(mm_klip($s['t'], 100)) . '</a>' . $afst($s, $P) . "\n"
          . "  </td></tr></table>\n"
          . '</td></tr>';
    };
    // Den store sag: emnetegningen øverst i blokken, derefter status, overskrift og beslutningen (eller resuméet, hvis der ikke er en)
    $sag = function (array $s, array $P) use ($S, $linkTil, $hvorSag, $stemmer, $afst, $status, $mere, $beslutning): string {
        $ud = $s['ud'] ?? ''; $bt = $beslutning($s);
        $besl = $bt !== ''
            ? "<p style=\"margin:12px 0 0;font:15px/1.5 {$S};color:{$P['tx']};\"><b style=\"color:{$P['besl']};\">Beslutning:</b> " . mm_esc($bt) . ($ud ? $stemmer($s) : '') . '</p>' : '';
        return "<tr><td style=\"padding:20px 24px 22px;\">\n"
          . '  <a href="' . mm_esc($linkTil($s)) . '" style="text-decoration:none;"><img src="' . mm_billede($s) . "\" width=\"552\" height=\"310\" alt=\"\" style=\"display:block;width:100%;max-width:552px;height:auto;border:0;border-radius:14px 4px;\"></a>\n"
          . "  <p style=\"margin:18px 0 6px;font:600 12px/1.45 {$S};color:{$P['mu']};\">" . $status($s, true, $P) . ' · ' . mm_esc($hvorSag($s)) . "</p>\n"
          . '  <a href="' . mm_esc($linkTil($s)) . "\" style=\"font:700 19px/1.3 {$S};color:{$P['tx']};text-decoration:none;\">" . mm_esc(mm_klip($s['t'], 120)) . "</a>\n"
          . '  ' . ($besl !== '' ? $besl : (!empty($s['d']) ? "<p style=\"margin:10px 0 0;font:15px/1.55 {$S};color:{$P['t2']};\">" . mm_esc(mm_klip($s['d'], 120)) . '</p>' : '')) . $afst($s, $P) . "\n"
          . '  ' . $mere($s, 'Læs hele sagen', $P) . "\n"
          . '</td></tr>';
    };
    // fuld: den første sag vises stort (bydelen vises kun kort); en lige hårstreg mellem sagerne; "flere" som knap nederst
    $sektion = function (bool $lys, string $titel, array $liste, array $rest, bool $fuld = true, string $top = '', string $label = '', string $ikon = '') use ($sag, $kortSag, $linkTil): string {
        if (!$liste) return '';
        $P = $lys ? MM_LYS : MM_MRK;
        $h = $top;
        foreach (array_values($liste) as $i => $s) $h .= ($i > 0 ? mm_nat_haar($lys) : '') . (($i === 0 && $fuld) ? $sag($s, $P) : $kortSag($s, $P));
        if ($rest) $h .= mm_nat_flere($lys, $rest, $linkTil);
        return mm_nat_blok($lys, $titel, '', $h, $label, $ikon);
    };

    // Folketinget og læserens region(er): et mørkt afsnit hver efter kommunens sager. Linkene går til Sagsvagts egne sider
    // (url), aldrig til Folketingets eller regionens. Under Folketinget står forslagets nummer ("L 100") i stedet for udvalget,
    // og udfaldet ("vedtaget") får stort begyndelsesbogstav, når det står alene i tekstudgaven.
    $kommunerNu = $profil['kommuner'] ?? [];
    if (!$kommunerNu) { foreach ($data['sager'] as $s) if (!empty($s['ks'])) $kommunerNu[$s['ks']] = $s['ks']; $kommunerNu = array_values($kommunerNu); }
    $niveauer = array_map(fn($n) => ['sager' => array_map(fn($s) => (($s['n'] ?? '') === 'ft' && !empty($s['nr']) ? ['u' => $s['nr']] : []) + (!empty($s['ud']) ? ['ud' => mm_stor((string)$s['ud'])] : []) + $s, $n['sager'])] + $n,
        mm_vaelg_niveauer($data['niveauer'] ?? [], $v['emner'], $v['ord'], $kommunerNu, (string)($profil['pakke'] ?? 'gratis'), MM_NIVEAU_VIS, $idag, MM_NIVEAU_FRA, MM_NIVEAU_TIL));

    $liste = fn(array $l) => count($l) > 1 ? implode(', ', array_slice($l, 0, -1)) . ' og ' . $l[count($l) - 1] : ($l[0] ?? '');
    $ingen = !$v['besluttet'] && !$v['kommer'] && !$v['bydel'];
    $bydelNavn = mm_hvor((string)($profil['bydel'] ?? ''));
    // Ugen der kommer i den mørke dagsordensblok: fem dage som små felter, dagene med sager i Lyng
    $UGEDAG = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn']; $UGEDAG_LANG = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
    $fem = [];
    for ($i = 0; $i < 5; $i++) {
        $t = mm_dag($idag) + $i * 86400; $iso = gmdate('Y-m-d', $t); $w = (int)gmdate('N', $t) - 1;
        $l = array_values(array_filter($v['alleKommer'], fn($s) => $s['dato'] === $iso));
        $fem[] = ['kort' => $UGEDAG[$w], 'lang' => $UGEDAG_LANG[$w], 'nr' => (int)gmdate('j', $t), 'n' => count($l), 'udvalg' => array_values(array_unique(array_map(fn($s) => mm_hvor($s['u']), $l)))];
    }
    $harDage = array_values(array_filter($fem, fn($d) => $d['n'] > 0));
    $farve = fn(array $d) => $d['n'] ? $C['blaek'] : $N['mu'];
    $kalender = $harDage ? "<tr><td style=\"padding:20px 24px 20px;\">\n"
      . '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' . implode('', array_map(fn($d, $i) => '<td width="20%" valign="top" style="padding:0 ' . ($i < 4 ? 6 : 0) . 'px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="' . ($d['n'] ? $C['lyng'] : $N['flade2']) . '" style="padding:9px 2px 10px;border-radius:8px;background:' . ($d['n'] ? $C['lyng'] : $N['flade2']) . ";\">\n"
        . "    <p style=\"margin:0;font:600 12px/1.3 {$S};color:" . $farve($d) . ";\">{$d['kort']}</p>\n"
        . "    <p style=\"margin:2px 0 0;font:700 19px/1.2 {$S};color:" . $farve($d) . ";\">{$d['nr']}</p>\n"
        . "    <p style=\"margin:2px 0 0;font:600 12px/1.3 {$S};color:" . $farve($d) . ';">' . ($d['n'] ? $d['n'] . ' ' . ($d['n'] === 1 ? 'sag' : 'sager') : '&ndash;') . "</p>\n"
        . '  </td></tr></table></td>', $fem, array_keys($fem))) . "</tr></table>\n"
      . "</td></tr>\n" . mm_nat_haar(false) : '';
    // Ugens tal i toppen: to mørke felter med tallet i Rosen (besluttet) og Lyng (på vej)
    $felter = array_values(array_filter([[$nB, $nB === 1 ? 'beslutning' : 'beslutninger', $C['rosen']], [$nK, ($nK === 1 ? 'sag' : 'sager') . ' på vej', $C['lyng']]], fn($f) => $f[0] > 0));
    $ugensTal = $felter ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;"><tr>' . implode('', array_map(fn($f, $i) => '<td width="50%" valign="top" style="padding:0 ' . ($i < count($felter) - 1 ? 8 : 0) . 'px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="' . $N['flade2'] . '" style="background:' . $N['flade2'] . ";border-radius:8px;padding:16px 18px 15px;\">\n"
        . "    <p style=\"margin:0;font:300 40px/1 {$S};color:{$f[2]};\">{$f[0]}</p>\n"
        . "    <p style=\"margin:8px 0 0;font:600 12px/1.35 {$S};color:{$C['kalkLys']};\">" . mm_esc($f[1]) . "</p>\n"
        . '  </td></tr></table></td>', $felter, array_keys($felter))) . '</tr></table>' : '';
    $titel = $dele ? mm_stor(implode(' og ', $dele)) . ' om dine emner' : ($ingen ? 'Ingen nye sager om dine emner i denne uge' : 'Nyt fra ' . $bydelNavn);
    $under = ($ingen ? "\n  <p style=\"margin:12px 0 0;font:15px/1.55 {$S};color:{$N['tx2']};\">Vi holder øje og skriver, når der sker noget.</p>" : '')
      . ($ugensTal !== '' ? "\n  " . $ugensTal : '');
    // Kommunen i toppen: den første, modtageren følger
    $kort = (string)($profil['kommuner'][0] ?? '');
    if ($kort === '') foreach ($data['sager'] as $s) if (!empty($s['ks'])) { $kort = (string)$s['ks']; break; }
    $html = mm_nat_top($emne, $preheader, $uge, $idag, $kort) . mm_nat_hoved('God morgen' . ($navn !== '' ? ', ' . $navn : '') . '.', $ugensTal !== '' ? '' : $titel, $under)
      . ($stadig !== '' ? mm_stadig_boks($stadig) : '')
      . ($lancer ? mm_lancering_blok($kort) : '')
      . $sektion(true, $v['dage'] === 7 ? 'Besluttet i ugen der gik' : 'Besluttet de seneste to uger', $v['besluttet'], array_slice($v['alleSket'], MM_VIS), true, '', '', MM_MAIL . 'besluttet.png')
      . $sektion(false, 'Det skal de tage stilling til', $v['kommer'], array_slice($v['alleKommer'], MM_VIS), true, $kalender, 'De næste to uger')
      . $sektion(false, 'Fra ' . $bydelNavn, $v['bydel'], [], false, '', '', MM_MAIL . 'bydel-moerk.png')
      . implode('', array_map(fn($n) => $sektion(false, $n['navn'], $n['sager'], [], false), $niveauer))
      . ($lancer ? mm_feedback_boks() : ($spoerg !== '' ? mm_spoerg_boks($spoerg) : ''))
      . ($erhverv !== '' ? mm_erhverv_boks($erhverv) : '')
      . mm_nat_bund($modtager, $afmeld);

    // Ren tekst til mailprogrammer, der ikke viser HTML
    $linje = function (array $s) use ($hvorSag, $linkTil, $beslutning): string {
        $ud = $s['ud'] ?? ''; $bt = $beslutning($s);
        return '- ' . $s['t'] . "\n  " . ($s['st'] === 'besluttet' ? 'Besluttet ' . mm_kort($s['dato']) : ($s['st'] === 'kommer' ? 'På dagsordenen ' . mm_kort($s['dato']) : 'Behandlet ' . mm_kort($s['dato'])))
          . ', ' . $hvorSag($s)
          . ($bt !== '' ? "\n  " . $bt . ($ud && !empty($s['tal']) ? " {$s['tal']['for']} for, {$s['tal']['imod']} imod." : '') : '')
          . "\n  " . $linkTil($s);
    };
    $del = fn(string $t, array $l) => $l ? "\n\n" . mb_strtoupper($t) . "\n\n" . implode("\n\n", array_map($linje, $l)) : '';
    $tekst = "Sagsvagt, uge {$uge}\n\nGod morgen" . ($navn !== '' ? ", {$navn}" : '') . '.' . ($ingen ? ' Der er ingen nye sager om dine emner i denne uge.' : '')
      . mm_stadig_tekst($stadig) . ($lancer ? mm_lancering_tekst() : '') . $del('Besluttet', $v['besluttet']) . $del('På dagsordenen de næste to uger', $v['kommer']) . $del('Fra ' . $bydelNavn, $v['bydel'])
      . implode('', array_map(fn($n) => $del($n['navn'], $n['sager']), $niveauer))
      . ($lancer ? mm_feedback_tekst() : mm_spoerg_tekst($spoerg)) . mm_erhverv_tekst($erhverv) . mm_tekst_bund($afmeld);

    return ['emne' => $emne, 'preheader' => $preheader, 'html' => mm_nat($html), 'tekst' => $tekst,
        'antal' => ['besluttet' => $nB, 'kommer' => $nK, 'bydel' => count($v['bydel']), 'niveauer' => array_sum(array_map(fn($n) => count($n['sager']), $niveauer))]];
}

// ---------- Ventelistemailen (lavVentemail) ----------
function mm_lav_ventemail(array $kommuner, array $aabne, string $idag, string $navn = '', string $modtager = '', string $afmeld = '', string $logo = MM_MAIL . 'logo.png', string $spoerg = ''): array {
    $C = MM_C; $S = MM_SANS;
    $uge = mm_ugenr($idag);
    $liste = fn(array $l) => count($l) > 1 ? implode(', ', array_slice($l, 0, -1)) . ' og ' . end($l) : ($l[0] ?? '');
    $hvem = $liste($kommuner);
    $emne = $hvem !== '' ? "Uge {$uge}: Sagsvagt er på vej til {$hvem}" : "Uge {$uge}: Hvilken kommune vil du følge?";
    $preheader = $hvem !== '' ? "Vi giver besked, så snart {$hvem} er åben." : 'Svar på mailen med din kommune, så kommer den i køen.';
    $delLink = MM_SITE . 'vagt.html?fra=mandagsmail' . (isset($kommuner[0]) ? '&kommune=' . rawurlencode($kommuner[0]) : '') . '#tilmeld';
    $p = fn(string $t) => "<p style=\"margin:12px 0 0;font:15px/1.55 {$S};color:{$C['brod']};\">{$t}</p>";
    // Hvor langt vi er: et stort tal og en bjælke i stedet for en liste, der vokser med hver ny kommune
    $IALT = 98; $n = count($aabne); $pct = (int)round(100 * $n / $IALT);
    $fremdrift = $aabne ? "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:22px 0 0;\">\n"
      . "  <tr><td style=\"padding:0 0 8px;font:700 12px/1.4 {$S};color:{$C['nat']};\"><span style=\"font:300 34px/1.1 {$S};color:{$C['vin']};\">{$n}</span> af {$IALT} kommuner er åbne</td></tr>\n"
      . "  <tr><td style=\"font-size:0;line-height:0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"border-radius:5px;overflow:hidden;\"><tr><td width=\"{$pct}%\" height=\"10\" bgcolor=\"{$C['vin']}\" style=\"background:{$C['vin']};font-size:0;line-height:0;\">&nbsp;</td><td height=\"10\" bgcolor=\"{$C['rule']}\" style=\"background:{$C['rule']};font-size:0;line-height:0;\">&nbsp;</td></tr></table></td></tr>\n"
      . "  <tr><td style=\"padding:8px 0 0;font:12px/1.5 {$S};color:{$C['muted']};\"><a href=\"" . mm_fra(MM_SITE . 'kommune/') . "\" style=\"display:inline-block;padding:12px 0;color:{$C['indigo']};font-weight:600;\">Se de åbne kommuner</a></td></tr>\n"
      . '</table>' : '';
    $titel = $hvem !== '' ? "Sagsvagt er på vej til {$hvem}" : 'Hvilken kommune vil du følge?';
    $html = mm_nat_top($emne, $preheader, $uge, $idag) . mm_nat_hoved('God morgen' . ($navn !== '' ? ', ' . $navn : '') . '.', $titel) . "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['kalkLys']}\" style=\"background:{$C['kalkLys']};border-radius:22px 6px;\"><tr><td style=\"padding:16px 24px 28px;\">\n"
      . '  ' . ($hvem !== ''
        ? $p("Sagsvagt er endnu ikke åben i <b style=\"color:{$C['nat']};\">" . mm_esc($hvem) . '</b>. Vi åbner kommune for kommune, der hvor flest skriver sig op, og du får besked, så snart ' . mm_esc($hvem) . ' er med.')
        : $p('Du har ikke skrevet, hvilken kommune du vil følge. Svar på denne mail med navnet på din kommune, så sætter vi den i køen.')) . "\n"
      . "  {$fremdrift}\n"
      . '  ' . ($hvem !== '' ? '<p style="margin:20px 0 0;"><a href="' . mm_esc($delLink) . "\" style=\"display:inline-block;padding:14px 20px;border-radius:8px;background:{$C['nat']};color:{$C['kalk']};font:700 15px/1.2 {$S};text-decoration:none;\">Del Sagsvagt med en nabo</a></p>\n"
        . "  <p style=\"margin:10px 0 0;font:12px/1.5 {$S};color:{$C['muted']};\">Jo flere fra " . mm_esc($hvem) . ', der skriver sig op, jo før åbner vi.</p>' : '') . "\n"
      . '</td></tr></table></td></tr>' . ($spoerg !== '' ? mm_spoerg_boks($spoerg) : '') . mm_nat_bund($modtager, $afmeld);
    $tekst = "Sagsvagt, uge {$uge}\n\nGod morgen" . ($navn !== '' ? ", {$navn}" : '') . ".\n\n"
      . ($hvem !== '' ? "Sagsvagt er endnu ikke åben i {$hvem}. Vi åbner kommune for kommune, der hvor flest skriver sig op, og du får besked, så snart {$hvem} er med.\n\nDel Sagsvagt med en nabo: {$delLink}"
        : 'Du har ikke skrevet, hvilken kommune du vil følge. Svar på denne mail med navnet på din kommune, så sætter vi den i køen.')
      . ($aabne ? "\n\nLige nu følger vi byrådene i {$n} af {$IALT} kommuner: " . mm_fra(MM_SITE . 'kommune/') : '')
      . mm_spoerg_tekst($spoerg) . mm_tekst_bund($afmeld, false);
    return ['emne' => $emne, 'preheader' => $preheader, 'html' => mm_nat($html), 'tekst' => $tekst, 'antal' => ['besluttet' => 0, 'kommer' => 0, 'bydel' => 0], 'vente' => true];
}

// ---------- Beskeden om, at avisen er lukket for en tid (api/admin/pausemail.php) ----------
// Asger 24/12-2026: kun København er åben, til avisen er prøvet af. Alle uden for København får én mail om det.
// De lukkede kommuner, en tilmeldt følger, med deres rigtige navne. $navne: slug => navn for alle 98 (api/_aabning.json), så
// fritekst, der ikke er en kommune, ikke kommer med i mailen.
function mm_lukkede(array $a, array $aabneSlugs, array $navne): array {
    $slugs = mm_kommuner_fra_tekst($a['kommuner'] ?? '', array_map('strval', array_keys($navne)));
    return array_values(array_map(fn($s) => $navne[$s], array_diff($slugs, $aabneSlugs)));
}
function mm_lav_pausemail(array $kommuner, string $idag, string $navn = '', string $modtager = '', string $afmeld = ''): array {
    $C = MM_C; $S = MM_SANS; $uge = mm_ugenr($idag);
    $hvem = count($kommuner) > 1 ? implode(', ', array_slice($kommuner, 0, -1)) . ' og ' . end($kommuner) : ($kommuner[0] ?? 'din kommune');
    $emne = "Sagsvagt lukker i {$hvem} for en tid";
    $preheader = 'Undskyld. Vi gør avisen færdig i København først.';
    $hilsen = 'Hej' . ($navn !== '' ? ' ' . $navn : '') . '.';
    $afsnit = [
        'Undskyld. Vi åbnede i for mange kommuner på én gang, og mange steder er sagerne ikke blevet opdateret siden midten af december.',
        'Derfor er avisen nu kun åben i København. Her prøver vi den af og gør den færdig. Snart åbner den i kommunerne igen.',
        "Du skal ikke gøre noget. Din tilmelding er gemt, du får ingen mandagsmail imens, og vi skriver til dig, når {$hvem} åbner.",
        'Er der noget, avisen skal kunne, når den kommer tilbage? Svar på denne mail. Jeg læser det hele.',
    ];
    $p = fn(string $t) => "<p style=\"margin:12px 0 0;font:15px/1.6 {$S};color:{$C['brod']};\">" . mm_esc($t) . '</p>';
    $html = mm_nat_top($emne, $preheader, $uge, $idag) . mm_nat_hoved($hilsen, str_replace(' for en tid', " for\u{00A0}en\u{00A0}tid", $emne))
      . "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['kalkLys']}\" style=\"background:{$C['kalkLys']};border-radius:22px 6px;\"><tr><td style=\"padding:16px 28px 30px;\">\n"
      . implode("\n", array_map($p, $afsnit)) . "\n" . "<p style=\"margin:22px 0 0;font:15px/1.6 {$S};color:{$C['brod']};\">Venlig hilsen<br><b style=\"color:{$C['nat']};\">Asger Mansa</b><br>Sagsvagt</p>\n"
      . '</td></tr></table></td></tr>' . mm_nat_bund($modtager, $afmeld);
    $tekst = "{$hilsen}\n\n{$emne}\n\n" . implode("\n\n", $afsnit) . "\n\nVenlig hilsen\nAsger Mansa\nSagsvagt" . mm_tekst_bund($afmeld, false);
    return ['emne' => $emne, 'preheader' => $preheader, 'html' => mm_nat($html), 'tekst' => $tekst];
}

// ---------- "Vil du stadig have mandagsmailen?" (Asger 29/12-2026, se mm_stadig i api/_mandagsmail.php) ----------
const MM_TYPE_SPOERG = 'Spørgsmål, om mailen stadig ønskes';
const MM_JA_TEKST = 'Ja, jeg vil stadig have den';
// Spørgsmålet i stedet for ugens mail. $frist: sidste dag at svare ("lørdag 24. april"). $konto: læseren har en konto at logge ind på
function mm_lav_stadigmail(string $idag, string $frist, string $navn, string $modtager, string $afmeld, string $ja, bool $konto = true): array {
    $C = MM_C; $S = MM_SANS;
    $emne = 'Vil du stadig have mandagsmailen?';
    $preheader = 'Ét tryk er nok.';
    $hilsen = 'Hej' . ($navn !== '' ? ' ' . $navn : '') . '.';
    $foer = [$konto ? 'Du har ikke været logget ind på Sagsvagt i tre måneder. Læser du mandagsmailen i din indbakke, så tryk på knappen, og den bliver ved med at komme.'
        : 'Du har fået mandagsmailen i over tre måneder, og vi kan ikke se, om du læser den. Gør du det, så tryk på knappen, og den bliver ved med at komme.'];
    $efter = ["Svarer du ikke senest {$frist}, holder mailen pause. Du kan altid få den igen med den samme knap" . ($konto ? ' eller ved at logge ind.' : '.')];
    $p = fn(string $t) => "<p style=\"margin:12px 0 0;font:15px/1.6 {$S};color:{$C['brod']};\">" . mm_esc($t) . '</p>';
    $html = mm_nat_top($emne, $preheader, mm_ugenr($idag), $idag) . mm_nat_hoved($hilsen, $emne)
      . "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"{$C['kalkLys']}\" style=\"background:{$C['kalkLys']};border-radius:22px 6px;\"><tr><td style=\"padding:16px 28px 30px;\">\n"
      . implode("\n", array_map($p, $foer)) . "\n"
      . '<p style="margin:22px 0 0;"><a href="' . mm_esc($ja) . "\" style=\"display:inline-block;padding:14px 22px;border-radius:8px;background:{$C['nat']};color:{$C['kalk']};font:700 15px/1.2 {$S};text-decoration:none;\">" . MM_JA_TEKST . "</a></p>\n"
      . ($afmeld !== '' ? '<p style="margin:10px 0 0;"><a href="' . mm_esc($afmeld) . "\" style=\"display:inline-block;padding:12px 0;font:600 15px/1.2 {$S};color:{$C['indigo']};\">Nej tak, afmeld mig</a></p>\n" : '')
      . implode("\n", array_map($p, $efter)) . "\n"
      . '</td></tr></table></td></tr>' . mm_nat_bund($modtager, $afmeld);
    $tekst = "{$hilsen}\n\n{$emne}\n\n" . implode("\n\n", $foer) . "\n\n" . MM_JA_TEKST . ":\n{$ja}\n\n" . implode("\n\n", $efter) . mm_tekst_bund($afmeld, false);
    return ['emne' => $emne, 'preheader' => $preheader, 'html' => mm_nat($html), 'tekst' => $tekst, 'antal' => ['besluttet' => 0, 'kommer' => 0, 'bydel' => 0]];
}
// Påmindelsen øverst i de næste ugers almindelige mail, indtil læseren svarer
function mm_stadig_boks(string $ja): string {
    $C = MM_C; $S = MM_SANS;
    return "<tr><td style=\"padding:16px 0 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"background:{$C['lyng']};border-radius:16px;\"><tr><td style=\"padding:22px 24px 24px;\">\n"
      . "  <p style=\"margin:0 0 16px;font:800 20px/1.25 {$S};color:{$C['blaek']};\">Vil du stadig have mandagsmailen?</p>\n"
      . '  <a href="' . mm_esc($ja) . "\" style=\"display:inline-block;padding:12px 20px;border-radius:8px;background:{$C['blaek']};color:{$C['kalk']};font:700 15px/1.2 {$S};text-decoration:none;\">" . MM_JA_TEKST . "</a>\n"
      . "</td></tr></table></td></tr>\n";
}
function mm_stadig_tekst(string $ja): string { return $ja === '' ? '' : "\n\nVIL DU STADIG HAVE MANDAGSMAILEN?\n\n" . MM_JA_TEKST . ":\n{$ja}"; }

// ---------- Ugens mail til én tilmeldt (som forbered() på admin-siden) ----------
// $hent: fn(slug) → kommunens sager-fil som array. $niveauer: assets/niveauer.json (Folketinget og regionerne), eller []. Giver ['type' => 'Sager' | 'Sager (alle emner)' | 'Venteliste', 'mail' => …, 'profil' => …].
// $erhverv: adressen på Erhvervs salgsside (erhverv.html), når læseren skal have linjen om Erhverv; kommunen lægges på her
function mm_mail_til(array $a, string $uge, array $aabne, callable $hent, string $afmeld = '', string $spoerg = '', array $niveauer = [], string $erhverv = '', string $stadig = ''): array {
    $slugs = array_column($aabne, 'slug'); $navnPaa = array_column($aabne, 'navn', 'slug');
    $EMNER = $hent('koebenhavn')['emner'];
    $p = mm_profil($a, $EMNER, $slugs);
    if (!$p['kommuner']) {
        return ['type' => 'Venteliste', 'profil' => $p,
            'mail' => mm_lav_ventemail(mm_skrevne($a['kommuner'] ?? ''), array_column($aabne, 'navn'), $uge, $p['navn'], (string)$a['email'], $afmeld, MM_MAIL . 'logo.png', $spoerg)];
    }
    $udenEmner = !$p['emner'] && !$p['ord'];
    $sager = []; $emner = null; $fund = [];
    foreach ($p['kommuner'] as $slug) {
        $x = $hent($slug); $emner ??= $x['emner'];
        foreach ($x['sager'] as $s) $sager[] = array_merge(['et' => [], 'v' => 0, 'r' => 0], $s, ['ks' => $slug, 'kn' => $navnPaa[$slug] ?? $slug]);
        // Søgeordene findes også inde i sagsteksten (ordindekset), ikke kun i overskrift og resumé
        foreach (ord_fund($slug, $p['ord'], $x['sager']) as $o => $ids) $fund[$o] = ($fund[$o] ?? []) + $ids;
    }
    $mail = mm_lav_mandagsmail(['emner' => $emner, 'sager' => $sager, 'fund' => $fund, 'niveauer' => $niveauer], $udenEmner ? ['emner' => array_keys($EMNER)] + $p : $p, $uge, (string)$a['email'], $afmeld, MM_MAIL . 'logo.png', $spoerg,
        $erhverv !== '' ? $erhverv . '?kommune=' . rawurlencode((string)$p['kommuner'][0]) . '#proeve' : '', $stadig);
    if ($udenEmner) $mail['emne'] = preg_replace('/ om dine emner$/u', ' i din kommune', $mail['emne']);
    return ['type' => $udenEmner ? 'Sager (alle emner)' : 'Sager', 'profil' => $p, 'mail' => $mail];
}
