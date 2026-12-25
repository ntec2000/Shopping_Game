<?php
declare(strict_types=1);
// 이름 옆 표시: 계급 번호와 직책만 주고 포인트 숫자는 주지 않는다. 숨긴 회원은 빠진다
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;
use Kkb\Services\{Badges, Ranks};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['mallstaff' => 1]]));
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$u = fn (int $n) => sprintf('bad9e000-0000-4000-8000-%012d', $n); $mx = fn (int $n) => "@badge$n:test";
foreach ([1, 2, 3, 4] as $n) { $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']); $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx($n), $u($n)]); }
$led = fn (int $n, int $amount, string $key) => $db->run("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, ?, 't', ?, 'v', 0)", [$u($n), $amount, $key]);
$led(1, 1000, 'a:1'); $led(1, -900, 'b:1'); $led(1, 99999, 'merge:x'); $led(1, 99999, 'pgift:x'); $led(2, 80000, 'a:1');
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('badgeshop0000001', ?, 'APPROVED', ?)", [$u(2), json_encode(['name' => 'x', 'staff' => [$mx(3)]])]);
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('badgeshop0000002', ?, 'PENDING', '{}')", [$u(4)]);
$f = tempnam(sys_get_temp_dir(), 'adm'); file_put_contents($f, json_encode(['owner' => $mx(1), 'admins' => [$mx(4) => ['at' => 1]]]));
$b = new Badges($db, $cfg, $f); $get = fn (int $me) => (array) $b->marks($u($me), ['ids' => array_map($mx, [1, 2, 3, 4, 9])])['rows'];

$r = $get(3);
$check($r[$mx(1)] === ['rank' => 5, 'admin' => true], '쓴 것·합치기·선물은 빼고 센 계급, 총관리자');
$check($r[$mx(2)] === ['rank' => 18, 'shop' => 'owner'], '가장 높은 계급, 승인된 가게 주인');
$check($r[$mx(3)] === ['rank' => 0, 'shop' => 'staff'], '가게 직원');
$check($r[$mx(4)] === ['rank' => 0, 'admin' => true], '승인 전 가게는 표시하지 않고 부관리자는 표시');
$check(!isset($r[$mx(9)]), '모르는 아이디는 빠진다');
$b->show($u(2), ['on' => false]); $b->show($u(2), ['on' => false]);
$check(!isset($get(3)[$mx(2)]) && isset($get(2)[$mx(2)]) && $b->marks($u(2), ['ids' => []])['hidden'] === true, '숨기면 나만 본다');
$b->show($u(2), ['on' => true]); $check(isset($get(3)[$mx(2)]), '다시 보이기');
foreach ([['ids' => 'x'], ['ids' => ['nope']], ['ids' => array_fill(0, 61, $mx(1))], []] as $bad) { try { $b->marks($u(1), $bad); $check(false, '잘못된 목록'); } catch (ApiError) { $check(true, ''); } }
$rk = new Ranks($db, $cfg, new Ledger($db, $cfg)); [$at, $bonus] = $rk->table();
foreach ($at as $i => $p) $check($rk->of($p) === $i && ($i === 0 || $rk->of($p - 1) === $i - 1 && $p > $at[$i - 1]), "계급 경계 $i");
$check($at[8] - $at[7] < $at[9] - $at[8], '장교부터 간격이 커진다');
// 진급 축하 포인트: 계급마다 한 번, 축하 포인트는 계급 계산에 들어가지 않는다
$v = $rk->view($u(1)); $check($v['rank'] === 5 && $v['due'] === [1, 2, 3, 4, 5] && $v['earned'] === 1000, '중사까지 받을 축하 포인트');
$c = $rk->claim($u(1)); $check($c['got'] === array_sum(array_slice($bonus, 1, 5)) && $c['ranks'] === [1, 2, 3, 4, 5], '한 번에 받기');
$check($rk->claim($u(1))['got'] === 0 && $rk->view($u(1))['earned'] === 1000 && $rk->view($u(1))['due'] === [], '같은 계급은 한 번만');
// 할인권으로 바꿔 지갑이 비어도 계급은 그대로
(new Ledger($db, $cfg))->credit($u(1), -$c['got'], '할인권 교환', 'exchange:t1'); $check($rk->view($u(1))['rank'] === 5 && $get(3)[$mx(1)]['rank'] === 5, '교환한 뒤에도 계급 그대로');
$led(1, 300, 'a:2'); $check($rk->view($u(1))['due'] === [6], '다음 계급에 닿으면 그 계급 것만');
// 관리자가 기준을 올려도 이미 축하받은 계급 아래로 내려가지 않는다
$hard = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($hard, array_replace_recursive(Config::DEFAULTS, ['rank' => ['at' => [1 => 900_000]]]));
$check((new Ranks($db, $hard))->view($u(1))['rank'] === 5, '기준이 올라도 계급 유지');
unlink($f);
// 기기 계정과 회원 계정을 합칠 때: 두 곳에서 모두 받은 계급은 한 번만 옮긴다
foreach ([7, 8, 9] as $n) $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']);
$lg = new Ledger($db, $cfg); $lg->credit($u(7), 160, 't', 'attendance:m7'); $lg->credit($u(8), 60, 't', 'attendance:m8');
$check($rk->claim($u(7))['got'] === $bonus[1] + $bonus[2] && $rk->claim($u(8))['got'] === $bonus[1], '합치기 전 각각 받기');
$bal = fn (int $n) => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u($n)])['balance'] ?? 0); $a7 = $bal(7); $a8 = $bal(8);
$lk = (new ReflectionClass(\Kkb\Services\Link::class))->newInstanceWithoutConstructor(); foreach (['db' => $db, 'ledger' => $lg] as $k => $v) (new ReflectionProperty($lk, $k))->setValue($lk, $v);
$db->tx(fn () => $lk->mergeInto($u(7), $u(8), 'out'));
$check($bal(7) === 0 && $bal(8) === $a7 + $a8 - $bonus[1], '두 번 받은 계급은 한 번만 옮긴다');
$check($rk->claim($u(8))['got'] === 0 && $rk->view($u(8))['rank'] === 2, '옛 기기에서 받은 계급은 다시 주지 않고 계급은 지킨다');

// 노래방 찾기: 열쇠가 없으면 꺼짐, 같은 말은 다시 묻지 않고, 한도와 이상한 답을 막는다
$k = new \Kkb\Services\Karaoke($db); $check($k->search($u(9), '봄 노래') === ['on' => false, 'items' => []], '열쇠 없음');
$k->key = 'test-only'; $asked = []; $k->fetcher = function (string $url) use (&$asked) { $asked[] = $url; return ['items' => [['id' => ['videoId' => 'abcdefghijk'], 'snippet' => ['title' => 'A &amp; B <b>x</b>', 'channelTitle' => 'ch']], ['id' => ['videoId' => 'bad'], 'snippet' => ['title' => 'x']], ['id' => ['playlistId' => 'q'], 'snippet' => ['title' => 'x']]]]; };
$r = $k->search($u(9), '봄  노래'); $check($r === ['on' => true, 'items' => [['id' => 'abcdefghijk', 'title' => 'A & B <b>x</b>', 'by' => 'ch']]], '영상만, 글자 그대로');
parse_str((string) parse_url($asked[0], PHP_URL_QUERY), $qs); $check($qs['q'] === '봄 노래 노래방' && $qs['videoEmbeddable'] === 'true' && !str_contains($asked[0], 'test-only'), '넣을 수 있는 영상만, 주소에 열쇠 없음');
$k->search($u(8), '봄 노래 노래방'); $check(count($asked) === 1, '같은 말은 다시 묻지 않는다');
for ($i = 0; $i < 20; $i++) $r = $k->search($u(9), "노래 $i"); $check(count($asked) === \Kkb\Services\Karaoke::MINE && ($r['full'] ?? false), '한 사람 하루 한도');
$k->fetcher = fn () => null; $check(($k->search($u(8), '안 되는 날')['full'] ?? false) === true, '유튜브가 답하지 않음');
$n = 0; $k->fetcher = function () use (&$n) { $n++; return [200, ['title' => 'T &amp; t', 'author_name' => 'ch']]; }; $v = $k->video('abcdefghijk'); $k->video('abcdefghijk'); $check($v === ['ok' => true, 'title' => 'T & t', 'by' => 'ch'] && $n === 1, '주소로 넣은 영상 제목');
// 곡 목록: 공식 채널의 앱 재생 가능한 영상만, 다 모이면 7일 동안 다시 묻지 않는다
$L = array_key_first(\Kkb\Services\Karaoke::LISTS); $TJ = 'UUZUhx8ClCv6paFW7qi3qljg'; $b = $k->book(); $check($b['lists'] === [] && $b['stale'] && $b['need'] === array_values(array_diff(array_keys(\Kkb\Services\Karaoke::LISTS), [$TJ])), '처음에는 빈 곡 목록, 막힌 회사는 앱에 묻지 않는다');
$vid = fn (int $i) => sprintf('v%010d', $i); $n = 0;
$k->fetcher = function (string $url) use (&$n) { $n++; parse_str((string) parse_url($url, PHP_URL_QUERY), $q); $i = (int) substr($q['url'], -10); return $i === 3 ? [401, null] : [200, ['title' => "노래 $i - 가수 (KY.$i)", 'author_name' => 'x', 'author_url' => 'https://www.youtube.com/' . ($i === 4 ? '@other' : '@KARAOKEKY')]]; };
$k->grow($L, array_map($vid, range(1, 20)), false); $check(count($k->book()['need']) === count(\Kkb\Services\Karaoke::LISTS) - 1 && $k->book()['lists'] === [], '다 모이기 전에는 보이지 않는다');
$k->grow($L, array_map($vid, range(1, 20)), false); $check($n === 20, '같은 영상은 다시 묻지 않는다');
$k->grow($L, [...array_map($vid, range(21, 30)), '<script>'], true); $b = $k->book(); $check(count($b['lists'][0]['items']) === 28 && $b['lists'][0]['kind'] === 0 && $b['lists'][0]['co'] === 'ky' && !in_array($L, $b['need'], true), '공식 채널이 아니거나 앱에서 못 트는 영상은 뺀다');
$k->grow($L, [$vid(99)], true); $check($n === 30 && count($k->book()['lists'][0]['items']) === 28, '다 모인 목록은 남이 바꾸지 못한다');
$bad = 0; foreach ([['PLother', [$vid(1)]], [$L, array_map($vid, range(1, 21))], [$L, 'x']] as [$l, $i]) try { $k->grow($l, $i, true); } catch (\Kkb\Http\ApiError) { $bad++; } $check($bad === 3, '모르는 재생목록과 너무 많은 번호');
$k->fetcher = fn () => [401, null]; $check($k->video('abcdefghijz')['ok'] === false, '앱 안에서 못 트는 영상'); $k->fetcher = fn () => [0, null]; $check($k->video('abcdefghijy')['ok'] === true, '유튜브가 답하지 않으면 막지 않는다');
try { $k->video('../x'); $check(false, '이상한 번호'); } catch (ApiError) { $check(true, ''); }
try { $k->search($u(8), 'ㄱ'); $check(false, '짧은 말'); } catch (ApiError) { $check(true, ''); }
// 서버가 스스로 하는 갱신: 매일 새 영상 소식에서 더하고, 유튜브가 답하지 않으면 이전 목록을 지킨다
$row = fn (string $l) => json_decode((string) $db->one('SELECT config_value v FROM kg_app_config WHERE config_key=?', ["sing.l.$l"])['v'], true);
$age = function (array $set) use ($db, $row) { foreach (array_keys(\Kkb\Services\Karaoke::LISTS) as $l) if ($db->one('SELECT 1 FROM kg_app_config WHERE config_key=?', ["sing.l.$l"])) $db->run('UPDATE kg_app_config SET config_value=? WHERE config_key=?', [json_encode($set + $row($l), JSON_UNESCAPED_UNICODE), "sing.l.$l"]); };
$k->key = ''; $far = microtime(true) + 60; $owner = ['UUFumn6op29lOyzUU85bpQ2Q' => '@magicsing8009', $TJ => '@TJ%EB%85%B8%EB%9E%98%EB%B0%A9TJKaraoke']; $down = false; $gone = []; $feeds = 0; $base = 100;
$k->fetcher = function (string $url) use (&$down, &$gone, &$feeds, &$base, $owner, $vid) {
    if ($down) return [503, null]; parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
    if (str_contains($url, 'videos.xml')) { $feeds++; $n = $base + 100 * array_search($q['playlist_id'], array_keys(\Kkb\Services\Karaoke::LISTS), true); return [200, implode('', array_map(fn ($i) => '<entry><yt:videoId>' . $vid($i) . '</yt:videoId></entry>', range($n, $n + 14)))]; }
    $i = (int) substr($q['url'], -10); if (in_array($i, $gone, true)) return [404, null]; $l = array_keys(\Kkb\Services\Karaoke::LISTS)[intdiv($i % 10000, 100) - 1] ?? '';
    return [200, ['title' => $i % 100 === 7 ? '[MAGICSING Karaoke] A - B karaoke | Tagalog' : "노래 $i - 가수 (KY.$i)", 'author_url' => 'https://www.youtube.com/' . ($owner[$l] ?? (in_array($l, ['PLKcOqgmBv6FytlAJQXHXL34N-HFd8e_qS', 'PLKcOqgmBv6FwJDy86gx3R_-XuTcM2Gk11'], true) ? '@magicsing8009' : (str_starts_with($l, 'UUGu') || str_starts_with($l, 'PLcGh') ? '@Walkmedia90' : '@KARAOKEKY')))]];
};
$n = count(\Kkb\Services\Karaoke::LISTS); $r = $k->refresh($far); $b = $k->book(); $by = []; foreach ($b['lists'] as $l) $by[$l['co']] = ($by[$l['co']] ?? 0) + count($l['items']);
$check($r['ok'] === $n && $r['failed'] === 0 && !$b['stale'] && $b['at'] > 0, '한 번에 모든 회사의 새 곡: ' . json_encode($r)); $check($by['ky'] === 28 + 8 * 14 && $by['assa'] === 42 && $by['es'] === 28 && $by['tj'] === 14, '회사별 목록, 외국 노래는 뺀다: ' . json_encode($by));
$k->refresh($far); $check($feeds === $n, '하루에 한 번만 본다');
$was = $k->book()['lists']; $down = true; $age(['look' => 0, 'hold' => 0, 'full' => 0]); $r = $k->refresh($far, true); $check($r['ok'] === 0 && $r['failed'] === $n && $k->book()['lists'] === $was, '갱신에 실패하면 이전 목록 그대로');
$down = false; $r = $k->refresh($far, true); $check($r['ok'] === 0 && $r['failed'] === 0 && !$k->book()['stale'], '실패한 뒤에는 한 시간 쉰다');
$gone = [100, 101]; $base = 100; $age(['look' => 0, 'hold' => 0, 'full' => 0]); $r = $k->refresh($far, true); $b = $k->book(); $check($r['ok'] === $n && count($b['lists'][0]['items']) === 41, '7일마다: 지워진 영상은 빠지고 나머지는 남는다: ' . json_encode($r));
$was = $k->book()['lists']; $gone = range(0, 9999); $age(['look' => 0, 'hold' => 0, 'full' => 0]); $r = $k->refresh($far, true); $check($r['ok'] === 0 && $k->book()['lists'] === $was, '한꺼번에 사라지면 이전 목록을 지킨다'); $gone = [];
// 열쇠가 있으면 재생목록 전체를 공식 API로 읽는다
$k->key = 'test-only'; $pages = 0; $f = $k->fetcher; $k->fetcher = function (string $url) use (&$pages, $f, $vid) { if (!str_contains($url, 'playlistItems')) return $f($url); $pages++; parse_str((string) parse_url($url, PHP_URL_QUERY), $q); $n = 100 + 100 * array_search($q['playlistId'], array_keys(\Kkb\Services\Karaoke::LISTS), true); $p = (int) ($q['pageToken'] ?? 0); return [str_contains($url, 'test-only') ? 500 : 200, ['items' => array_map(fn ($i) => ['contentDetails' => ['videoId' => $vid($i)]], range($n + $p * 40, $n + $p * 40 + 39))] + ($p < 1 ? ['nextPageToken' => '1'] : [])]; };
$age(['look' => 0, 'hold' => 0, 'full' => 0, 'fresh' => 0]); $r = $k->refresh($far, true); $b = $k->book(); $check($pages === 2 * $n && $r['ok'] === $n && count($b['lists'][0]['items']) === 79 && $b['need'] === [], '열쇠가 있으면 전체를 읽고 앱에 묻지 않는다: ' . json_encode([$pages, $r, count($b['lists'][0]['items']), count($b['need'])])); $k->key = '';
// 회원이 더하는 곡
$no = function (callable $f, string $code, string $why) use ($check) { try { $f(); $check(false, $why); } catch (ApiError $e) { $check($e->codeName === $code, "$why: {$e->codeName}"); } };
$me = '@friend'; $code = 200; $k->fetcher = function () use (&$me, &$code) { return [$code, ['title' => 'x', 'author_url' => "https://www.youtube.com/$me"]]; };
$ask = fn (int $who, int $i, string $t = '봄날의 노래', string $s = '새 가수') => $k->suggest($u($who), ['id' => $vid($i), 'title' => $t, 'singer' => $s]);
$ask(8, 5001); $b = $k->book($u(8)); $check($b['added'] === [] && $b['mine'] === [['봄날의 노래', '새 가수', 'wait']] && $k->book($u(9))['mine'] === [], '확인 전에는 신청한 사람에게만 보인다');
$no(fn () => $ask(9, 5001), 'SING_DUP', '같은 영상'); $no(fn () => $ask(9, 5002, '노래 102', '가수'), 'SING_DUP', '회사 목록에 있는 곡'); $no(fn () => $ask(9, 5002, '노래 5', ' '), 'SING_NAME', '가수 빠짐'); $no(fn () => $ask(9, 5002, 'https://x.y', '가수'), 'SING_NAME', '이름 칸에 주소');
$no(fn () => $k->suggest($u(9), ['id' => 'https://evil', 'title' => 'a', 'singer' => 'b']), 'SING_VIDEO', '유튜브 번호가 아님'); $code = 401; $no(fn () => $ask(9, 5002), 'SING_BLOCKED', '못 트는 영상'); $code = 0; $no(fn () => $ask(9, 5002), 'SING_LATER', '유튜브가 답하지 않음'); $code = 200; $me = $owner[$TJ]; $no(fn () => $ask(9, 5002), 'SING_BLOCKED', '태진 영상'); $me = '@friend';
$dec = fn (array $x) => $db->tx(fn () => $k->decide($x)); $check(count($k->admin()['wait']) === 1, '관리자에게 보인다'); $dec(['id' => $vid(5001), 'ok' => true, 'title' => '봄날의 노래', 'singer' => '새가수']);
$check($k->book()['added'] === [[$vid(5001), '봄날의 노래', '새가수', '']], '확인하면 모두의 목록에'); $no(fn () => $ask(9, 5003, '봄날의노래', '새 가수'), 'SING_DUP', '더해진 같은 곡');
$ask(9, 5004, '다른 노래'); $dec(['id' => $vid(5004), 'ok' => false]); $no(fn () => $ask(9, 5004, '다른 노래'), 'SING_DUP', '넣지 않기로 한 영상'); $no(fn () => $dec(['id' => $vid(9), 'ok' => true]), 'NOT_FOUND', '없는 신청');
$k->refresh($far, true); $check(count($k->book()['added']) === 1, '주간 갱신 뒤에도 남는다'); $db->run("UPDATE kg_sing_songs SET checked_at = checked_at - INTERVAL 8 DAY"); $code = 0; $k->refresh($far, true); $check(count($k->book()['added']) === 1, '유튜브가 답하지 않으면 그대로'); $code = 404; $k->refresh($far, true); $check($k->book()['added'] === [], '지워진 영상은 감춘다');
for ($i = 0; $i < 12; $i++) try { $code = 200; $ask(7, 6000 + $i, "곡 $i"); } catch (ApiError $e) { $last = $e->codeName; } $check(($last ?? '') === 'SING_MANY' && count($k->admin()['wait']) === 10, '하루 10곡까지');
// 오픈 투표: 한 사람 한 표, 이름은 남지 않고, 고르기 전에는 결과를 주지 않는다
$o = new \Kkb\Services\OpenPolls($db); $p = $o->create($u(1), ['title' => '점심 뭐 먹을까요', 'note' => '', 'options' => ['국밥', ' 냉면 ', '국밥', ''], 'days' => 3]);
$check($p['options'] === ['국밥', '냉면'] && $p['own'] && $p['votes'] === [0, 0] && !$p['ended'] && abs($p['endsAt'] / 1000 - time() - 3 * 86400) < 120, '투표 만들기');
$v = $o->view($u(2), $p['id']); $check($v['votes'] === null && $v['mine'] === null && !$v['own'], '고르기 전에는 결과가 없다'); $v = $o->vote($u(2), $p['id'], 0); $v = $o->vote($u(2), $p['id'], 1); $o->vote($u(3), $p['id'], 1);
$check($v['votes'] === [0, 1] && $v['mine'] === 1 && $o->view($u(1), $p['id'])['votes'] === [0, 2], '다시 골라도 한 표'); $check(!str_contains(json_encode($db->all('SELECT * FROM kg_open_poll_votes')), $u(2)), '표에 회원 번호가 없다');
foreach ([[['title' => ''], 'POLL_TITLE'], [['options' => ['하나', '하나']], 'POLL_OPTIONS'], [['options' => range(1, 3)], 'POLL_OPTIONS'], [['options' => array_map(fn ($i) => "항목 $i", range(1, 11))], 'POLL_OPTIONS'], [['days' => 31], 'POLL_DAYS'], [['days' => '3'], 'POLL_DAYS'], [['note' => 'https://x.y'], 'POLL_LINK']] as [$bad, $why]) $no(fn () => $o->create($u(1), $bad + ['title' => 'a', 'options' => ['가', '나'], 'days' => 1]), $why, "투표 $why");
foreach ([2, -1, '1', null] as $bad) $no(fn () => $o->vote($u(3), $p['id'], $bad), 'POLL_PICK', '없는 항목'); $no(fn () => $o->view($u(1), "x' OR 1=1"), 'NOT_FOUND', '없는 투표'); $no(fn () => $o->close($u(2), $p['id']), 'NOT_FOUND', '남의 투표 끝내기'); $no(fn () => $o->remove($u(2), $p['id']), 'NOT_FOUND', '남의 투표 지우기');
$e = $o->close($u(1), $p['id']); $check($e['ended'] && $db->one('SELECT salt FROM kg_open_polls WHERE id=?', [$p['id']])['salt'] === '', '끝나면 salt를 지운다'); $no(fn () => $o->vote($u(4), $p['id'], 0), 'POLL_ENDED', '끝난 뒤'); $check($o->view($u(4), $p['id'])['votes'] === [0, 2] && $o->mine($u(1))[0]['total'] === 2, '끝나면 결과가 보인다');
$o->remove($u(1), $p['id']); $check($o->mine($u(1)) === [] && (int) $db->one('SELECT COUNT(*) n FROM kg_open_poll_votes')['n'] === 0, '지우면 표도 없다'); $last = ''; for ($i = 0; $i < 12; $i++) try { $o->create($u(4), ['title' => "$i", 'options' => ['가', '나'], 'days' => 1]); } catch (ApiError $e) { $last = $e->codeName; } $check($last === 'POLL_MANY' && count($o->mine($u(4))) === 10, '하루 10개');
$q = $o->mine($u(4))[0]['id']; $o->vote($u(1), $q, 0); $db->run('UPDATE kg_open_polls SET ends_at = UTC_TIMESTAMP(3) - INTERVAL 91 DAY WHERE id=?', [$q]); \Kkb\Services\OpenPolls::tidy($db); $check(count($o->mine($u(4))) === 9 && (int) $db->one('SELECT COUNT(*) n FROM kg_open_poll_votes')['n'] === 0, '오래된 투표 정리'); \Kkb\Services\OpenPolls::wipe($db, $u(4)); $check($o->mine($u(4)) === [], '탈퇴');
// 앱 전체 설문: 동의한 답만, 한 사람 한 번, 이름은 남지 않고, 글 답은 만든 사람에게만
$s = new \Kkb\Services\Surveys($db); $asks = [['q' => '좋아하는 음식', 'options' => ['한식', '중식', '한식'], 'kind' => 'multi'], ['q' => '맛은?', 'options' => [], 'kind' => 'star'], ['q' => '도움은?', 'options' => range(1, 7), 'kind' => 'scale', 'ends' => ['적다', '많다']], ['q' => '하고 싶은 말', 'options' => [], 'opt' => true]];
$p = $s->create($u(1), ['title' => '취향 조사', 'questions' => $asks, 'days' => 3]); $id = $p['id']; $check($p['questions'][0]['options'] === ['한식', '중식'] && count($p['questions'][2]['options']) === 7 && $p['own'] && $p['total'] === 0 && $p['rows'][1]['mean'] === 0, '설문 만들기');
$check($s->view($u(2), $id)['rows'] === null, '답하기 전에는 결과가 없다'); $no(fn () => $s->answer($u(2), $id, ['answers' => ['한식', '5', '7', '']]), 'SURVEY_AGREE', '동의 없음'); $put = fn (int $w, array $a) => $s->answer($u($w), $id, ['agree' => true, 'answers' => $a]);
$put(2, ['한식', '1', '1', '']); $v = $put(2, ['중식 / 한식', '5', '7', '연락 010-1234-5678 a@b.co']); $check($v['total'] === 1 && $v['mine'][0] === '한식 / 중식' && $v['rows'][3]['texts'] === [] && $v['rows'][3]['n'] === 1, '다시 답해도 한 번, 글 답은 숨긴다'); $put(3, ['중식', '4', '4', '']);
$v = $s->view($u(1), $id); $check(array_column($v['rows'][0]['counts'], 'n') === [1, 2] && $v['rows'][1]['mean'] === 4.5 && $v['rows'][2]['mean'] === 5.5 && $v['rows'][3]['texts'] === ['연락 *** ***'], '만든 사람이 보는 결과'); $check(!str_contains(json_encode($db->all('SELECT * FROM kg_survey_answers')), $u(2)), '답에 회원 번호가 없다');
foreach ([[['', '5', '7', ''], 'SURVEY_MUST'], [['일식', '5', '7', ''], 'SURVEY_ANSWER'], [['한식 / 한식', '5', '7', ''], 'SURVEY_ANSWER'], [['한식', '6', '7', ''], 'SURVEY_ANSWER'], [[['한식'], '5', '7', ''], 'SURVEY_ANSWER'], [[], 'SURVEY_MUST']] as [$bad, $why]) $no(fn () => $put(4, $bad), $why, "답 $why");
foreach ([[['title' => ''], 'SURVEY_TITLE'], [['questions' => []], 'SURVEY_ASKS'], [['questions' => 'x'], 'SURVEY_ASKS'], [['questions' => [['q' => 'a', 'options' => ['하나']]]], 'SURVEY_ASKS'], [['questions' => [['q' => 'a', 'kind' => 'evil']]], 'SURVEY_ASKS'], [['questions' => [['q' => '연락처를 남겨 주세요']]], 'SURVEY_PRIVATE'], [['note' => 'https://x.y'], 'SURVEY_LINK'], [['days' => 31], 'SURVEY_DAYS']] as [$bad, $why]) $no(fn () => $s->create($u(1), $bad + ['title' => 'a', 'questions' => $asks, 'days' => 1]), $why, "설문 $why");
$no(fn () => $s->close($u(2), $id), 'NOT_FOUND', '남의 설문 끝내기'); $no(fn () => $s->remove($u(2), $id), 'NOT_FOUND', '남의 설문 지우기'); $e = $s->close($u(1), $id); $check($e['ended'] && $db->one('SELECT salt FROM kg_surveys WHERE id=?', [$id])['salt'] === '' && $s->view($u(4), $id)['total'] === 2, '끝나면 salt를 지우고 결과를 보인다'); $no(fn () => $put(4, ['한식', '5', '7', '']), 'SURVEY_ENDED', '끝난 뒤');
$last = ''; for ($i = 0; $i < 6; $i++) try { $s->create($u(1), ['title' => "$i", 'questions' => $asks, 'days' => 1]); } catch (ApiError $e) { $last = $e->codeName; } $check($last === 'SURVEY_MANY' && count($s->mine($u(1))) === 5, '하루 5개'); $db->run('UPDATE kg_surveys SET ends_at = UTC_TIMESTAMP(3) - INTERVAL 91 DAY WHERE id=?', [$id]); \Kkb\Services\Surveys::tidy($db); $check((int) $db->one('SELECT COUNT(*) n FROM kg_survey_answers')['n'] === 0 && count($s->mine($u(1))) === 4, '오래된 설문 정리'); \Kkb\Services\Surveys::wipe($db, $u(1)); $check($s->mine($u(1)) === [], '탈퇴');
echo "badge marks: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
