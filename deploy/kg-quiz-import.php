<?php
/**
 * 상식 퀴즈 문제 넣기 (phpMyAdmin 대신 서버에서 직접). 한 번 쓰고 바로 지우세요.
 * 준비: zip의 sql 폴더를 /kg-api/sql/ 에 올림. 이 파일은 /www/ 에 올리고 https://kkakkaba.com/kg-quiz-import.php 를 엽니다.
 * 버튼을 누를 때마다 파일 하나씩(0013 머리말 → part01 → part02 …) 실행합니다. 올린 지 1시간이 지나면 멈춥니다.
 * DB 접속 정보는 /kg-api/config.php 에서 읽고 화면에 출력하지 않습니다.
 */
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');
if (time() - (int) filemtime(__FILE__) > 3600) { http_response_code(410); exit('이 파일은 만료됐어요. 서버에서 kg-quiz-import.php를 지우세요.'); }
set_time_limit(300);

$root = null;
foreach ([dirname(__DIR__) . '/kg-api', dirname((string) ($_SERVER['DOCUMENT_ROOT'] ?? __DIR__)) . '/kg-api'] as $c) if (@is_file("$c/config.php")) { $root = $c; break; }
$e = fn ($s) => htmlspecialchars((string) $s, ENT_QUOTES);
echo '<!doctype html><meta name="viewport" content="width=device-width"><title>퀴즈 문제 넣기</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 14px}button{font:inherit;padding:12px 20px;border-radius:12px;border:0;background:#7950ea;color:#fff}li.d{color:#0b7c68}.x{color:#d6324a}</style><h1>상식 퀴즈 문제 넣기</h1>';
if (!$root) exit('<p class=x>/kg-api/config.php 를 찾지 못했어요.</p>');
$files = array_merge(glob("$root/sql/0013_quiz_bank_v5.sql") ?: [], glob("$root/sql/0013_quiz_part*.sql") ?: [], glob("$root/sql/0017_quiz_extra.sql") ?: [], glob("$root/sql/0019_quiz_ai.sql") ?: []);
if (count($files) < 2) exit('<p class=x>/kg-api/sql/ 에 0013_quiz_bank_v5.sql 과 0013_quiz_part*.sql 파일을 올려 주세요.</p>');
$conf = (array) (static fn () => require "$root/config.php")();
try {
    $pdo = new PDO((string) $conf['KG_DB_DSN'], (string) $conf['KG_DB_USER'], (string) $conf['KG_DB_PASS'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
} catch (Throwable $t) { exit('<p class=x>DB 접속 실패 (오류 ' . $e($t->getCode()) . '). kg-check.php로 확인하세요.</p>'); }
$step = max(0, (int) ($_POST['step'] ?? -1));
$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($files[$step])) {
    $sql = (string) file_get_contents($files[$step]);
    try {
        $pdo->exec('SET NAMES utf8mb4');
        // 파일 안의 문장은 ";\n" 으로 끝난다 (스크립트가 만든 형식)
        foreach (preg_split('/;\s*\n/', $sql) as $st) { $st = trim(preg_replace('/^--.*$/m', '', $st)); if ($st !== '') $pdo->exec($st); }
        $msg = '<p>✔ ' . $e(basename($files[$step])) . ' 넣기 완료</p>';
        $step++;
    } catch (Throwable $t) { $msg = '<p class=x>✘ ' . $e(basename($files[$step])) . ' 실패: ' . $e(substr($t->getMessage(), 0, 200)) . '</p>'; }
} else $step = 0;
$n = (int) $pdo->query("SELECT COUNT(*) FROM kg_quiz_questions WHERE id < 1000000")->fetchColumn();
echo $msg . '<p>지금 DB의 자동 문제 수: <b>' . number_format($n) . '</b></p><ol>';
foreach ($files as $i => $f) echo '<li' . ($i < $step ? ' class=d' : '') . '>' . $e(basename($f)) . ($i < $step ? ' ✔' : '') . '</li>';
echo '</ol>';
if ($step < count($files)) echo '<form method=post><input type=hidden name=step value="' . $step . '"><button>' . $e(basename($files[$step])) . ' 넣기</button></form><p><small>버튼을 한 번씩 누르세요. 첫 파일(머리말)은 기존 자동 문제를 지우고 새로 넣을 준비를 합니다.</small></p>';
else echo '<p><b>모두 끝났어요.</b> 이 파일(kg-quiz-import.php)을 서버에서 지우세요.</p>';
