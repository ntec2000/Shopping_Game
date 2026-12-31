<?php
declare(strict_types=1);
/**
 * 옮겨 온 설정의 윈도 주소를 새 서버 주소로 바꾼다. kkb restore가 부른다. 비밀값은 바꾸지도 화면에 내보내지도 않는다.
 *   php config-move.php <옛 뿌리, 예: C:/xampp> <톡 설정> <쇼핑 설정> <열쇠를 둘 폴더>
 */
if (PHP_SAPI !== 'cli' || $argc !== 5) exit(2);
[, $root, $talkFile, $shopFile, $out] = $argv;
$new = '/srv/kkb'; $left = [];
$move = function (mixed $v, string $at) use (&$move, &$left, $root, $new): mixed {
    if (is_array($v)) { foreach ($v as $k => $x) $v[$k] = $move($x, "$at.$k"); return $v; }
    if (!is_string($v)) return $v;
    $s = str_replace('\\', '/', $v);
    if (stripos($s, "$root/") === 0 || strcasecmp($s, $root) === 0) return $new . substr($s, strlen($root));
    if (preg_match('~^[A-Za-z]:/~', $s)) $left[] = $at; // 뿌리 밖의 윈도 주소: 이름만 알린다
    return $v;
};
$save = static function (string $f, array $c): void {
    $s = "<?php\n// 새 서버로 옮기며 주소만 바꾼 설정. 비밀값이 있으니 저장소와 대화에 올리지 마세요.\nreturn " . var_export($c, true) . ";\n";
    if (file_put_contents("$f.new", $s) !== strlen($s) || !chmod("$f.new", 0640) || !rename("$f.new", $f)) { fwrite(STDERR, "설정을 저장하지 못했습니다: " . basename($f) . "\n"); exit(1); }
};
$load = static function (string $f): array {
    $c = is_file($f) ? (static fn () => require $f)() : null;
    if (!is_array($c)) { fwrite(STDERR, '설정을 읽지 못했습니다: ' . basename($f) . "\n"); exit(1); }
    return $c;
};
$talk = $move($load($talkFile), 'talk'); $shop = $move($load($shopFile), 'shop');
$talk['synapse'] = $shop['KG_MATRIX_URL'] = 'http://127.0.0.1:18008';
// 새 서버의 http 자리는 이름 없는 요청을 막는다. 안쪽 주소(127.0.0.1)로 적힌 톡 관리 길은 본 주소로 바꾼다 (이 서버의 hosts가 자기에게 돌린다)
if (preg_match('~^https?://(?:127\.0\.0\.1|localhost)(?::\d+)?(/.*)$~', (string) ($shop['KG_TALK_ADMIN_URL'] ?? ''), $m)) $shop['KG_TALK_ADMIN_URL'] = rtrim((string) ($talk['origin'] ?? ''), '/') . $m[1];
$dsn = (string) ($shop['KG_DB_DSN'] ?? ''); $db = preg_match('/dbname=([A-Za-z0-9_]+)/', $dsn, $m) ? $m[1] : ''; $user = (string) ($shop['KG_DB_USER'] ?? ''); $pw = (string) ($shop['KG_DB_PASS'] ?? '');
if ($db === '' || !preg_match('/^\w+$/', $user) || $pw === '' || preg_match("/['\\\\\r\n]/", $pw)) { fwrite(STDERR, "쇼핑 설정의 DB 이름, 계정, 비밀번호 모양이 예상과 다릅니다\n"); exit(1); }
$shop['KG_DB_DSN'] = "mysql:host=127.0.0.1;port=3306;dbname=$db;charset=utf8mb4";
$save($talkFile, $talk); $save($shopFile, $shop);
$put = static function (string $f, string $s) use ($out): void { umask(0077); file_put_contents("$out/$f", $s); };
$put('db_user.sql', implode('', array_map(static fn ($h) => "CREATE USER IF NOT EXISTS '$user'@'$h' IDENTIFIED BY '$pw'; ALTER USER '$user'@'$h' IDENTIFIED BY '$pw'; GRANT SELECT, INSERT, UPDATE, DELETE ON `$db`.* TO '$user'@'$h';\n", ['localhost', '127.0.0.1'])));
$put('db_name', $db);
$put('relay', (string) ($talk['turnSecret'] ?? ''));
$live = (array) ($talk['live'] ?? []);
$put('live', isset($live['key'], $live['secret']) ? "{$live['key']}: {$live['secret']}" : '');
$put('host', (string) parse_url((string) ($talk['origin'] ?? ''), PHP_URL_HOST));
$put('server_name', (string) ($talk['serverName'] ?? ''));
foreach ([$talk['rateDir'] ?? '', $talk['rendezvous']['dir'] ?? '', $talk['ai']['dir'] ?? '', $talk['talkAdmin']['dir'] ?? '', $shop['KG_CACHE_DIR'] ?? ''] as $d) if (is_string($d) && str_starts_with($d, $new) && !is_dir($d)) mkdir($d, 0770, true);
foreach ($left as $k) echo "확인 필요: $k 에 윈도 주소가 남아 있습니다\n";
echo '설정 주소 바꾸기 끝. 통화 중계 ', ($talk['turnSecret'] ?? '') === '' ? '꺼짐' : '켬', ', 방송 ', isset($live['key']) ? '켬' : '꺼짐', ', 톡 관리 연결 ', ($shop['KG_TALK_ADMIN_SECRET'] ?? '') === '' ? '없음' : (($shop['KG_TALK_ADMIN_SECRET'] === ($talk['talkAdmin']['secret'] ?? null)) ? '맞음' : '열쇠가 서로 다름'), "\n";
