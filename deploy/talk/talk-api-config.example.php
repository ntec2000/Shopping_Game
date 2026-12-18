<?php
// C:\xampp\talk-api-config.php 로 복사해 값만 채우세요 (웹 루트 밖, 저장소에 넣지 않음).
return [
    'synapse'    => 'http://127.0.0.1:18008',   // 이 PC에서 닿는 Synapse (관리자 API는 밖에 열지 않음)
    'serverName' => 'kkakkabatalk.com',         // Matrix ID의 : 뒤 이름 (homeserver.yaml server_name)
    'adminToken' => '',                         // 첨부 삭제 전용 관리자 계정의 access token
    'origin'     => 'https://kkakkabatalk.com', // 화면 주소
    'rateDir'    => 'C:/xampp/tmp/talk-api-rate',
    'perMinute'  => 10,
    // QR로 PC 로그인 중계함 (talk-api/rendezvous.php). 암호문만 2분 보관
    'rendezvous' => ['dir' => 'C:/xampp/tmp/talk-rendezvous', 'origin' => 'https://kkakkabatalk.com', 'perMinute' => 30],
];
