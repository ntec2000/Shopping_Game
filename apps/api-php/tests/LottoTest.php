<?php
declare(strict_types=1);
// php tests/LottoTest.php — 로또 역대 번호 모으기: 공개 자료 파싱, 추첨 전 멈춤, 이상한 값 거절, 붙여 넣기 (run-api.sh 의 MariaDB 사용)
require __DIR__ . '/../src/autoload.php';
use Kkb\Db;
use Kkb\Services\LottoDraws;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$db->run('DELETE FROM kg_lotto_draws');
$db->run("DELETE FROM kg_app_config WHERE config_key = 'lotto.sync'");
$fake = [1 => [10, 23, 29, 33, 37, 40, 16], 2 => [9, 13, 21, 25, 32, 42, 2], 3 => [11, 16, 19, 21, 27, 31, 30]];
$calls = 0;
$ld = new LottoDraws($db);
$ld->fetcher = function (string $url) use ($fake, &$calls) {
    $calls++;
    $r = (int) substr($url, strrpos($url, '=') + 1);
    if (!isset($fake[$r])) return json_encode(['returnValue' => 'fail']);
    $n = $fake[$r];
    return json_encode(['returnValue' => 'success', 'drwNo' => $r, 'drwNoDate' => '2002-12-0' . $r, 'drwtNo1' => $n[0], 'drwtNo2' => $n[1], 'drwtNo3' => $n[2], 'drwtNo4' => $n[3], 'drwtNo5' => $n[4], 'drwtNo6' => $n[5], 'bnusNo' => $n[6]]);
};
$r = $ld->sync(10);
$check($r['added'] === 3 && $r['latest'] === 3 && $r['error'] === null, '공개 자료: 1~3회 모으고 추첨 전에서 멈춤');
$f = $ld->feed();
$check($f['count'] === 3 && $f['draws'][0] === [1, '2002-12-01', 10, 23, 29, 33, 37, 40, 16], '화면용 짧은 배열');
$c0 = $calls; $ld->feed();
$check($calls === $c0, '자동 모으기는 6시간에 한 번');
$check($ld->sync(5)['added'] === 0, '새 회차 없으면 0');
$bad = new LottoDraws($db);
$bad->fetcher = fn () => json_encode(['returnValue' => 'success', 'drwNo' => 4, 'drwtNo1' => 1, 'drwtNo2' => 1, 'drwtNo3' => 2, 'drwtNo4' => 3, 'drwtNo5' => 4, 'drwtNo6' => 5, 'bnusNo' => 6]);
$r = $bad->sync(5);
$check($r['added'] === 0 && $r['error'] !== null, '겹치는 번호는 거절');
$html = new LottoDraws($db); $html->fetcher = fn () => '<html>점검 중</html>';
$check($html->sync(5)['error'] !== null, 'JSON 아니면 멈추고 알려 줌');
$p = $ld->paste("4 14 27 30 31 40 42 2 2002-12-28\n5,16,24,29,40,41,42,3\n6 1 2 3\n7 1 2 3 4 5 46 7");
$check($p['added'] === 2 && $p['badLines'] === [3, 4] && $p['latest'] === 5, '붙여 넣기: 맞는 줄만, 틀린 줄 번호 알려 줌');
$check(LottoDraws::valid([1, 2, 3, 4, 5, 6], 7) && !LottoDraws::valid([1, 2, 3, 4, 5, 6], 6) && !LottoDraws::valid([0, 2, 3, 4, 5, 6], 7), '번호 검사');
$db->run('DELETE FROM kg_lotto_draws');
$modern = new LottoDraws($db);
$modern->fetcher = fn()=>json_encode(['data'=>['list'=>[['ltEpsd'=>2],['ltEpsd'=>1,'ltRflYmd'=>'20021207',
    'tm1WnNo'=>10,'tm2WnNo'=>23,'tm3WnNo'=>29,'tm4WnNo'=>33,'tm5WnNo'=>37,'tm6WnNo'=>40,'bnsWnNo'=>16]]]]);
$check($modern->sync(1)['added']===1 && $modern->feed()['draws'][0][1]==='2002-12-07','새 목록에서 요청 회차만 선택');
$db->run('DELETE FROM kg_lotto_draws');
$bulk = new LottoDraws($db);
$bulk->fetcher = fn($url)=>str_ends_with($url,'/result') ? '<input id="opt_val" value="3">' : ($ld->fetcher)($url);
$bulk->paste('2 9 13 21 25 32 42 2 2002-12-14');
$check($bulk->backfill()['added']===2 && $bulk->backfill()['added']===0 && $bulk->feed()['sample']===false,'누락 회차 복구 및 중복 수집 방지');
// 한 번에 열 회차를 주는 공식 자료, 지난 회차 파일, 새 회차 시각
$db->run('DELETE FROM kg_lotto_draws'); $db->run("DELETE FROM kg_app_config WHERE config_key IN ('lotto.sync','lotto.ok')"); $asked = [];
$row = fn (int $r) => ['ltEpsd' => $r, 'ltRflYmd' => '20261219', 'bnsWnNo' => 7] + array_combine(array_map(fn ($k) => "tm{$k}WnNo", range(1, 6)), range(1, 6));
$ten = new LottoDraws($db); $ten->fetcher = function (string $u) use (&$asked, $row) { $asked[] = $r = (int) substr($u, strrpos($u, '=') + 1); return json_encode(['data' => ['list' => $r <= 1300 ? array_map($row, range(max(1256, $r - 5), min(1300, $r + 4))) : []]]); };
$ten->seed = dirname(__DIR__, 3) . '/data/lotto.json'; $ten->paste('1250 1 2 3 4 5 6 7'); $f = $ten->feed();
$check($asked === [1256, 1261] && $f['count'] === 1265 && $f['draws'][0][1] === '2002-12-07' && $f['draws'][1254] === [1255, '2026-12-19', 4, 14, 16, 23, 31, 45, 27] && $f['checkedAt'] !== null, '지난 회차를 한꺼번에 채우고 새 회차는 한 번에 열 개씩');
$check($f['draws'][1249] === [1250, '', 1, 2, 3, 4, 5, 6, 7], '관리자가 넣은 회차는 그대로');
$ok = $f['checkedAt']; $ten->fetcher = fn () => null; $check($ten->sync(1)['error'] !== null && $ten->feed()['checkedAt'] === $ok && $ten->feed()['count'] === 1265, '못 받으면 마지막에 받은 번호와 시각 그대로');
$check(LottoDraws::due(strtotime('2026-12-19T11:59:00Z') * 1000) === 1254 && LottoDraws::due(strtotime('2026-12-19T12:00:00Z') * 1000) === 1255, '토요일 밤 9시부터 새 회차');
$db->run('DELETE FROM kg_lotto_draws'); $db->run("DELETE FROM kg_app_config WHERE config_key IN ('lotto.sync','lotto.ok')");
echo "Lotto: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
