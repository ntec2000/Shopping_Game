<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\news.php (NewsFeed.php, LocalHttp.php와 같은 폴더)
// 누구나 볼 수 있는 새 소식 제목과 날씨만 준다. 설정 파일이 없어도 동작한다.
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/NewsFeed.php';
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') { http_response_code(405); exit; }
try {
    $out = json_encode((new NewsFeed(sys_get_temp_dir() . '/kkakkabatalk-news'))->get(time()), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    header('Cache-Control: public, max-age=60');
    echo $out;
} catch (Throwable $t) {
    error_log('[talk-api] news 실패: ' . get_class($t));
    http_response_code(503); header('Cache-Control: no-store');
    echo '{"code":"NEWS_UNAVAILABLE","message":"소식을 불러오지 못했어요"}';
}
