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
foreach ([[999, 401], [1000, 200], [1001, 200], [null, 200]] as [$issued, $expected]) {
    $result = 200;
    try { $gate->check($id, $issued); } catch (ApiError $e) { $result = $e->status; }
    if ($result !== $expected) throw new RuntimeException("password change gate $issued");
}
echo "TalkAccountGate 12 passed\n";
