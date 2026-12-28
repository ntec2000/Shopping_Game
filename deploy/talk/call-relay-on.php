<?php
declare(strict_types=1);
/**
 * 톡 서버 PC에서 관리자 권한으로 한 번 실행: 통화 중계(Cloudflare TURN)를 켠다. 보통은 call-relay-on.cmd를 두 번 누른다.
 *   C:\xampp\php\php.exe call-relay-on.php        켜기 (다시 실행하면 열쇠를 바꾼다)
 *   C:\xampp\php\php.exe call-relay-on.php off    끄기
 * 열쇠는 옆이나 바로 위 폴더의 통화키.txt(1줄 Key ID, 2줄 API 토큰)나 물어보는 칸에서 받는다. 화면과 기록에 남기지 않는다.
 * 열쇠가 실제로 되는지 먼저 확인하고, 바꾸기 전에 복사해 두고, 켠 뒤 확인에 실패하면 되돌린다. Apache는 다시 켜지 않는다.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
function stop(string $m): never { echo "\n[멈춤] $m\n"; exit(1); }
$file = getenv('TALK_API_CONFIG') ?: 'C:/xampp/talk-api-config.php';
$api = getenv('TALK_API_DIR') ?: 'C:/xampp/htdocs/kkakkabatalk.com/talk-api';
$keyFile = is_file(__DIR__ . '/통화키.txt') ? __DIR__ . '/통화키.txt' : dirname(__DIR__) . '/통화키.txt'; $off = ($argv[1] ?? '') === 'off'; $win = PHP_OS_FAMILY === 'Windows';
$lib = "$api/LocalHttp.php";
foreach ([$file, $lib, "$api/Turn.php", "$api/call-relay.php"] as $f) if (!is_readable($f)) stop("파일을 읽지 못했습니다: $f\n관리자 권한으로 실행했는지 확인해 주세요. 바꾼 것은 없습니다.");
$load = static fn (string $f): mixed => (static fn () => require $f)();
$old = $load($file); $text = (string) file_get_contents($file); $libText = (string) file_get_contents($lib);
if (!is_array($old) || strlen((string) ($old['origin'] ?? '')) < 8) stop('설정 파일의 모양이 예상과 다릅니다. 바꾼 것은 없습니다.');

/** PHP 파일을 열어 보지 않고 문법만 본다 */
$ok = static function (string $code): bool { try { token_get_all($code, TOKEN_PARSE); return true; } catch (ParseError) { return false; } };
/** 비밀값이 든 복사본은 관리자와 시스템만 읽게 먼저 잠근 뒤 채운다 */
$keep = static function (string $f, string $body) use ($win): string {
    $b = $f . '.' . date('Ymd-His') . '.bak';
    if (file_exists($b) || file_put_contents($b, '') !== 0) stop('복사본을 만들지 못했습니다. 바꾼 것은 없습니다.');
    $r = 0;
    if ($win) exec('icacls ' . escapeshellarg(str_replace('/', '\\', $b)) . ' /inheritance:r /grant:r *S-1-5-32-544:F *S-1-5-18:F', $o, $r); else chmod($b, 0600);
    if ($r !== 0 || file_put_contents($b, $body) !== strlen($body)) { @unlink($b); stop('복사본을 잠그지 못했습니다. 바꾼 것은 없습니다.'); }
    return $b;
};
/** 파일 권한이 그대로 남도록 같은 파일에 쓴다 */
$put = static fn (string $f, string $body): bool => file_put_contents($f, $body, LOCK_EX) === strlen($body);
/** 바깥 주소 그대로, 이 PC의 Apache에 묻는다. 가짜 로그인이라 켜져 있으면 401, 꺼져 있으면 503 */
$state = static function () use ($old): int {
    $url = getenv('TALK_API_PROBE') ?: $old['origin'] . '/talk-api/call-relay.php'; $at = parse_url($url);
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '{}', CURLOPT_RETURNTRANSFER => true, CURLOPT_PROXY => '', CURLOPT_TIMEOUT => 15, CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA,
        CURLOPT_RESOLVE => [$at['host'] . ':' . ($at['port'] ?? ($at['scheme'] === 'http' ? 80 : 443)) . ':127.0.0.1'],
        CURLOPT_HTTPHEADER => ['Origin: ' . $old['origin'], 'Authorization: Bearer relay-check-not-a-login']]);
    curl_exec($ch); return (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
};

$line = "/^[ \\t]*'(?:turnKeyId|turnApiToken)'\\s*=>\\s*'[^'\\r\\n]*',?(?:[ \\t]*'turnApiToken'\\s*=>\\s*'[^'\\r\\n]*',?)?[ \\t]*\\r?\\n/m";
$clean = (string) preg_replace($line, '', $text); $want = $old; unset($want['turnKeyId'], $want['turnApiToken']);
$newLib = $libText;
if ($off) $new = $clean;
else {
    $raw = is_file($keyFile) ? (string) file_get_contents($keyFile) : '';
    if (str_starts_with($raw, "\xFF\xFE")) $raw = mb_convert_encoding(substr($raw, 2), 'UTF-8', 'UTF-16LE'); // 메모장의 '유니코드' 저장
    $in = preg_split('/\s+/', trim(str_replace("\xEF\xBB\xBF", '', $raw)), -1, PREG_SPLIT_NO_EMPTY);
    if ($in === []) {
        echo "Cloudflare의 Realtime > TURN에서 만든 열쇠를 붙여 넣어 주세요.\n(이 창에서는 마우스 오른쪽 단추로 붙여 넣습니다)\n\nKey ID: ";
        $in[] = trim((string) fgets(STDIN)); echo 'API 토큰: '; $in[] = trim((string) fgets(STDIN));
        if ($win && @sapi_windows_vt100_support(STDOUT, true)) echo "\e[H\e[2J\e[3J"; // 붙여 넣은 열쇠를 화면에서 지운다
    }
    [$id, $key] = $in + ['', ''];
    if (count($in) !== 2 || preg_match('/^[a-f0-9]{32}$/', $id) !== 1 || preg_match('/^[A-Za-z0-9_-]{20,200}$/', $key) !== 1) stop("열쇠 모양이 아닙니다. 첫 줄은 Key ID(32자리), 둘째 줄은 API 토큰만 있어야 합니다. 바꾼 것은 없습니다.");
    // 이 PC의 PHP에 인증서 목록이 없으면 Cloudflare에 닿지 못하므로, 옛 파일이면 한 줄을 더한다
    $at = "            CURLOPT_PROXY => '',";
    if (!str_contains($libText, 'CURLSSLOPT_NATIVE_CA')) {
        if (substr_count($libText, $at) !== 1) stop('LocalHttp.php의 모양이 예상과 다릅니다. 바꾼 것은 없습니다.');
        $newLib = str_replace($at, '            CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA,' . (str_contains($libText, "\r\n") ? "\r\n" : "\n") . $at, $libText);
    }
    // 실제로 쓰일 프로그램으로 열쇠를 시험한다. 회원 확인만 건너뛴다
    $tmp = sys_get_temp_dir() . '/kkb-relay-' . bin2hex(random_bytes(6)); mkdir($tmp, 0700);
    file_put_contents("$tmp/LocalHttp.php", $newLib); copy("$api/Turn.php", "$tmp/Turn.php"); $got = 0;
    if (!$ok($newLib)) stop('LocalHttp.php를 고친 모양이 맞지 않습니다. 바꾼 것은 없습니다.');
    require "$tmp/Turn.php";
    $http = static function (string $m, string $url, string $t, ?array $d) use (&$got): array {
        if (str_ends_with($url, '/account/whoami')) return [200, ['user_id' => '@relay-check:local']];
        $r = LocalHttp::request($m, str_replace('https://rtc.live.cloudflare.com', getenv('TALK_API_CF') ?: 'https://rtc.live.cloudflare.com', $url), $t, $d); $got = $r[0]; return $r;
    };
    [$s, $r] = (new Turn(['turnKeyId' => $id, 'turnApiToken' => $key, 'rateDir' => "$tmp/r"] + $old, $http))->handle('POST', ['origin' => $old['origin'], 'authorization' => 'Bearer relay-check-not-a-login'], 'local');
    foreach ([...glob("$tmp/r/*") ?: [], "$tmp/LocalHttp.php", "$tmp/Turn.php"] as $f) @unlink($f); @rmdir("$tmp/r"); @rmdir($tmp);
    $turn = $s === 200 && array_filter($r['iceServers'], static fn ($x) => isset($x['username'], $x['credential']) && preg_grep('/^turns?:/', $x['urls']));
    if (!$turn) stop(($got === 0 ? 'Cloudflare에 연결하지 못했습니다.' : (in_array($got, [401, 403, 404], true) ? "Cloudflare가 열쇠를 받아 주지 않았습니다($got). Key ID와 API 토큰을 다시 복사해 주세요." : "Cloudflare의 답이 예상과 다릅니다($got).")) . ' 바꾼 것은 없습니다.');
    echo "열쇠 확인: Cloudflare가 1시간짜리 통화 열쇠를 내주었습니다.\n";
    $end = max(strrpos($clean, '];') ?: 0, strrpos($clean, ');') ?: 0); $nl = str_contains($clean, "\r\n") ? "\r\n" : "\n";
    $head = rtrim(substr($clean, 0, $end));
    if ($end === 0) stop('설정 파일의 끝을 찾지 못했습니다. 바꾼 것은 없습니다.');
    $new = substr($clean, 0, $end) . "    'turnKeyId' => '$id', 'turnApiToken' => '$key',$nl" . substr($clean, $end);
    if (!$ok($new)) $new = $head . ",$nl    'turnKeyId' => '$id', 'turnApiToken' => '$key',$nl" . substr($clean, $end); // 마지막 값 뒤에 쉼표가 없는 파일
    $want += ['turnKeyId' => $id, 'turnApiToken' => $key];
}
if (!$ok($new)) stop('설정 파일을 고친 모양이 맞지 않습니다. 바꾼 것은 없습니다.');
$bak = $keep($file, $text); $libBak = $newLib === $libText ? '' : $keep($lib, $libText);
$undo = static function (string $why) use ($put, $file, $text, $lib, $libText): never {
    $a = $put($file, $text); $b = $put($lib, $libText);
    stop($why . ($a && $b ? ' 처음 상태로 되돌렸습니다.' : ' 되돌리지도 못했습니다. 옆에 있는 .bak 파일을 원래 이름으로 복사해 주세요.'));
};
if (($newLib !== $libText && !$put($lib, $newLib)) || !$put($file, $new)) $undo('파일을 저장하지 못했습니다.');
if (function_exists('opcache_invalidate')) @opcache_invalidate($file, true);
try { $now = $load($file); } catch (Throwable) { $now = null; }
if ($now != $want) $undo('저장한 설정이 예상과 다릅니다.');
$goal = $off ? 503 : 401; $code = 0;
for ($i = 0; $i < 5 && $code !== $goal; $i++) { if ($i) sleep(1); $code = $state(); } // PHP가 옛 파일을 잠깐 기억한다
if ($code !== $goal) $undo("톡 서버의 답이 예상과 다릅니다($code).");
if (!$off && is_file($keyFile)) echo @unlink($keyFile) ? "통화키.txt는 지웠습니다. 열쇠는 서버 설정에만 있습니다.\n" : "통화키.txt를 지우지 못했습니다. 직접 지워 주세요.\n";
echo "복사본: $bak", $libBak === '' ? '' : ", $libBak", "\n\n[끝] 통화 중계를 ", $off ? '껐습니다.' : "켰습니다. 이제 와이파이 한 대, 휴대폰 데이터 한 대로 전화를 걸어 보세요.", "\n";
