<?php
declare(strict_types=1);
/**
 * 톡 서버 PC에서 실행: 쇼핑몰 DB를 새로 만들고 C:\xampp\kg-api\config.php를 채운다.
 *   C:\xampp\php\php.exe C:\xampp\kg-api\setup.php
 * DB 관리자(root) 비밀번호가 있으면 먼저 환경변수 MALL_DB_ROOT_PASS에 넣고, 끝나면 지운다. 포트가 3306이 아니면 MALL_DB_PORT.
 * 새 DB(kkb_mall)와 그 DB만 쓰는 계정(kkb_mall)만 만든다. 다른 DB와 표는 읽지도 바꾸지도 않는다.
 * 다시 실행해도 된다: 이미 넣은 SQL은 건너뛰고, 있는 설정값은 그대로 둔다. 비밀번호와 키는 화면에 나오지 않는다.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
function stop(string $m): never { fwrite(STDERR, "멈췄습니다: $m\n"); exit(1); }
$env = fn (string $k, string $d): string => getenv($k) === false || getenv($k) === '' ? $d : (string) getenv($k);
const DB = 'kkb_mall';

$miss = array_filter(['pdo_mysql', 'gd', 'curl', 'mbstring', 'openssl'], fn ($x) => !extension_loaded($x));
if ($miss) stop('php.ini에서 ' . implode(', ', $miss) . ' 확장을 켜 주세요 (예: extension=gd). 아무것도 바꾸지 않았습니다.');
if (!function_exists('imagewebp')) echo "알림: PHP GD가 webp를 못 만들어 사진을 jpg로 저장합니다.\n";

$file = __DIR__ . '/config.php';
$old = is_file($file) ? require $file : [];
if (!is_array($old)) stop('config.php를 읽지 못했습니다. 아무것도 바꾸지 않았습니다.');
$talkFile = $env('TALK_API_CONFIG', dirname(__DIR__) . '/talk-api-config.php');
$talk = is_file($talkFile) ? (array) require $talkFile : [];

$at = '127.0.0.1;port=' . (int) $env('MALL_DB_PORT', '3306'); $opt = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5];
try { $db = new PDO("mysql:host=$at;charset=utf8mb4", $env('MALL_DB_ROOT_USER', 'root'), $env('MALL_DB_ROOT_PASS', ''), $opt); }
catch (PDOException $e) { stop('MariaDB에 연결하지 못했습니다 (' . $e->getCode() . '). XAMPP의 MySQL이 켜져 있는지, 비밀번호가 맞는지 보세요.'); }
echo 'MariaDB ', $db->query('SELECT VERSION()')->fetchColumn(), "\n";
$bind = (string) ($db->query("SHOW VARIABLES LIKE 'bind_address'")->fetch(PDO::FETCH_NUM)[1] ?? '');
if (!in_array($bind, ['127.0.0.1', 'localhost', '::1'], true)) echo "꼭 하기: DB가 이 PC 밖에서도 들립니다. my.ini의 [mysqld] 아래에 bind-address=127.0.0.1 을 넣고 MySQL을 다시 시작하세요.\n";

// 1) DB와 표
$db->exec('CREATE DATABASE IF NOT EXISTS ' . DB . ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
$db->exec('USE ' . DB);
$db->exec('CREATE TABLE IF NOT EXISTS kg_setup_files (name VARCHAR(80) NOT NULL PRIMARY KEY, at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
$done = array_flip($db->query('SELECT name FROM kg_setup_files')->fetchAll(PDO::FETCH_COLUMN));
$files = glob(__DIR__ . '/sql/[0-9]*.sql') ?: stop('sql 폴더가 비어 있습니다.');
sort($files); $n = 0;
foreach ($files as $f) {
    $name = basename($f);
    if (isset($done[$name])) continue;
    try {
        foreach (preg_split('/;[ \t]*\r?\n/', (string) file_get_contents($f) . "\n") as $i => $sql) { // 파일 안의 문장은 줄 끝의 ; 로 끝난다
            $sql = trim((string) preg_replace('/^--.*$/m', '', $sql));
            if ($sql === '' || isset($done["$name#$i"])) continue; // 도중에 멈췄으면 넣은 문장 다음부터
            $db->exec($sql); $db->prepare('INSERT INTO kg_setup_files (name) VALUES (?)')->execute(["$name#$i"]);
        }
        $db->prepare('INSERT INTO kg_setup_files (name) VALUES (?)')->execute([$name]); $n++;
    } catch (PDOException $e) { stop("$name 에서 DB 오류 " . $e->getMessage()); }
}
echo "DB ", DB, ": SQL {$n}개를 넣었습니다 (이미 있던 것 ", count($files) - $n, "개)\n";

// 2) 이 DB만 쓰는 계정 (표를 만들거나 지우는 권한은 없다)
$dsn = "mysql:host=$at;dbname=" . DB . ';charset=utf8mb4';
$works = function (string $pw) use ($dsn, $opt): bool { try { new PDO($dsn, DB, $pw, $opt); return $pw !== ''; } catch (PDOException) { return false; } };
$pw = (string) ($old['KG_DB_PASS'] ?? '');
if (!$works($pw)) {
    $pw = bin2hex(random_bytes(24));
    foreach (['localhost', '127.0.0.1'] as $h) {
        $u = "'" . DB . "'@'$h'";
        $db->exec("CREATE USER IF NOT EXISTS $u IDENTIFIED BY '$pw'"); $db->exec("SET PASSWORD FOR $u = PASSWORD('$pw')");
        $db->exec('GRANT SELECT, INSERT, UPDATE, DELETE ON ' . DB . ".* TO $u");
    }
    if (!$works($pw)) stop('만든 DB 계정으로 들어가지 못했습니다. 설정 파일은 바꾸지 않았습니다.');
}

// 3) 설정 파일
$origin = (string) ($talk['origin'] ?? 'https://kkakkabatalk.com'); $base = str_replace('\\', '/', dirname(__DIR__));
$cfg = array_filter($old, fn ($v) => $v !== '') + [
    'KG_ENV' => 'production', 'KG_AUTH' => 'guest', 'KG_REQUIRE_TALK_LOGIN' => '1', 'KG_TRUSTED_PROXY' => '', 'KG_SECRET' => bin2hex(random_bytes(32)),
    'KG_MATRIX_URL' => (string) ($talk['synapse'] ?? 'http://127.0.0.1:18008'), 'KG_MATRIX_SERVER_NAME' => (string) ($talk['serverName'] ?? 'kkakkabatalk.com'),
    'KG_TALK_ADMINS' => (string) ($talk['handleDir'] ?? "$base/talk-handles") . '/admins.json', 'KG_ALLOWED_ORIGIN' => $origin, 'KG_BASE_PATH' => '/api', 'KG_COUPONS' => 'kg',
    'KG_UPLOAD_DIR' => "$base/kkb-uploads", 'KG_VIDEO_DIR' => "$base/kkb-videos",
    'KG_COMPANY_NAME' => '(주)패스파인더랩스', 'KG_COMPANY_CEO' => '최상희', 'KG_COMPANY_EMAIL' => 'info@pathfinderlabs.kr', 'KG_COMPANY_BIZNO' => '320-88-03933', 'KG_COMPANY_MAILORDER' => '제2026-서울구로-1296호',
    'KG_COMPANY_ADDRESS' => '(08507) 서울특별시 금천구 가산동 371-28 우림라이온스밸리 C동 1008호',
];
if ($talk) $cfg['KG_TALK_CONFIG'] = str_replace('\\', '/', $talkFile);
// 톡 서버와 잇는 서명 키는 talk-api-config.php의 것을 그대로 쓴다. 실제로 답하는 주소를 고른다
$key = (string) ($talk['talkAdmin']['secret'] ?? ''); $linked = false;
$ask = function (string $url) use ($key): int {
    $raw = '{"action":"status"}'; $t = (string) time(); $n = bin2hex(random_bytes(16)); $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_POSTFIELDS => $raw, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', "X-KKB-Time: $t", "X-KKB-Nonce: $n", 'X-KKB-Sign: ' . hash_hmac('sha256', "$t\n$n\n$raw", $key)]]);
    $r = json_decode((string) curl_exec($c), true); return is_array($r) ? (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE) : 0;
};
if (strlen($key) >= 32) foreach (array_filter([$env('MALL_TALK_URL', ''), 'http://127.0.0.1/talk-api/talk-admin.php', "$origin/talk-api/talk-admin.php"]) as $u) {
    if ($linked = $ask($u) === 200) { $cfg['KG_TALK_ADMIN_URL'] = $u; $cfg['KG_TALK_ADMIN_SECRET'] = $key; break; }
}
$cfg = ['KG_DB_DSN' => $dsn, 'KG_DB_USER' => DB, 'KG_DB_PASS' => $pw] + $cfg;
foreach (['KG_UPLOAD_DIR', 'KG_VIDEO_DIR'] as $k) if (!is_dir($cfg[$k]) && !mkdir($cfg[$k], 0755, true)) stop("폴더를 만들지 못했습니다: {$cfg[$k]}");
if ($cfg != $old) {
    if (is_file($file) && !copy($file, $file . '.' . date('Ymd-His') . '.bak')) stop('전 설정을 복사하지 못해 멈췄습니다.');
    $s = "<?php\n// setup.php가 만든 설정. 비밀값이 있으니 GitHub나 채팅에 올리지 마세요.\nreturn " . var_export($cfg, true) . ";\n";
    if (file_put_contents("$file.new", $s) !== strlen($s) || !rename("$file.new", $file)) stop('설정 파일을 저장하지 못했습니다.');
}

// 전부터 있던 할인권의 이름 채우기 (0042). 여러 번 해도 된다
foreach (['KG_DB_DSN' => $dsn, 'KG_DB_USER' => DB, 'KG_DB_PASS' => $pw] as $k => $v) putenv("$k=$v");
(function () { require __DIR__ . '/bin/backfill-coupon-names.php'; })();

// 4) 쇼핑몰 켜기. 관리자가 이미 정한 값은 바꾸지 않는다
$p = json_decode((string) $db->query("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'")->fetchColumn(), true) ?: [];
if (!isset($p['features']['shopmall'])) {
    $p['features']['shopmall'] = 1;
    $db->prepare("UPDATE kg_app_config SET config_value = ? WHERE config_key = 'policy'")->execute([json_encode($p, JSON_UNESCAPED_UNICODE)]);
}

// 5) 톡 로그인 확인 길
$ch = curl_init(rtrim($cfg['KG_MATRIX_URL'], '/') . '/_matrix/federation/v1/openid/userinfo?access_token=x');
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
$body = (string) curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
echo $code === 401 && str_contains($body, 'M_UNKNOWN_TOKEN') ? "톡 로그인 연결: 됨\n" : "꼭 하기: 톡 로그인 확인 주소가 답하지 않습니다($code). homeserver.yaml의 listeners resources names에 openid를 넣고 Synapse를 다시 시작하세요.\n";
echo $linked ? "톡 서버 연결(가게 확인, 주문 알림): 됨\n" : '꼭 하기: 톡 서버와 이어지지 않았습니다. ' . basename($talkFile) . "의 talkAdmin.secret(32자 이상)과 talkAdmin.dir을 채우고 다시 실행하세요. 그 전에는 톡 가게 주문과 주문 알림을 켤 수 없습니다.\n";
if ((string) ($talk['adminToken'] ?? '') === '') echo '꼭 하기: ' . basename($talkFile) . "에 adminToken이 없습니다. 이대로 켜면 모든 회원의 쇼핑이 503으로 막힙니다.\n";
if (!is_file($cfg['KG_TALK_ADMINS'])) echo "알림: 톡 앱의 총관리자가 아직 없습니다. 정하기 전에는 가게 입점을 승인할 수 없습니다.\n";
echo "끝났습니다. 다음: apache-mall.conf를 Apache 설정에 넣고 httpd.exe -t 로 확인하세요.\n";
