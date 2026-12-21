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
echo "TalkAccountGate 8 passed\n";
