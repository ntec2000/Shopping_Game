<?php
/**
 * 까까바 리워드 API 진단 (한 번 열어 보고 바로 지우세요).
 * 올릴 곳: /www/kg-check.php → 브라우저에서 https://kkakkaba.com/kg-check.php
 * 비밀번호·비밀키 값은 화면에 절대 출력하지 않습니다. 올린 지 1시간이 지나면 스스로 동작을 멈춥니다.
 */
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');
if (time() - (int) filemtime(__FILE__) > 3600) { http_response_code(410); exit('이 진단 파일은 만료됐어요. 서버에서 kg-check.php를 지우세요.'); }

$rows = [];
$add = function (bool $ok, string $what, string $detail = '', string $fix = '') use (&$rows) { $rows[] = [$ok, $what, $detail, $fix]; return $ok; };
$hide = fn (string $s) => preg_replace(["/password[^ ,)]*/i", "/'[^']*'@/"], ['(가림)', "'(계정)'@"], $s);

// 1. PHP
$add(PHP_VERSION_ID >= 80100, 'PHP 버전', PHP_VERSION, 'PHP 8.1 이상이 필요해요 (호스팅 관리 화면에서 PHP 8.4 선택)');
foreach (['pdo_mysql', 'json', 'mbstring'] as $ext) $add(extension_loaded($ext), "PHP 확장 $ext", '', "호스팅 관리 화면에서 $ext 확장을 켜세요");
$add(extension_loaded('gd'), 'PHP 확장 gd (매장 상품 사진)', function_exists('imagewebp') ? 'webp 저장 가능' : 'jpg로 저장', '호스팅 관리 화면에서 gd 확장을 켜세요 (없으면 사진 없이만 등록 가능)');
$up = __DIR__ . '/reward/uploads';
$add(is_dir($up) && is_writable($up), '사진 저장 폴더 /www/reward/uploads', is_dir($up) ? (is_writable($up) ? '쓰기 가능' : '쓰기 불가') : '없음', 'FTP로 /www/reward/uploads 폴더를 만들고 권한을 755(안 되면 775)로 주세요');
$disabled = array_filter(array_map('trim', explode(',', (string) ini_get('disable_functions'))));
$need = array_intersect(['putenv', 'getenv', 'random_bytes', 'random_int', 'hash_hmac'], $disabled);
$add(!$need, '막힌 PHP 함수', $need ? implode(', ', $need) : '없음', 'putenv가 막혀 있으면 새 index.php(같이 보낸 파일)로 바꾸면 해결돼요');
$ob = (string) ini_get('open_basedir');
$add(true, 'open_basedir', $ob === '' ? '제한 없음' : $ob);

// 2. 코드 폴더 /kg-api
$cands = array_unique(array_filter([dirname(__DIR__) . '/kg-api', dirname((string) ($_SERVER['DOCUMENT_ROOT'] ?? __DIR__)) . '/kg-api', __DIR__ . '/api/_kg']));
$root = null;
foreach ($cands as $c) { if (@is_file("$c/src/autoload.php")) { $root = $c; break; } }
$add($root !== null, '코드 폴더(kg-api) 찾기', $root ?? ('못 찾음. 찾아본 곳: ' . implode(' , ', $cands)),
    $ob !== '' ? 'open_basedir 제한 때문에 웹 루트 밖을 못 읽을 수 있어요. kg-api를 /www/api/_kg/ 로 옮기고 config.php에 KG_ROOT를 적으세요' : 'kg-api 폴더가 www와 같은 높이에 있는지, 안에 src/autoload.php가 있는지 확인하세요');
$add(@is_file(__DIR__ . '/api/index.php'), '/www/api/index.php', '', 'www/api 폴더 내용을 /www/api/ 에 올리세요');
$add(@is_file(__DIR__ . '/api/.htaccess'), '/www/api/.htaccess', '', 'FTP 프로그램에서 숨김 파일(.htaccess)도 올리세요');

$conf = [];
if ($root) {
    $cf = "$root/config.php";
    if ($add(@is_file($cf), 'config.php', $cf, 'kg-api/config.example.php를 config.php로 복사해 값을 채우세요')) {
        try { $conf = (array) (static fn () => require $cf)(); $add(true, 'config.php 읽기', '형식 정상'); }
        catch (Throwable $e) { $add(false, 'config.php 읽기', get_class($e) . ' (줄 ' . $e->getLine() . ')', '따옴표·쉼표가 빠졌는지 확인하세요'); }
    }
    foreach (['KG_DB_DSN', 'KG_DB_USER', 'KG_DB_PASS', 'KG_SECRET', 'KG_ALLOWED_ORIGIN', 'KG_BASE_PATH'] as $k) {
        $v = (string) ($conf[$k] ?? '');
        $bad = $v === '' || str_contains($v, '여기에');
        $show = in_array($k, ['KG_DB_PASS', 'KG_SECRET', 'KG_DB_USER'], true) ? ($bad ? '비어 있음' : '입력됨 (' . strlen($v) . '자)') : ($v ?: '비어 있음');
        if ($k === 'KG_DB_DSN') $show = preg_replace('/dbname=[^;]*/', 'dbname=…', $v) ?: '비어 있음';
        $add(!$bad && ($k !== 'KG_SECRET' || strlen($v) >= 32), "설정 $k", $show, $k === 'KG_SECRET' ? '32자 이상 무작위 값이 필요해요' : '값을 채우세요');
    }
    $add(($conf['KG_BASE_PATH'] ?? '') === '/api', 'KG_BASE_PATH = /api', '', "'/api' 로 적으세요");
    $cat = "$root/data/catalog.json";
    $j = @json_decode((string) @file_get_contents($cat), true);
    $add(is_array($j) && count($j['stores'] ?? []) === 20, '매장 데이터 catalog.json', is_array($j) ? count($j['stores'] ?? []) . '곳' : '못 읽음', 'kg-api/data/catalog.json을 올리세요');
}

// 3. DB 소켓·접속
$socks = array_filter(['/run/mysqld/mysqld.sock', '/var/run/mysqld/mysqld.sock', '/var/lib/mysql/mysql.sock', '/tmp/mysql.sock', (string) ini_get('pdo_mysql.default_socket')], fn ($p) => $p !== '' && @file_exists($p));
$add(true, '서버에 있는 DB 소켓', $socks ? implode(' , ', array_unique($socks)) : '찾지 못함 (localhost 방식으로 접속해 보세요)');
$pdo = null; $dsnOk = false;
if (!empty($conf['KG_DB_DSN'])) {
    $dsns = [(string) $conf['KG_DB_DSN']];
    if (preg_match('/dbname=([^;]+)/', $dsns[0], $m)) {
        $dsns[] = "mysql:host=localhost;dbname={$m[1]};charset=utf8mb4";
        $dsns[] = "mysql:host=127.0.0.1;dbname={$m[1]};charset=utf8mb4";
        foreach ($socks as $sk) $dsns[] = "mysql:unix_socket=$sk;dbname={$m[1]};charset=utf8mb4";
    }
    foreach (array_unique($dsns) as $i => $dsn) {
        try {
            $pdo = new PDO($dsn, (string) ($conf['KG_DB_USER'] ?? ''), (string) ($conf['KG_DB_PASS'] ?? ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 3]);
            $dsnOk = $i === 0;
            $okDsn = preg_replace('/dbname=[^;]*/', 'dbname=path2027', $dsn);
            $add($i === 0, 'DB 접속', $i === 0 ? '설정대로 접속 성공' : "설정 DSN은 실패, 이 방식은 성공: $okDsn", $i === 0 ? '' : "config.php의 KG_DB_DSN을 '$okDsn' 로 바꾸세요");
            break;
        } catch (PDOException $e) {
            if ($i > 0 && (int) ($e->errorInfo[1] ?? $e->getCode()) === 1045) { $add(false, 'DB 접속', '서버는 찾았지만 아이디·비밀번호가 틀림 (1045)', 'phpMyAdmin 로그인 계정·비밀번호를 config.php에 그대로 적으세요'); break; }
            $code = (int) ($e->errorInfo[1] ?? $e->getCode());
            $why = match ($code) { 1045 => '아이디 또는 비밀번호가 틀림', 1044 => '이 계정에 DB 권한 없음', 1049 => 'DB 이름이 틀림', 2002 => 'DB 소켓/주소를 못 찾음', default => '기타' };
            $add(false, 'DB 접속 시도 ' . ($i + 1) . ' (' . preg_replace('/;?dbname=[^;]*|;?charset=[^;]*/', '', $dsn) . ')', "오류 $code: $why", $code === 2002 ? '위 소켓 경로를 DSN에 쓰거나 host=localhost 방식으로 바꾸세요' : 'phpMyAdmin 로그인에 쓰는 계정·비밀번호와 같은지 확인하세요');
        }
    }
}
if ($pdo) {
    try {
        $v = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
        $add(true, 'DB 버전', $v);
        $pdo->exec("SET time_zone = '+00:00'");
        try { $pdo->exec("SET SESSION tx_isolation = 'READ-COMMITTED'"); $add(true, '격리 수준 설정', '가능'); }
        catch (PDOException $e) { $add(false, '격리 수준 설정', '오류 ' . ($e->errorInfo[1] ?? ''), '이 결과를 개발 쪽에 전달해 주세요'); }
        $tables = $pdo->query("SHOW TABLES LIKE 'kg\\_%'")->fetchAll(PDO::FETCH_COLUMN);
        $add(count($tables) >= 20, 'kg_ 표 개수', count($tables) . '개', 'sql/0001 → 0003 → 0004 → 0005 순서로 다시 실행하세요');
        foreach (['kg_app_config', 'kg_minigame_sessions', 'kg_reward_wallets', 'kg_accounts'] as $t) $add(in_array($t, $tables, true), "표 $t", '', '0001·0003 SQL을 실행하세요');
        if (in_array('kg_rounds', $tables, true)) $add((bool) $pdo->query("SHOW COLUMNS FROM kg_rounds LIKE 'shield_armed'")->fetch(), '0004 적용(경매 아이템)', '', 'sql/0004_items_v2.sql을 실행하세요');
        if (in_array('kg_auction_items', $tables, true)) $add((int) $pdo->query('SELECT COUNT(*) FROM kg_auction_items')->fetchColumn() >= 20, '0006 적용(경매 상품 20개)', '', 'sql/0006_auctions_v2.sql을 실행하세요');
        $add(in_array('kg_link_codes', $tables, true), '0008 적용(포인트 상한·연결 코드)', '', 'sql/0008_v4_points_link.sql을 실행하세요');
        $add(in_array('kg_live_rounds', $tables, true), '0009 적용(실시간 경매)', '', 'sql/0009_live_auction.sql을 실행하세요');
        $add(in_array('kg_quiz_questions', $tables, true) && (int) $pdo->query('SELECT COUNT(*) FROM kg_quiz_questions')->fetchColumn() >= 700, '0010 적용(상식 퀴즈 문제)', '', 'sql/0010_quiz_bank.sql을 실행하세요');
        $add(in_array('kg_fun_daily', $tables, true), '0011 적용(룰렛·선물·운세)', '', 'sql/0011_fun.sql을 실행하세요');
        $add(in_array('kg_admin_audit', $tables, true) && in_array('kg_ads', $tables, true), '0012 적용(관리자·광고)', '', 'sql/0012_admin.sql을 실행하세요');
        if (in_array('kg_quiz_questions', $tables, true)) $add((bool) $pdo->query("SHOW COLUMNS FROM kg_quiz_questions LIKE 'media'")->fetch(), '0013 적용(퀴즈 그림·한자)', '', 'sql/0013_quiz_bank_v5.sql을 실행하세요');
        if (in_array('kg_stores', $tables, true)) $add((bool) $pdo->query("SHOW COLUMNS FROM kg_stores LIKE 'promo'")->fetch(), '0014 적용(매장 홍보 정보)', '', 'sql/0014_store_promo.sql을 실행하세요');
        if (in_array('kg_stores', $tables, true)) $add(in_array('kg_ad_ledger', $tables, true) && (bool) $pdo->query("SHOW COLUMNS FROM kg_stores LIKE 'promo_until'")->fetch(), '0015 적용(매장 광고 포인트)', '', 'sql/0015_ad_points.sql을 실행하세요');
        $add(in_array('kg_quiz_reports', $tables, true), '0016 적용(퀴즈 문제 신고)', '', 'sql/0016_quiz_reports.sql을 실행하세요');
        $add(in_array('kg_farm', $tables, true) && in_array('kg_raffle_tickets', $tables, true), '0018 적용(v9 미션·텃밭·응모)', '', 'sql/0018_v9.sql을 실행하세요');
        $add(in_array('kg_lotto_draws', $tables, true), '0020 적용(로또 당첨 번호)', '', 'sql/0020_lotto_draws.sql을 실행하세요');
        $add(in_array('kg_popup_ads', $tables, true) && in_array('kg_reviews', $tables, true), '0021 적용(v10 매장 광고·경품·후기)', '', 'sql/0021_v10.sql을 실행하세요');
        $add(in_array('kg_bonus_codes', $tables, true) && in_array('kg_error_log', $tables, true), '0022 적용(v11 적립 편의·오류 기록)', '', 'sql/0022_v11.sql을 실행하세요');
        if (in_array('kg_reward_wallets', $tables, true)) $add((bool) $pdo->query("SHOW COLUMNS FROM kg_reward_wallets LIKE 'nickname'")->fetch(), '0023 적용(닉네임)', '', 'sql/0023_nickname.sql을 실행하세요');
        foreach (['0024_bid' => ['kg_bid_viewers', '실시간 입찰'], '0025_v14' => ['kg_haggle', '흥정·월 경품'], '0026_matrix_accounts' => ['kg_matrix_accounts', '톡 계정 연결'], '0027_profile_social' => ['kg_gifts', '프로필·선물'],
            '0028_ctx_envelopes' => ['kg_envelope_opens', '추천 카드·봉투'], '0029_reports_sanctions' => ['kg_sanctions', '신고·제재'], '0030_store_orders' => ['kg_store_orders', '픽업 주문']] as $f => [$t, $n])
            $add(in_array($t, $tables, true), substr($f, 0, 4) . " 적용($n)", '', "sql/$f.sql을 실행하세요");
        foreach (['kg_goal_teams', 'kg_goal_members', 'kg_goal_claims', 'kg_goal_clips'] as $t) $add(in_array($t, $tables, true), "0032 적용($t)", '', 'sql/0032_goals.sql을 실행하세요');
        foreach (['kg_auction2_slots', 'kg_auction2_rounds', 'kg_auction2_bids', 'kg_auction2_awards'] as $t)
            $add(in_array($t, $tables, true), "0031 적용(이색 경매) $t", '', 'sql/0031_auction2.sql을 실행하세요. features.auction2 기본값은 0이에요');
        // 상식 퀴즈: 분야마다 DB에 들어간 문제 수를 기대값(data/quiz-sample.json counts)과 비교
        $meta = $root ? @json_decode((string) @file_get_contents("$root/data/quiz-sample.json"), true) : null;
        if (in_array('kg_quiz_questions', $tables, true) && is_array($meta['counts'] ?? null)) {
            $have = [];
            foreach ($pdo->query('SELECT category, COUNT(*) n FROM kg_quiz_questions WHERE id < 1000000 GROUP BY category') as $r) $have[$r['category']] = (int) $r['n'];
            $short = [];
            foreach ($meta['counts'] as $c => $n) if (($have[$c] ?? 0) < $n) $short[] = "$c " . ($have[$c] ?? 0) . "/$n";
            $add(!$short, '상식 퀴즈 문제 (0013 파트)', $short ? '모자란 분야: ' . implode(', ', array_slice($short, 0, 12)) . (count($short) > 12 ? ' …' : '') : array_sum($have) . '문제 모두 있음',
                'kg-quiz-import.php로 0013 파트를 다시 넣으세요 (CHECKLIST 참고)');
        }
        $add(in_array('kg_stores', $tables, true) && in_array('kg_store_items', $tables, true), '0007 적용(매장 등록)', '', 'sql/0007_stores.sql을 실행하세요');
        if (in_array('kg_minigame_sessions', $tables, true)) $add(preg_match('/quiz|varchar/', (string) ($pdo->query("SHOW COLUMNS FROM kg_minigame_sessions LIKE 'kind'")->fetch(PDO::FETCH_ASSOC)['Type'] ?? '')) === 1, '0005 적용(퀴즈)', '', 'sql/0005_quiz.sql을 실행하세요');
    } catch (Throwable $e) { $add(false, 'DB 확인 중 오류', $hide(get_class($e) . ': ' . $e->getMessage())); }
}

// 4. 실제 API 코드 불러오기
if ($root && $dsnOk) {
    try {
        require_once "$root/src/autoload.php";
        $db = new Kkb\Db(...array_map(fn ($k) => (string) ($conf[$k] ?? ''), ['KG_DB_DSN', 'KG_DB_USER', 'KG_DB_PASS']));
        $cfg = Kkb\Config::load($db);
        $add(true, 'API 코드 시작', '정상');
    } catch (Throwable $e) { $add(false, 'API 코드 시작', $hide(get_class($e) . ': ' . $e->getMessage()) . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ')', '이 줄을 개발 쪽에 전달해 주세요'); }
}

$bad = count(array_filter($rows, fn ($r) => !$r[0]));
$e = fn ($s) => htmlspecialchars((string) $s, ENT_QUOTES);
echo '<!doctype html><meta name="viewport" content="width=device-width"><title>kg 진단</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:20px auto;padding:0 12px}td{padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top}.x{color:#d6324a;font-weight:700}.o{color:#0b7c68}small{color:#666}</style>';
echo '<h1>까까바 리워드 API 진단</h1><p>' . ($bad ? "<b class=x>문제 $bad 개</b> — 빨간 줄의 ‘고치는 법’을 따라 하세요." : '<b class=o>모두 정상</b>') . ' 확인 후 <b>이 파일을 꼭 지우세요.</b></p><table>';
foreach ($rows as [$ok, $what, $detail, $fix]) echo '<tr><td class=' . ($ok ? 'o>✔' : 'x>✘') . '</td><td><b>' . $e($what) . '</b><br><small>' . $e($detail) . '</small>' . (!$ok && $fix ? '<br>고치는 법: ' . $e($fix) : '') . '</td></tr>';
echo '</table>';
