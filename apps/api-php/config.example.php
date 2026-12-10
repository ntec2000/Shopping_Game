<?php
// 서버의 /kg-api/config.php 로 복사해서 값만 채우세요. 웹 루트(/www) 안에 두지 말고, 저장소에 커밋하지 마세요.
return [
    'KG_DB_DSN'   => 'mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4',
    'KG_DB_USER'  => 'kg_api',
    'KG_DB_PASS'  => '여기에 비밀번호',
    'KG_ENV'      => 'staging',
    'KG_AUTH'     => 'kakkaba',
    'KG_COUPONS'  => 'mock',
    'KG_BASE_PATH'=> '/api',
];
