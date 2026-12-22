<?php
declare(strict_types=1);
// 톡 글 포인트와 대화 속 광고(보임 10P, 광고 화면 10초 뒤 완료 100P). kg_test_ 일회용 DB에서만.
// KG_DB_DSN=mysql:...dbname=kg_test_x php tests/ChatAdsTest.php
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\Activity;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'chatads' => 1, 'adcpc' => 0, 'actevents' => 1, 'talkpoints' => 1, 'adpoints' => 1]]));
$act = new Activity($db, $cfg, new Ledger($db, $cfg));
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('m', 40), 'https://talk.test', '/api', true);
$users = [];
$user = function () use ($auth, $db, &$users) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid; $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@ads-' . $uid . ':test.invalid', $uid]); return $uid; };
$ad = 'test-chat-ad'; $info = 'test-chat-info';
$entry = fn ($id, $kind) => json_encode(['id' => $id, 'kind' => $kind, 'topic' => 'food', 'words' => ['돈가스'], 'title' => '시험 광고', 'route' => '#/stores?q=돈가스'], JSON_UNESCAPED_UNICODE);
try {
    $db->run('INSERT INTO kg_ctx_catalog (id, entry) VALUES (?, ?), (?, ?)', [$ad, $entry($ad, 'ad'), $info, $entry($info, 'info')]);
    $a = $user(); $b = $user();
    $check($act->talk($a, ['n' => 5])['credited'] === 5, '글 5개 = 5P');
    $check($act->talk($a, ['n' => 5])['credited'] === 0, '같은 1분에 다시 보내도 0');
    $check($act->talk($b, ['n' => 500])['credited'] === 20, '1분에 20개까지만');
    foreach ([['n' => 0], ['n' => '3'], ['n' => 1, 'text' => '글'], []] as $bad) $check($code(fn () => $act->talk($b, $bad)) !== 'OK', '틀린 요청 거절 ' . json_encode($bad, JSON_UNESCAPED_UNICODE));
    $check($act->adShown($a, ['id' => $ad])['credited'] === 10 && $act->adShown($a, ['id' => $ad])['credited'] === 0, '광고가 보이면 10P, 같은 광고는 하루 한 번');
    $check($code(fn () => $act->adShown($a, ['id' => $info])) === 'BAD_CARD' && $code(fn () => $act->adShown($a, ['id' => 'nope'])) === 'BAD_CARD', '광고가 아니거나 없는 카드는 거절');
    $check($code(fn () => $act->adDone($a, ['id' => $ad])) === 'AD_NOT_STARTED', '시작 없이 완료 못 함');
    $check($act->adStart($a, ['id' => $ad])['seconds'] === 10 && $code(fn () => $act->adDone($a, ['id' => $ad])) === 'AD_TOO_SOON', '10초 전에는 완료 못 함');
    $k = 'av:' . substr(hash('sha256', "$a|ad"), 0, 33);
    $db->run('UPDATE kg_rate_limits SET window_start = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 11 SECOND) WHERE user_id = ?', [$k]);
    $check($act->adDone($a, ['id' => $ad])['credited'] === 100, '10초 지나면 완료로 100P');
    $check($code(fn () => $act->adDone($a, ['id' => $ad])) === 'AD_NOT_STARTED', '시작 표시는 한 번만 씀');
    $act->adStart($a, ['id' => $ad]); $db->run('UPDATE kg_rate_limits SET window_start = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 11 SECOND) WHERE user_id = ?', [$k]);
    $check($act->adDone($a, ['id' => $ad])['credited'] === 0, '같은 광고는 하루 한 번만 100P');
    $act->adStart($b, ['id' => $ad]); $db->run('UPDATE kg_rate_limits SET window_start = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 31 MINUTE) WHERE user_id = ?', ['av:' . substr(hash('sha256', "$b|ad"), 0, 33)]);
    $check($code(fn () => $act->adDone($b, ['id' => $ad])) === 'AD_NOT_STARTED', '30분 넘게 지난 시작은 무효');
    // 판매자가 신청하고 관리자가 승인한 키워드 광고가 대화 속 광고 목록에 들어간다
    $check(\Kkb\Services\Campaigns::sensitive('급 전 대출') && \Kkb\Services\Campaigns::sensitive('카지노 쿠폰') && !\Kkb\Services\Campaigns::sensitive('수제 돈가스'), '민감한 말 막기(띄어써도)');
    foreach (['casino 쿠폰','카.지.노','19금 영상','Online Gambling','성인용품'] as $w) $check(\Kkb\Services\Campaigns::sensitive($w), "금지어 막기: $w");
    foreach (['카1지1노','까지노','파워볼','ｃａｓｉｎｏ'] as $w) $check(\Kkb\Services\Campaigns::sensitive($w), "금지어 막기: $w");
    foreach (['미술 학원','기술 상담','대부분 할인','예술의 전당 근처','성인 영어 회화','슬로우 커피','18금 목걸이','대마도 여행','입술 보호제','토토로 인형','전술 게임','성인 피아노','미성년자 할인'] as $w) $check(!\Kkb\Services\Campaigns::sensitive($w), "보통 말은 통과: $w");
    $db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('stestshop000001', ?, 'APPROVED', '{}')", [$a]);
    $db->run("INSERT INTO kg_campaigns (id, shop, title, url, keywords, cpc, daily_limit, state) VALUES (?, 'stestshop000001', '골목 돈가스', '#/mall', ?, 10, 100, 'pending'), (?, 'stestshop000001', '카지노 쿠폰', '#/mall', ?, 10, 100, 'active')",
        [str_repeat('a', 32), json_encode(['돈가스', '점심'], JSON_UNESCAPED_UNICODE), str_repeat('b', 32), json_encode(['쿠폰'], JSON_UNESCAPED_UNICODE)]);
    $ids = fn () => array_column((new \Kkb\Services\ContextCards($db, $cfg))->items(), 'route', 'id');
    $check(!array_filter((new \Kkb\Services\ContextCards($db))->items(), fn ($e) => str_starts_with($e['id'], 'c-')), '스위치가 없으면 키워드 광고를 내지 않음');
    $camp = (new ReflectionClass(\Kkb\Services\Campaigns::class))->newInstanceWithoutConstructor();
    foreach (['db' => $db, 'cfg' => $cfg] as $k => $v) (new ReflectionProperty(\Kkb\Services\Campaigns::class, $k))->setValue($camp, $v);
    $check($code(fn () => $camp->search('점심')) === 'NOT_FOUND' && $code(fn () => $camp->click($b, ['id' => str_repeat('a', 32)])) === 'NOT_FOUND', '키워드 광고만 켜면 검색 광고·클릭 과금은 닫혀 있음');
    $ledger = fn () => (int) ($db->one("SELECT COUNT(*) n FROM kg_ad_ledger WHERE store_id = 'stestshop000001'")['n'] ?? 0);
    $before = $ledger();
    $check(!isset($ids()['c-' . str_repeat('a', 30)]), '승인 전에는 대화 광고에 없음');
    $db->run("UPDATE kg_campaigns SET state = 'active' WHERE id = ?", [str_repeat('a', 32)]);
    $got = $ids(); $check(($got['c-' . str_repeat('a', 30)] ?? '') === '#/mall?shop=stestshop000001' && !isset($got['c-' . str_repeat('b', 30)]), '승인하면 가게 화면으로 가는 대화 광고, 민감한 광고는 빠짐');
    $check($act->adShown($b, ['id' => 'c-' . str_repeat('a', 30)])['credited'] === 10, '승인된 키워드 광고도 보이면 10P');
    $check($ledger() === $before, '회원 포인트를 줘도 가게 광고비는 움직이지 않음');
    $sum = (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$a])['balance'];
    $check($sum === 115, '지갑 = 5 + 10 + 100');
    $own = 'c-' . str_repeat('a', 30);
    $check($act->adShown($a, ['id' => $own])['credited'] === 0 && $code(fn () => $act->adStart($a, ['id' => $own])) === 'OWN_AD', '가게 주인은 자기 광고로 포인트를 받지 않음');
    $kb = 'av:' . substr(hash('sha256', "$b|ad"), 0, 33);
    $act->adStart($b, ['id' => $ad]); $act->adStart($b, ['id' => $own]);
    $db->run('UPDATE kg_rate_limits SET window_start = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 11 SECOND) WHERE user_id = ?', [$kb]);
    $check($code(fn () => $act->adDone($b, ['id' => $ad])) === 'AD_NOT_STARTED' && $act->adDone($b, ['id' => $own])['credited'] === 100, '광고를 여러 개 열어도 타이머는 한 사람에 하나(마지막 것만)');
} finally {
    $db->run('DELETE FROM kg_ctx_catalog WHERE id IN (?, ?)', [$ad, $info]);
    $db->run("DELETE FROM kg_campaigns WHERE shop = 'stestshop000001'"); $db->run("DELETE FROM kg_mall_shops WHERE id = 'stestshop000001'");
    foreach ($users as $uid) foreach (['kg_idempotency', 'kg_daily_reward_counters', 'kg_reward_ledger', 'kg_reward_wallets', 'kg_matrix_accounts', 'kg_accounts'] as $t) $db->run("DELETE FROM $t WHERE user_id = ?", [$uid]);
    foreach ($users as $uid) $db->run("DELETE FROM kg_rate_limits WHERE user_id = ?", ['av:' . substr(hash('sha256', "$uid|ad"), 0, 33)]);
}
echo "chat-ads: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
