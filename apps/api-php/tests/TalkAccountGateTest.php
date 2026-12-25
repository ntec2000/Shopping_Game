<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Services\TalkAccountGate;
use Kkb\Http\ApiError;
$id = '@buyer:talk.test';
foreach ([[[],503], [null,503], [['suspended'=>false,'name'=>'other'],503],
          [['suspended'=>0],503], [['suspended'=>true],403], [['suspended'=>false,'locked'=>true],403],
          [['suspended'=>false,'deactivated'=>true],403], [['suspended'=>false],200]] as [$data,$expected]) {
    $gate = new TalkAccountGate(fn () => $data === null ? null : $data + ['name'=>$id]);
    $result = 200;
    try { $gate->check($id); } catch (ApiError $e) { $result = $e->status; }
    if ($result !== $expected) throw new RuntimeException('account gate');
}
// 관리자 임시 번호로 비밀번호가 바뀌면 그 전에 만든 쇼핑 쿠키는 받지 않는다. 바뀐 뒤 새로 만든 쿠키와 새 로그인(시각 없음)은 된다
$gate = new TalkAccountGate(fn () => ['name' => $id, 'suspended' => false], fn () => 1000);
foreach ([[999, null, 401], [1000, null, 401], [4599, null, 401], [4600, null, 200], [null, 4599, 401], [null, 4600, 200]] as [$issued, $now, $expected]) {
    $result = 200;
    try { $gate->check($id, $issued, $now); } catch (ApiError $e) { $result = $e->status; }
    if ($result !== $expected) throw new RuntimeException("password change gate $issued");
}
$broken = new TalkAccountGate(fn () => ['name' => $id, 'suspended' => false], fn () => throw new RuntimeException('x'));
$result = 200; try { $broken->check($id, 5000, 5000); } catch (ApiError $e) { $result = $e->status; }
if ($result !== 503) throw new RuntimeException('broken table must block');
echo "TalkAccountGate 15 passed\n";
