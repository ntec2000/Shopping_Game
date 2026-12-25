<?php
declare(strict_types=1);
// 가게 등록증 사진: 주인만, 암호화, 기한, 지우기, 정리. kg_test_ 일회용 DB에서만.
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Services\{Mall, ShopDocs, Stores};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, Config::DEFAULTS);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$tmp = sys_get_temp_dir() . '/kg-docs-' . getmypid(); @mkdir($tmp); @mkdir("$tmp/keys");
ShopDocs::$dir = "$tmp"; ShopDocs::$keyFile = "$tmp/keys/shop-docs.key";
$owner = 'aaaaaaaa-0000-4000-8000-00000000d0c1'; $other = 'bbbbbbbb-0000-4000-8000-00000000d0c2'; $shop = 'cccccccc-0000-4000-8000-00000000d0c3';
$img = imagecreatetruecolor(240, 160); imagefill($img, 0, 0, imagecolorallocate($img, 200, 220, 80)); ob_start(); imagejpeg($img); $jpeg = base64_encode((string) ob_get_clean());
$d = new ShopDocs($db, $cfg);
$mall = new Mall($db, $cfg, new Stores($db, $cfg)); $boss = 'dddddddd-0000-4000-8000-00000000d0c4'; $bossMx = '@docboss:test.invalid';
$admins = sys_get_temp_dir() . '/kg-docs-admins-' . getmypid() . '.json'; file_put_contents($admins, json_encode(['owner' => $bossMx, 'admins' => (object) []])); $mall->adminsFile = $admins;
ShopDocs::$ticketSecret = str_repeat('s', 40);
$ticket = function (string $doc, string $who = '@docboss:test.invalid', int $ttl = 60, ?string $secret = null, string $w = 'view') { $p = rtrim(strtr(base64_encode(json_encode(['a' => $who, 'd' => $doc, 'w' => $w, 'e' => time() + $ttl, 'n' => bin2hex(random_bytes(16))])), '+/', '-_'), '=');
    return $p . '.' . hash_hmac('sha256', "shopdoc-ticket\n" . $p, $secret ?? ShopDocs::$ticketSecret); };
$view = fn (string $id, ?string $t = null) => $d->adminView($boss, $mall, $id, $t ?? $ticket($id));
try {
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$bossMx, $boss]);
    $db->run('INSERT INTO kg_talk_shops (id, room, owner_id, name, biz, created_ms) VALUES (?, ?, ?, ?, ?, ?)', [$shop, '!docs-test:test.invalid', $owner, '시험 가게', '음식', 1]);
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true])) === 'DOCS_UNAVAILABLE', '열쇠가 없으면 503, 새로 만들지 않음');
    $check(!is_file(ShopDocs::$keyFile) && !$db->one('SELECT 1 FROM kg_shop_docs WHERE shop_id = ?', [$shop]), '열쇠 없을 때 줄도 파일도 없음');
    file_put_contents(ShopDocs::$keyFile, base64_encode(str_repeat('k', 31)));
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true])) === 'DOCS_UNAVAILABLE', '열쇠 길이가 틀리면 503');
    file_put_contents(ShopDocs::$keyFile, base64_encode(random_bytes(32)));
    $db->run("DELETE FROM kg_rate_limits WHERE user_id LIKE 'sd:%'"); // 위 두 번은 열쇠 시험이라 횟수에서 뺀다
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg])) === 'CONSENT_REQUIRED', '동의가 없으면 못 올림');
    $check($code(fn () => $d->upload($other, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true])) === 'NOT_FOUND' && $code(fn () => $d->mine($other, $shop)) === 'NOT_FOUND', '남의 가게는 없는 가게와 같음');
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => base64_encode('<?php echo 1; ?>' . str_repeat('x', 200)), 'consent' => true])) === 'BAD_PHOTO', '사진이 아니면 거절');
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true, 'x' => 1])) !== 'OK', '모르는 칸은 거절');
    $up = $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true]);
    $raw = (string) file_get_contents("$tmp/{$up['id']}.bin");
    $check(!str_contains($raw, base64_decode($jpeg)) && !str_contains($raw, "\xFF\xD8\xFF"), '파일은 암호문');
    $mine = $d->mine($owner, $shop);
    $check($mine['doc']['id'] === $up['id'] && !$mine['doc']['checked'] && !isset($mine['doc']['data']) && $mine['retention'] === ['checkedDays' => 30, 'uncheckedDays' => 90], '내 상태에는 사진 없음, 보관 30/90일');
    $check(abs($up['expiresMs'] - ($db->nowMs() + 90 * 86_400_000)) < 60_000, '확인 전에는 90일');
    $check($code(fn () => $d->adminView($owner, $mall, $up['id'], $ticket($up['id']))) !== 'OK', '관리자가 아니면 못 봄');
    $check($code(fn () => $view($up['id'], '')) === 'TICKET_REQUIRED' && $code(fn () => $view($up['id'], $ticket($up['id'], '@other:test.invalid'))) === 'TICKET_REQUIRED', '서명표가 없거나 다른 관리자 것이면 못 봄');
    $check($code(fn () => $view($up['id'], $ticket(str_repeat('a', 32)))) === 'TICKET_REQUIRED' && $code(fn () => $view($up['id'], $ticket($up['id'], ttl: -1))) === 'TICKET_REQUIRED' && $code(fn () => $view($up['id'], $ticket($up['id'], secret: str_repeat('x', 40)))) === 'TICKET_REQUIRED', '다른 사진·지난 표·다른 비밀값은 못 봄');
    $once = $ticket($up['id']); $v = $view($up['id'], $once);
    $check(str_starts_with(base64_decode($v['data']), "\xFF\xD8\xFF") && $v['mime'] === 'image/jpeg' && !isset($v['shopId']), '관리자는 풀어서 봄(다시 저장한 JPEG)');
    $check($code(fn () => $view($up['id'], $once)) === 'TICKET_REQUIRED', '같은 서명표는 한 번만');
    $logs = array_column($db->all("SELECT action, ok FROM kg_admin_audit WHERE detail LIKE ?", ['%docboss%']), 'ok', 'action');
    $check(isset($logs['shopdoc.view']), '보기는 기록에 남음');
    $copy = bin2hex(random_bytes(16)); copy("$tmp/{$up['id']}.bin", "$tmp/$copy.bin");
    $db->run('UPDATE kg_shop_docs SET id = ?, file = ? WHERE id = ?', [$copy, "$copy.bin", $up['id']]);
    $check($code(fn () => $view($copy)) === 'NOT_FOUND', '파일을 다른 번호로 바꿔 끼우면 못 풂');
    $db->run('UPDATE kg_shop_docs SET id = ?, file = ? WHERE id = ?', [$up['id'], "{$up['id']}.bin", $copy]); @unlink("$tmp/$copy.bin");
    $check($code(fn () => $d->adminCheck($boss, $mall, $up['id'], null)) === 'TICKET_REQUIRED' && $code(fn () => $d->adminCheck($boss, $mall, $up['id'], $ticket($up['id']))) === 'TICKET_REQUIRED', '확인도 서명표가 있어야 하고, 보기 표로는 못 함');
    $c = $d->adminCheck($boss, $mall, $up['id'], $ticket($up['id'], w: 'check'));
    $check(abs($c['expiresMs'] - ($db->nowMs() + 30 * 86_400_000)) < 60_000 && $d->mine($owner, $shop)['doc']['checked'], '확인하면 그날부터 30일');
    $db->run('UPDATE kg_shop_docs SET checked_ms = checked_ms - 86400000 * 5, expires_ms = expires_ms - 86400000 * 5 WHERE id = ?', [$up['id']]);
    $check($d->adminCheck($boss, $mall, $up['id'], $ticket($up['id'], w: 'check'))['expiresMs'] === $c['expiresMs'] - 5 * 86_400_000, '다시 눌러도 늘지 않음(처음 확인한 날 기준)');
    $up2 = $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true]);
    $check(!is_file("$tmp/{$up['id']}.bin") && is_file("$tmp/{$up2['id']}.bin") && (int) $db->one('SELECT COUNT(*) n FROM kg_shop_docs WHERE shop_id = ?', [$shop])['n'] === 1, '새로 올리면 옛 파일 지움, 한 장만');
    $db->run('UPDATE kg_shop_docs SET expires_ms = ? WHERE id = ?', [$db->nowMs() - 1, $up2['id']]);
    $check($d->mine($owner, $shop)['doc'] === null && $code(fn () => $view($up2['id'])) === 'NOT_FOUND', '기한이 지나면 파일이 있어도 바로 없음');
    $orphan = bin2hex(random_bytes(16)); file_put_contents("$tmp/$orphan.bin", 'x'); touch("$tmp/$orphan.bin", time() - 2 * 86_400);
    $young = bin2hex(random_bytes(16)); file_put_contents("$tmp/$young.bin", 'x');
    $half = bin2hex(random_bytes(16)); file_put_contents("$tmp/$half.bin.tmp", 'x'); touch("$tmp/$half.bin.tmp", time() - 2 * 86_400);
    $check($d->sweep(true) >= 2 && !is_file("$tmp/{$up2['id']}.bin") && !$db->one('SELECT 1 FROM kg_shop_docs WHERE id = ?', [$up2['id']]) && !is_file("$tmp/$orphan.bin") && !is_file("$tmp/$half.bin.tmp") && is_file("$tmp/$young.bin"), '정리: 지난 사진, 하루 지난 고아 파일과 쓰다 만 파일만');
    $check($d->sweep() === 0, '한 시간 안에는 다시 정리하지 않음');
    $up3 = $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true]);
    $check($code(fn () => $d->remove($other, $up3['id'])) === 'NOT_FOUND' && $d->remove($owner, $up3['id'])['ok'] && !is_file("$tmp/{$up3['id']}.bin"), '주인만 지우고, 지우면 파일도 없음');
    $check($code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true])) === 'OK' && $code(fn () => $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true])) === 'RATE_LIMITED', '하루 5번까지 (잘못된 사진도 셈)');
    $check(ShopDocs::open(str_repeat('a', 32), 'x', 'y', ShopDocs::seal(str_repeat('a', 32), 'x', 'z', 'hi')) === null && ShopDocs::open(str_repeat('a', 32), 'x', 'y', ShopDocs::seal(str_repeat('a', 32), 'x', 'y', 'hi')) === 'hi', '가게 번호가 다르면 못 풂');
    $check(isset(\Kkb\Services\Withdraw::WIPE['kg_shop_docs']), '탈퇴하면 줄 지움');
    $db->run("DELETE FROM kg_rate_limits WHERE user_id LIKE 'sd:%'"); // 하루 5번 한도를 다 쓴 뒤라 비운다
    $up4 = $d->upload($owner, ['shopId' => $shop, 'photo' => $jpeg, 'consent' => true]);
    $check($code(fn () => $d->adminRemove($boss, $mall, $up4['id'], $ticket($up4['id'], w: 'check'))) === 'TICKET_REQUIRED' && $d->adminRemove($boss, $mall, $up4['id'], $ticket($up4['id'], w: 'remove'))['ok'] && !is_file("$tmp/{$up4['id']}.bin"), '지우기는 지우기 표로만');
    // 세로로 찍은 사진(방향 6): 400x300으로 저장돼 있어도 300x400으로 세워 저장
    $tall = imagecreatetruecolor(400, 300); ob_start(); imagejpeg($tall); $plain = (string) ob_get_clean();
    $tiff = "MM\0\x2A\0\0\0\x08\0\x01" . "\x01\x12\0\x03\0\0\0\x01\0\x06\0\0" . "\0\0\0\0";
    $exif = "\xFF\xE1" . pack('n', strlen($tiff) + 8) . "Exif\0\0" . $tiff;
    $rot = "\xFF\xD8" . $exif . substr($plain, 2);
    $out = @getimagesizefromstring(ShopDocs::clean($rot));
    $check(ShopDocs::orientation($rot) === 6 && ShopDocs::orientation($plain) === 1 && $out[0] === 300 && $out[1] === 400, '방향 정보대로 세워 저장');
    $check($code(fn () => ShopDocs::image(base64_encode(substr($plain, 0, (int) (strlen($plain) * 0.7))))) === 'BAD_PHOTO' && $code(fn () => ShopDocs::image(base64_encode($plain))) === 'OK', '뒤가 잘린 사진은 다시 올려 달라고 함');
    $db->run("INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES ('tk:old-ticket-row-for-test-00000000', FROM_UNIXTIME(UNIX_TIMESTAMP() - 3 * 86400), 1)");
    @unlink("$tmp/.sweep"); $d->sweep(true);
    $check(!$db->one("SELECT 1 FROM kg_rate_limits WHERE user_id = 'tk:old-ticket-row-for-test-00000000'"), '하루 지난 서명표 기록은 정리');
} finally {
    $db->run('DELETE FROM kg_shop_docs WHERE shop_id = ?', [$shop]);
    $db->run('DELETE FROM kg_talk_shops WHERE id = ?', [$shop]);
    $db->run('DELETE FROM kg_matrix_accounts WHERE user_id = ?', [$boss]); $db->run("DELETE FROM kg_admin_audit WHERE detail LIKE '%docboss%'"); @unlink($admins);
    $db->run("DELETE FROM kg_rate_limits WHERE user_id LIKE 'tk:%'");
    foreach (glob("$tmp/*.tmp") ?: [] as $f) @unlink($f);
    $db->run("DELETE FROM kg_rate_limits WHERE user_id LIKE 'sd:%' OR user_id LIKE 'sv:%'");
    foreach (glob("$tmp/*.bin") ?: [] as $f) @unlink($f);
    @unlink("$tmp/.sweep"); @unlink(ShopDocs::$keyFile); @rmdir("$tmp/keys"); @rmdir($tmp);
}
echo "shop-docs: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
