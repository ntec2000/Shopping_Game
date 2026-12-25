<?php
declare(strict_types=1);
/**
 * 통합·동시성 테스트. 실제 MariaDB + PHP 내장 서버(다중 워커)에 HTTP로 요청한다.
 * 실행: tests/run-api.sh (DB 초기화 → 서버 기동 → 이 파일)
 */
require __DIR__.'/HttpTestSupport.php';

// ── 인증·소유권 ──
check(req('GET', '/v1/rewards/summary', 0)[0] === 401, '인증 없으면 401');
[$c, $s] = req('GET', '/v1/rewards/summary', 1);
check($c === 200 && $s['points'] === 0 && $s['coupons'] === 3 && $s['payoutEnabled'] === false, '요약');
check(req('POST', '/v1/rewards/attendance/claim', 1, null, 'x')[0] === 422, '짧은 멱등키 거부');

// ── 출석 + 멱등 ──
$k = idk();
[$c1, $r1] = req('POST', '/v1/rewards/attendance/claim', 1, null, $k);
[$c2, $r2] = req('POST', '/v1/rewards/attendance/claim', 1, null, $k);
check($c1 === 200 && $r1['points'] === 3000 && $r1['attendance']['streak'] === 1, '출석 1일차 3000P');
check($c2 === 200 && $r2 == $r1, '같은 키 재전송은 같은 응답');
check(req('POST', '/v1/rewards/attendance/claim', 1)[1]['code'] === 'ALREADY_CLAIMED', '하루 1회');
check(req('POST', '/v1/rewards/timer/start', 1, null, $k)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '같은 키 다른 요청 409');
check(req('POST', '/v1/rewards/invite', 1, ['code' => 'ABC123'])[0] === 404, '초대 코드 입력 삭제');
[$ac, $ads] = req('GET', '/v1/ads', 0);
check($ac === 200 && count($ads['ads']) >= 3 && count(array_filter($ads['ads'], fn ($a) => $a['slot'] === 'popup')) >= 1, '광고·공지 공개 목록');
check(!array_filter($ads['ads'], fn ($a) => isset($a['href']) && !preg_match('~^(#/|https://)~', $a['href'])), '광고 링크는 앱 경로·https만');
// 연속 끊김: 마지막 출석을 2일 전으로
$sql("UPDATE kg_reward_wallets SET attendance_last_day = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 2 DAY, attendance_streak = 5 WHERE user_id = '00000000-0000-4000-8000-000000000002'");
$sql("INSERT IGNORE INTO kg_reward_wallets (user_id, attendance_last_day, attendance_streak) VALUES ('00000000-0000-4000-8000-000000000002', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 2 DAY, 5)");
check(req('POST', '/v1/rewards/attendance/claim', 2)[1]['attendance']['streak'] === 1, '하루 빠지면 1일차부터');
$sql("UPDATE kg_reward_wallets SET attendance_last_day = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 1 DAY, attendance_streak = 6 WHERE user_id = '00000000-0000-4000-8000-000000000003'");
$sql("INSERT IGNORE INTO kg_reward_wallets (user_id, attendance_last_day, attendance_streak) VALUES ('00000000-0000-4000-8000-000000000003', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)) - INTERVAL 1 DAY, 6)");
[, $r] = req('POST', '/v1/rewards/attendance/claim', 3);
check($r['attendance']['streak'] === 7 && $r['points'] === 76000 && req('GET', '/v1/rewards/summary', 3)[1]['today']['earned'] === 0, '7일차 6000P + 완성 보너스 70,000P (하루 상한 제외)');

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
check($c === 200 && count($auctions) === 6 && count(array_filter($auctions, fn ($a) => (int) $a['startPrice'] >= 1000000)) >= 1 && isset($auctions[0]['participants'], $auctions[0]['activeParticipants'], $auctions[0]['detail']), '경매 목록 6개·고가 1개 이상·참여자/상세');
check(req('POST', '/v1/rounds', 1, ['auctionId' => 'a-earbuds', 'bidPrice' => '189000'])[1]['code'] === 'INVALID_BID', 'B < P 검증');
[$c, $round] = req('POST', '/v1/rounds', 1, ['auctionId' => 'a-earbuds', 'bidPrice' => '94500']);
check($c === 200 && $round['status'] === 'ACTIVE' && $round['currentPrice'] === '189000', '라운드 생성');
check(req('POST', '/v1/rounds', 1, ['auctionId' => 'a-giftset', 'bidPrice' => '30000'])[1]['code'] === 'ACTIVE_ROUND_EXISTS', '진행 중 라운드 1개');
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
$beforePoints=req('GET','/v1/rewards/summary',1)[1]['points'];
check(req('POST', "/v1/rounds/$id/boost",1,['item'=>'timeCut'])[1]['code']==='PRICE_CHANGED','기존 할인권 요청으로 포인트 차감 방지');
[$c, $b] = req('POST', "/v1/rounds/$id/boost", 1, ['item'=>'timeCut','expectedPoints'=>200]);
check($c === 200 && $b['items']['timeCut'] === true && $b['cooldownSec'] === 5, '시간 단축 → 쿨다운 5초');
check(req('POST', "/v1/rounds/$id/boost", 1, ['item'=>'timeCut','expectedPoints'=>200])[1]['code'] === 'ITEM_USED', '아이템 라운드당 1회');
$wallet=req('GET','/v1/rewards/summary',1)[1];
check($wallet['coupons']===3 && $wallet['points']===$beforePoints-200,'시간 단축 200P 한 번만 차감');
// 라운드를 끝까지 진행
for ($i = 0; $i < 200; $i++) {
    $sql('UPDATE kg_rounds SET next_request_at = UTC_TIMESTAMP(3) WHERE id = ?', [$id]);
    [, $rr] = req('POST', "/v1/rounds/$id/discount", 1);
    if (($rr['status'] ?? '') !== 'ACTIVE') break;
}
check(in_array($rr['status'], ['WON', 'BUSTED'], true), '라운드 종료: ' . $rr['status']);
check(req('POST', "/v1/rounds/$id/discount", 1)[1]['code'] === 'ROUND_FINISHED', '끝난 라운드 재요청 409');
$held = $sql("SELECT state FROM kg_coupon_holds WHERE user_id = '00000000-0000-4000-8000-000000000001'")->fetchAll(PDO::FETCH_COLUMN);
check(!$held, '포인트 아이템 할인권 보류 없음');
$evs = $sql('SELECT price_before, rate_permille, decrease, price_after FROM kg_round_events WHERE round_id = ? ORDER BY seq', [$id])->fetchAll(PDO::FETCH_ASSOC);
$replayOk = true; $c0 = 189000;
foreach ($evs as $e) { if ((int) $e['price_before'] !== $c0 || intdiv(189000 * (int) $e['rate_permille'], 1000) !== (int) $e['decrease']) $replayOk = false; $c0 = (int) $e['price_after']; }
check($replayOk && (string) $c0 === $rr['currentPrice'], 'round_events로 재현 가능');

// 자동 아이템 작업자
[, $r2] = req('POST', '/v1/rounds', 4, ['auctionId' => 'a-vacuum', 'bidPrice' => '75000']);
$url="/v1/rounds/{$r2['id']}/boost";
check(req('POST',$url,4,['item'=>'auto','expectedPoints'=>1000])[1]['code']==='INSUFFICIENT_POINTS','잔액 부족 시 거부');
req('POST','/v1/rewards/attendance/claim',4);
check(req('POST',$url,4,['item'=>'extend','expectedPoints'=>1000])[1]['tolerance']==='150','입찰가 기준 0.2%');
$key='restart-fixed-key-1234';
$restart=['item'=>'restart','expectedPoints'=>1000];
[$rc,$next]=req('POST',$url,4,$restart,$key);
check($rc===200 && $next['id']!==$r2['id'] && $next['tolerance']==='0' && req('POST',$url,4,$restart,$key)[1]===$next,'재시작 중복 방지');
$r2=$next;
$listing=req('GET','/v1/auctions/a-vacuum',4)[1];
check($listing['activeParticipants']===1,'재시작 후 진행 인원 중복 없음');
req('POST', "/v1/rounds/{$r2['id']}/boost",4,['item'=>'auto','expectedPoints'=>1000]);
check(req('GET','/v1/rewards/summary',4)[1]['points']===0,'확장 재시작 자동 각 1000P');
require __DIR__ . '/../src/autoload.php';
$db = new Kkb\Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$app = new Kkb\App($db, new Kkb\Auth\DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), true, Kkb\Config::load($db));
check($app->game()->autoTick() >= 1 && (int) $sql('SELECT request_count FROM kg_rounds WHERE id = ?', [$r2['id']])->fetchColumn() === 1, '자동 요청 작업자');
check($app->game()->autoTick() === 0, '자동 요청도 쿨다운 지킴');

// ── 영상: 끝까지 본 영상마다 한 번 ──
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
$sql("INSERT IGNORE INTO kg_video_assets (id, title, store_name, duration_ms, content_hash, status, campaign_id) VALUES ('ad1', '광고 영상', '테스트', 30000, SHA2('ad1',256), 'PUBLISHED', 'camp-1')");
[$cr] = $watch(10, 'v1', $beats(0, 30000));
check($cr === 0, '85%만 보면 무지급');
[$cr, $sid, $seq] = $watch(11, 'v1', $beats(0, 35000));
check($cr === 400, '끝까지 본 영상 400P');
[$cr] = $watch(11, 'v1', $beats(0, 35000));
check($cr === 0, '같은 영상은 평생 한 번만 적립');
[$cr] = $watch(11, 'ad1', $beats(0, 30000));
check($cr === 0, '광고 영상은 끝났다는 신호가 있어야 준다');
[$cr] = $watch(11, 'ad1', array_merge($beats(0, 30000), [['ended', 30000, 0]]));
check($cr === 50, '광고 영상 50P');
$feed = req('GET', '/v1/videos/feed', 11)[1];
check(count(array_filter($feed, fn ($v) => $v['rewarded'])) === 2 && count(array_filter($feed, fn ($v) => $v['ad'])) === 1, '피드에 적립 완료·광고 표시');
[$cr] = $watch(15, 'v3', [['playing', 0, 0], ['playing', 25000, 5000]]);
check($cr === 0, '탐색 점프(경과시간보다 큰 위치 증가) 무지급');
[$cr] = $watch(16, 'v3', [['paused', 0, 0], ['paused', 25000, 26000], ['playing', 25000, 0]]);
check($cr === 0, '일시정지 구간 무지급');
[$cr] = $watch(17, 'v3', [['playing', 0, 0], ['hidden', 25000, 26000]]);
check($cr === 0, '백그라운드 무지급');
[$crA, $sid, $seq] = $watch(19, 'v3', $beats(0, 25000));
[, $rep] = req('POST', "/v1/videos/sessions/$sid/heartbeat", 19, ['seq' => $seq, 'state' => 'playing', 'positionMs' => 25000]);
check($crA === 400 && $rep['credited'] === 0 && $rep['rewarded'] === true, '순번 재전송 무지급');
// 다중 기기: 새 세션이 시작되면 기존 세션 적립 중단
[, $sA] = req('POST', '/v1/videos/sessions', 20, ['videoId' => 'long']);
[, $sB] = req('POST', '/v1/videos/sessions', 20, ['videoId' => 'long2']);
check(req('POST', "/v1/videos/sessions/{$sA['id']}/heartbeat", 20, ['seq' => 1, 'state' => 'playing', 'positionMs' => 0])[1]['code'] === 'SESSION_ENDED', '다중 기기: 한 세션만 적립');
// 하루 10편 한도
$sql("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES ('" . u(21) . "', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)), 'video_done', 10)");
[$cr] = $watch(21, 'v3', $beats(0, 25000));
check($cr === 0, '하루 10편 넘으면 적립 종료 (재생은 허용)');

// ── 하루 50,000P 상한 ──
$sql("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES ('" . u(22) . "', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)), 'earn_total', 49900)");
[$cr] = $watch(22, 'v3', $beats(0, 25000));
check($cr === 100, '전체 상한: 남은 100P만 적립');
[$cr] = $watch(22, 'v1', $beats(0, 35000));
[, $sum22] = req('GET', '/v1/rewards/summary', 22);
check($cr === 0 && $sum22['today']['earned'] === 50000 && $sum22['today']['cap'] === 50000 && $sum22['points'] === 100, '상한 도달 후 적립 0, 잔액은 유지');
$sql("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES ('" . u(23) . "', DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)), 'earn_video', 7800)");
[$cr] = $watch(23, 'v3', $beats(0, 25000));
check($cr === 200, '분류 상한: 영상 8,000P 중 남은 200P');

// ── 교환·원장 대사 ──
check(req('POST', '/v1/rewards/exchanges', 3, ['itemId' => 'cp-1000'])[1]['code'] === 'UNKNOWN_ITEM' && array_column(req('GET', '/v1/rewards/coupon-catalog', 3)[1], 'id') === ['item-coupon'], '원 금액 할인권으로는 바꿀 수 없다');
$oldCoupon = fn (int $n, string $code) => $sql("INSERT INTO kg_coupon_exchange_orders (id, user_id, item_id, cost_points, idempotency_key, status, coupon_code, face_value_won) VALUES (?, ?, 'cp-1000', 1000, ?, 'HELD', ?, 1000)", [bin2hex(random_bytes(16)), u($n), idk(), $code]);
$oldCoupon(3, $o['couponCode'] = 'KKB-2222-3333');
check(req('POST', '/v1/rewards/exchanges', 399, ['itemId' => 'item-coupon'])[1]['code'] === 'INSUFFICIENT_POINTS', '잔액 부족');
[, $cps] = req('GET', '/v1/rewards/coupons', 3);
check(count($cps) === 1 && $cps[0]['code'] === $o['couponCode'] && $cps[0]['faceValueWon'] === 1000, '전에 받은 할인권은 보관함에 그대로');
$res = burst(20, '/v1/rewards/exchanges', 12, fn () => idk(), ['itemId' => 'item-coupon']);
$bal = (int) $sql("SELECT balance FROM kg_reward_wallets WHERE user_id = '00000000-0000-4000-8000-000000000012'")->fetchColumn();
check($bal >= 0, '동시 교환에도 음수 잔액 없음');
$mismatch = (int) $sql('SELECT COUNT(*) FROM kg_reward_wallets w WHERE w.balance <> (SELECT COALESCE(SUM(amount),0) FROM kg_reward_ledger l WHERE l.user_id = w.user_id)')->fetchColumn();
check($mismatch === 0, '원장 대사 차이 0');

// ── 미니게임: 카드 뒤집기 ──
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 100000, \"mini\": {\"memory\": {\"minMsPerPair\": 0}, \"shoot\": {\"durationMs\": 4000, \"lifeMs\": 3500, \"minHitGapMs\": 20}}}', 'test')");
check(count(req('GET', '/v1/stores', 40)[1]['stores']) === 20, '동네 매장 20곳');
check(req('POST', '/v1/minigames/memory', 40, ['pairs' => 7])[0] === 422, '허용 안 된 카드 수 거부');
check(req('POST', '/v1/minigames/memory', 40, ['pairs' => 6, 'storeId' => 'nope'])[0] === 422, '없는 매장 거부');
$layout = fn (string $id) => json_decode((string) $sql("SELECT state_json FROM kg_minigame_sessions WHERE id = '$id'")->fetchColumn(), true)['layout'];
$solve = function (int $user, int $pairs) use ($layout): array {
    [, $s] = req('POST', '/v1/minigames/memory', $user, ['pairs' => $pairs, 'storeId' => 's01']);
    $l = $layout($s['id']); $last = null; $pos = [];
    foreach ($l as $i => $item) $pos[$item][] = $i;
    foreach ($pos as [$a, $b]) { req('POST', "/v1/minigames/memory/{$s['id']}/flip", $user, ['index' => $a]); $last = req('POST', "/v1/minigames/memory/{$s['id']}/flip", $user, ['index' => $b])[1]; }
    return [$s, $l, $last];
};
[$s, $l] = [req('POST', '/v1/minigames/memory', 41, ['pairs' => 8, 'storeId' => 's02'])[1], null];
check($s['cards'] === 16, '8쌍 = 16장');
$l = $layout($s['id']);
check(count(array_unique($l)) === 8 && count(array_filter(array_count_values($l), fn ($c) => $c === 2)) === 8, '배치: 8종이 2장씩');
check(count(array_intersect(array_unique($l), ['s02-1', 's02-2', 's02-3', 's02-4'])) === 4, '고른 매장 상품이 먼저 들어감');
$f1 = req('POST', "/v1/minigames/memory/{$s['id']}/flip", 41, ['index' => 0])[1];
check($f1['result'] === 'first' && $f1['card']['item']['id'] === $l[0] && isset($f1['card']['item']['price']), '첫 장 공개(상품·가격)');
check(req('POST', "/v1/minigames/memory/{$s['id']}/flip", 41, ['index' => 0])[0] === 409, '열린 카드 다시 뒤집기 거부');
$miss = array_search(true, array_map(fn ($x) => $x !== $l[0], $l), true);
$f2 = req('POST', "/v1/minigames/memory/{$s['id']}/flip", 41, ['index' => $miss])[1];
check($f2['result'] === 'miss' && $f2['other']['index'] === 0, '다른 카드면 miss');
[, , $last] = $solve(40, 6);
check($last['done'] === true && $last['reward'] === 200 && $last['matchedPairs'] === 6, '6쌍 완료 200P');
[, , $last] = $solve(40, 10); check($last['reward'] === 400, '10쌍 완료 400P');
[, , $last] = $solve(40, 8); check($last['reward'] === 300, '8쌍 완료 300P');
[, , $last] = $solve(40, 6); check($last['reward'] === 0 && $last['limitReached'] === true, '카드 뒤집기 하루 3회 한도');
$st = req('GET', '/v1/minigames/status', 40)[1];
check($st['memory']['rewardedToday'] === 3, '상태: 오늘 보상 3회');
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 100000, \"mini\": {\"memory\": {\"minMsPerPair\": 60000}, \"shoot\": {\"durationMs\": 4000, \"lifeMs\": 3500, \"minHitGapMs\": 20}}}', 'test')");
[, , $last] = $solve(42, 6); check($last['done'] === true && $last['reward'] === 0, '너무 빠른 완료는 보상 없음');
check(req('POST', "/v1/minigames/memory/{$s['id']}/flip", 40, ['index' => 1])[0] === 404, '남의 게임 접근 거부');

// ── 미니게임: 상품 격파 슈팅 ──
[, $g] = req('POST', '/v1/minigames/shoot', 43, ['storeId' => 's03']);
check(count($g['targets']) === 40 && $g['targets'][0]['itemId'] !== null, '출현표 40개');
check(req('POST', "/v1/minigames/shoot/{$g['id']}/finish", 43, ['hits' => []])[1]['code'] === 'TOO_EARLY', '시간 전 제출 거부');
$sql("UPDATE kg_minigame_sessions SET started_at=UTC_TIMESTAMP(3)-INTERVAL 4 SECOND WHERE id=?",[$g['id']]);
$hits = []; $at = 0;
$tg = $g['targets']; usort($tg, fn ($a, $b) => $a['spawnMs'] <=> $b['spawnMs']);
foreach ($tg as $t) { $at = max($t['spawnMs'] + 5, $at + 25); if ($at <= $t['spawnMs'] + $t['lifeMs'] && $at < 3000) $hits[] = ['t' => $t['t'], 'at' => $at]; }
$good = count($hits);
$hits[] = $hits[0];                                        // 중복 명중
$hits[] = ['t' => 999, 'at' => 100];                       // 없는 표적
$hits[] = ['t' => $tg[0]['t'], 'at' => 999_999];           // 미래 시각
$res = burst(8, "/v1/minigames/shoot/{$g['id']}/finish", 43, fn () => idk(), ['hits' => $hits]);
$ok = array_values(array_filter($res, fn ($r) => $r[0] === 200));
check(count($ok) === 1, '동시 제출 중 한 번만 정산');
check($ok[0][1]['hits'] === $good && $good >= 30 && $ok[0][1]['reward'] === 400 + $ok[0][1]['comboBonus'], "유효 명중만 인정 ($good) → 400P + 콤보 {$ok[0][1]['comboBonus']}P");
check($ok[0][1]['totalWon'] > 0, '격파 금액 합계');
$cnt = (int) $sql("SELECT COUNT(*) FROM kg_reward_ledger WHERE user_id = '" . u(43) . "' AND reason = '상품 격파 슈팅'")->fetchColumn();
check($cnt === 1, '슈팅 보상 원장 1건');
[, $g2] = req('POST', '/v1/minigames/shoot', 44, ['storeId' => 's03']);
$sql("UPDATE kg_minigame_sessions SET started_at=UTC_TIMESTAMP(3)-INTERVAL 4 SECOND WHERE id=?",[$g2['id']]);
$r = req('POST', "/v1/minigames/shoot/{$g2['id']}/finish", 44, ['hits' => array_map(fn ($t) => ['t' => $t['t'], 'at' => $t['spawnMs'] + 1], array_slice($g2['targets'], 0, 12))])[1];
check(in_array($r['points'] - $r['comboBonus'], [0, 200], true) && $r['comboBonus'] <= 300, '명중 수에 따른 단계 보상 (+콤보)');
// 콤보: 0.2초 간격 5연속 → 5콤보 60P
[, $g3] = req('POST', '/v1/minigames/shoot', 45, ['storeId' => 's03']);
$sql("UPDATE kg_minigame_sessions SET started_at=UTC_TIMESTAMP(3)-INTERVAL 4 SECOND WHERE id=?",[$g3['id']]);
$five = array_values(array_filter($g3['targets'], fn ($t) => $t['spawnMs'] < 200));
$cr = req('POST', "/v1/minigames/shoot/{$g3['id']}/finish", 45, ['hits' => array_map(fn ($i) => ['t' => $five[$i]['t'], 'at' => 200 + $i * 150], array_keys(array_slice($five, 0, 5)))])[1];
check(count($five) < 2 || ($cr['combos'] === [min(5, count($five))] && $cr['comboBonus'] > 0), '격파 콤보 보너스');
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 100000}', 'test')");

// ── 가격 맞히기 퀴즈 ──
[, $qz] = req('POST', '/v1/minigames/quiz', 45);
check(count($qz['questions']) === 5 && !isset($qz['questions'][0]['item']['price']) && count(array_unique(array_column($qz['questions'][0]['choices'], 'label'))) === 4, '퀴즈 5문제, 가격 숨김, 보기 4개 서로 다름');
$ans = json_decode((string) $sql("SELECT state_json FROM kg_minigame_sessions WHERE id = '{$qz['id']}'")->fetchColumn(), true)['answers'];
check(req('POST', "/v1/minigames/quiz/{$qz['id']}/answer", 45, ['q' => 1, 'choice' => 0])[1]['code'] === 'WRONG_ORDER', '순서 건너뛰기 거부');
$last = null;
foreach ($ans as $i => $a) $last = req('POST', "/v1/minigames/quiz/{$qz['id']}/answer", 45, ['q' => $i, 'choice' => $i === 0 ? ($a + 1) % 4 : $a])[1];
check($last['done'] && $last['score'] === 4 && $last['reward'] === 300, '5문제 중 4개 정답 → 300P');
foreach (range(1, 3) as $n) {
    [, $qz2] = req('POST', '/v1/minigames/quiz', 45);
    $ans = json_decode((string) $sql("SELECT state_json FROM kg_minigame_sessions WHERE id = '{$qz2['id']}'")->fetchColumn(), true)['answers'];
    foreach ($ans as $i => $a) $last = req('POST', "/v1/minigames/quiz/{$qz2['id']}/answer", 45, ['q' => $i, 'choice' => $a])[1];
}
check($last['reward'] === 0 && $last['limitReached'] === true, '퀴즈 보상 하루 3회');

// ── 경매 아이템 v2·입찰 하한 ──
check(req('POST', '/v1/rounds', 46, ['auctionId' => 'a-earbuds', 'bidPrice' => '1000'])[1]['code'] === 'BID_TOO_LOW', '입찰가 하한(시작가 30%)');
[, $rd] = req('POST', '/v1/rounds', 46, ['auctionId' => 'a-earbuds', 'bidPrice' => '180000']);
[$c1, $b1] = req('POST', "/v1/rounds/{$rd['id']}/boost", 46, ['item' => 'shield']);
check($c1 === 200 && $b1['items']['shield'] === true && $b1['shieldArmed'] === true, '가격 보호 준비');
[, $b2] = req('POST', "/v1/rounds/{$rd['id']}/boost", 46, ['item' => 'cap']);
check($b2['items']['cap'] === true, '할인 상한 사용');
$sql("UPDATE kg_rounds SET next_request_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?", [$rd['id']]);
[, $d1] = req('POST', "/v1/rounds/{$rd['id']}/discount", 46);
$ev = end($d1['events']);
check($ev['ratePermille'] <= 50, '상한 적용: 할인율 5% 이하');
check(($ev['shielded'] && $d1['currentPrice'] === '189000' && $d1['status'] === 'ACTIVE' && $d1['shieldArmed'] === false) || (!$ev['shielded'] && $d1['shieldArmed'] === true), '보호: 아웃이면 막고 가격 유지, 아니면 계속 준비');

// ── 경매 상세·참여자 수 ──
[$c, $ad] = req('GET', '/v1/auctions/a-earbuds', 1);
check($c === 200 && $ad['participants'] >= 2 && $ad['detail'] !== '', '경매 상세: 참여자 수(실제 라운드 기준)·상세');
check(req('GET', '/v1/auctions/nope', 1)[0] === 404, '없는 경매 404');

// ── 쉬운 게임 5종 ──
[, $ms] = req('GET', '/v1/minigames/status', 50);
check(count($ms['easy']) === 5, '쉬운 게임 5종 상태');
foreach (['hilo', 'cheapest', 'whichstore', 'budget', 'flash'] as $k) {
    [$c, $g] = req('POST', '/v1/minigames/quiz', 50, ['kind' => $k]);
    $ok = $c === 200 && count($g['questions']) === 5;
    foreach ($g['questions'] ?? [] as $q) foreach ($q['choices'] as $ch) if (isset($ch['item']['price'])) $ok = false;
    if ($k === 'flash') $ok = $ok && count($g['questions'][0]['show']) === 4;
    $ans = json_decode((string) $sql("SELECT state_json FROM kg_minigame_sessions WHERE id = ?", [$g['id']])->fetchColumn(), true)['answers'];
    $last = null;
    foreach ($ans as $i => $a) $last = req('POST', "/v1/minigames/quiz/{$g['id']}/answer", 50, ['q' => $i, 'choice' => $a])[1];
    check($ok && $last['done'] && $last['reward'] === 200, "쉬운 게임 $k: 보기에 정답 가격 숨김·만점 200P");
}
check(req('POST', '/v1/minigames/quiz', 50, ['kind' => 'nope'])[1]['code'] === 'INVALID_GAME', '모르는 게임 종류 400');

// ── 관리자 (로그인·매장·포인트·정책·광고·퀴즈) ──
require_once __DIR__ . '/../src/autoload.php';
$jar = tempnam(sys_get_temp_dir(), 'kgadm');
$adm = function (string $method, string $path, ?array $body = null, bool $hdr = true) use ($base, $jar) {
    $ch = curl_init($base . $path);
    $h = ['Content-Type: application/json']; if ($hdr) $h[] = 'X-KG-Admin: 1';
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
        CURLOPT_POSTFIELDS => $method === 'POST' ? json_encode($body ?? new stdClass()) : null]);
    $raw = curl_exec($ch);
    return [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), json_decode((string) $raw, true)];
};
$otp = fn () => \Kkb\Services\Admin::totp(getenv('KG_ADMIN_TOTP') ?: 'JBSWY3DPEHPK3PXPJBSWY3DP', intdiv(time(), 30));
check(\Kkb\Services\Admin::totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1) === '287082', 'OTP: RFC 6238 시험값');
check(req('POST', '/v1/my/stores', 51, ['name' => '테스트', 'type' => '카페'])[0] === 404, '사용자 매장 등록 API 없음');
check($adm('GET', '/v1/admin/me')[0] === 401, '관리자: 로그인 전 401');
check($adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'admin-pass-1234', 'otp' => $otp()], false)[0] === 403, '관리자: CSRF 헤더 없으면 403');
check($adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'wrong', 'otp' => $otp()])[1]['code'] === 'ADMIN_BAD_LOGIN', '관리자: 틀린 비밀번호');
check($adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'admin-pass-1234', 'otp' => '000000'])[1]['code'] === 'ADMIN_BAD_LOGIN' || $otp() === '000000', '관리자: 틀린 OTP');
[$c, $lg] = $adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'admin-pass-1234', 'otp' => $otp()]);
check($c === 200 && $adm('GET', '/v1/admin/me')[1]['user'] === 'admin', '관리자: 로그인·세션 쿠키');
check(str_contains((string) file_get_contents($jar), '#HttpOnly_'), '관리자 쿠키 HttpOnly');
$im = imagecreatetruecolor(40, 30); imagefill($im, 0, 0, imagecolorallocate($im, 120, 80, 230)); ob_start(); imagepng($im); $png = 'data:image/png;base64,' . base64_encode((string) ob_get_clean());
check($adm('POST', '/v1/admin/stores', ['name' => 'a', 'type' => '카페'])[1]['code'] === 'INVALID_TEXT', '매장 이름 검증');
[$c, $st] = $adm('POST', '/v1/admin/stores', ['name' => '테스트 베이커리', 'type' => '베이커리', 'intro' => '동네 빵집']);
check($c === 200 && $st['status'] === 'APPROVED', '관리자 매장 등록');
[$c, $it] = $adm('POST', "/v1/admin/stores/{$st['id']}/items", ['name' => '소금빵', 'price' => 3500, 'image' => $png]);
check($c === 200 && preg_match('#^uploads/[\w-]+\.(webp|jpg)$#', (string) $it['img']) === 1 && is_file((getenv('KG_UPLOAD_DIR') ?: '/tmp/kg-uploads').'/' . basename($it['img'])), '상품 사진 재인코딩 저장');
check($adm('POST', "/v1/admin/stores/{$st['id']}/items", ['name' => 'x', 'price' => 3550])[1]['code'] === 'INVALID_PRICE', '가격 100원 단위');
check($adm('POST', "/v1/admin/stores/{$st['id']}/items", ['name' => 'x', 'price' => 3500, 'image' => 'data:image/svg+xml;base64,PHN2Zz4='])[1]['code'] === 'INVALID_IMAGE', 'SVG 거부');
$inCat = fn () => in_array($st['id'], array_column(req('GET', '/v1/stores', 0)[1]['stores'] ?? [], 'id'), true);
check(!$inCat(), '상품 4개 전에는 게임에 안 붙음');
foreach (['바게트' => 4000, '크루아상' => 3800, '식빵' => 5200] as $n => $p) $adm('POST', "/v1/admin/stores/{$st['id']}/items", ['name' => $n, 'price' => $p]);
check($inCat(), '상품 4개부터 게임 카탈로그에 붙음');
$del = $adm('POST', "/v1/admin/stores/{$st['id']}/items/{$it['id']}/delete"); clearstatcache();
check($del[1]['ok'] === true && !is_file((getenv('KG_UPLOAD_DIR') ?: '/tmp/kg-uploads').'/' . basename($it['img'])), '상품 삭제·사진 삭제');
$adm('POST', "/v1/admin/stores/{$st['id']}/items", ['name' => '단팥빵', 'price' => 2500]);
$adm('POST', "/v1/admin/stores/{$st['id']}/status", ['status' => 'HIDDEN']);
check(!$inCat(), '숨긴 매장은 게임에서 빠짐');
$adm('POST', "/v1/admin/stores/{$st['id']}/status", ['status' => 'APPROVED']);
check($adm('POST', "/v1/admin/stores/{$st['id']}/info", ['slogan' => '매일 굽는 빵', 'address' => '서울 어딘가 1', 'hours' => '09:00~21:00', 'tags' => '포장, 예약', 'promo' => '저녁 30% 할인'])[1]['ok'] === true, '매장 홍보 정보 저장');
$mine = array_values(array_filter(req('GET', '/v1/stores', 0)[1]['stores'], fn ($x) => $x['id'] === $st['id']))[0] ?? [];
check(($mine['slogan'] ?? '') === '매일 굽는 빵' && ($mine['tags'] ?? []) === ['포장', '예약'] && ($mine['promo'] ?? '') === '저녁 30% 할인', '홍보 정보가 매장 정보에 보임');
check($adm('POST', "/v1/admin/stores/{$st['id']}/info", ['slogan' => str_repeat('가', 61)])[0] === 422, '홍보 정보 길이 검사');
check(count($adm('GET', '/v1/admin/stores')[1]['stores']) >= 1, '관리자 매장 목록');
// 매장 광고 포인트: 주문(입금 대기) → 입금 확인 → 적립, 두 번 확인 못 함, 홍보 기간 사용, 모자라면 거절
$info = req('GET', '/v1/ads/points-info', 0)[1];
check(($info['pointWon'] ?? 0) === 1 && ($info['company'] ?? '') === '패스파인더랩스' && array_key_exists('bank', $info), '광고 포인트 안내 (1P=1원, 공개)');
check($adm('POST', '/v1/admin/adpoints/orders', ['storeId' => $st['id'], 'amount' => 15500, 'depositor' => '홍길동'])[0] === 422, '광고 주문: 1,000원 단위 아니면 거절');
check($adm('POST', '/v1/admin/adpoints/orders', ['storeId' => $st['id'], 'amount' => 30000, 'depositor' => ''])[0] === 422, '광고 주문: 입금자 이름 필수');
[$c, $ao] = $adm('POST', '/v1/admin/adpoints/orders', ['storeId' => $st['id'], 'amount' => 30000, 'depositor' => '홍길동', 'memo' => '첫 주문']);
check($c === 200 && $ao['points'] === 30000, '광고 주문 등록 (입금 대기, 30,000P 예정)');
$bal = fn () => array_values(array_filter($adm('GET', '/v1/admin/adpoints')[1]['stores'], fn ($x) => $x['id'] === $st['id']))[0]['balance'] ?? -1;
check($bal() === 0, '입금 확인 전에는 광고 포인트 0');
$mh = curl_multi_init(); $hs = [];
for ($i = 0; $i < 4; $i++) {
    $ch = curl_init($base . "/v1/admin/adpoints/orders/{$ao['id']}/confirm");
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-KG-Admin: 1'], CURLOPT_COOKIEFILE => $jar, CURLOPT_POSTFIELDS => '{}']);
    curl_multi_add_handle($mh, $ch); $hs[] = $ch;
}
do { curl_multi_exec($mh, $run); curl_multi_select($mh); } while ($run);
$codes = array_map(fn ($h) => curl_getinfo($h, CURLINFO_RESPONSE_CODE), $hs);
check(count(array_filter($codes, fn ($x) => $x === 200)) === 1 && $bal() === 30000, '입금 확인 동시 4번 → 한 번만 적립 (30,000P)');
check($adm('POST', "/v1/admin/adpoints/orders/{$ao['id']}/cancel")[0] === 409, '처리된 주문은 취소 못 함');
check($adm('POST', '/v1/admin/adpoints/spend', ['storeId' => $st['id'], 'days' => 4])[1]['code'] === 'AD_POINTS_SHORT', '광고 포인트 모자라면 홍보 거절');
[$c, $sp] = $adm('POST', '/v1/admin/adpoints/spend', ['storeId' => $st['id'], 'days' => 3]);
check($c === 200 && $sp['balance'] === 0 && $bal() === 0, '홍보 3일 = 30,000P 사용');
$mine = array_values(array_filter(req('GET', '/v1/stores', 0)[1]['stores'], fn ($x) => $x['id'] === $st['id']))[0] ?? [];
check(($mine['promoted'] ?? false) === true, '홍보 중인 매장 표시');
check((int) $pdo->query('SELECT COUNT(*) FROM kg_reward_ledger WHERE source_key LIKE \'%order%\'')->fetchColumn() === 0, '광고 포인트는 회원 포인트 원장과 따로');
req('GET', '/v1/rewards/summary', 53);
$b0 = (int) $sql('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [u(53)])->fetchColumn();
check($adm('POST', '/v1/admin/points', ['userId' => u(53), 'amount' => 500, 'reason' => ''])[1]['code'] === 'BAD_REASON', '수동 지급: 사유 필수');
[$c, $pt] = $adm('POST', '/v1/admin/points', ['userId' => u(53), 'amount' => 20000, 'reason' => '이벤트 보상']);
check($c === 200 && $pt['credited'] === 20000 && $pt['balance'] === $b0 + 20000, '수동 지급은 하루 상한 제외');
check($adm('POST', '/v1/admin/points', ['userId' => u(53), 'amount' => -1000000, 'reason' => '회수 시험'])[1]['code'] === 'INSUFFICIENT_POINTS', '잔액보다 큰 회수 거부');
check(count($adm('GET', '/v1/admin/users?q=' . substr(u(53), 0, 8))[1]['users']) >= 1, '사용자 찾기');
check($adm('POST', '/v1/admin/policy', ['values' => ['daily.total' => 5]])[1]['code'] === 'BAD_POLICY', '정책: 범위 밖 거부');
check($adm('POST', '/v1/admin/policy', ['values' => ['payoutEnabled' => 1]])[1]['code'] === 'BAD_POLICY', '정책: 목록 밖 값 거부');
check($adm('POST', '/v1/admin/policy', ['values' => ['daily.caps.quiz' => 1600, 'live.winPoints' => 1700]])[0] === 200
    && $adm('GET', '/v1/admin/policy')[1]['values']['daily.caps.quiz'] === 1600 && req('GET', '/v1/live', 1)[1]['policy']['winPoints'] === 1700, '정책 저장·즉시 반영');
check(req('GET', '/v1/features', 1)[1]['fun'] === true, '기능 목록: 기본 켜짐');
check($adm('POST', '/v1/admin/policy', ['values' => ['features.fun' => 2]])[1]['code'] === 'BAD_POLICY', '기능 끄기: 0/1만');
check($adm('POST', '/v1/admin/policy', ['values' => ['features.fun' => 0]])[0] === 200 && req('GET', '/v1/features', 1)[1]['fun'] === false
    && req('GET', '/v1/fun', 1)[1]['code'] === 'FEATURE_OFF' && req('GET', '/v1/live', 1)[0] === 200, '기능 끄기: 그 기능만 403');
check(req('GET', '/v1/news', 0)[1] === ['on' => false, 'items' => []], '뉴스 티커: 기본 꺼짐');
check($adm('POST', '/v1/admin/news', ['manual' => [['text' => '긴급 점검 안내', 'urgent' => true, 'href' => '#/']]])[0] === 200
    && $adm('POST', '/v1/admin/policy', ['values' => ['features.news' => 1]])[0] === 200
    && req('GET', '/v1/news', 0)[1]['items'][0]['title'] === '긴급 점검 안내', '뉴스 티커: 관리자 공지 → 공개 목록');
check($adm('POST', '/v1/admin/news', ['manual' => [['text' => 'x', 'href' => 'javascript:alert(1)']]])[1]['code'] === 'BAD_NEWS', '뉴스 티커: 링크 검사');
$pdo->exec("DELETE FROM kg_app_config WHERE config_key = 'news'");
$pdo->exec("DELETE FROM kg_app_config WHERE config_key = 'policy'");
check($adm('POST', '/v1/admin/ads', ['slot' => 'popup', 'title' => '관리자 공지', 'href' => 'javascript:alert(1)', 'active' => true])[1]['code'] === 'BAD_AD', '광고 링크 검사');
[$c, $ad] = $adm('POST', '/v1/admin/ads', ['slot' => 'popup', 'title' => '관리자 공지', 'body' => '내용', 'href' => '#/live', 'active' => true]);
$pub = req('GET', '/v1/ads', 0)[1]['ads'];
check($c === 200 && count($pub) === 1 && $pub[0]['title'] === '관리자 공지', '광고: 관리자 표가 기본값을 대신함');
$adm('POST', "/v1/admin/ads/{$ad['id']}/delete");
check(count(req('GET', '/v1/ads', 0)[1]['ads']) >= 3, '광고: 다 지우면 기본값');
[$c, $im2] = $adm('POST', '/v1/admin/quiz/import', ['csv' => "capital,\"예시국의 수도는?\",예시시,나시,다시,라시\nflag,🏳️ 이 깃발은?,흰 깃발,빨간 깃발,파란 깃발,검은 깃발"]);
check($c === 200 && $im2['added'] === 2, '퀴즈 CSV 등록');
check(str_contains($adm('POST', '/v1/admin/quiz/import', ['csv' => "nope,문제입니다,a,b,c,d"])[1]['message'] ?? '', '1번째 줄'), '퀴즈 CSV 줄 번호 오류');
$qid = (int) $sql("SELECT id FROM kg_quiz_questions WHERE question = '예시국의 수도는?'")->fetchColumn();
$adm('POST', "/v1/admin/quiz/$qid/toggle");
check((int) $sql('SELECT active FROM kg_quiz_questions WHERE id = ?', [$qid])->fetchColumn() === 0, '퀴즈 숨기기');
check(count($adm('GET', '/v1/admin/audit')[1]['rows']) >= 10 && $adm('GET', '/v1/admin/dashboard')[0] === 200, '관리자 기록·대시보드');
$adm('POST', '/v1/admin/logout');
check($adm('GET', '/v1/admin/me')[0] === 401, '관리자 로그아웃');
for ($i = 0; $i < 5; $i++) $adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'x', 'otp' => '123456']);
check($adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'admin-pass-1234', 'otp' => $otp()])[1]['code'] === 'ADMIN_LOCKED', '관리자: 5번 틀리면 잠김');

// ── 까까바 앱 회원 연결 ──
$claim = function (array $body, ?string $secret = null, ?int $ts = null) use ($base) {
    $raw = json_encode($body); $ts ??= time();
    $nonce = bin2hex(random_bytes(12)); // v1 서명: 메서드·경로·시각·번호·본문 해시
    $sig = hash_hmac('sha256', implode("\n", ['v1', 'POST', '/v1/link/claim', (string) $ts, $nonce, hash('sha256', $raw)]), $secret ?? 'test-link-secret-0123456789abcdef0123');
    $ch = curl_init("$base/v1/link/claim");
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_POSTFIELDS => $raw,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', "X-KG-Timestamp: $ts", "X-KG-Nonce: $nonce", "X-KG-Signature: $sig"]]);
    $r = json_decode((string) curl_exec($ch), true);
    return [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $r];
};
$member = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
foreach ([60, 61] as $n) $sql("INSERT IGNORE INTO kg_accounts (user_id) VALUES (?)", [u($n)]);
$sql("INSERT INTO kg_reward_wallets (user_id, balance) VALUES (?, 25000) ON DUPLICATE KEY UPDATE balance = 25000", [u(60)]);
$sql("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, 25000, '테스트', 'admin:seed60', 't', 25000)", [u(60)]);
$oldCoupon(60, $ex60['couponCode'] = 'KKB-4444-5555');
[$c, $lc] = req('POST', '/v1/link/code', 60);
check($c === 200 && preg_match('/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/', (string) $lc['code']) === 1, '연결 코드 발급');
check($claim(['code' => $lc['code'], 'memberId' => $member], 'wrong-secret-wrong-secret-wrong-secret')[0] === 401, '서명 틀리면 401');
check($claim(['code' => $lc['code'], 'memberId' => $member], null, time() - 900)[0] === 401, '오래된 서명 401');
[$c, $cl] = $claim(['code' => $lc['code'], 'memberId' => $member]);
check($c === 200 && $cl['points'] === 25000 && $cl['newlyIssued'] === 1 && $cl['coupons'][0]['code'] === $ex60['couponCode'], '연결: 보관 할인권이 회원에게 발급');
check($claim(['code' => $lc['code'], 'memberId' => $member])[0] === 404, '쓴 코드 재사용 거부');
check(req('GET', '/v1/rewards/summary', 60)[1]['linked'] === true && req('POST', '/v1/link/code', 60)[1]['linked'] === true, '연결 상태 표시');
$sql("INSERT INTO kg_reward_wallets (user_id, balance) VALUES (?, 700) ON DUPLICATE KEY UPDATE balance = 700", [u(61)]);
$sql("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, 700, '테스트', 'admin:seed61', 't', 700)", [u(61)]);
[, $lc2] = req('POST', '/v1/link/code', 61);
[$c, $cl2] = $claim(['code' => $lc2['code'], 'memberId' => strtoupper($member)]);
check($c === 200 && $cl2['mergedPoints'] === 700 && $cl2['points'] === 25700, '두 번째 기기: 포인트를 회원 계정으로 합침');
check((int) $sql('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [u(61)])->fetchColumn() === 0, '합친 뒤 옛 기기 잔액 0');
$mismatch = (int) $sql('SELECT COUNT(*) FROM kg_reward_wallets w WHERE w.balance <> (SELECT COALESCE(SUM(amount),0) FROM kg_reward_ledger l WHERE l.user_id = w.user_id)')->fetchColumn();
check($mismatch === 0, '연결·합치기 후 원장 대사 차이 0');

// ── 실시간 경매 (테스트 시계) ──
$S = intdiv(1797000000000, 1800000) * 1800000;
$lid = fn (int $ms) => gmdate('YmdHi', intdiv($ms, 1000) + 9 * 3600);
$GLOBALS['testNow'] = $S - 12 * 60_000;
[$c, $lv] = req('GET', '/v1/live', 70);
check($c === 200 && $lv['next']['id'] === $lid($S) && $lv['next']['status'] === 'soon' && $lv['next']['ai'] === 0, '경매: 5분 전 이전에는 신청 전');
check(req('POST', "/v1/live/{$lid($S)}/register", 70)[1]['code'] === 'LIVE_NOT_OPEN', '경매: 너무 이른 신청 409');
$GLOBALS['testNow'] = $S - 3 * 60_000;
[$c, $rg] = req('POST', "/v1/live/{$lid($S)}/register", 70);
check($c === 200 && $rg['credited'] === 100 && $rg['round']['status'] === 'open' && $rg['round']['registered'] && $rg['round']['real'] === 1, '경매: 사전 신청 +100P');
check($rg['round']['ai'] >= 1 && $rg['round']['ai'] <= 1000 && (bool) array_filter($rg['round']['log'], fn ($e) => $e['kind'] === 'ai' && str_starts_with($e['text'], '입찰자 ')), '경매: 시뮬레이션 참여자 기록');
check(req('POST', "/v1/live/{$lid($S)}/register", 70)[1]['credited'] === 0, '경매: 참가 포인트는 회차당 1번');
$GLOBALS['testNow'] = $S + 15_001;
[$c, $lv] = req('GET', '/v1/live', 71);
check($lv['current']['id'] === $lid($S) && $lv['current']['status'] === 'live' && $lv['current']['step'] === 3 && $lv['current']['price'] < $lv['current']['startPrice'], '경매: 5초마다 가격 내려감');
check($lv['current']['viewers'] > $lv['current']['ai'] && (bool) array_filter($lv['current']['log'], fn ($e) => str_contains($e['text'], '입찰')), '경매: 동시 접속자·입찰 기록');
[$c, $by] = req('POST', "/v1/live/{$lid($S)}/buy", 71);
check($c === 200 && $by['credited'] === 1500 && $by['round']['winner']['kind'] === 'ME' && $by['round']['status'] === 'ended', '경매: 먼저 누른 사람 낙찰 +1,500P');
check(req('POST', "/v1/live/{$lid($S)}/buy", 70)[1]['code'] === 'LIVE_TAKEN', '경매: 두 번째는 409');
check(req('GET', '/v1/live', 70)[1]['current']['winner']['kind'] === 'USER', '경매: 남이 낙찰하면 실제 참가자로 표시');
$S2 = $S + 1800000; $GLOBALS['testNow'] = $S2 + 599_000;
[$c, $b2] = req('POST', "/v1/live/{$lid($S2)}/buy", 72);
$w = req('GET', '/v1/live', 72)[1]['current']['winner'];
check($c === 409 && $b2['code'] === 'LIVE_TAKEN' && $w['kind'] === 'AI' && str_starts_with($w['label'], '입찰자 '), '경매: 늦으면 AI 낙찰 (AI로 표시)');
[$c, $rs] = req('GET', '/v1/live/results', 71);
$byId = array_column($rs['rounds'], null, 'id');
check($c === 200 && ($byId[$lid($S)]['winner'] ?? '') === 'ME' && $byId[$lid($S)]['winPrice'] === $by['round']['winner']['price'] && ($byId[$lid($S2)]['winner'] ?? '') === 'AI', '경매 결과: 나·AI 낙찰 기록');
$r70 = array_column(req('GET', '/v1/live/results', 70)[1]['rounds'], null, 'id');
check(($r70[$lid($S)]['winner'] ?? '') === 'USER' && count($rs['rounds']) <= 24 * 60 / 15 + 1 && $rs['rounds'][0]['startsAt'] > $rs['rounds'][1]['startsAt'], '경매 결과: 남은 회원, 24시간, 새것이 위');
check(!array_filter($rs['rounds'], fn ($r) => $r['winPrice'] > $r['startPrice'] || $r['winPrice'] <= 0), '경매 결과: 낙찰가는 시작가 이하');
check(req('POST', '/v1/live/202001010000/register', 72)[0] === 404, '경매: 지난 회차 404');
unset($GLOBALS['testNow']);

// ── 룰렛·선물·운세 (하루 1번) ──
[$c, $fs] = req('GET', '/v1/fun', 80);
check($c === 200 && $fs['roulette']['segments'] === array_fill(0, 6, 200) && !$fs['gift']['done'], '즐길거리: 룰렛 칸 공개');
[$c, $rl] = req('POST', '/v1/fun/roulette', 80);
check($c === 200 && $rl['prize'] === 200 && $rl['slot'] >= 0 && $rl['slot'] < 6 && $rl['credited'] === $rl['prize'], '룰렛: 어느 칸이든 200P');
check(req('POST', '/v1/fun/roulette', 80)[1]['code'] === 'ALREADY_CLAIMED', '룰렛: 하루 1번');
[$c, $gf] = req('POST', '/v1/fun/gift', 80);
check($c === 200 && $gf['prize'] === 100, '선물 상자: 늘 100P');
[$c, $ft] = req('POST', '/v1/fun/fortune', 80);
check($c === 200 && $ft['credited'] === 100, '운세 확인 100P');
check(req('GET', '/v1/fun', 80)[1]['gift']['done'] === true, '즐길거리: 오늘 한 것 표시');
$fr = burst(5, '/v1/fun/gift', 81, fn ($i) => idk());
check(count(array_filter($fr, fn ($r) => $r[0] === 200)) === 1, '선물 상자: 동시 5번 눌러도 1번');
// ── v5: 매장 룰렛·잭팟 ──
$fs = req('GET', '/v1/fun', 83)[1];
check(count($fs['roulette']['stores']) === 6 && $fs['jackpot']['dailySpins'] === 5 && $fs['jackpot']['stores'] === $fs['roulette']['stores'], '룰렛·잭팟: 오늘의 매장 6곳');
$jr = burst(8, '/v1/fun/jackpot', 84, fn ($i) => idk());
$ok = array_values(array_filter($jr, fn ($r) => $r[0] === 200));
check(count($ok) === 5, '잭팟: 동시에 8번 눌러도 하루 5번');
check(!array_filter($ok, fn ($r) => $r[1]['prize'] !== 20 || count($r[1]['reels']) !== 3), '상품 맞추기: 맞은 개수와 상관없이 20P');
$sum = (int) $sql("SELECT COALESCE(SUM(amount),0) FROM kg_reward_ledger WHERE user_id = '" . u(84) . "' AND source_key LIKE 'jackpot:%'")->fetchColumn();
check($sum === array_sum(array_map(fn ($r) => $r[1]['credited'], $ok)), '잭팟: 원장 합계 일치');

// ── 상식 퀴즈 30분야 ──
[$c, $qb] = req('GET', '/v1/quiz/bank', 82);
check($c === 200 && count($qb['categories']) >= 30 && array_sum(array_column($qb['categories'], 'count')) >= 700, '퀴즈: 30분야·700문제 이상');
check(req('POST', '/v1/quiz/bank/start', 82, ['category' => 'nope'])[1]['code'] === 'BAD_CATEGORY', '퀴즈: 없는 분야 거부');
[$c, $run] = req('POST', '/v1/quiz/bank/start', 82, ['category' => 'capital']);
check($c === 200 && count($run['questions']) === 10 && count($run['questions'][0]['choices']) === 4 && !isset($run['questions'][0]['answer']), '퀴즈: 10문제·정답은 숨김');
$score = 0; $earned = 0; $last = null;
foreach ($run['questions'] as $q) {
    [$c, $a] = req('POST', "/v1/quiz/bank/{$run['id']}/answer", 82, ['n' => $q['n'], 'choice' => 0]);
    $score += $a['correct'] ? 1 : 0; $earned += $a['credited']; $last = $a;
    if ($a['correct'] !== ($a['answer'] === 0)) { check(false, '퀴즈: 채점 일치'); break; }
}
check($last['done'] && $last['result']['score'] === $score && $last['result']['earned'] === $score * 20 && $earned === $score * 20, '퀴즈: 맞힌 문제마다 20P·결과 통계');
check(req('POST', "/v1/quiz/bank/{$run['id']}/answer", 82, ['n' => 0, 'choice' => 1])[1]['code'] === 'ALREADY_ANSWERED', '퀴즈: 같은 문제 두 번 답 불가');
$cat = array_values(array_filter(req('GET', '/v1/quiz/bank', 82)[1]['categories'], fn ($x) => $x['id'] === 'capital'))[0];
check($cat['my']['answered'] === 10 && $cat['my']['correct'] === $score, '퀴즈: 분야별 내 기록');

// ── 퀴즈 문제 신고 ──
check(req('POST', "/v1/quiz/bank/{$run['id']}/report", 82, ['n' => 0, 'reason' => 'nope'])[1]['code'] === 'BAD_REPORT', '신고: 이유 검증');
check(req('POST', "/v1/quiz/bank/{$run['id']}/report", 83, ['n' => 0, 'reason' => 'typo'])[0] === 404, '신고: 남의 판 불가');
[$c, $rq] = req('POST', '/v1/quiz/bank/start', 82, ['category' => 'capital']);
check(req('POST', "/v1/quiz/bank/{$rq['id']}/report", 82, ['n' => 0, 'reason' => 'typo'])[1]['code'] === 'NOT_ANSWERED', '신고: 답하기 전엔 불가');
$qid = (int) json_decode($pdo->query("SELECT items FROM kg_quiz_runs WHERE id = " . $pdo->quote($run['id']))->fetchColumn(), true)[0]['q'];
for ($i = 1; $i <= 3; $i++) $pdo->exec("INSERT INTO kg_quiz_reports (question_id, user_id, reason) VALUES ($qid, 'tester-$i', 'typo')");
check(req('POST', "/v1/quiz/bank/{$run['id']}/report", 82, ['n' => 0, 'reason' => 'wrong_answer'])[1]['duplicate'] === false, '신고: 접수');
check(req('POST', "/v1/quiz/bank/{$run['id']}/report", 82, ['n' => 0, 'reason' => 'typo'])[1]['duplicate'] === true, '신고: 같은 사람 중복은 한 번만');
check((int) $pdo->query("SELECT active FROM kg_quiz_questions WHERE id = $qid")->fetchColumn() === 1, '신고: 4명까지는 문제 유지');
$pdo->exec("INSERT INTO kg_quiz_reports (question_id, user_id, reason) VALUES ($qid, 'tester-9', 'other')");
req('POST', "/v1/quiz/bank/{$run['id']}/report", 82, ['n' => 0, 'reason' => 'typo']);
check((int) $pdo->query("SELECT active FROM kg_quiz_questions WHERE id = $qid")->fetchColumn() === 0, '신고: 5명이면 자동으로 끔');
$pdo->exec("DELETE FROM kg_admin_audit WHERE action = 'login' AND ok = 0");
$adm('POST', '/v1/admin/login', ['user' => 'admin', 'password' => 'admin-pass-1234', 'otp' => $otp()]);
[$c, $rp] = $adm('GET', '/v1/admin/quiz/reports');
check($c === 200 && (int) $rp['rows'][0]['id'] === $qid && (int) $rp['rows'][0]['reports'] === 5 && $rp['autoHide'] === 5, '관리자: 신고 목록');
check($adm('POST', "/v1/admin/quiz/$qid/reports/clear")[1]['cleared'] === 5 && $adm('GET', '/v1/admin/quiz/reports')[1]['rows'] === [], '관리자: 신고 비우기');
$adm('POST', "/v1/admin/quiz/$qid/toggle");

// ── 수집 배지 ──
[$c, $bd] = req('GET', '/v1/badges', 82);
check($c === 200 && $bd['stats']['quizAnswered'] === 10 && $bd['stats']['quizCategories'] === 1 && $bd['stats']['auctionWins'] >= 0 && count($bd['stats']) === 10, '배지: 내 기록 숫자');


// ── 까까 텃밭 ──
[$c, $fm] = req('GET', '/v1/farm', 90);
check($c === 200 && $fm['crop'] === null && $fm['drops'] === 0, '텃밭: 처음 상태');
check(req('POST', '/v1/farm/water', 90, ['count' => 1])[1]['code'] === 'NO_CROP', '텃밭: 심기 전 물 주기 불가');
check(req('POST', '/v1/farm/plant', 90, ['crop' => 'banana'])[0] === 422, '텃밭: 없는 작물');
check(req('POST', '/v1/farm/plant', 90, ['crop' => 'tomato'])[1]['crop'] === 'tomato', '텃밭: 심기');
check(req('POST', '/v1/farm/plant', 90, ['crop' => 'berry'])[1]['code'] === 'ALREADY_PLANTED', '텃밭: 두 번 심기 불가');
[$c, $fd] = req('POST', '/v1/farm/daily', 90);
check($c === 200 && $fd['got'] === 10 && $fd['drops'] === 10 && $fd['streak'] === 1, '텃밭: 하루 물방울 10개');
check(req('POST', '/v1/farm/daily', 90)[1]['code'] === 'ALREADY_CLAIMED', '텃밭: 하루 한 번');
check(req('POST', '/v1/farm/activity', 90)[1]['code'] === 'NOTHING_TO_CLAIM', '텃밭: 활동 없으면 활동 물방울 없음');
req('POST', '/v1/rewards/attendance/claim', 90);
[$c, $fa] = req('POST', '/v1/farm/activity', 90);
check($c === 200 && $fa['got'] === 5 && $fa['activityReady'] === 0, '텃밭: 출석하면 활동 물방울 5개');
[$c, $fw] = req('POST', '/v1/farm/water', 90, ['count' => 100]);
check($c === 200 && $fw['used'] === 15 && $fw['grow'] === 150 && $fw['drops'] === 0, '텃밭: 가진 물방울만큼 물 주기');
check(req('POST', '/v1/farm/harvest', 90)[1]['code'] === 'NOT_READY', '텃밭: 덜 자라면 수확 불가');
$pdo->exec("UPDATE kg_farm SET drops = 100 WHERE user_id = '" . u(90) . "'");
check(req('POST', '/v1/farm/water', 90, ['count' => 100])[1]['grow'] === 700, '텃밭: 목표를 넘겨 물을 쓰지 않음');
$bal0 = (int) $pdo->query("SELECT balance FROM kg_reward_wallets WHERE user_id = '" . u(90) . "'")->fetchColumn();
[$c, $fh] = req('POST', '/v1/farm/harvest', 90);
check($c === 200 && $fh['points'] === 1000 && $fh['credited'] === 1000 && $fh['crop'] === null && $fh['harvests'] === 1 && $fh['balance'] === $bal0 + 1000, '텃밭: 수확하면 1,000P');
check(req('POST', '/v1/farm/harvest', 90)[1]['code'] === 'NOT_READY', '텃밭: 두 번 수확 불가');
$codes = burst(6, '/v1/farm/daily', 91, fn ($i) => idk());
check(count(array_filter($codes, fn ($x) => $x[0] === 200)) === 1, '텃밭: 동시 요청에도 하루 물방울 한 번');

// ── 매일 포인트 (추첨 없음, 누구나 같은 값) ──
check(\Kkb\Services\Raffle::week((int) (strtotime('2026-12-13 11:59:00 UTC') * 1000)) === '2026-W50' && \Kkb\Services\Raffle::week((int) (strtotime('2026-12-13 12:00:00 UTC') * 1000)) === '2026-W51', '매일 포인트: 일요일 21시에 다음 주로');
[$c, $rf] = req('GET', '/v1/raffle', 92);
check($c === 200 && $rf['tickets'] === 0 && $rf['claimedToday'] === false && $rf['dayPoints'] === 100 && $rf['prizes'] === [] && $rf['last'] === null, '매일 포인트: 처음 상태, 등수 없음');
$raf = fn (int $n): array => $pdo->query("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM kg_reward_ledger WHERE user_id = '" . u($n) . "' AND source_key LIKE 'raffle:%'")->fetch(PDO::FETCH_ASSOC);
[$c, $rf] = req('POST', '/v1/raffle/claim', 92);
check($c === 200 && $rf['tickets'] === 1 && $rf['claimedToday'] === true && $rf['credited'] === 100 && (int) $raf(92)['s'] === 100, '매일 포인트: 바로 100P');
check(req('POST', '/v1/raffle/claim', 92)[1]['code'] === 'ALREADY_CLAIMED' && (int) $raf(92)['s'] === 100, '매일 포인트: 하루 한 번');
// 추첨을 없애기 전에 받은 응모권: 추첨하지 않은 날만 100P씩, 이미 추첨한 주는 다시 주지 않는다
$pdo->exec("INSERT INTO kg_raffle_tickets (user_id, day, week) VALUES ('" . u(93) . "', '2020-01-03', '2020-W01'), ('" . u(93) . "', '2020-01-04', '2020-W01'), ('" . u(93) . "', '2020-01-10', '2020-W02')");
$pdo->exec("INSERT INTO kg_raffle_draws (week, seed, entrants, result_json) VALUES ('2020-W02', 'x', 1, '[]')");
check(req('GET', '/v1/raffle', 93)[1]['last'] === null && (int) $raf(93)['n'] === 0, '매일 포인트: 보기만 하면 넣지 않음');
check(req('POST', '/v1/raffle/claim', 93)[1]['credited'] === 300 && (int) $raf(93)['n'] === 3, '매일 포인트: 남은 응모권 2장과 오늘치');
$codes = burst(6, '/v1/raffle/claim', 94, fn ($i) => idk());
check(count(array_filter($codes, fn ($x) => $x[0] === 200)) === 1 && (int) $raf(94)['s'] === 100, '매일 포인트: 동시에 눌러도 한 번');

// ── 경매 상품 상세 (관리자) ──
[$c, $al] = req('GET', '/v1/auctions/p-fridge', 1);
check($c === 200 && $al['spec']['condition'] === '전시' && $al['emoji'] === '🧊', '경매 상세: 파일 기본값');
[$c, $aa] = $adm('GET', '/v1/admin/auctions');
check($c === 200 && count($aa['items']) >= 38 && $aa['maxPhotos'] === 6, '관리자: 경매 상품 목록');
[$c, $am] = $adm('POST', '/v1/admin/auctions/p-fridge/meta', ['detail' => '매장 전시 2개월', 'credit' => '테스트 매장 제공', 'sourceUrl' => 'https://example.com/p/1',
  'spec' => ['condition' => '리퍼브', 'listPrice' => 4_500_000, 'checks' => ['작동', '외관'], 'box' => ['본품'], 'warranty' => '1년']]);
check($c === 200 && $am['spec']['condition'] === '리퍼브' && $am['detail'] === '매장 전시 2개월', '관리자: 경매 상세 저장');
check($adm('POST', '/v1/admin/auctions/p-fridge/meta', ['spec' => ['condition' => '가짜']])[0] === 422, '관리자: 상태 값 검사');
check($adm('POST', '/v1/admin/auctions/p-fridge/meta', ['sourceUrl' => 'javascript:alert(1)'])[0] === 422, '관리자: 링크는 https만');
$png = 'data:image/png;base64,' . base64_encode((function () { $im = imagecreatetruecolor(40, 30); ob_start(); imagepng($im); return ob_get_clean(); })());
[$c, $ap] = $adm('POST', '/v1/admin/auctions/p-fridge/photos', ['image' => $png]);
check($c === 200 && count($ap['photos']) === 1 && str_starts_with($ap['photos'][0], 'uploads/auc-p-fridge-'), '관리자: 경매 사진 올리기');
[$c, $ag] = req('GET', '/v1/auctions/p-fridge', 1);
check($ag['img'] === $ap['photos'][0] && $ag['credit'] === '테스트 매장 제공' && $ag['sourceUrl'] === 'https://example.com/p/1', '경매 상세: 관리자 사진·출처가 우선');
check($adm('POST', '/v1/admin/auctions/p-fridge/photos', ['image' => 'data:image/gif;base64,R0lGOD'])[0] === 422, '관리자: 사진 형식 검사');
[$c, $ad] = $adm('POST', '/v1/admin/auctions/p-fridge/photos/delete', ['index' => 0]);
check($c === 200 && ($ad['photos'] ?? null) === ['auctions/p-fridge.webp'] && !is_file((getenv('KG_UPLOAD_DIR') ?: '/tmp/kg-uploads').'/' . basename($ap['photos'][0])), '관리자: 경매 사진 지우기(파일도)');

// ── v9 작은 기능: 오늘의 미션·랭킹·초대·스탬프·건강 ──
[$c, $ms] = req('GET', '/v1/missions', 95);
check($c === 200 && count($ms['missions']) === 3 && $ms['claimed'] === false && !$ms['missions'][0]['done'], '미션: 하루 3개');
check(req('POST', '/v1/missions/claim', 95)[1]['code'] === 'NOT_DONE', '미션: 다 하기 전엔 보너스 없음');
$day95 = $ms['day'];
foreach ($ms['missions'] as $i => $m) $sql("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, 1, 't', ?, 't', 0)", [u(95), "{$m['id']}:t$i"]);
check(!in_array(false, array_column(req('GET', '/v1/missions', 95)[1]['missions'], 'done'), true), '미션: 오늘 적립 기록으로 완료 표시');
[$c, $mc] = req('POST', '/v1/missions/claim', 95);
check($c === 200 && $mc['credited'] === 300, '미션: 3개 마치면 300P');
check(req('POST', '/v1/missions/claim', 95)[1]['code'] === 'ALREADY_CLAIMED', '미션: 보너스는 하루 한 번');
[$c, $rk] = req('GET', '/v1/ranking', 95);
check($c === 200 && count($rk['top']) <= 10 && $rk['me']['points'] >= 300 && is_int($rk['me']['rank']) && !str_contains(json_encode($rk), u(95)), '랭킹: TOP10·내 순위, 아이디는 가림');
[$c, $iv] = req('GET', '/v1/invite', 95);
check($c === 200 && preg_match('/^[A-Z2-9]{8}$/', $iv['code']) === 1 && req('GET', '/v1/invite', 95)[1]['code'] === $iv['code'], '초대: 코드 8자리, 늘 같음');
check(req('POST', '/v1/invite/redeem', 96, ['code' => $iv['code']])[1]['code'] === 'LINK_FIRST', '초대: 까까바 연결 전엔 못 넣음');
// 초대한 사람(95)이 먼저 가입한 것으로 만든다: 추천인은 나보다 먼저 가입한 사람만 될 수 있다
$sql("INSERT INTO kg_accounts (user_id, kind, created_at) VALUES (?, 'KAKKABA', UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE) ON DUPLICATE KEY UPDATE kind = 'KAKKABA'", [u(95)]);
$sql("INSERT INTO kg_accounts (user_id, kind) VALUES (?, 'KAKKABA') ON DUPLICATE KEY UPDATE kind = 'KAKKABA'", [u(96)]);
check(req('POST', '/v1/invite/redeem', 95, ['code' => $iv['code']])[1]['code'] === 'SELF_INVITE', '초대: 내 코드 불가');
check(req('POST', '/v1/invite/redeem', 96, ['code' => 'ZZZZZZZZ'])[0] === 404, '초대: 없는 코드');
[$c, $rd] = req('POST', '/v1/invite/redeem', 96, ['code' => strtolower($iv['code'])]);
check($c === 200 && $rd['credited'] === 500 && req('GET', '/v1/invite', 95)[1]['invited'] === 1, '초대: 서로 500P');
check(req('POST', '/v1/invite/redeem', 96, ['code' => $iv['code']])[1]['code'] === 'ALREADY_REDEEMED', '초대: 한 번만');
check(req('POST', '/v1/stamps/zz99', 95)[0] === 404, '스탬프: 없는 매장');
[$c, $sp] = req('POST', '/v1/stamps/s01', 95);
check($c === 200 && $sp['stamps'] === 1, '스탬프: 1개 찍기');
check(req('POST', '/v1/stamps/s02', 95)[1]['code'] === 'ALREADY_STAMPED', '스탬프: 하루 1개');
$sql("INSERT INTO kg_stamps (user_id, store_id, stamps) VALUES (?, 's01', 9)", [u(97)]);
[$c, $sp] = req('POST', '/v1/stamps/s01', 97);
check($c === 200 && $sp['stamps'] === 0 && $sp['rewards'] === 1 && $sp['credited'] === 1000, '스탬프: 10개 모으면 1,000P');
check(req('GET', '/v1/stamps', 97)[1]['stores'][0]['rewards'] === 1 && req('GET', '/v1/stamps', 97)[1]['stampedToday'] === true, '스탬프: 목록');
check(req('POST', '/v1/health/claim', 95, ['done' => 2])[1]['code'] === 'NOT_DONE', '건강: 3개 미만은 보상 없음');
[$c, $hc] = req('POST', '/v1/health/claim', 95, ['done' => 4]);
check($c === 200 && $hc['credited'] === 100, '건강: 하루 100P');
check(req('POST', '/v1/health/claim', 95, ['done' => 4])[1]['code'] === 'ALREADY_CLAIMED', '건강: 하루 한 번');
check($adm('POST', '/v1/admin/policy', ['values' => ['features.health' => 0]])[0] === 200 && req('POST', '/v1/health/claim', 98, ['done' => 4])[0] === 403, '건강: 관리자가 끄면 403');
$adm('POST', '/v1/admin/policy', ['values' => ['features.health' => 1]]);

// ── 로또 역대 번호 (관리자 붙여 넣기 → 화면용 목록) ──
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('lotto.sync', '" . (time() * 1000) . "', 'test')"); // 테스트 중 바깥 접속 안 함
[$c, $lp] = $adm('POST', '/v1/admin/lotto/paste', ['text' => "1 10 23 29 33 37 40 16 2002-12-07\n2 9 13 21 25 32 42 2"]);
check($c === 200 && $lp['added'] === 2, '로또: 관리자 붙여 넣기');
[$c, $ldw] = req('GET', '/v1/lotto/draws', 95);
check($c === 200 && $ldw['count'] >= 1255 && $ldw['draws'][1] === [2, '', 9, 13, 21, 25, 32, 42, 2] && end($ldw['draws'])[0] >= 1255, '로또: 역대 번호 목록');
check(req('GET', '/v1/lotto/draws', 0)[0] === 401, '로또: 로그인 필요');
check($adm('GET', '/v1/admin/lotto')[1]['count'] >= 1255, '로또: 관리자 현황');
$pdo->exec('DELETE FROM kg_lotto_draws');

// ── v10: 사장님 매장 코드·팝업 광고·경품·최저가 흥정·보증금·구독·후기·신고·커뮤니티 ──
$own = function (string $method, string $path, ?array $body = null, ?string $code = null) use ($base, &$storeCode) {
    $ch = curl_init($base . $path);
    $h = ['Content-Type: application/json', 'X-Kg-Store: ' . ($code ?? $storeCode), 'Idempotency-Key: ' . idk()];
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h,
        CURLOPT_POSTFIELDS => $method === 'POST' ? json_encode($body ?? new stdClass()) : null]);
    $raw = curl_exec($ch);
    return [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), json_decode((string) $raw, true)];
};
$sid = $st['id'];
[$c, $ok] = $adm('POST', "/v1/admin/stores/$sid/owner-key");
$storeCode = $ok['storeCode'] ?? '';
check($c === 200 && preg_match('/^[\w-]+:[A-Z2-9]{10}$/', $storeCode) === 1, '사장님: 매장 코드 발급');
check($own('GET', '/v1/owner', null, "$sid:AAAAAAAAAA")[0] === 401, '사장님: 틀린 코드 401');
check($own('GET', '/v1/owner')[0] === 200, '사장님: 대시보드');
check($adm('POST', "/v1/admin/stores/$sid/biz", ['bizNo' => '1234567890', 'ceo' => '김사장', 'area' => '서울', 'mapUrl' => 'javascript:x'])[1]['code'] === 'BAD_URL', '사업자 정보: 지도 링크 https만');
check($adm('POST', "/v1/admin/stores/$sid/biz", ['bizNo' => '1234567890', 'ceo' => '김사장', 'area' => '서울'])[0] === 200, '사업자 정보 저장');
$kst = fn (int $ms) => gmdate('Y-m-d', intdiv($ms, 1000) + 9 * 3600);
$nowMs = (int) round(microtime(true) * 1000);
$mon = gmdate('Y-m-d', strtotime($kst($nowMs) . ' -' . (gmdate('N', strtotime($kst($nowMs))) - 1) . ' day'));
// 팝업 광고: 신청 → 입금 확인(관리자) → 이번 주 노출
check($own('POST', '/v1/owner/popups', ['weekStart' => gmdate('Y-m-d', strtotime("$mon +1 day")), 'title' => '빵 할인', 'depositor' => '김사장'])[1]['code'] === 'BAD_WEEK', '팝업: 월요일만');
[$c, $pp] = $own('POST', '/v1/owner/popups', ['weekStart' => $mon, 'title' => '갓 구운 소금빵', 'body' => '저녁 7시 할인', 'depositor' => '김사장']);
check($c === 200 && $pp['priceWon'] === 10000 && $pp['status'] === 'PENDING_PAY', '팝업: 신청 1주 10,000원');
check($own('POST', '/v1/owner/popups', ['weekStart' => $mon, 'title' => '또', 'depositor' => '김사장'])[0] === 409, '팝업: 같은 주 중복 안 됨');
$pid = (int) $sql('SELECT id FROM kg_popup_ads WHERE store_id = ? ORDER BY id DESC LIMIT 1', [$sid])->fetchColumn();
check(req('GET', '/v1/popup', 120)[1]['ad'] === null, '팝업: 승인 전엔 안 보임');
[$c, $pa] = $adm('POST', "/v1/admin/v10/popup/$pid/approve");
check($c === 200 && $pa['status'] === 'SCHEDULED', '팝업: 관리자 입금 확인·승인');
check((int) $sql('SELECT SUM(delta) FROM kg_ad_ledger WHERE store_id = ?', [$sid])->fetchColumn() === 0, '팝업: 입금 10,000P 들어오고 광고비로 나감');
$ad = req('GET', '/v1/popup', 120)[1]['ad'];
check(($ad['label'] ?? '') === '광고' && $ad['title'] === '갓 구운 소금빵', '팝업: "광고" 표시로 노출');
req('POST', "/v1/popup/$pid/view", 120); req('POST', "/v1/popup/$pid/view", 120);
check((int) $sql('SELECT views FROM kg_popup_ads WHERE id = ?', [$pid])->fetchColumn() === 1, '팝업: 하루 1번만 셈');
check($own('POST', "/v1/owner/popups/$pid/cancel")[1]['code'] === 'STARTED', '팝업: 시작한 광고는 취소 불가');
// 경품: 선착순 → 쿠폰 코드 → 매장에서 사용 처리
[$c] = $own('POST', '/v1/owner/prizes', ['title' => '아메리카노 무료 시식권', 'valueWon' => 4000, 'qty' => 1, 'mode' => 'FIRST_COME', 'validUntil' => gmdate('Y-m-d', time() + 7 * 86400)]);
check($c === 200, '경품: 등록');
check($own('POST', '/v1/owner/prizes', ['title' => '비싼 경품', 'valueWon' => 50000, 'qty' => 1, 'mode' => 'FIRST_COME', 'validUntil' => gmdate('Y-m-d', time() + 86400)])[1]['code'] === 'BAD_VALUE', '경품: 3만원 상한');
$zid = (int) $sql('SELECT id FROM kg_store_prizes WHERE store_id = ? ORDER BY id DESC LIMIT 1', [$sid])->fetchColumn();
check(req('POST', "/v1/prizes/$zid/claim", 121)[1]['code'] === 'PRIZE_CLOSED', '경품: 승인 전엔 못 받음');
$adm('POST', "/v1/admin/v10/prize/$zid/approve");
[$c, $cl] = req('POST', "/v1/prizes/$zid/claim", 121);
check($c === 200 && preg_match('/^[A-Z2-9]{10}$/', (string) $cl['code']) === 1, '경품: 선착순 쿠폰 코드');
check(req('POST', "/v1/prizes/$zid/claim", 122)[1]['code'] === 'SOLD_OUT', '경품: 수량 다 나감');
check(count(req('GET', '/v1/me/prizes', 121)[1]['prizes'] ?? []) === 1, '경품: 내 쿠폰 목록');
check($own('POST', '/v1/owner/prizes/redeem', ['code' => $cl['code']])[0] === 200, '경품: 매장에서 사용 처리');
check($own('POST', '/v1/owner/prizes/redeem', ['code' => $cl['code']])[1]['code'] === 'USED', '경품: 두 번 사용 안 됨');
// 무료 응모 추첨
$own('POST', '/v1/owner/prizes', ['title' => '케이크 응모', 'valueWon' => 20000, 'qty' => 1, 'mode' => 'RAFFLE', 'validUntil' => gmdate('Y-m-d', time() + 7 * 86400)]);
$rid = (int) $sql('SELECT id FROM kg_store_prizes WHERE store_id = ? ORDER BY id DESC LIMIT 1', [$sid])->fetchColumn();
$adm('POST', "/v1/admin/v10/prize/$rid/approve");
foreach ([123, 124, 125] as $n) req('POST', "/v1/prizes/$rid/claim", $n);
[$c, $dr] = $adm('POST', "/v1/admin/v10/prize/$rid/draw");
check($c === 200 && (int) $sql('SELECT COUNT(*) FROM kg_prize_claims WHERE prize_id = ? AND won = 1 AND code IS NOT NULL', [$rid])->fetchColumn() === 1, '경품: 무료 응모 추첨 1명');
// 후기 (매장에서 경품을 쓴 사람만, 칭찬 키워드) · 신고 3건이면 가림
check(req('POST', "/v1/reviews/$sid", 126, ['keywords' => ['친절해요']])[1]['code'] === 'NO_REVIEW', '후기: 경품 안 쓴 사람은 못 씀');
check(req('POST', "/v1/reviews/$sid", 121, ['keywords' => ['아무말']])[1]['code'] === 'BAD_KEYWORDS', '후기: 정해진 키워드만');
check(req('POST', "/v1/reviews/$sid", 121, ['keywords' => ['친절해요'], 'body' => '맛있어요 010-9999-8888'])[0] === 200, '후기: 경품 쓴 손님 작성');
check(req('POST', "/v1/reviews/$sid", 121, ['keywords' => ['친절해요']])[0] === 409, '후기: 매장당 1번');
$rv = req('GET', "/v1/stores/$sid/extras", 132)[1];
check(($rv['reviews']['list'][0]['body'] ?? '') !== '' && !str_contains($rv['reviews']['list'][0]['body'], '9999-8888') && $rv['notParty'] !== '', '매장: 후기(번호 가림)·거래 당사자 아님 안내');
check(($rv['seller']['bizNo'] ?? '') === '123-45-67890' && !isset($rv['jobs']) && !isset($rv['deals']), '매장: 사업자 정보 표시, 구인·흥정 없음');
$rvid = (int) $rv['reviews']['list'][0]['id'];
check(req('POST', '/v1/reports', 127, ['kind' => 'post', 'ref' => $rvid, 'reason' => 'spam'])[1]['code'] === 'BAD_REPORT', '신고: 후기만');
check(req('POST', '/v1/reports', 129, ['kind' => 'review', 'ref' => $rvid, 'reason' => 'fraud'])[0] === 200, '후기 신고: 화면의 거짓 내용 사유');
foreach ([126, 127, 128] as $n) req('POST', '/v1/reports', $n, ['kind' => 'review', 'ref' => $rvid, 'reason' => 'abuse']);
check(req('GET', "/v1/stores/$sid/extras", 132)[1]['reviews']['list'] === [], '신고 3건이면 후기 가림');
check($adm('POST', "/v1/admin/v10/review/$rvid/restore")[0] === 200 && count(req('GET', "/v1/stores/$sid/extras", 132)[1]['reviews']['list']) === 1, '관리자: 다시 보이기');
// 타임세일
$tsStart = gmdate('Y-m-d\TH:i', time() + 9 * 3600);
[$c] = $own('POST', '/v1/owner/timesales', ['title' => '점심 소금빵', 'normalPrice' => 3500, 'salePrice' => 2500, 'startsAt' => $tsStart, 'endsAt' => gmdate('Y-m-d\TH:i', time() + 9 * 3600 + 7200)]);
check($c === 200, '타임세일: 신청');
$tid = (int) $sql('SELECT id FROM kg_timesales WHERE store_id = ? ORDER BY id DESC LIMIT 1', [$sid])->fetchColumn();
$adm('POST', "/v1/admin/v10/timesale/$tid/approve");
$sql('UPDATE kg_timesales SET starts_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE id = ?', [$tid]);
check(count(req('GET', '/v1/timesales', 132)[1]['sales'] ?? []) >= 1, '타임세일: 홈 배너 목록');
// 찜
check(req('POST', '/v1/favorites', 132, ['kind' => 'deal', 'ref' => '1'])[1]['code'] === 'BAD_FAV', '찜: 매장만');
check(req('POST', '/v1/favorites', 132, ['kind' => 'store', 'ref' => $sid])[0] === 200 && count(req('GET', '/v1/favorites', 132)[1]['stores'] ?? []) === 1, '찜: 매장');
// 빠진 기능: 경로 없음
check(req('GET','/v1/membership',132)[1]['on']===false && req('GET','/v1/pay/info',132)[1]['on']===false,'월정액과 결제 기본 꺼짐');
foreach (['/v1/deals', '/v1/community'] as $x) check(req('GET', $x, 132)[0] === 404, "법적 확인 필요 기능 없음: $x");
check($own('POST', '/v1/owner/jobs', ['title' => 'x'])[0] === 404 && $own('POST', '/v1/owner/deals', ['title' => 'x'])[0] === 404, '사장님: 구인·흥정 경로 없음');
// 시즌·레벨·운영사
check($adm('POST', '/v1/admin/season', ['title' => '연말 행사', 'from' => gmdate('Y-m-d', time() - 86400), 'to' => gmdate('Y-m-d', time() + 86400), 'href' => 'https://evil'])[1]['code'] === 'BAD_HREF', '시즌: 외부 링크 거절');
$adm('POST', '/v1/admin/season', ['title' => '연말 행사', 'from' => gmdate('Y-m-d', time() - 86400), 'to' => gmdate('Y-m-d', time() + 86400), 'href' => '#/favorites']);
check((req('GET', '/v1/season', 133)[1]['season']['title'] ?? '') === '연말 행사', '시즌 배너');
check(isset(req('GET', '/v1/level', 133)[1]['level']), '레벨');
[$c, $co] = req('GET', '/v1/company', 0);
check($c === 200 && ($co['appName'] ?? '') === '까까바 흥정 게임쇼핑', '운영사 정보 공개');
// ── v11: 적립 편의 기능 ──
check((int) $sql("SELECT COUNT(*) FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?", [u(121), "cashback:{$cl['code']}"])->fetchColumn() === 1, 'v11: 매장 사용 적립 50P');
// 단계 보상: 판 수 전엔 못 받음 → 1판 마치면 첫 판 보너스
check(req('POST', '/v1/perks/steps/hilo/1', 140)[1]['code'] === 'NOT_REACHED', 'v11 단계: 판 수 전 거부');
$sql("INSERT INTO kg_minigame_sessions (id, user_id, kind, state_json, status, started_at) VALUES (?, ?, 'hilo', '{}', 'DONE', UTC_TIMESTAMP(3))", ['aaaaaaaa-0000-4000-8000-000000000140', u(140)]);
[$c, $sp] = req('POST', '/v1/perks/steps/hilo/1', 140);
check($c === 200 && $sp['credited'] === 10, 'v11 단계: 처음 해 보는 게임 +10P');
check(req('POST', '/v1/perks/steps/hilo/1', 140)[1]['code'] === 'ALREADY_CLAIMED', 'v11 단계: 한 번만');
check(req('POST', '/v1/perks/steps/hilo/3', 140)[0] === 404, 'v11 단계: 없는 단계 404');
$st11 = req('GET', '/v1/perks/steps', 140)[1]['games'];
check(count($st11) === 8 && $st11[3]['steps'][0]['claimed'] === true, 'v11 단계: 목록');
// 보너스 코드
check($adm('POST', '/v1/admin/v11/codes', ['code' => 'OPEN2026', 'points' => 5000, 'maxUses' => 2, 'expiresOn' => gmdate('Y-m-d', time() + 86400 * 3)])[1]['code'] === 'BAD_POINTS', 'v11 코드: 1,000P 상한');
check($adm('POST', '/v1/admin/v11/codes', ['code' => 'OPEN2026', 'points' => 200, 'maxUses' => 2, 'expiresOn' => gmdate('Y-m-d', time() + 86400 * 3)])[0] === 200, 'v11 코드: 발급');
[$c, $bc] = req('POST', '/v1/perks/code', 141, ['code' => 'open-2026']);
check($c === 200 && $bc['credited'] === 200, 'v11 코드: 입력하면 포인트');
check(req('POST', '/v1/perks/code', 141, ['code' => 'OPEN2026'])[1]['code'] === 'ALREADY_USED', 'v11 코드: 1인 1회');
req('POST', '/v1/perks/code', 142, ['code' => 'OPEN2026']);
check(req('POST', '/v1/perks/code', 143, ['code' => 'OPEN2026'])[1]['code'] === 'SOLD_OUT', 'v11 코드: 수량 끝');
check(req('POST', '/v1/perks/code', 143, ['code' => 'NOPE1234'])[0] === 404, 'v11 코드: 없는 코드');
// 오늘의 질문
check($adm('POST', '/v1/admin/v11/polls', ['question' => '다음 경매 상품은?', 'options' => ['과일', '빵'], 'days' => 3])[0] === 200, 'v11 질문: 등록');
$pl = req('GET', '/v1/perks/poll', 141)[1]['poll'];
check($pl['question'] === '다음 경매 상품은?' && $pl['result'] === null, 'v11 질문: 답하기 전엔 결과 숨김');
check(req('POST', "/v1/perks/poll/{$pl['id']}", 141, ['choice' => 5])[1]['code'] === 'BAD_CHOICE', 'v11 질문: 없는 보기');
[$c, $vt] = req('POST', "/v1/perks/poll/{$pl['id']}", 141, ['choice' => 1]);
check($c === 200 && $vt['credited'] === 10 && $vt['poll']['result'] === [0, 100], 'v11 질문: 참여 10P + 비율');
check(req('POST', "/v1/perks/poll/{$pl['id']}", 141, ['choice' => 0])[1]['code'] === 'ALREADY_VOTED', 'v11 질문: 한 번만');
// 조각 모으기: 출석 먼저
check(req('POST', '/v1/perks/puzzle', 144)[1]['code'] === 'ATTEND_FIRST', 'v11 조각: 출석 먼저');
req('POST', '/v1/rewards/attendance/claim', 144);
[$c, $pz] = req('POST', '/v1/perks/puzzle', 144);
check($c === 200 && $pz['pieces'] === 1 && $pz['today'] === true, 'v11 조각: 1조각');
check(req('POST', '/v1/perks/puzzle', 144)[1]['code'] === 'ALREADY_TAKEN', 'v11 조각: 하루 1개');
// 누락 문의 → 관리자 답변 · 한눈에 보기
check(req('POST', '/v1/perks/inquiries', 141, ['about' => '영상 적립', 'memo' => '어제 본 영상'])[0] === 200, 'v11 문의: 남기기');
$ov = req('GET', '/v1/perks/overview', 141)[1];
check($ov['balance'] > 0 && count($ov['inquiries']) === 1 && $ov['pointsExpire'] === false && isset($ov['today']['cap']), 'v11 한눈에: 잔액·문의·소멸 없음');
$v11 = $adm('GET', '/v1/admin/v11')[1];
$iq = $v11['inquiries'][0]['id'] ?? 0;
check(!isset($v11['inquiries'][0]['user_id']) || str_starts_with($v11['inquiries'][0]['user'], '까까 회원'), 'v11 관리자: 문의 목록');
$adm('POST', "/v1/admin/v11/inquiries/$iq/answer", ['answer' => '확인 후 넣어 드렸어요']);
check(req('GET', '/v1/perks/overview', 141)[1]['inquiries'][0]['status'] === 'DONE', 'v11 문의: 답변 완료');
// 랭킹 기간 · 보너스는 기본 꺼짐
check(req('GET', '/v1/ranking?period=month', 141)[1]['period'] === 'month', 'v11 랭킹: 월간');
check(req('GET', '/v1/ranking?period=day', 141)[1]['period'] === 'day', 'v11 랭킹: 일간');
check($adm('POST', '/v1/admin/v11/rank-bonus')[1]['code'] === 'FEATURE_OFF', 'v11 랭킹 보너스: 기본 꺼짐');
check($adm('POST', '/v1/admin/ai/draft', ['kind' => 'quiz', 'topic' => '과일'])[1]['code'] === 'AI_OFF', 'v11 AI 도우미: 키 없으면 꺼짐');
check($v11['aiOn'] === false && $v11['rankBonusOn'] === false && isset($v11['errors']['today']), 'v11 관리자 화면 값');

// ── 속도 제한 ──
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 5}', 'test')");
$codes = array_map(fn () => req('POST', '/v1/rewards/timer/claim', 30)[0], range(1, 7));
check(in_array(429, $codes, true), '분당 요청 제한 429');
$pdo->exec("DELETE FROM kg_app_config WHERE config_key = 'policy'");

require __DIR__.'/V14Checks.php';
echo "api: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
