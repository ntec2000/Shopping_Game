<?php
declare(strict_types=1);

date_default_timezone_set('UTC'); // 날짜 계산은 모두 UTC 기준. 서버 php.ini가 한국 시간이면 통계의 '오늘'이 하루 밀린다

spl_autoload_register(static function (string $class): void {
    if (!str_starts_with($class, 'Kkb\\')) return;
    $file = __DIR__ . '/' . str_replace('\\', '/', substr($class, 4)) . '.php';
    if (is_file($file)) require $file;
});
