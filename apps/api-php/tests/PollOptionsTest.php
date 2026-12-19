<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Services\Perks;
$normalize = new ReflectionMethod(Perks::class, 'pollOptions');
if ($normalize->invoke(null, ['0', '1', ' ', '둘']) !== ['0','1','둘']) throw new RuntimeException('숫자 0 보기가 사라짐');
if ($normalize->invoke(null, null) !== []) throw new RuntimeException('빈 보기 처리 실패');
echo "Poll options: 2 checks passed\n";
