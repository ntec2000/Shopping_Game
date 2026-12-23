<?php
declare(strict_types=1);
// 광고 대상 고르기: 동의한 성인만, 50명 기준(미리 보기·신청·승인·내보내기), 어림수, 보여 줄 사람 수, 동의를 거두면 바로 빠짐, 공개 목록과 분리
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Services\{AdSlots, Mall, Stats, Stores};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$mk = function (array $on) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => $on])); return $c; };
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$cfg = $mk(['adslots' => 1, 'adtarget' => 1, 'stats' => 1]); $noTarget = $mk(['adslots' => 1, 'adtarget' => 0]);
$mall = new Mall($db, $cfg, new Stores($db, $cfg)); $id = fn () => sprintf('%08x-0000-4000-8000-%012x', random_int(0, 0xffffffff), random_int(0, 0xffffffffff));
$admins = sys_get_temp_dir() . '/kg-adt-' . getmypid() . '.json'; $boss = $id(); file_put_contents($admins, json_encode(['owner' => '@adtboss:test.invalid', 'admins' => (object) []])); $mall->adminsFile = $admins;
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@adtboss:test.invalid', $boss]);
$owner = $id(); $shop = 's' . bin2hex(random_bytes(7)) . 'a';
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', '{\"name\":\"대상 시험\"}')", [$shop, $owner]);
$y = (int) substr(Db::kstDay($db->nowMs()), 0, 4); $people = [];
$add = function (int $n, ?string $sex, int $age, string $region, bool $agreed = true) use ($db, $id, $y, &$people) { for ($i = 0; $i < $n; $i++) { $u = $id(); $people[] = $u;
    $db->run('INSERT INTO kg_people (uid, agreed_ms, sex, born, region) VALUES (?, ?, ?, ?, ?)', [$u, $agreed ? 1 : null, $sex, $y - $age, $region]); } return $u; };
$s = new AdSlots($db, $cfg, $mall); $tomorrow = date('Y-m-d', strtotime(Db::kstDay($db->nowMs()) . ' +1 day'));
try {
    $f = $add(60, 'f', 34, '서울'); $add(3, 'm', 34, '서울'); $minor = $add(1, 'f', 19, '서울'); $add(30, 'f', 34, '서울', false);
    $check([AdSlots::rough(49), AdSlots::rough(50), AdSlots::rough(99), AdSlots::rough(1000), AdSlots::rough(1180)] === [null, 50, 50, 1000, 1100], '어림수: 50명 미만 없음, 1,000명까지 50명 단위, 그 위 100명 단위');
    $check($s->reach($owner, ['sex' => 'f', 'ages' => '30', 'regions' => '서울']) === ['about' => 50, 'few' => false], '동의한 성인만 센다(미성년·동의 안 한 사람 빠짐)');
    $check($s->reach($owner, ['sex' => 'm']) === ['about' => null, 'few' => true], '50명 미만이면 숫자 없음');
    $check($code(fn () => $s->reach($owner, ['ages' => '10'])) === 'BAD_TARGET' && $code(fn () => $s->book($owner, ['day' => $tomorrow, 'title' => 'x', 'target' => ['cap' => 49]])) === 'BAD_TARGET', '10대·50명 미만 인원은 고를 수 없음');
    $check($code(fn () => $s->book($owner, ['day' => $tomorrow, 'title' => '좁게', 'target' => ['sex' => 'm']])) === 'FEW', '신청할 때도 50명 기준');
    $check($code(fn () => (new AdSlots($db, $noTarget, $mall))->book($owner, ['day' => $tomorrow, 'title' => 'x', 'target' => ['sex' => 'f']])) === 'BAD_TARGET', '스위치가 꺼지면 대상 고르기 없음');
    $a = $s->book($owner, ['day' => $tomorrow, 'title' => '서울 30대 여성', 'target' => ['sex' => 'f', 'ages' => ['30'], 'regions' => ['서울'], 'cap' => 50]]);
    $check($a['state'] === 'pending' && $a['target']['cap'] === 50, '대상과 사람 수를 담아 신청');
    $db->run('UPDATE kg_people SET agreed_ms = NULL WHERE uid IN (' . implode(',', array_fill(0, 15, '?')) . ')', array_slice($people, 0, 15));
    $check($code(fn () => $s->decide($boss, $a['id'], true)) === 'FEW', '승인할 때 다시 세어 50명 미만이면 거절');
    $db->run('UPDATE kg_people SET agreed_ms = 1 WHERE uid IN (' . implode(',', array_fill(0, 15, '?')) . ')', array_slice($people, 0, 15));
    $s->decide($boss, $a['id'], true);
    $db->run('UPDATE kg_ad_slots SET day = ? WHERE id = ?', [Db::kstDay($db->nowMs()), $a['id']]); // 오늘 보이게
    $check(!in_array('slot-' . $a['id'], array_column(AdSlots::today($db, $cfg), 'id'), true), '대상 광고는 공개 목록에 없음');
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@adtf:test.invalid', $f]);
    $m1 = $s->mine($f)['ads']; $s->mine($f);
    $check(count($m1) === 1 && $m1[0]['why'] === '내 정보에 맞춘 광고' && (int) $db->one('SELECT shown FROM kg_ad_slots WHERE id = ?', [$a['id']])['shown'] === 1, '맞는 회원에게만, 하루 한 번만 센다');
    $check($s->mine($minor)['ads'] === [] && $s->mine($people[61])['ads'] === [] && $s->mine($id())['ads'] === [], '미성년·다른 성별·정보 없는 회원은 빈 목록');
    (new Stats($db, $cfg, $mall))->about($f, ['agree' => false]);
    $check($s->mine($f)['ads'] === [], '동의를 거두면 바로 다음 요청부터 빠짐');
    $other = $people[1]; $db->run('UPDATE kg_ad_slots SET shown = 50 WHERE id = ?', [$a['id']]);
    $check($s->mine($other)['ads'] === [], '보여 줄 사람 수가 차면 멈춤');
    $db->run('UPDATE kg_ad_slots SET shown = 0 WHERE id = ?', [$a['id']]);
    $db->run('UPDATE kg_people SET agreed_ms = NULL WHERE uid IN (' . implode(',', array_fill(0, 20, '?')) . ')', array_slice($people, 2, 20));
    $check($s->mine($other)['ads'] === [], '내보내는 중에 50명 아래로 줄면 쉼');
    $check((new AdSlots($db, $noTarget, $mall))->mine($other)['ads'] === [], '스위치가 꺼지면 빈 목록');
    $check($db->one('SELECT state FROM kg_ad_slots WHERE id = ?', [$a['id']])['state'] === 'targeted', '승인된 대상 광고는 approved가 아니라 targeted(옛 판에서 모두에게 보이지 않게)');
    $db->run('UPDATE kg_people SET agreed_ms = 1 WHERE uid IN (' . implode(',', array_fill(0, 20, '?')) . ')', array_slice($people, 2, 20));
    $db->run('UPDATE kg_ad_slots SET shown = 49 WHERE id = ?', [$a['id']]);
    $two = [$s->mine($people[30])['ads'], $s->mine($people[31])['ads']];
    $check(count($two[0]) === 1 && $two[1] === [] && (int) $db->one('SELECT shown FROM kg_ad_slots WHERE id = ?', [$a['id']])['shown'] === 50, '사람 수 한도는 조건부 UPDATE로: 49에서 두 사람이 와도 한 사람만');
    $check(count($s->mine($people[30])['ads']) === 1, '오늘 이미 본 사람은 한도가 차도 다시 보인다(새로 세지 않음)');
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@adtowner:test.invalid', $owner]);
    $st = new Stats($db, $cfg, $mall); $mineAd = fn () => array_values(array_filter($st->report($owner, ['kind' => 'shop', 'days' => 7])['ads'], fn ($x) => $x['id'] === 'slot-' . $a['id']))[0] ?? null;
    $r = $mineAd(); $check($r && $r['targeted'] && $r['show'] === null && $r['click'] === null && !$r['ended'], '대상 광고: 끝나기 전에는 노출·누름 수를 보이지 않음');
    $check($code(fn () => $st->report($owner, ['kind' => 'ad', 'scope' => 'slot-' . $a['id'], 'days' => 7])) === 'NOT_FOUND', '대상 광고는 따로 된 통계(시간별·문의·주문)를 열지 않음');
    $v = array_values(array_filter($s->board($owner, substr(Db::kstDay($db->nowMs()), 0, 7))['mine'], fn ($x) => $x['id'] === $a['id']))[0];
    $check($v['shown'] === null, '내 신청 목록의 보인 수도 끝나기 전에는 없음');
    $check($code(fn () => $s->book($owner, ['day' => $tomorrow, 'title' => '', 'target' => ['sex' => 'm']])) === 'BAD_AD', '제목을 비우면 대상 인원보다 먼저 BAD_AD(인원을 알아내는 데 쓰지 못함)');
    $db->run('UPDATE kg_rate_limits SET hits = 30 WHERE user_id = ? AND window_start = UTC_DATE()', ['ar:' . substr(hash('sha256', $owner), 0, 33)]);
    $check($code(fn () => $s->book($owner, ['day' => $tomorrow, 'title' => '또', 'target' => ['sex' => 'm']])) === 'RATE_LIMITED', '대상 신청도 어림 인원 보기와 같은 하루 30번');
    // 관심사: 동의한 회원만 직접 고르고, 동의를 거두면 함께 지워진다. 가게는 관심사로 고르고, 하나라도 맞으면 보인다
    $st2 = new Stats($db, $cfg, $mall); $g = $people[40];
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@adtg:test.invalid', $g]);
    $check($code(fn () => $st2->about($g, ['interests' => ['health']])) === 'BAD_ABOUT' && $code(fn () => $st2->about($g, ['interests' => ['food', 'food']])) === 'BAD_ABOUT', '목록 밖·겹친 관심사 거절');
    $check($code(fn () => $st2->about($g, ['interests' => ['food', 'pets']])) === 'AGREE_INTERESTS', '관심사 동의 칸이 따로 있어야 함');
    $st2->about($g, ['interests' => ['food', 'pets'], 'interestsAgree' => true]);
    $check($st2->about($g)['interests'] === ['food', 'pets'], '관심사 저장');
    $nobody = $id(); $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@adtn:test.invalid', $nobody]);
    $check($code(fn () => $st2->about($nobody, ['interests' => ['food'], 'interestsAgree' => true])) === 'AGREE_FIRST', '맞춤 광고에 동의하지 않으면 관심사를 넣을 수 없음');
    $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', ['ar:' . substr(hash('sha256', $owner), 0, 33)]); // 위 시험이 하루 30번을 채웠다
    foreach (array_slice($people, 0, 55) as $u) $db->run("UPDATE kg_people SET interests = 'food,travel' WHERE uid = ?", [$u]);
    $check($s->reach($owner, ['interests' => 'food,tech'])['about'] === 50 && $s->reach($owner, ['interests' => 'tech,home'])['few'] === true, '관심사 도달 인원(하나라도 맞으면)');
    $check($code(fn () => $s->reach($owner, ['interests' => 'food'])) === 'BAD_TARGET', '관심사는 2개 이상 골라야 함');
    $check($code(fn () => $s->reach($owner, ['interests' => 'religion'])) === 'BAD_TARGET', '목록 밖 관심사로 고를 수 없음');
    $st2->about($g, ['agree' => false]);
    $check($db->one('SELECT interests FROM kg_people WHERE uid = ?', [$g]) === null, '동의를 거두면 관심사도 지움');
    // App을 거쳐서: 신청이 FEW로 거절돼도 하루 30번에 세지고(거래 밖에서 센다) 그날 값도 남는다
    $devId = random_int(100000000, 999999999); $dev = Kkb\Auth\DevHeaderAuth::uuidFor($devId); $shop2 = 's' . bin2hex(random_bytes(7)) . 'b';
    $db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', '{\"name\":\"앱 시험\"}')", [$shop2, $dev]);
    $app = new Kkb\App($db, new Kkb\Auth\DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $mk(['adslots' => 1, 'adtarget' => 1, 'shopmall' => 1]));
    $post = fn (array $b) => $app->handle(new Kkb\Http\Request('POST', '/v1/mall/ads/slots', ['authorization' => "Bearer dev-$devId", 'idempotency-key' => bin2hex(random_bytes(12))], json_encode($b, JSON_UNESCAPED_UNICODE)));
    $codes = []; for ($i = 0; $i < 31; $i++) { $r = $post(['day' => $tomorrow, 'title' => '좁게', 'target' => ['sex' => 'm', 'regions' => ['부산']]]); $codes[] = $r[0] . ':' . ($r[1]['error']['code'] ?? $r[1]['code'] ?? ''); }
    $check(count(array_filter(array_slice($codes, 0, 30), fn ($x) => $x === '422:FEW')) === 30 && $codes[30] === '429:RATE_LIMITED', 'App을 거쳐 FEW로 30번 거절되면 31번째는 RATE_LIMITED');
    $check((int) $db->one("SELECT COUNT(*) n FROM kg_ad_reach WHERE day = ?", [Db::kstDay($db->nowMs())])['n'] >= 1, '거절돼도 그날 센 값은 남음');
    // 순서만 바꾼 조건은 같은 그날 값
    $n0 = (int) $db->one('SELECT COUNT(*) n FROM kg_ad_reach')['n']; $db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', '{}')", [$shop3 = 's' . bin2hex(random_bytes(7)) . 'c', $boss2 = $id()]); $s->reach($boss2, ['ages' => '30,40', 'regions' => '서울,부산']);
    $n1 = (int) $db->one('SELECT COUNT(*) n FROM kg_ad_reach')['n']; $s->reach($boss2, ['ages' => '40,30', 'regions' => '부산,서울']);
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_ad_reach')['n'] === $n1 && $n1 === $n0 + 1, '나이대·지역 순서만 바꾸면 새로 세지 않음');
    $db->run('DELETE FROM kg_ad_slots WHERE shop_id = ?', [$shop2]); $db->run('DELETE FROM kg_mall_shops WHERE id IN (?, ?)', [$shop2, $shop3]);
} finally {
    $db->run('DELETE FROM kg_ad_slots WHERE shop_id = ?', [$shop]); $db->run('DELETE FROM kg_mall_shops WHERE id = ?', [$shop]);
    if ($people) $db->run('DELETE FROM kg_people WHERE uid IN (' . implode(',', array_fill(0, count($people), '?')) . ')', $people);
    $db->run("DELETE FROM kg_matrix_accounts WHERE matrix_user_id IN ('@adtboss:test.invalid', '@adtf:test.invalid', '@adtowner:test.invalid')"); @unlink($admins);
}
echo "adtarget: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
