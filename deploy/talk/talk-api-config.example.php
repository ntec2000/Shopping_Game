<?php
// C:\xampp\talk-api-config.php 로 복사해 값만 채우세요 (웹 루트 밖, 저장소에 넣지 않음).
return [
    'synapse'    => 'http://127.0.0.1:18008',   // 이 PC에서 닿는 Synapse (관리자 API는 밖에 열지 않음)
    'serverName' => 'kkakkabatalk.com',         // Matrix ID의 : 뒤 이름 (homeserver.yaml server_name)
    'adminToken' => '',                         // 첨부 삭제 전용 관리자 계정의 access token
    'origin'     => 'https://kkakkabatalk.com', // 화면 주소
    'rateDir'    => 'C:/xampp/tmp/talk-api-rate',
    'perMinute'  => 10,
    // QR로 PC 로그인 중계함 (talk-api/qr-login.php). 암호문만 2분 보관
    'rendezvous' => ['dir' => 'C:/xampp/tmp/talk-rendezvous', 'origin' => 'https://kkakkabatalk.com', 'perMinute' => 30],
    'ai' => [
        'provider' => 'ollama',
        'url' => 'http://127.0.0.1:11434/api/chat',
        'model' => 'qwen2.5:3b',
        'timeout' => 60, // 초, 1~300. 웹 서버/PHP 제한 시간도 이보다 길게 설정
        'dir' => 'C:/xampp/tmp/talk-ai', // 웹 루트 밖, PHP 실행 계정만 읽기·쓰기
        'perMinute' => 6, 'perDay' => 100, // 최근 60초 / UTC 날짜 기준
    ],
    'talkAdmin' => [
        'secret' => '', // 자리표시: 별도로 생성한 32자 이상 비밀값. 쇼핑 서버와 동일하게 설정
        'dir' => 'C:/xampp/tmp/talk-admin', // 웹 루트 밖, nonce 재사용 방지
    ],
    // 앱을 닫아도 오는 알림 (push.php). dir은 웹 루트 밖이어야 한다. 열쇠가 처음 한 번 저절로 생기고, 지우면 모두 알림을 다시 켜야 한다
    'push' => ['dir' => 'C:/xampp/talk-push', 'url' => 'https://kkakkabatalk.com/_matrix/push/v1/notify'],
];
