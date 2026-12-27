<?php
declare(strict_types=1);
// 탈퇴 기록: 다시 가입하면 back 표시, 기간이 지나면 지워짐, 원문·옛 아이디는 남지 않음
require __DIR__ . '/../talk-api/Person.php';
$dir = sys_get_temp_dir() . '/kkb-returning-' . getmypid(); @mkdir($dir);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
try {
    $p = Person::plain('홍길동', '010-1234-5678');
    Person::claim($dir, $p, '@a:t'); Person::drop($dir, '@a:t');
    $check(Person::claim($dir, $p, '@b:t') && !Person::isBack($dir, '@b:t'), '탈퇴 기록을 끄면 다시 가입해도 표시 없음');
    Person::drop($dir, '@b:t', 365);
    $raw = (string) file_get_contents("$dir/people.json");
    $check(!str_contains($raw, '@b:t') && !str_contains($raw, '1234') && !str_contains($raw, '홍길동'), '원문과 옛 아이디는 남지 않음');
    $check(Person::claim($dir, $p, '@c:t') && Person::isBack($dir, '@c:t'), '탈퇴 기록이 있으면 다시 가입한 계정에 표시');
    $check(!Person::isBack($dir, '@nobody:t'), '모르는 계정은 표시 없음');
    $check(Person::claim($dir, Person::plain('홍길동', '010-9999-0000'), '@c:t') && Person::isBack($dir, '@c:t'), '다시 가입한 뒤 번호를 바꿔 적어도 표시가 이어짐');
    Person::claim($dir, $p, '@c:t');
    $x = json_decode((string) file_get_contents("$dir/people.json"), true); foreach ($x['gone'] as $k => $_) $x['gone'][$k] = time() - 1; file_put_contents("$dir/people.json", json_encode($x));
    Person::drop($dir, '@c:t'); // 아무 쓰기나 하면 지난 기록을 지운다
    $check(!isset(json_decode((string) file_get_contents("$dir/people.json"), true)['gone']), '기간이 지난 탈퇴 기록은 지워짐');
    $check(Person::claim($dir, $p, '@d:t') && !Person::isBack($dir, '@d:t'), '기록이 지워진 뒤에는 표시 없음');
} finally { array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir); }
echo "returning: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
