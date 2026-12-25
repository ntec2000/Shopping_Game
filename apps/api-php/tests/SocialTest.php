<?php
declare(strict_types=1);
// 프로필·등급·꾸미기(포인트)·포인트 선물 (in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Ledger;
use Kkb\Services\Social;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = Config::load($db);
$origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('t', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, $cfg);
$led = new Ledger($db, $cfg);
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$pid = getmypid();
$user = function (string $tag) use ($app, $origin, $db, $pid) {
    [, $g, $h] = $app->handle(new Request('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => "soc-$tag-$pid"], ''));
    preg_match('/kg_sid=([^;]+)/', $h['Set-Cookie'], $m);
    $nick = mb_substr("$tag$pid", 0, 20);
    $db->run('INSERT IGNORE INTO kg_reward_wallets (user_id) VALUES (?)', [$g['userId']]);
    $db->run('UPDATE kg_reward_wallets SET nickname = ? WHERE user_id = ?', [$nick, $g['userId']]);
    return ['id' => $g['userId'], 'nick' => $nick, 'h' => ['cookie' => 'kg_sid=' . $m[1], 'origin' => $origin]];
};
$req = fn (array $u, string $m, string $p, ?array $b = null, array $q = []) => $app->handle(new Request($m, $p, $u['h'] + ['idempotency-key' => bin2hex(random_bytes(8))], $b === null ? '' : json_encode($b), $q));
$a = $user('가'); $b = $user('나');

// 등급
$check(Social::grade(0)['name'] === '새싹' && Social::grade(2_999)['next']['name'] === '떡잎' && Social::grade(20_000)['name'] === '꽃봉오리' && Social::grade(5_000_000)['next'] === null, '등급 경계');
$db->tx(fn () => $led->credit($a['id'], 25_500, '시험', 'admin:soc1'));
[$c, $me] = $req($a, 'GET', '/v1/profile/me');
$check($c === 200 && $me['grade']['name'] === '꽃봉오리' && $me['grade']['next']['name'] === '꽃' && $me['points'] === 25_500, '모은 포인트로 등급');

// 프로필
[$c, $e] = $req($a, 'POST', '/v1/profile', ['bio' => '놀러 와요 https://evil.example']);
$check($c === 422 && $e['code'] === 'NO_LINKS', '소개에 링크 막음');
$check($req($a, 'POST', '/v1/profile', ['avatar' => '💣'])[1]['code'] === 'BAD_AVATAR', '고를 수 없는 그림');
[$c, $me] = $req($a, 'POST', '/v1/profile', ['bio' => '경매 좋아해요', 'avatar' => '🦊', 'theme' => 'mint']);
$check($c === 200 && $me['bio'] === '경매 좋아해요' && $me['avatar'] === '🦊' && $me['theme'] === 'mint', '프로필 저장');
$check($req($a, 'POST', '/v1/profile', ['theme' => 'sky'])[1]['bio'] === '경매 좋아해요', '일부만 바꾸면 나머지 유지');

// 포인트로 꾸미기
$check($req($a, 'POST', '/v1/profile', ['shown' => ['crown']])[1]['code'] === 'BAD_SHOWN', '안 가진 꾸미기는 못 붙임');
[$c, $me] = $req($a, 'POST', '/v1/profile/decor/crown');
$check($c === 200 && $me['points'] === 23_500 && in_array('crown', $me['owned'], true), '포인트로 꾸미기 사기 (2,000P 차감)');
$check($req($a, 'POST', '/v1/profile/decor/crown')[1]['code'] === 'ALREADY_OWNED', '같은 것 두 번 못 삼');
foreach (['castle', 'rocket', 'rainbow', 'cat', 'balloon', 'cake', 'music', 'flower', 'star'] as $d) $req($a, 'POST', "/v1/profile/decor/$d");
[$c, $me] = $req($a, 'GET', '/v1/profile/me');
$check(count($me['owned']) === 10 && $me['points'] === 23_500 - 15_200, '여러 개 사기');
$db->tx(fn () => $led->credit($a['id'], -($me['points'] - 100), '시험', 'admin:soc-drain'));
$db->run('DELETE FROM kg_profile_items WHERE user_id = ? AND item_id = ?', [$a['id'], 'castle']);
$check($req($a, 'POST', '/v1/profile/decor/castle')[1]['code'] === 'INSUFFICIENT_POINTS', '포인트 부족');
$db->tx(fn () => $led->credit($a['id'], 24_900, '시험', 'admin:soc-refill'));
[, $st] = $req($a, 'GET', '/v1/rewards/stats', null, ['days' => '7']);
$check($st['spentBy']['item'] === 17_200, '포인트 현황: 꾸미기는 아이템 구매');
$req($a, 'POST', '/v1/profile', ['shown' => ['crown']]);
[$c, $pub] = $req($b, 'GET', '/v1/profile/user', null, ['nick' => $a['nick']]);
$check($c === 200 && $pub['shown'][0]['id'] === 'crown' && !isset($pub['seeds']) && !isset($pub['grade']['earned']) && $pub['grade']['name'] === '꽃봉오리', '남의 프로필: 공개 정보만');
$check($req($b, 'GET', '/v1/profile/user', null, ['nick' => '없는사람xyz'])[0] === 404, '없는 닉네임 404');

// 포인트 선물
$check($req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 500])[1]['code'] === 'VERIFY_FIRST', '게스트는 선물 못 함');
$db->run("UPDATE kg_accounts SET kind = 'KAKKABA', created_at = NOW() - INTERVAL 30 DAY WHERE user_id IN (?, ?)", [$a['id'], $b['id']]);
$check($req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 1500])[1]['code'] === 'BAD_AMOUNT', '1회 한도');
$check($req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 150])[1]['code'] === 'BAD_AMOUNT', '100P 단위');
$check($req($a, 'POST', '/v1/gifts', ['to' => $a['nick'], 'amount' => 500])[1]['code'] === 'SELF_GIFT', '나에게는 못 보냄');
[$c, $g] = $req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 1000, 'memo' => '생일 축하']);
$check($c === 200 && $g['balance'] === 24_000 && $g['sentToday'] === 1000, '선물 보내기: 내 포인트 차감');
[, $bs] = $req($b, 'GET', '/v1/rewards/summary');
$check(($bs['balance'] ?? $bs['points'] ?? null) === 1000 || $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$b['id']])['balance'] == 1000, '받는 사람 포인트 증가');
$req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 1000]); $req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 1000]);
$check($req($a, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 100])[1]['code'] === 'GIFT_DAY_LIMIT', '하루 보내기 한도 3,000P');
[, $bm] = $req($b, 'GET', '/v1/profile/me');
$check($bm['grade']['name'] === '새싹' && $bm['grade']['earned'] === 0 && $bm['points'] === 3000, '받은 선물은 등급에 안 들어감');
[, $list] = $req($b, 'GET', '/v1/gifts');
$check(count($list) === 3 && $list[0]['dir'] === 'in' && $list[0]['who'] === $a['nick'], '선물 기록');
[, $st] = $req($b, 'GET', '/v1/rewards/stats', null, ['days' => '7']);
$check($st['periodEarned'] === 0 && $st['balance'] === 3000, '포인트 현황: 받은 선물은 모은 포인트 아님');
$db->run('UPDATE kg_accounts SET created_at = NOW() WHERE user_id = ?', [$b['id']]);
$check($req($b, 'POST', '/v1/gifts', ['to' => $a['nick'], 'amount' => 100])[1]['code'] === 'TOO_NEW', '가입 7일 안에는 못 보냄');

// 이모티콘 샵: 기본 꺼짐, 가격은 서버가 정하고, 선물은 하루 선물 한도에 합친다
$check($req($a, 'GET', '/v1/emoticons')[1]['code'] === 'FEATURE_OFF', '이모티콘 샵은 기본 꺼짐');
$on = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($on, array_replace_recursive($cfg->values, ['features' => ['emoticon' => 1]]));
$shop = new App($db, new GuestCookieAuth($db, str_repeat('t', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, $on);
$buy = fn (array $u, string $set, array $body = [], ?string $key = null) => $shop->handle(new Request('POST', "/v1/emoticons/$set/buy", $u['h'] + ['idempotency-key' => $key ?? bin2hex(random_bytes(8))], json_encode((object) $body)));
$own = fn (array $u) => $shop->handle(new Request('GET', '/v1/emoticons', $u['h'], ''))[1];
$bal = fn (array $u) => (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u['id']])['balance'];
$d = $user('다'); $f = $user('라'); $mx = "@emo$pid:t.test"; $mxd = "@emd$pid:t.test";
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx, $f['id']]);
$db->tx(fn () => $led->credit($d['id'], 5_000, '시험', 'admin:emo'));
foreach (['kabi-day', 'none-work', 'kabi-none'] as $x) $check($buy($d, $x)[0] === 404, "무료·없는 세트는 404: $x");
$key = bin2hex(random_bytes(8));
$check($buy($d, 'kabi-work', ['price' => 1, 'points' => 0], $key)[0] === 200 && $bal($d) === 4_700, '서버 가격 300P로 받기');
$check($buy($d, 'kabi-work', ['price' => 1, 'points' => 0], $key)[0] === 200 && $bal($d) === 4_700, '같은 요청을 다시 보내도 한 번만 뺌');
$check($buy($d, 'kabi-work')[1]['code'] === 'ALREADY_OWNED' && $bal($d) === 4_700 && $own($d)['owned'] === ['kabi-work'], '이미 가진 세트는 포인트를 빼지 않음');
$check($buy($f, 'kabi-work')[1]['code'] === 'INSUFFICIENT_POINTS' && $own($f)['owned'] === [], '포인트가 모자라면 받지 못함');
$check($buy($d, 'kabi-love', ['to' => $mx])[1]['code'] === 'VERIFY_FIRST', '톡에 연결해야 선물');
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mxd, $d['id']]);
$check($buy($d, 'kabi-love', ['to' => $mxd])[1]['code'] === 'SELF_GIFT' && $buy($d, 'kabi-love', ['to' => '@none:t.test'])[0] === 404 && $buy($d, 'kabi-love', ['to' => null])[1]['code'] === 'BAD_RECEIVER' && $bal($d) === 4_700, '나·없는 사람·빈 값에게 선물 못 함');
$check($buy($d, 'kabi-love', ['to' => $mx])[0] === 200 && $bal($d) === 4_400 && $own($f)['owned'] === ['kabi-love'] && $own($d)['owned'] === ['kabi-work'] && $bal($f) === 0, '선물: 내 포인트만 줄고 친구가 세트를 받음');
$check($buy($d, 'kabi-love', ['to' => $mx])[1]['code'] === 'ALREADY_OWNED' && $bal($d) === 4_400, '친구가 가진 세트는 포인트를 빼지 않음');
$n = 0; foreach (Kkb\Services\Emoticons::WHO as $w) if ($w !== 'kabi' && $buy($d, "$w-love", ['to' => $mx])[0] === 200) $n++;
$check($n === 9 && $buy($d, 'kabi-trip', ['to' => $mx])[1]['code'] === 'GIFT_DAY_LIMIT' && $bal($d) === 1_700, '이모티콘 선물도 하루 3,000P 한도');
$check(!in_array('kabi-love', $own($d)['popular'], true), '받은 수가 적으면 인기 순위를 내지 않음');
[, $st] = $req($d, 'GET', '/v1/rewards/stats', null, ['days' => '7']);
$check($st['spentBy']['item'] === 3_300, '포인트 현황: 이모티콘은 아이템');

echo "social: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
