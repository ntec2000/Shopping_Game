<?php
declare(strict_types=1);
// php tests/EngineTest.php — TS 엔진이 만든 벡터 300개와 PHP 엔진 결과가 같은지 + 원본 규칙 단위 테스트
require __DIR__ . '/../src/autoload.php';

use Kkb\Engine;
use Kkb\EngineError;
use Kkb\Services\Videos;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$seq = fn (array $xs) => function () use (&$xs) { return array_shift($xs); };

// 원본 예시
$r = Engine::createRound(1_000_000, 900_000);
$a = Engine::applyDiscount($r, $seq([70]));
$b = Engine::applyDiscount($a['round'], $seq([50]));
$check($a['round']['currentPrice'] === 930_000 && $b['round']['currentPrice'] === 880_000 && $b['round']['status'] === 'BUSTED', '원본 예시');
$check(Engine::applyDiscount(Engine::createRound(1_000_000, 950_000), $seq([50]))['round']['status'] === 'WON', '정확 일치 낙찰');
$check(Engine::judge(898_000, 900_000, 2_000) === 'WON' && Engine::judge(897_999, 900_000, 2_000) === 'BUSTED', '±0.2% 경계, 낙찰 우선');
$check(Engine::permilleOf(12_345, 7) === 86, '내림');
try { Engine::applyDiscount(['status' => 'WON'] + $r, $seq([1])); $check(false, '끝난 라운드'); } catch (EngineError $e) { $check($e->codeName === 'ROUND_FINISHED', '끝난 라운드'); }
try { Engine::applyDiscount($r, $seq([101])); $check(false, '할인율 범위'); } catch (EngineError $e) { $check($e->codeName === 'INVALID_RATE', '할인율 범위'); }
try { Engine::createRound(1000, 1000); $check(false, '입찰가 검증'); } catch (EngineError) { $check(true, '입찰가 검증'); }
$seen = [];
for ($i = 0; $i < 20000; $i++) { $v = Engine::cryptoRate(); $seen[$v] = true; if ($v < 1 || $v > 100) $check(false, 'CSPRNG 범위'); }
$check(count($seen) === 100, 'CSPRNG 1~100 모두 등장');
$check(Videos::merge([[0, 35000], [10000, 20000], [30000, 40000], [50000, 60000]]) === [[0, 40000], [50000, 60000]], '시청 구간 병합');

// TS ↔ PHP 벡터
foreach (json_decode((string) file_get_contents(__DIR__ . '/vectors.json'), true) as $i => $v) {
    $r = Engine::createRound((int) $v['P'], (int) $v['B'], $v['ext'] ? 2 : 0);
    if ($v['cap']) $r = Engine::applyRateCap($r, 50);
    if ($v['shield']) $r = Engine::armShield($r);
    $steps = []; $shieldedAt = -1;
    $rates = $v['rates'];
    $pick = function () use (&$rates) { return array_shift($rates); };
    while ($r['status'] === 'ACTIVE' && count($steps) < count($v['steps'])) { $res = Engine::applyDiscount($r, $pick); if ($res['shielded']) $shieldedAt = count($steps); $r = $res['round']; $steps[] = (string) $r['currentPrice']; }
    $check($steps === $v['steps'] && $r['status'] === $v['status'] && (string) $r['tolerance'] === $v['tolerance'] && $shieldedAt === $v['shieldedAt'], "벡터 #$i");
}
echo "engine: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
