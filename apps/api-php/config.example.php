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
    'KG_ADMIN_USER'     => '', // 관리자 아이디. 아래 세 값은 /kg-admin-setup.php 로 만든다 (한 번 쓰고 지우기)
    'KG_ADMIN_PASS_HASH'=> '', // 관리자 비밀번호 해시 (password_hash 결과, 비밀번호 원문은 넣지 않음)
    'KG_ADMIN_TOTP'     => '', // OTP 비밀 (Base32, 휴대폰 인증 앱에 등록)
    'KG_ADMIN_IPS'      => '', // 선택: 관리자 접속 허용 IP, 쉼표로 구분 (비우면 제한 없음)
    'KG_ALLOWED_ORIGIN' => 'https://kkakkaba.com', // 여러 개면 쉼표로. www.kkakkaba.com 은 자동 허용
    'KG_COUPONS'        => 'kg',                  // 게임 할인권 자체 원장 (결정 D-3)
    'KG_BASE_PATH'      => '/api',
];
