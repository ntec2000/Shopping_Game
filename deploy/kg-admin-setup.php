<?php
/**
 * 관리자 로그인 값 만들기 (한 번 쓰고 바로 지우세요).
 * 올릴 곳: /www/kg-admin-setup.php → 브라우저에서 https://kkakkaba.com/kg-admin-setup.php
 * 이 파일은 아무것도 저장하지 않습니다. 입력한 비밀번호로 해시를 만들고, 새 OTP 비밀키를 하나 만들어 보여 줄 뿐입니다.
 * 이미 config.php에 있는 값은 읽지도 출력하지도 않습니다. 올린 지 1시간이 지나면 스스로 멈춥니다.
 */
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'");
if (time() - (int) filemtime(__FILE__) > 3600) { http_response_code(410); exit('이 파일은 만료됐어요. 서버에서 kg-admin-setup.php를 지우세요.'); }

$e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
$out = ''; $err = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $user = trim((string) ($_POST['user'] ?? ''));
    $p1 = (string) ($_POST['p1'] ?? ''); $p2 = (string) ($_POST['p2'] ?? '');
    if (!preg_match('/^[A-Za-z0-9_.-]{3,32}$/', $user)) $err = '아이디는 영문·숫자 3~32자로 적어 주세요.';
    elseif (strlen($p1) < 12) $err = '비밀번호는 12자 이상으로 정해 주세요.';
    elseif (!hash_equals($p1, $p2)) $err = '두 비밀번호가 달라요.';
    else {
        $hash = password_hash($p1, PASSWORD_DEFAULT);
        $a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bytes = random_bytes(20); $bits = '';
        foreach (str_split($bytes) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
        $totp = ''; foreach (str_split($bits, 5) as $b) $totp .= $a[bindec(str_pad($b, 5, '0'))];
        $secret = bin2hex(random_bytes(32));
        $uri = 'otpauth://totp/' . rawurlencode('까까바 리워드:' . $user) . '?secret=' . $totp . '&issuer=' . rawurlencode('까까바 리워드') . '&digits=6&period=30';
        $conf = "    'KG_ADMIN_USER' => '" . $user . "',\n    'KG_ADMIN_PASS_HASH' => '" . $hash . "',\n    'KG_ADMIN_TOTP' => '" . $totp . "',\n"
            . "    // KG_SECRET이 이미 32자 이상 있으면 아래 줄은 넣지 마세요 (바꾸면 회원이 다시 로그인돼요)\n    'KG_SECRET' => '" . $secret . "',\n"
            . "    // 'KG_ADMIN_IPS' => '사무실 IP',   // 적으면 그 IP에서만 관리자 화면이 열려요";
        $out = '<h2>config.php에 넣을 줄</h2><p>/kg-api/config.php 의 return [ ... ] 안에 붙여 넣으세요.</p><textarea readonly rows="8">' . $e($conf) . '</textarea>'
            . '<h2>인증 앱에 등록</h2><p>Google Authenticator 같은 앱에서 "설정 키 입력"을 고르고 아래 키를 넣으세요 (시간 기준, 6자리).</p>'
            . '<p class="key">' . $e(trim(chunk_split($totp, 4, ' '))) . '</p><p class="small">' . $e($uri) . '</p>'
            . '<p class="warn">이 화면을 닫으면 다시 볼 수 없어요. 다 넣었으면 서버에서 kg-admin-setup.php 파일을 지우세요.</p>';
    }
}
?><!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>관리자 로그인 값 만들기</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#1d1838}h1{font-size:22px}h2{font-size:17px;margin-top:28px}
label{display:block;margin:12px 0 4px;font-weight:600}input,textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #ccc;border-radius:8px;font:inherit}
textarea{font:13px ui-monospace,monospace}button{margin-top:16px;padding:10px 18px;border:0;border-radius:8px;background:#7950ea;color:#fff;font-weight:700}
.err{color:#c62f45}.warn{background:#fff4e5;padding:10px 12px;border-radius:8px}.key{font:20px ui-monospace,monospace;letter-spacing:1px}.small{font-size:12px;color:#5d5878;word-break:break-all}</style></head>
<body><h1>관리자 로그인 값 만들기</h1>
<p>관리자 아이디와 비밀번호를 정하면, config.php에 넣을 줄과 OTP(인증 앱) 키를 만들어 드려요. 이 파일은 아무것도 저장하지 않아요.</p>
<?php if ($err) echo '<p class="err">' . $e($err) . '</p>'; ?>
<?php if ($out) echo $out; else { ?>
<form method="post" autocomplete="off">
<label for="u">관리자 아이디</label><input id="u" name="user" required pattern="[A-Za-z0-9_.\-]{3,32}" value="<?= $e((string) ($_POST['user'] ?? 'admin')) ?>">
<label for="p1">비밀번호 (12자 이상)</label><input id="p1" name="p1" type="password" minlength="12" required autocomplete="new-password">
<label for="p2">비밀번호 한 번 더</label><input id="p2" name="p2" type="password" minlength="12" required autocomplete="new-password">
<button type="submit">만들기</button></form>
<?php } ?>
</body></html>
