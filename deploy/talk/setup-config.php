<?php
declare(strict_types=1);
/**
 * 톡 서버 PC에서 한 번 실행: 서버 관리 전용 계정을 만들고 C:\xampp\talk-api-config.php를 채운다.
 *   C:\xampp\php\php.exe setup-config.php <homeserver.yaml 경로> [알림 주소]
 * 이미 있는 설정값은 그대로 두고 빈칸만 채우며, 고치기 전에 옆에 복사해 둔다. 다시 실행해도 된다.
 * 비밀번호와 토큰은 화면에 나오지 않는다. 계정 비밀번호는 저장하지 않으므로 이 계정으로는 로그인할 수 없다.
 * AI는 Ollama를 설치한 뒤 예시 파일을 보고 따로 켠다.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/talk-api/LocalHttp.php';
function stop(string $m): never { fwrite(STDERR, $m . "\n"); exit(1); }

$yaml = $argv[1] ?? ''; $file = getenv('TALK_API_CONFIG') ?: 'C:/xampp/talk-api-config.php';
$old = is_file($file) ? require $file : [];
if (!is_array($old)) stop('설정 파일을 읽지 못했습니다. 아무것도 바꾸지 않았습니다.');
$cfg = require __DIR__ . '/talk-api-config.example.php'; unset($cfg['ai']);
$cfg = array_replace_recursive($cfg, array_filter($old, fn ($v) => $v !== ''));
if (!LocalHttp::localUrl($cfg['synapse'])) stop('synapse 주소는 http://127.0.0.1:포트 모양이어야 합니다.');
$api = rtrim($cfg['synapse'], '/');
$works = fn (string $t): bool => $t !== '' && LocalHttp::request('GET', "$api/_synapse/admin/v2/users?limit=1", $t)[0] === 200;

if (!$works((string) $cfg['adminToken'])) {
    $text = is_file($yaml) ? (string) file_get_contents($yaml) : stop('homeserver.yaml 경로를 적어 주세요: php setup-config.php <homeserver.yaml 경로>');
    if (preg_match('/^registration_shared_secret:[ \t]*(?:"([^"\r\n]+)"|\'([^\'\r\n]+)\'|([^\s#"\']+))/m', $text, $m) !== 1) stop('homeserver.yaml에 registration_shared_secret이 없습니다. 아무것도 바꾸지 않았습니다.');
    [$s, $n] = LocalHttp::request('GET', "$api/_synapse/admin/v1/register", '');
    if ($s !== 200 || !is_string($n['nonce'] ?? null)) stop("Synapse에 연결하지 못했습니다($s). 아무것도 바꾸지 않았습니다.");
    $user = 'kkb-system-' . bin2hex(random_bytes(4)); $pw = bin2hex(random_bytes(32));
    [$s, $r] = LocalHttp::request('POST', "$api/_synapse/admin/v1/register", '', ['nonce' => $n['nonce'], 'username' => $user, 'displayname' => '까까바톡 서버 관리', 'password' => $pw, 'admin' => true,
        'mac' => hash_hmac('sha1', implode("\0", [$n['nonce'], $user, $pw, 'admin']), end($m))]);
    $cfg['adminToken'] = (string) ($r['access_token'] ?? '');
    if ($s !== 200 || !$works($cfg['adminToken'])) stop("관리 계정을 만들지 못했습니다($s). 설정 파일은 바꾸지 않았습니다.");
    echo "서버 관리 계정을 만들었습니다: $user\n";
}
if (strlen((string) $cfg['talkAdmin']['secret']) < 32) $cfg['talkAdmin']['secret'] = bin2hex(random_bytes(32));
// 알림 길(Apache Alias)이 아직 없는데 켜면 알림이 오지 않으므로, 길이 열렸을 때만 켠다
if (isset($argv[2])) $cfg['push']['url'] = $argv[2];
// 이 PC의 Apache에 바로 묻는다. 공유기가 안에서 밖 주소로 돌아오는 길을 막아도 확인할 수 있다 (인증서 이름은 그대로 확인)
$ch = curl_init($cfg['push']['url']); $at = parse_url($cfg['push']['url']);
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '{}', CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_RESOLVE => [($at['host'] ?? '') . ':' . ($at['port'] ?? (($at['scheme'] ?? '') === 'http' ? 80 : 443)) . ':127.0.0.1'], CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$push = in_array($code, [400, 422, 503], true);
if (!$push && !isset($old['push'])) unset($cfg['push']);

if ($cfg !== $old) {
    if (is_file($file) && !copy($file, $file . '.' . date('Ymd-His') . '.bak')) stop('전 설정을 복사하지 못해 멈췄습니다.');
    $s = "<?php\n// setup-config.php가 만든 설정. 비밀값이 있으니 GitHub나 채팅에 올리지 마세요.\nreturn " . var_export($cfg, true) . ";\n";
    if (file_put_contents("$file.new", $s) !== strlen($s) || !rename("$file.new", $file)) stop('설정 파일을 저장하지 못했습니다.');
}
echo '설정 저장: ', $file, "\n켜진 것: 기기 하나만 로그인, 첨부 삭제, 모임 신고, 신고 보기와 이용 정지, QR 로그인", $push ? ', 앱을 닫아도 오는 알림' : '', "\n";
if (!$push) echo '알림은 켜지 않았습니다(', $code ?: curl_error($ch), "). Apache에 /_matrix/push/v1/notify 길을 넣은 뒤 다시 실행하세요.\n";
