<?php
declare(strict_types=1);

/**
 * 프런트 컨트롤러. kkakkaba.com/api/ 아래에 둔다 (.htaccess가 모든 요청을 여기로 보냄).
 * 설정은 환경변수로만 받는다 (DB 비밀번호를 파일·저장소에 두지 말 것):
 *   KG_DB_DSN   예) mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4
 *   KG_DB_USER, KG_DB_PASS
 *   KG_ENV      dev | staging | production (기본 production)
 *   KG_AUTH     guest(기본, 서명 쿠키 게스트 계정) | dev(개발 토큰, KG_ENV=dev일 때만) | kakkaba(미구현 → 401)
 *   KG_AD_BANK     매장 광고 포인트 입금 계좌 안내 문구 (선택)
 *   KG_MATRIX_URL  채팅 계정 로그인: 쇼핑 API 서버에서 닿는 Synapse 주소 (예: http://127.0.0.1:8008). 비우면 꺼짐
 *   KG_MATRIX_SERVER_NAME 채팅 서버 이름 (Matrix ID의 : 뒤, 예: kkakkabatalk.com)
 *   KG_TALK_ADMIN_URL, KG_TALK_ADMIN_SECRET 관리자 화면의 톡 관리: 톡 서버 talk-admin.php 주소와 나눠 갖는 서명 키 (32자 이상). 비우면 꺼짐
 *   KG_TALK_ADMINS 톡 앱 관리자 목록 파일 (talk-handles/admins.json). 쇼핑몰 입점 승인에 쓴다. 톡 서버와 같은 PC일 때만, 비우면 승인 꺼짐
 *   KG_LINK_SECRET 까까바 앱 회원 연결 서명 키 (까까바 서버와 공유, 32자 이상)
 *   KG_LINK_SECRET_OLD 열쇠를 바꾸는 동안만 함께 받는 옛 열쇠 (보통 비움)
 *   KG_SECRET   쿠키 서명 키 (32자 이상 무작위), KG_ALLOWED_ORIGIN 예) https://kkakkaba.com
 *   KG_COUPONS  kg(기본, 게임 할인권 자체 원장. 현금성 할인권 교환은 막힘) | mock(개발: 가짜 코드 발급)
 *   KG_BASE_PATH 예) /api
 */
// 코드 위치: 저장소 그대로면 ../src, 서버에서는 웹 루트 밖 /kg-api (예: /www/api/index.php → /kg-api)
ini_set('display_errors', '0'); // XAMPP는 기본이 켜짐: PHP 경고가 응답에 섞이지 않게. 기록은 오류 로그에
header_remove('X-Powered-By'); // PHP 판 번호를 알리지 않는다
header('Content-Type: application/json; charset=utf-8');
/** 시작 단계 실패도 빈 화면 대신 JSON으로 알린다 (원인 세부는 서버 오류 로그에만). */
$boot = static function (string $code): never {
    http_response_code(500);
    echo json_encode(['code' => $code, 'message' => '서버 설정을 확인하세요'], JSON_UNESCAPED_UNICODE);
    exit;
};
$root = getenv('KG_ROOT') ?: (is_file(__DIR__ . '/../src/App.php') && is_file(__DIR__ . '/../src/autoload.php') ? dirname(__DIR__) : dirname(__DIR__, 2) . '/kg-api');
if (!@is_readable($root . '/src/autoload.php') || !@is_readable($root . '/src/App.php')) { error_log("[kg-api] 코드 폴더를 찾지 못함: $root (open_basedir·경로 확인)"); $boot('CODE_NOT_FOUND'); }
require $root . '/src/autoload.php';
if (!class_exists(\Kkb\App::class)) $boot('CODE_NOT_FOUND');
// 환경변수를 못 쓰는 호스팅이면 웹 루트 밖 config.php에서 읽는다 (저장소에 넣지 말 것). putenv가 막힌 호스팅도 있어 배열로 보관.
$KG = @is_file($root . '/config.php') ? (array) require $root . '/config.php' : [];
$conf = static fn (string $k, string $d = ''): string => getenv($k) !== false && getenv($k) !== '' ? (string) getenv($k) : (string) ($KG[$k] ?? $d);
\Kkb\Http\ClientIp::$trustedProxy = $conf('KG_TRUSTED_PROXY', ''); // 신뢰할 프록시 IP(쉼표 구분)의 마지막 X-Forwarded-For만 사용, 빈 값이면 무시

use Kkb\App;
use Kkb\Auth\DevHeaderAuth;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Auth\KakkabaSessionAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

$env = $conf('KG_ENV', 'production');
ini_set('display_errors', '0');

try {
    $db = new Db($conf('KG_DB_DSN'), $conf('KG_DB_USER'), $conf('KG_DB_PASS'));
} catch (Throwable) {
    error_log('[kg-api] DB 연결 실패');
    http_response_code(503);
    echo json_encode(['code' => 'DB_UNAVAILABLE', 'message' => '잠시 후 다시 시도하세요'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
$auth = match ($conf('KG_AUTH', 'guest')) {
    'dev' => $env === 'dev' ? new DevHeaderAuth() : new KakkabaSessionAuth(),
    'guest' => new GuestCookieAuth($db, $conf('KG_SECRET'), $conf('KG_ALLOWED_ORIGIN'), $conf('KG_BASE_PATH', '/'), $env !== 'dev'),
    default => new KakkabaSessionAuth(), // 까까바 계정 연동은 이후 (결정 D-2)
};
$mockCoupons = $conf('KG_COUPONS', 'kg') === 'mock'; // mock: 현금성 할인권도 가짜 코드로 교환 (개발 전용)
$cfg = Config::load($db);
$app = new App($db, $auth, new KgCouponClient($db, (int) $cfg->get('game.welcomeCoupons')), $mockCoupons, $cfg);
$app->gateway = Kkb\Pay\Pick::gateway($conf, $_SERVER);
$app->requireTalkLogin = (string) $conf('KG_REQUIRE_TALK_LOGIN', '0') === '1';
if ($app->matrix) { $app->matrix->url = trim((string) $conf('KG_MATRIX_URL', '')); $app->matrix->serverName = trim((string) $conf('KG_MATRIX_SERVER_NAME', '')); }
if ($auth instanceof GuestCookieAuth && ($app->requireTalkLogin || $app->matrix?->url !== '')) {
    $auth->talkGate = Kkb\Services\TalkAccountGate::local($conf('KG_TALK_CONFIG', dirname($root) . '/talk-api-config.php'));
}
$app->admin->talk = new Kkb\Services\TalkRelay(trim((string) $conf('KG_TALK_ADMIN_URL', '')), (string) $conf('KG_TALK_ADMIN_SECRET', ''));
$app->link->secret = (string) $conf('KG_LINK_SECRET', ''); // 까까바 서버와 나눠 갖는 서명 키 (32자 이상)
$app->link->secretOld = (string) $conf('KG_LINK_SECRET_OLD', ''); // 열쇠를 바꾸는 동안만 옛 열쇠 (끝나면 비운다)
// 관리자: 아이디 + 비밀번호 해시(password_hash) + OTP 비밀(Base32). 하나라도 없으면 관리자 기능은 꺼진다
$app->adPoints->bank = (string) $conf('KG_AD_BANK', '');       // 광고 포인트 입금 계좌 안내 (예: '○○은행 123-456 패스파인더랩스'), 비우면 "준비 중"
$app->adPoints->contact = (string) $conf('KG_AD_CONTACT', '');   // 광고 문의 연락처
// 전국 공연·행사: KOPIS·TourAPI 키(선택, 비우면 예시 데이터), 캐시 폴더(쓰기 가능, 비우면 시스템 임시 폴더)
$app->events->kopisKey = trim((string) $conf('KG_KOPIS_KEY', ''));
$app->events->tourKey = trim((string) $conf('KG_TOUR_KEY', ''));
$app->events->cacheDir = (string) $conf('KG_CACHE_DIR', '');
$app->admin->user = (string) $conf('KG_ADMIN_USER', '');
$app->admin->passHash = (string) $conf('KG_ADMIN_PASS_HASH', '');
$app->admin->totpSecret = (string) $conf('KG_ADMIN_TOTP', '');
$app->admin->secret = (string) $conf('KG_SECRET', '');
$app->videos->blockKey = $app->admin->secret;
$app->extras->secret = (string) $conf('KG_SECRET', '');
$app->owner->secret = (string) $conf('KG_SECRET', '');
$app->mall->secret = (string) $conf('KG_SECRET', '');
$app->karaoke->key = trim((string) $conf('KG_YOUTUBE_KEY', '')); // 비워 두면 노래방 찾기 칸이 꺼지고 주소 붙여 넣기만 된다
$app->ai->key = (string) $conf('KG_AI_KEY', ''); // 비워 두면 관리자 AI 초안 도우미 꺼짐
$app->ai->model = (string) $conf('KG_AI_MODEL', 'claude-haiku-5-5');
// 운영사 정보 (앱 아래·매장 화면에 표시, 비우면 안 보임). 입금 계좌는 광고와 같은 KG_AD_BANK
$app->market->company = ['name' => (string) $conf('KG_COMPANY_NAME', '패스파인더랩스'), 'ceo' => (string) $conf('KG_COMPANY_CEO', ''), 'address' => (string) $conf('KG_COMPANY_ADDRESS', ''),
    'phone' => (string) $conf('KG_COMPANY_PHONE', ''), 'email' => (string) $conf('KG_COMPANY_EMAIL', ''), 'bizNo' => (string) $conf('KG_COMPANY_BIZNO', ''),
    'mailOrderNo' => (string) $conf('KG_COMPANY_MAILORDER', ''), 'terms' => (string) $conf('KG_TERMS_URL', ''), 'privacy' => (string) $conf('KG_PRIVACY_URL', ''), 'bank' => (string) $conf('KG_AD_BANK', '')];
foreach (['KG_NAVER_ID','KG_NAVER_SECRET','KG_DATA_GO_KEY','KG_CURRENTS_KEY'] as $key) $app->liveFeed->keys[$key] = (string)$conf($key,'');
if ((string) $conf('KG_LOTTO_URL', '') !== '') $app->lotto->url = (string) $conf('KG_LOTTO_URL', ''); // 동행복권 공개 조회 주소가 바뀌면
$app->admin->ips = array_values(array_filter(array_map('trim', explode(',', (string) $conf('KG_ADMIN_IPS', '')))));
$app->admin->secureCookie = $env !== 'dev';
$app->stores->uploadDir = $conf('KG_UPLOAD_DIR', dirname(__DIR__) . '/reward/uploads'); // 기본: /www/reward/uploads (화면에서 ./uploads/로 보임)
$app->mall->adminsFile = (string) $conf('KG_TALK_ADMINS', ''); // 톡 앱의 관리자 목록 (같은 PC일 때만)
$app->auctionMeta->uploadDir = $app->stores->uploadDir;
$app->videos->dir = (string) $conf('KG_VIDEO_DIR', dirname($app->stores->uploadDir, 2) . '/video_clips'); // 기본: /www/video_clips
$app->videos->needFile = $env === 'production';
// 등록증 사진: 웹 폴더 밖. 기본은 kg-api 옆 폴더 (예: C:/xampp/kg-shop-docs, C:/xampp/kg-shop-keys/shop-docs.key)
\Kkb\Services\ShopDocs::$dir = (string) $conf('KG_SHOP_DOC_DIR', dirname(__DIR__, 2) . '/kg-shop-docs');
\Kkb\Services\ShopDocs::$ticketSecret = (string) $conf('KG_TALK_ADMIN_SECRET', ''); // 톡 서버 talkAdmin.secret과 같은 값
\Kkb\Services\ShopDocs::$keyFile = (string) $conf('KG_SHOP_DOC_KEY', dirname(__DIR__, 2) . '/kg-shop-keys/shop-docs.key');
} catch (Throwable $e) {
    error_log('[kg-api] 시작 실패: ' . get_class($e) . ': ' . $e->getMessage());
    $boot('BOOT_FAILED');
}

try {
    $req = Request::fromGlobals($conf('KG_BASE_PATH'));
} catch (\Kkb\Http\ApiError $e) {
    http_response_code($e->status);
    echo json_encode(['code' => $e->codeName, 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit;
}
if (!in_array($req->method, ['GET', 'POST'], true)) {
    http_response_code(405);
    echo json_encode(['code' => 'METHOD_NOT_ALLOWED', 'message' => '허용되지 않는 요청이에요'], JSON_UNESCAPED_UNICODE);
    exit;
}
// dev 전용 테스트 시계: 실시간 경매 시각을 고정해 시험한다 (운영에서는 무시)
if ($env === 'dev' && $conf('KG_AUTH', 'guest') === 'dev' && preg_match('/^\d{13}$/', (string) $req->header('X-KG-Test-Now'))) $app->live->now = (int) $req->header('X-KG-Test-Now');
$res = $app->handle($req);
http_response_code($res[0]);
foreach ($res[2] ?? [] as $k => $v) header("$k: $v");
if ($res[0] === 304) exit;
if ($res[1] instanceof Closure) { ($res[1])(); exit; } // 영상 파일은 JSON이 아니라 조각 그대로 보낸다
echo json_encode($res[1], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
