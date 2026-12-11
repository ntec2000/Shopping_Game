<?php
// 서버의 /kg-api/config.php 로 복사해서 값만 채우세요. 웹 루트(/www) 안에 두지 말고, 저장소에 커밋하지 마세요.
return [
    'KG_DB_DSN'         => 'mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4',
    'KG_DB_USER'        => 'kg_api',
    'KG_DB_PASS'        => '여기에 비밀번호',
    'KG_ENV'            => 'staging',             // 운영 전환 시 production
    'KG_AUTH'           => 'guest',               // 자체 게스트 계정 (결정 D-2)
    'KG_SECRET'         => '여기에 64자 무작위 값', // php -r "echo bin2hex(random_bytes(32));"
    'KG_LINK_SECRET'    => '', // 까까바 앱 회원 연결용 공유 키 (32자 이상). 까까바 개발 쪽과 같은 값. 비워 두면 연결 기능 꺼짐
    'KG_ALLOWED_ORIGIN' => 'https://kkakkaba.com',
    'KG_COUPONS'        => 'kg',                  // 게임 할인권 자체 원장 (결정 D-3)
    'KG_BASE_PATH'      => '/api',
];
