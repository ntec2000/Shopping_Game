<?php
// 예약 작업용: 쇼핑 설정을 환경변수로 넣고 작업을 돌린다.  php job.php <작업 파일>
if (PHP_SAPI !== 'cli') exit;
foreach ((array) require '/srv/kkb/kg-api/config.php' as $k => $v) if (is_scalar($v)) putenv("$k=$v");
require $argv[1];
