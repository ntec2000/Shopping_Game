<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\city-weather.php (Weather.php, NewsFeed.php, LocalHttp.php와 같은 폴더)
// 누구나 볼 수 있는 도시 날씨만 준다. 도시 이름표만 받고 회원의 위치는 받지 않는다.
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/Weather.php';
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') { http_response_code(405); exit; }
$city = $_GET['city'] ?? 'seoul';
if (!is_string($city) || !isset(Weather::CITIES[$city])) { http_response_code(404); header('Cache-Control: no-store'); echo '{"code":"NO_CITY","message":"없는 도시예요"}'; exit; }
try {
    $out = (new Weather(sys_get_temp_dir() . '/kkakkabatalk-news'))->get($city, time()) ?? throw new RuntimeException('EMPTY');
    $json = json_encode($out, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    header('Cache-Control: public, max-age=300');
    echo $json;
} catch (Throwable $t) {
    error_log('[talk-api] weather 실패: ' . get_class($t));
    http_response_code(503); header('Cache-Control: no-store');
    echo '{"code":"WEATHER_UNAVAILABLE","message":"날씨를 불러오지 못했어요"}';
}
