<?php
declare(strict_types=1);
/**
 * /www/video_clips/ 의 mp4를 kg_video_assets에 등록한다 (결정 D-4).
 *   php bin/register-videos.php /www/video_clips videos.json [--publish]
 * videos.json: [{"file": "intro.mp4", "title": "까까바 소개", "store": "까까바", "durationMs": 42000}]
 * - 파일명은 영문·숫자·-·_ 만 허용, 실제 파일이 있어야 등록
 * - content_hash(SHA-256)로 같은 영상 재등록 방지
 * - --publish 없이 실행하면 READY(비공개). 권리 확인 후 --publish로 공개
 */
require __DIR__ . '/../src/autoload.php';

[$dir, $json] = [$argv[1] ?? '', $argv[2] ?? ''];
$publish = in_array('--publish', $argv, true);
if (!is_dir($dir) || !is_file($json)) { fwrite(STDERR, "사용법: php bin/register-videos.php <영상폴더> <videos.json> [--publish]\n"); exit(2); }
$root = getenv('KG_ROOT') ?: dirname(__DIR__);
if (is_file($root . '/config.php')) foreach ((array) require $root . '/config.php' as $k => $v) if (getenv($k) === false) putenv("$k=$v");
$db = new Kkb\Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$urlBase = rtrim(getenv('KG_VIDEO_URL_BASE') ?: '/video_clips', '/');

foreach (json_decode((string) file_get_contents($json), true, 8, JSON_THROW_ON_ERROR) as $v) {
    $file = (string) ($v['file'] ?? '');
    if (preg_match('/^[A-Za-z0-9_-]{1,100}\.mp4$/', $file) !== 1) { echo "건너뜀(파일명): $file\n"; continue; }
    $path = rtrim($dir, '/') . '/' . $file;
    if (!is_file($path)) { echo "건너뜀(없음): $file\n"; continue; }
    $dur = (int) ($v['durationMs'] ?? 0);
    if ($dur < 1000) { echo "건너뜀(길이 필요): $file\n"; continue; }
    $hash = hash_file('sha256', $path);
    $id = substr($hash, 0, 32);
    $db->run(
        'INSERT INTO kg_video_assets (id, title, store_name, duration_ms, hls_url, content_hash, status) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE title = VALUES(title), store_name = VALUES(store_name), duration_ms = VALUES(duration_ms), hls_url = VALUES(hls_url), status = VALUES(status)',
        [$id, mb_substr((string) ($v['title'] ?? $file), 0, 200), mb_substr((string) ($v['store'] ?? '까까바'), 0, 100), $dur, "$urlBase/$file", $hash, $publish ? 'PUBLISHED' : 'READY'],
    );
    echo ($publish ? '공개' : '대기') . ": $file\n";
}
