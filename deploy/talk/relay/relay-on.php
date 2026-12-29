<?php
declare(strict_types=1);
/**
 * 톡 서버 PC에서 관리자 권한으로 한 번 실행: 통화 중계(kkb-relay)를 설치하고 켠다. 보통은 relay-on.cmd를 두 번 누른다.
 *   C:\xampp\php\php.exe relay-on.php        켜기 (다시 실행하면 새 비밀값으로 다시 설치한다)
 *   C:\xampp\php\php.exe relay-on.php off    끄고 지우기
 * 같은 폴더에 kkb-relay.exe와 새 Turn.php가 있어야 한다. 비밀값은 여기서 만들고 화면에 내보내지 않는다.
 * 바꾸기 전에 복사해 두고, 확인에 실패하면 처음 상태로 되돌린다. 톡 서버와 Apache는 다시 켜지 않는다. 공유기는 건드리지 않는다.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
function stop(string $m): never { echo "\n[멈춤] $m\n"; exit(1); }
$file = getenv('TALK_API_CONFIG') ?: 'C:/xampp/talk-api-config.php';
$api = getenv('TALK_API_DIR') ?: 'C:/xampp/htdocs/kkakkabatalk.com/talk-api';
$home = getenv('RELAY_HOME') ?: 'C:/Program Files/kkb-relay'; // 관리자만 고칠 수 있는 폴더
$off = ($argv[1] ?? '') === 'off'; $win = PHP_OS_FAMILY === 'Windows'; $exe = 'kkb-relay.exe'; $turn = "$api/Turn.php";
$need = $off ? [$file] : [$file, $turn, "$api/call-relay.php", __DIR__ . "/$exe", __DIR__ . '/Turn.php'];
foreach ($need as $f) if (!is_readable($f)) stop("파일을 읽지 못했습니다: $f\n관리자 권한으로 실행했는지 확인해 주세요. 바꾼 것은 없습니다.");
$load = static fn (string $f): mixed => (static fn () => require $f)();
$old = $load($file); $text = (string) file_get_contents($file);
if (!is_array($old) || strlen((string) ($old['origin'] ?? '')) < 8) stop('설정 파일의 모양이 예상과 다릅니다. 바꾼 것은 없습니다.');
$host = (string) parse_url($old['origin'], PHP_URL_HOST);

$ok = static function (string $code): bool { try { token_get_all($code, TOKEN_PARSE); return true; } catch (ParseError) { return false; } };
/** 윈도 명령을 부른다. 시험에서는 RELAY_PS로 바꿔치기한다 */
$ps = static function (string $script) use ($win): bool {
    $r = 0; $fake = getenv('RELAY_PS');
    if ($fake) exec($fake . ' ' . escapeshellarg(base64_encode($script)), $o, $r);
    elseif ($win) exec('powershell -NoProfile -NonInteractive -EncodedCommand ' . base64_encode(mb_convert_encoding('$ErrorActionPreference="Stop"; $ProgressPreference="SilentlyContinue"; ' . $script, 'UTF-16LE')) . ' 2>&1', $o, $r);
    return $r === 0;
};
/** 비밀값이 든 파일은 읽을 사람만 정해 먼저 잠근 뒤 채운다 */
$locked = static function (string $f, string $body, string $more = '') use ($win): bool {
    if (file_put_contents($f, '') !== 0) return false;
    $r = 0;
    if ($win) exec('icacls ' . escapeshellarg(str_replace('/', '\\', $f)) . " /inheritance:r /grant:r *S-1-5-32-544:F *S-1-5-18:F $more", $o, $r); else chmod($f, 0600);
    return $r === 0 && file_put_contents($f, $body) === strlen($body);
};
/** 파일 권한이 그대로 남도록 같은 파일에 쓴다 */
$put = static fn (string $f, string $body): bool => file_put_contents($f, $body, LOCK_EX) === strlen($body);
/** 이 PC의 Apache에 가짜 로그인으로 묻는다. 켜져 있으면 401, 꺼져 있으면 503 */
$state = static function () use ($old): int {
    $url = getenv('TALK_API_PROBE') ?: $old['origin'] . '/talk-api/call-relay.php'; $at = parse_url($url);
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '{}', CURLOPT_RETURNTRANSFER => true, CURLOPT_PROXY => '', CURLOPT_TIMEOUT => 15, CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA,
        CURLOPT_RESOLVE => [$at['host'] . ':' . ($at['port'] ?? ($at['scheme'] === 'http' ? 80 : 443)) . ':127.0.0.1'],
        CURLOPT_HTTPHEADER => ['Origin: ' . $old['origin'], 'Authorization: Bearer relay-check-not-a-login']]);
    curl_exec($ch); return (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
};
/** 중계 프로그램에 STUN으로 말을 걸어 답이 오는지 본다 */
$alive = static function (string $proto): bool {
    $c = @stream_socket_client($proto . '://127.0.0.1:' . (getenv('RELAY_PORT') ?: '3478'), $n, $e, 2); if (!$c) return false;
    stream_set_timeout($c, 2); $id = random_bytes(12); fwrite($c, "\x00\x01\x00\x00\x21\x12\xA4\x42" . $id); $r = (string) fread($c, 1500); fclose($c);
    return str_starts_with($r, "\x01\x01") && substr($r, 8, 12) === $id;
};
$waitFor = static function (callable $f, int $n = 8): bool { for ($i = 0; $i < $n; $i++) { if ($i) sleep(1); if ($f()) return true; } return false; };
$remove = 'Get-ScheduledTask -TaskName "KKB-Call-Relay" -ErrorAction SilentlyContinue | ForEach-Object { $_ | Stop-ScheduledTask; $_ | Unregister-ScheduledTask -Confirm:$false }; '
    . 'Get-Process kkb-relay -ErrorAction SilentlyContinue | Stop-Process -Force; Get-NetFirewallRule -Group "KKB-Call-Relay" -ErrorAction SilentlyContinue | Remove-NetFirewallRule; Start-Sleep -Milliseconds 500; exit 0';
/** 예약 작업과 방화벽 규칙을 만들고 켠다 */
$dir = str_replace('/', '\\', $home);
$start = static fn (): bool => $ps("\$a = New-ScheduledTaskAction -Execute '$dir\\$exe' -Argument '\"$dir\\secret.txt\"' -WorkingDirectory '$dir'; \$p = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount -RunLevel Limited; "
    . "\$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero); "
    . "Register-ScheduledTask -TaskName 'KKB-Call-Relay' -Action \$a -Principal \$p -Settings \$s -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null; "
    . "foreach (\$t in 'UDP','TCP') { New-NetFirewallRule -DisplayName \"KKB-Call-Relay \$t 3478\" -Group 'KKB-Call-Relay' -Direction Inbound -Action Allow -Protocol \$t -LocalPort 3478 -Program '$dir\\$exe' | Out-Null }; Start-ScheduledTask -TaskName 'KKB-Call-Relay'");

$clean = (string) preg_replace("/^[ \\t]*'turnSecret'\\s*=>\\s*'[^'\\r\\n]*',[ \\t]*'turnUris'\\s*=>\\s*\\[[^\\]\\r\\n]*\\],[ \\t]*\\r?\\n/m", '', $text);
$want = $old; unset($want['turnSecret'], $want['turnUris']); $new = $clean;
if (!$off) {
    $secret = bin2hex(random_bytes(32)); $uris = ["turn:$host:3478?transport=udp", "turn:$host:3478?transport=tcp"];
    $end = max(strrpos($clean, '];') ?: 0, strrpos($clean, ');') ?: 0); $nl = str_contains($clean, "\r\n") ? "\r\n" : "\n";
    if ($end === 0) stop('설정 파일의 끝을 찾지 못했습니다. 바꾼 것은 없습니다.');
    $line = "    'turnSecret' => '$secret', 'turnUris' => ['$uris[0]', '$uris[1]'],$nl";
    $new = substr($clean, 0, $end) . $line . substr($clean, $end);
    if (!$ok($new)) $new = rtrim(substr($clean, 0, $end)) . ",$nl" . $line . substr($clean, $end); // 마지막 값 뒤에 쉼표가 없는 파일
    $want += ['turnSecret' => $secret, 'turnUris' => $uris];
    if (!isset($old['turnSecret']) && $alive('udp')) stop('3478번을 다른 프로그램이 쓰고 있습니다. 바꾼 것은 없습니다.');
}
if (!$ok($new)) stop('설정 파일을 고친 모양이 맞지 않습니다. 바꾼 것은 없습니다.');

$stamp = date('Ymd-His'); $bak = "$file.$stamp.bak"; $turnOld = is_file($turn) ? (string) file_get_contents($turn) : '';
if (!$locked($bak, $text)) { @unlink($bak); stop('설정을 복사해 두지 못했습니다. 바꾼 것은 없습니다.'); }
// 다시 설치할 때: 돌던 중계의 프로그램과 비밀값을 기억해 두고, 실패하면 그대로 다시 켠다
$had = !$off && isset($old['turnSecret']) && is_file("$home/$exe") && is_file("$home/secret.txt");
$was = $had ? [(string) @file_get_contents("$home/$exe"), (string) @file_get_contents("$home/secret.txt")] : ['', ''];
if ($had && ($was[0] === '' || trim($was[1]) !== $old['turnSecret'])) stop('지금 켜져 있는 중계를 읽지 못했습니다. off로 끈 뒤 다시 켜 주세요. 바꾼 것은 없습니다.');
$undo = static function (string $why) use ($put, $file, $text, $turn, $turnOld, $ps, $remove, $off, $bak, $had, $was, $home, $exe, $locked, $start, $waitFor, $alive): never {
    $a = $put($file, $text); $b = $turnOld === '' || $put($turn, $turnOld); $c = true;
    if (!$off) {
        $ps($remove);
        if ($had) $c = file_put_contents("$home/$exe", $was[0]) === strlen($was[0]) && $locked("$home/secret.txt", $was[1], '*S-1-5-19:R') && $start() && $waitFor(static fn () => $alive('udp') && $alive('tcp'));
        else { @unlink("$home/$exe"); @unlink("$home/secret.txt"); @rmdir($home); }
    }
    stop($why . (!$a || !$b ? " 되돌리지도 못했습니다. 이 복사본을 원래 이름으로 바꿔 주세요: $bak"
        : ($c ? ' 처음 상태로 되돌렸습니다.' . ($had ? ' 전에 돌던 중계도 다시 켰습니다.' : '') : ' 설정은 되돌렸지만 전에 돌던 중계를 다시 켜지 못했습니다. 이 파일을 한 번 더 실행해 주세요.')));
};
if ($off) {
    if (!$put($file, $new) || $load($file) != $want) $undo('설정을 저장하지 못했습니다.');
    if (!$ps($remove)) echo "예약 작업이나 방화벽 규칙을 지우지 못했습니다. 이름은 KKB-Call-Relay입니다.\n";
    @unlink("$home/$exe"); @unlink("$home/secret.txt"); @rmdir($home);
    if (!$waitFor(static fn () => $state() === 503)) stop('설정은 껐지만 톡 서버의 답이 예상과 다릅니다.');
    echo "\n[끝] 통화 중계를 끄고 지웠습니다. 공유기의 3478번은 따로 닫아 주세요.\n"; exit;
}
$ps($remove);
if ((!is_dir($home) && !@mkdir($home, 0755, true)) || !@copy(__DIR__ . "/$exe", "$home/$exe") || !$locked("$home/secret.txt", $secret, '*S-1-5-19:R')) $undo('중계 프로그램을 복사하지 못했습니다.');
if (!$start()) $undo('예약 작업이나 방화벽 규칙을 만들지 못했습니다.');
if (!$waitFor(static fn () => $alive('udp') && $alive('tcp'))) $undo('중계 프로그램이 답하지 않습니다.');
if (!$put($turn, (string) file_get_contents(__DIR__ . '/Turn.php')) || !$put($file, $new)) $undo('파일을 저장하지 못했습니다.');
try { $now = $load($file); } catch (Throwable) { $now = null; }
if ($now != $want) $undo('저장한 설정이 예상과 다릅니다.');
if (!$waitFor(static fn () => $state() === 401)) $undo('톡 서버의 답이 예상과 다릅니다.'); // PHP가 옛 파일을 잠깐 기억한다
file_put_contents(__DIR__ . "/Turn.php.$stamp.bak", $turnOld);
echo "설정 복사본: $bak\n\n[끝] 통화 중계를 켰습니다. PC를 다시 켜도 저절로 시작합니다.\n공유기에서 3478번(UDP, TCP)이 이 PC로 열려 있어야 바깥에서 통화가 됩니다.\n";
