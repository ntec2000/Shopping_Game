<?php
declare(strict_types=1);
// 앱 전체 설문: 이름 없는 답, 조건 질문, 앱 안 카드, 지우기
require __DIR__ . '/../src/autoload.php';

use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Services\Surveys;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$code = function (callable $f): string { try { $f(); return ''; } catch (ApiError $e) { return $e->codeName; } };
$s = new Surveys($db); [$me, $a, $b] = array_map(fn ($i) => sprintf('00000000-0000-4000-8000-%012x', random_int(1, 2 ** 40)), [1, 2, 3]);
$asks = [['q' => '맛있었나요?', 'options' => ['예', '아니요']], ['q' => '아쉬운 점은?', 'options' => ['맛', '가격'], 'kind' => 'multi', 'when' => ['q' => 0, 'is' => ['아니요']]], ['q' => '얼마면 좋을까요?', 'options' => [], 'when' => ['q' => 1, 'is' => ['가격']]]];
$make = fn (array $q) => $s->create($me, ['title' => '시험', 'questions' => $q]);
$v = $make($asks); $id = $v['id'];
$check($v['questions'][1]['when'] === ['q' => 0, 'is' => ['아니요']] && $v['questions'][2]['when'] === ['q' => 1, 'is' => ['가격']] && !isset($v['questions'][0]['when']), '조건을 저장하고 돌려준다');
foreach ([['q' => 1, 'is' => ['예']], ['q' => 5, 'is' => ['예']], ['q' => -1, 'is' => ['예']], ['q' => '0', 'is' => ['예']], ['q' => 0, 'is' => []], ['q' => 0, 'is' => ['없음']], ['q' => 0, 'is' => ['예', '없음']], ['q' => 0], 'x'] as $w)
    $check($code(fn () => $make([$asks[0], ['q' => '왜요?', 'options' => [], 'when' => $w]])) === 'SURVEY_WHEN', '틀린 조건 거절');
$check($code(fn () => $make([['q' => '글', 'options' => []], ['q' => '왜요?', 'options' => [], 'when' => ['q' => 0, 'is' => ['글']]]])) === 'SURVEY_WHEN', '글로 답하는 질문은 기준이 될 수 없다');

$say = fn (string $u, array $l) => $s->answer($u, $id, ['agree' => true, 'answers' => $l]);
$r = $say($a, ['예', '맛', '몰래 적은 글']);
$check($r['mine'] === ['예', '', ''], '묻지 않은 질문의 답은 버린다');
$check($code(fn () => $say($b, ['아니요', '', ''])) === 'SURVEY_MUST' && $code(fn () => $say($b, ['아니요', '맛 / 가격', ''])) === 'SURVEY_MUST', '물은 질문은 꼭 답한다');
$r = $say($b, ['아니요', '맛 / 가격', '반값 010-1234-5678']);
$check($r['rows'][0]['n'] === 2 && $r['rows'][1]['n'] === 1 && $r['rows'][2]['n'] === 1 && $r['rows'][1]['when'] === ['q' => 0, 'is' => ['아니요']] && $r['rows'][2]['texts'] === [], '묻지 않은 답은 세지 않고, 글은 남에게 보이지 않는다');
$check($s->view($me, $id)['rows'][2]['texts'] === ['반값 ***'], '만든 사람은 가린 글을 본다');
$check(!str_contains(json_encode($db->all('SELECT * FROM kg_survey_answers WHERE survey_id=?', [$id])), $a), '답에 회원 번호가 없다');

$now = $db->nowMs(); $c = sprintf('00000000-0000-4000-8000-%012x', random_int(1, 2 ** 40));
$db->run('DELETE FROM kg_survey_spots');
$check($s->now($c, 'home') === ['survey' => null] && $code(fn () => $s->now($c, 'admin')) === 'INVALID_REQUEST' && $code(fn () => $s->now($c, null)) === 'INVALID_REQUEST', '고른 설문이 없거나 자리가 틀림');
$put = fn (array $x = []) => $s->setSpot($x + ['spot' => 'home', 'surveyId' => $id, 'startsAt' => $now - 60_000, 'endsAt' => $now + 86_400_000]);
foreach ([['spot' => 'x'], ['surveyId' => null], ['startsAt' => $now + 86_400_000], ['endsAt' => $now + 90 * 86_400_000], ['startsAt' => '1']] as $x) $check($code(fn () => $put($x)) === 'INVALID_REQUEST', '틀린 자리 거절');
$put(); $put();
$check($s->now($c, 'home') === ['survey' => ['id' => $id, 'title' => '시험', 'asks' => 3]] && $s->now($a, 'home')['survey'] === null && $s->now($c, 'mall')['survey'] === null, '답하지 않은 사람에게만, 고른 자리에만');
$check(count($s->spots()['items']) === 1 && $s->spots()['items'][0]['live'] && $s->spots()['items'][0]['total'] === 2, '관리자 목록');
$put(['startsAt' => $now + 3_600_000]); $check($s->now($c, 'home')['survey'] === null, '기간 전에는 보이지 않는다'); $put();
$s->removeSpot(['spot' => 'home', 'surveyId' => $id]); $check($s->now($c, 'home')['survey'] === null, '내리기'); $put();
$s->close($me, $id); $check($s->now($c, 'home')['survey'] === null && $code(fn () => $put()) === 'SURVEY_ENDED', '끝난 설문은 보이지 않는다');
$check($code(fn () => $s->remove($a, $id)) !== '', '남의 설문은 지울 수 없다');
Surveys::wipe($db, $me);
$n = fn (string $t, string $w = 'survey_id') => (int) $db->one("SELECT COUNT(*) n FROM $t WHERE $w=?", [$id])['n'];
$check($n('kg_surveys', 'id') + $n('kg_survey_answers') + $n('kg_survey_spots') === 0, '탈퇴하면 설문, 답, 자리가 모두 없어진다');
echo "surveys: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
