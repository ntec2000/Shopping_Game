<?php
declare(strict_types=1);
/**
 * 통합·동시성 테스트. 실제 MariaDB + PHP 내장 서버(다중 워커)에 HTTP로 요청한다.
 * 실행: tests/run-api.sh (DB 초기화 → 서버 기동 → 이 파일)
 */
$base = getenv('KG_TEST_URL') ?: 'http://127.0.0.1:8099';
$pdo = new PDO((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$pdo->exec("SET time_zone = '+00:00'");
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 100000}', 'test')");

$fail = 0; $pass = 0;
function check(bool $ok, string $name): void { global $fail, $pass; if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } }
function u(int $n): string { return sprintf('00000000-0000-4000-8000-%012d', $n); }
function idk(): string { return bin2hex(random_bytes(12)); }
function req(string $method, string $path, int $user = 1, ?array $body = null, ?string $key = null): array {
    global $base;
    $ch = curl_init($base . $path);
    $h = ['Content-Type: application/json'];
    if ($user > 0) $h[] = "Authorization: Bearer dev-$user";
    if ($method === 'POST') $h[] = 'Idempotency-Key: ' . ($key ?? idk());
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h,
        CURLOPT_POSTFIELDS => $method === 'POST' ? json_encode($body ?? new stdClass()) : null]);
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    return [$code, json_decode((string) $raw, true)];
}
/** 같은 요청 n개를 동시에 보낸다 */
function burst(int $n, string $path, int $user, callable $keyFn, ?array $body = null): array {
    global $base;
    $mh = curl_multi_init(); $hs = [];
    for ($i = 0; $i < $n; $i++) {
        $ch = curl_init($base . $path);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_POSTFIELDS => json_encode($body ?? new stdClass()),
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', "Authorization: Bearer dev-$user", 'Idempotency-Key: ' . $keyFn($i)]]);
        curl_multi_add_handle($mh, $ch); $hs[] = $ch;
    }
    do { curl_multi_exec($mh, $running); curl_multi_select($mh); } while ($running);
    return array_map(fn ($ch) => [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), json_decode((string) curl_multi_getcontent($ch), true)], $hs);
}
$sql = fn (string $q, array $p = []) => (function () use ($pdo, $q, $p) { $s = $pdo->prepare($q); $s->execute($p); return $s; })();

// ── 인증·소유권 ──
check(req('GET', '/v1/rewards/summary', 0)[0] === 401, '인증 없으면 401');
[$c, $s] = req('GET', '/v1/rewards/summary', 1);
check($c === 200 && $s['points'] === 0 && $s['coupons'] === 5 && $s['payoutEnabled'] === false, '요약');
check(req('POST', '/v1/rewards/attendance/claim', 1, null, 'x')[0] === 422, '짧은 멱등키 거부');

// ── 출석 + 멱등 ──
$k = idk();
[$c1, $r1] = req('POST', '/v1/rewards/attendance/claim', 1, null, $k);
[$c2, $r2] = req('POST', '/v1/rewards/attendance/claim', 1, null, $k);
check($c1 === 200 && $r1['points'] === 100 && $r1['attendance']['streak'] === 1, '출석 1일차 100P');
check($c2 === 200 && $r2 == $r1, '같은 키 재전송은 같은 응답');
check(req('POST', '/v1/rewards/attendance/claim', 1)[1]['code'] === 'ALREADY_CLAIMED', '하루 1회');
check(req('POST', '/v1/rewards/invite', 1, ['code' => 'ABC123'], $k)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '같은 키 다른 요청 409');
// 연속 끊김: 마지막 출석을 2일 전으로
$sql("UPDATE kg_reward_wallets SET attendance_last_day = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 2 DAY, attendance_streak = 5 WHERE user_id = '00000000-0000-4000-8000-000000000002'");
$sql("INSERT IGNORE INTO kg_reward_wallets (user_id, attendance_last_day, attendance_streak) VALUES ('00000000-0000-4000-8000-000000000002', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 2 DAY, 5)");
check(req('POST', '/v1/rewards/attendance/claim', 2)[1]['attendance']['streak'] === 1, '하루 빠지면 1일차부터');
$sql("UPDATE kg_reward_wallets SET attendance_last_day = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 1 DAY, attendance_streak = 6 WHERE user_id = '00000000-0000-4000-8000-000000000003'");
$sql("INSERT IGNORE INTO kg_reward_wallets (user_id, attendance_last_day, attendance_streak) VALUES ('00000000-0000-4000-8000-000000000003', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 1 DAY, 6)");
[, $r] = req('POST', '/v1/rewards/attendance/claim', 3);
check($r['attendance']['streak'] === 7 && $r['points'] === 1000, '7일차 1000P');

// ── 20분 타이머 ──
check(req('POST', '/v1/rewards/timer/claim', 1)[1]['code'] === 'TIMER_NOT_STARTED', '시작 전 수령 거부');
req('POST', '/v1/rewards/timer/start', 1);
[$c, $r] = req('POST', '/v1/rewards/timer/claim', 1);
check($c === 409 && $r['code'] === 'TOO_EARLY', '20분 직전 거부');
$sql("UPDATE kg_reward_wallets SET timer_next_claim_at = UTC_TIMESTAMP(3) WHERE user_id = '00000000-0000-4000-8000-000000000001'");
[$c, $r] = req('POST', '/v1/rewards/timer/claim', 1);
check($c === 200 && $r['timer']['claimedToday'] === 1 && $r['timer']['state'] === 'running', '정확한 경계에서 수령, 다음 1200초 시작');
$next = strtotime($r['timer']['nextClaimAt']);
check(abs($next - time() - 1200) <= 3, '다음 수령 1200초 뒤');
check(req('POST', '/v1/rewards/timer/start', 1)[1]['code'] === 'TIMER_RUNNING', '미수령 중첩 금지');

// ── 경매 라운드 ──
[$c, $auctions] = req('GET', '/v1/auctions', 1);
check($c === 200 && count($auctions) === 5, '경매 목록');
check(req('POST', '/v1/rounds', 1, ['auctionId' => 'a-earbuds', 'bidPrice' => '189000'])[1]['code'] === 'INVALID_BID', 'B < P 검증');
[$c, $round] = req('POST', '/v1/rounds', 1, ['auctionId' => 'a-earbuds', 'bidPrice' => '94500']);
check($c === 200 && $round['status'] === 'ACTIVE' && $round['currentPrice'] === '189000', '라운드 생성');
check(req('POST', '/v1/rounds', 1, ['auctionId' => 'a-giftset', 'bidPrice' => '1000'])[1]['code'] === 'ACTIVE_ROUND_EXISTS', '진행 중 라운드 1개');
$id = $round['id'];
check(req('GET', "/v1/rounds/$id", 2)[0] === 404, '타인 라운드 404');
check(req('POST', "/v1/rounds/$id/discount", 2)[0] === 404, '타인 라운드 할인 404');

// 동시 요청 100개 (서로 다른 키): 쿨다운으로 정확히 1개만 성공
$res = burst(100, "/v1/rounds/$id/discount", 1, fn () => idk());
$codes = array_count_values(array_map(fn ($x) => $x[0], $res));
check(($codes[200] ?? 0) === 1 && ($codes[429] ?? 0) === 99, '동시 100개 → 200 1개, 429 99개 (' . json_encode($codes) . ')');
$events = (int) $sql('SELECT COUNT(*) FROM kg_round_events WHERE round_id = ?', [$id])->fetchColumn();
check($events === 1, '이벤트 1건만 기록');

// 동시 요청 100개 (같은 키): 이벤트 1건, 모두 같은 응답
$sql('UPDATE kg_rounds SET next_request_at = UTC_TIMESTAMP(3) WHERE id = ?', [$id]);
$same = idk();
$res = burst(100, "/v1/rounds/$id/discount", 1, fn () => $same);
$ok = array_filter($res, fn ($x) => $x[0] === 200);
$bodies = array_unique(array_map(fn ($x) => json_encode($x[1]), $ok));
$events2 = (int) $sql('SELECT COUNT(*) FROM kg_round_events WHERE round_id = ?', [$id])->fetchColumn();
check($events2 === 2 && count($bodies) === 1, '같은 키 100개 → 이벤트 1건, 응답 동일 (200 ' . count($ok) . '개)');

// 아이템
[$c, $b] = req('POST', "/v1/rounds/$id/boost", 1, ['item' => 'timeCut']);
check($c === 200 && $b['items']['timeCut'] === true && $b['cooldownSec'] === 5, '시간 단축 → 쿨다운 5초');
check(req('POST', "/v1/rounds/$id/boost", 1, ['item' => 'timeCut'])[1]['code'] === 'ITEM_USED', '아이템 라운드당 1회');
check(req('GET', '/v1/rewards/summary', 1)[1]['coupons'] === 4, '할인권 hold로 1장 차감');
// 라운드를 끝까지 진행
for ($i = 0; $i < 200; $i++) {
    $sql('UPDATE kg_rounds SET next_request_at = UTC_TIMESTAMP(3) WHERE id = ?', [$id]);
    [, $rr] = req('POST', "/v1/rounds/$id/discount", 1);
    if (($rr['status'] ?? '') !== 'ACTIVE') break;
}
check(in_array($rr['status'], ['WON', 'BUSTED'], true), '라운드 종료: ' . $rr['status']);
check(req('POST', "/v1/rounds/$id/discount", 1)[1]['code'] === 'ROUND_FINISHED', '끝난 라운드 재요청 409');
$held = $sql("SELECT state FROM kg_mock_coupon_holds WHERE user_id = '00000000-0000-4000-8000-000000000001'")->fetchAll(PDO::FETCH_COLUMN);
check($held === ['SETTLED'], '종료 시 hold settle');
$evs = $sql('SELECT price_before, rate_permille, decrease, price_after FROM kg_round_events WHERE round_id = ? ORDER BY seq', [$id])->fetchAll(PDO::FETCH_ASSOC);
$replayOk = true; $c0 = 189000;
foreach ($evs as $e) { if ((int) $e['price_before'] !== $c0 || intdiv(189000 * (int) $e['rate_permille'], 1000) !== (int) $e['decrease']) $replayOk = false; $c0 = (int) $e['price_after']; }
check($replayOk && (string) $c0 === $rr['currentPrice'], 'round_events로 재현 가능');

// 자동 아이템 작업자
[, $r2] = req('POST', '/v1/rounds', 4, ['auctionId' => 'a-vacuum', 'bidPrice' => '1000']);
req('POST', "/v1/rounds/{$r2['id']}/boost", 4, ['item' => 'auto']);
require __DIR__ . '/../src/autoload.php';
$db = new Kkb\Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$app = new Kkb\App($db, new Kkb\Auth\DevHeaderAuth(), new Kkb\Coupons\MockCouponClient($db), true, Kkb\Config::load($db));
check($app->game()->autoTick() >= 1 && (int) $sql('SELECT request_count FROM kg_rounds WHERE id = ?', [$r2['id']])->fetchColumn() === 1, '자동 요청 작업자');
check($app->game()->autoTick() === 0, '자동 요청도 쿨다운 지킴');

// ── 영상 60초 적립 ──
$watch = function (int $user, string $video, array $steps) use ($sql) {
    [, $s] = req('POST', '/v1/videos/sessions', $user, ['videoId' => $video]);
    $seq = 0; $credited = 0;
    foreach ($steps as [$state, $pos, $elapsedMs]) {
        if ($elapsedMs > 0) $sql('UPDATE kg_video_sessions SET last_seen_at = UTC_TIMESTAMP(3) - INTERVAL ? MICROSECOND WHERE id = ?', [$elapsedMs * 1000, $s['id']]);
        [, $r] = req('POST', "/v1/videos/sessions/{$s['id']}/heartbeat", $user, ['seq' => ++$seq, 'state' => $state, 'positionMs' => $pos]);
        $credited += $r['credited'] ?? 0;
    }
    return [$credited, $s['id'], $seq];
};
$sql("INSERT IGNORE INTO kg_video_assets (id, title, store_name, duration_ms, content_hash, status) VALUES ('long', '긴 영상', '테스트', 300000, SHA2('long',256), 'PUBLISHED')");
$sql("INSERT IGNORE INTO kg_video_assets (id, title, store_name, duration_ms, content_hash, status) VALUES ('long2', '긴 영상2', '테스트', 300000, SHA2('long2',256), 'PUBLISHED')");
$beats = fn (int $from, int $to) => array_merge([['playing', $from, 0]], array_map(fn ($p) => ['playing', $p, 5000], range($from + 5000, $to, 5000)));
[$cr] = $watch(10, 'long', array_merge([['playing', 0, 0]], array_map(fn ($p) => ['playing', $p, 5000], range(5000, 55000, 5000)), [['playing', 59000, 4000]]));
check($cr === 0, '59초 무지급');
[$cr] = $watch(11, 'long', $beats(0, 60000));
check($cr === 1, '60초 1회');
[$cr] = $watch(12, 'long', $beats(0, 120000));
check($cr === 2, '120초 2회');
[$cr1] = $watch(13, 'v1', $beats(0, 35000));
[$cr2] = $watch(13, 'long', $beats(0, 25000));
check($cr1 + $cr2 === 1, '35초 + 다른 영상 25초 = 1회');
[$cr] = $watch(14, 'long', $beats(0, 30000));
[$cr2] = $watch(14, 'long', $beats(0, 30000)); // 같은 구간 다시 보기
[$cr3] = $watch(14, 'long', $beats(30000, 60000));
check($cr + $cr2 === 0 && $cr3 === 1, '다시 본 구간 제외, 이어서 새 구간으로 1회');
[$cr] = $watch(15, 'long', [['playing', 0, 0], ['playing', 60000, 5000]]);
check($cr === 0, '탐색 점프(경과시간보다 큰 위치 증가) 무지급');
[$cr] = $watch(16, 'long', [['paused', 0, 0], ['paused', 60000, 61000], ['playing', 60000, 0]]);
check($cr === 0, '일시정지 구간 무지급');
[$cr] = $watch(17, 'long', [['playing', 0, 0], ['hidden', 60000, 61000]]);
check($cr === 0, '백그라운드 무지급');
[$cr] = $watch(18, 'long', [['playing', 0, 0], ['playing', 60000, 61000]]);
$sql("UPDATE kg_reward_wallets SET video_carry_ms = 0 WHERE user_id = '00000000-0000-4000-8000-000000000018'");
[$crA, $sid, $seq] = $watch(19, 'long', $beats(0, 40000));
[, $rep] = req('POST', "/v1/videos/sessions/$sid/heartbeat", 19, ['seq' => $seq, 'state' => 'playing', 'positionMs' => 40000]);
check($rep['credited'] === 0, '순번 재전송 무지급');
$carry = (int) $sql("SELECT video_carry_ms FROM kg_reward_wallets WHERE user_id = '00000000-0000-4000-8000-000000000019'")->fetchColumn();
check($carry === 40000, '잔여 초 서버 저장 (재접속 복구용)');
// 다중 기기: 새 세션이 시작되면 기존 세션 적립 중단
[, $sA] = req('POST', '/v1/videos/sessions', 20, ['videoId' => 'long']);
[, $sB] = req('POST', '/v1/videos/sessions', 20, ['videoId' => 'long2']);
check(req('POST', "/v1/videos/sessions/{$sA['id']}/heartbeat", 20, ['seq' => 1, 'state' => 'playing', 'positionMs' => 0])[1]['code'] === 'SESSION_ENDED', '다중 기기: 한 세션만 적립');
// 일일 한도
$sql("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES ('00000000-0000-4000-8000-000000000021', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)), 'video_units', 29)");
[$cr] = $watch(21, 'long', $beats(0, 180000));
check($cr === 1, '일일 한도 도달 시 적립 종료 (재생은 허용)');
$pts = (int) $sql("SELECT COALESCE(SUM(amount),0) FROM kg_reward_ledger WHERE user_id = '00000000-0000-4000-8000-000000000021'")->fetchColumn();
check($pts === 10 + 300, '한도 도달 시 30분 마일스톤 지급');

// ── 교환·원장 대사 ──
[$c, $o] = req('POST', '/v1/rewards/exchanges', 3, ['itemId' => 'cp-1000']);
check($c === 200 && $o['status'] === 'SETTLED', '포인트 → 할인권 교환 (mock)');
check(req('POST', '/v1/rewards/exchanges', 3, ['itemId' => 'cp-1000'])[1]['code'] === 'INSUFFICIENT_POINTS', '잔액 부족');
$res = burst(20, '/v1/rewards/exchanges', 12, fn () => idk(), ['itemId' => 'item-coupon']);
$bal = (int) $sql("SELECT balance FROM kg_reward_wallets WHERE user_id = '00000000-0000-4000-8000-000000000012'")->fetchColumn();
check($bal >= 0, '동시 교환에도 음수 잔액 없음');
$mismatch = (int) $sql('SELECT COUNT(*) FROM kg_reward_wallets w WHERE w.balance <> (SELECT COALESCE(SUM(amount),0) FROM kg_reward_ledger l WHERE l.user_id = w.user_id)')->fetchColumn();
check($mismatch === 0, '원장 대사 차이 0');

// ── 속도 제한 ──
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 5}', 'test')");
$codes = array_map(fn () => req('POST', '/v1/rewards/timer/claim', 30)[0], range(1, 7));
check(in_array(429, $codes, true), '분당 요청 제한 429');
$pdo->exec("DELETE FROM kg_app_config WHERE config_key = 'policy'");

echo "api: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
