<?php
/**
 * 영상 등록 페이지 (한 번 쓰고 지우세요). 올릴 곳: /www/kg-videos.php → https://kkakkaba.com/kg-videos.php
 * /www/video_clips/ 의 mp4를 보여 주고, 브라우저가 읽은 영상 길이와 입력한 제목으로 kg_video_assets에 등록한다.
 * 올린 지 1시간이 지나면 스스로 멈춘다. 비밀번호는 화면에 나오지 않는다.
 */
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src 'self'; frame-ancestors 'none'");
if (time() - (int) filemtime(__FILE__) > 3600) { http_response_code(410); exit('이 페이지는 만료됐어요. 서버에서 kg-videos.php를 지우세요.'); }
session_start();
$_SESSION['kgv'] ??= bin2hex(random_bytes(16));
$e = fn ($s) => htmlspecialchars((string) $s, ENT_QUOTES);

$dir = __DIR__ . '/video_clips';
$root = null;
foreach ([dirname(__DIR__) . '/kg-api', __DIR__ . '/api/_kg'] as $c) if (@is_file("$c/config.php")) { $root = $c; break; }
if (!$root) exit('kg-api/config.php를 찾지 못했어요.');
$conf = (array) require "$root/config.php";
try {
    $pdo = new PDO((string) $conf['KG_DB_DSN'], (string) $conf['KG_DB_USER'], (string) $conf['KG_DB_PASS'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
} catch (PDOException $ex) { exit('DB 접속 실패 (오류 ' . $e($ex->errorInfo[1] ?? $ex->getCode()) . ')'); }

$files = array_values(array_filter(array_map('basename', glob("$dir/*.mp4") ?: []), fn ($f) => preg_match('/^[A-Za-z0-9_-]{1,80}\.mp4$/', $f) === 1));
$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($_SESSION['kgv'], (string) ($_POST['t'] ?? ''))) exit('다시 열어서 시도하세요.');
    if (!isset($_POST['rights'])) $msg = '영상 사용 권리 확인에 체크해 주세요.';
    else {
        $n = 0;
        foreach ($files as $i => $f) {
            $title = trim((string) ($_POST['title'][$i] ?? ''));
            $store = trim((string) ($_POST['store'][$i] ?? ''));
            $ms = (int) ($_POST['ms'][$i] ?? 0);
            if ($title === '' || $ms < 1000 || $ms > 3_600_000) continue;
            $hash = hash_file('sha256', "$dir/$f");
            $pdo->prepare("INSERT INTO kg_video_assets (id, title, store_name, duration_ms, hls_url, content_hash, status) VALUES (?, ?, ?, ?, ?, ?, 'PUBLISHED')
                ON DUPLICATE KEY UPDATE title = VALUES(title), store_name = VALUES(store_name), duration_ms = VALUES(duration_ms), hls_url = VALUES(hls_url), status = 'PUBLISHED'")
                ->execute(['vc-' . substr($hash, 0, 16), mb_substr($title, 0, 200), mb_substr($store ?: '까까바', 0, 100), $ms, "/video_clips/$f", $hash]);
            $n++;
        }
        if (isset($_POST['hide_samples'])) $pdo->exec("UPDATE kg_video_assets SET status = 'BLOCKED' WHERE hls_url IS NULL");
        $msg = "{$n}개 등록했어요. 이제 이 파일(kg-videos.php)을 FTP에서 지우세요.";
    }
}
$reg = [];
foreach ($pdo->query('SELECT hls_url, title, duration_ms, status FROM kg_video_assets') as $r) $reg[basename((string) $r['hls_url'])] = $r;
?>
<!doctype html><meta name="viewport" content="width=device-width"><title>영상 등록</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:20px auto;padding:0 12px}.v{display:grid;grid-template-columns:160px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid #eee}video{width:160px;border-radius:8px;background:#000}input[type=text]{width:100%;padding:8px;margin:2px 0;box-sizing:border-box}.m{padding:10px;background:#e4f9f4;border-radius:8px}button{padding:12px 20px;font-size:16px;background:#7950ea;color:#fff;border:0;border-radius:999px}</style>
<h1>까까바 리워드 영상 등록</h1>
<?= $msg ? '<p class=m>' . $e($msg) . '</p>' : '' ?>
<p>제목과 매장 이름을 적고 맨 아래 <b>등록</b>을 누르세요. 영상 길이는 자동으로 읽어요. 제목을 비운 영상은 건너뜁니다.</p>
<form method=post>
<input type=hidden name=t value="<?= $e($_SESSION['kgv']) ?>">
<?php foreach ($files as $i => $f): $r = $reg[$f] ?? null; ?>
<div class=v>
  <video src="/video_clips/<?= $e($f) ?>" preload=metadata muted controls data-i="<?= $i ?>"></video>
  <div><b><?= $e($f) ?></b> <span id="d<?= $i ?>">길이 읽는 중…</span><?= $r ? ' · <small>등록됨(' . $e($r['status']) . ')</small>' : '' ?>
    <input type=text name="title[<?= $i ?>]" placeholder="제목 (예: 오늘의 갓 구운 빵)" value="<?= $e($r['title'] ?? '') ?>" maxlength=200>
    <input type=text name="store[<?= $i ?>]" placeholder="매장 이름" maxlength=100>
    <input type=hidden name="ms[<?= $i ?>]" id="ms<?= $i ?>" value="<?= $e($r['duration_ms'] ?? 0) ?>"></div>
</div>
<?php endforeach; ?>
<?= $files ? '' : '<p>/www/video_clips/ 에 영문·숫자 이름의 mp4가 없어요.</p>' ?>
<p><label><input type=checkbox name=rights> 이 영상들을 앱에서 보여 줄 권리가 있음을 확인했어요</label><br>
<label><input type=checkbox name=hide_samples checked> 파일이 없는 예시 영상은 숨기기</label></p>
<button>등록</button>
</form>
<script>
document.querySelectorAll('video').forEach(v => v.addEventListener('loadedmetadata', () => {
  const i = v.dataset.i, ms = Math.round(v.duration * 1000);
  document.getElementById('ms' + i).value = ms;
  document.getElementById('d' + i).textContent = Math.round(v.duration) + '초';
}));
</script>
