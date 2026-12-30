<?php
// 사무실 PC의 C:/xampp/ai-gate-config.php 로 복사해 채운다 (웹 폴더 밖, 관리자와 웹 서버만 읽기). 저장소에 올리지 않는다
return [
    'key' => '',             // 32자 이상 무작위 값. 카페24 서버의 talk-api-config.php 'ai' 의 'key'와 같게
    'ips' => [],             // 카페24 서버의 공인 IP. 비워 두면 아무도 못 쓴다
    'models' => ['kkakkaba-ai'], // 부를 수 있는 모델
];
