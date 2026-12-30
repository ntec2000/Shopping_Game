<?php
// C:\xampp\talk-api-config.php 로 복사해 값만 채우세요 (웹 루트 밖, 저장소에 넣지 않음).
return [
    'synapse'    => 'http://127.0.0.1:18008',   // 이 PC에서 닿는 Synapse (관리자 API는 밖에 열지 않음)
    'serverName' => 'kkakkabatalk.com',         // Matrix ID의 : 뒤 이름 (homeserver.yaml server_name)
    'adminToken' => '',                         // 첨부 삭제 전용 관리자 계정의 access token
    'origin'     => 'https://kkakkabatalk.com', // 화면 주소
    'rateDir'    => 'C:/xampp/tmp/talk-api-rate',
    'perMinute'  => 10,
    'jusoKey'    => '',                         // 도로명주소 검색 API 승인키 (business.juso.go.kr). 비우면 주소 찾기 없이 직접 입력
    // QR로 PC 로그인 중계함 (talk-api/qr-login.php). 암호문만 2분 보관
    'rendezvous' => ['dir' => 'C:/xampp/tmp/talk-rendezvous', 'origin' => 'https://kkakkabatalk.com', 'perMinute' => 30],
    'ai' => [
        'provider' => 'ollama',
        // 셋 중 하나. 고르는 법은 docs/카페24_이전_안내.md
        //  1) 이 컴퓨터의 Ollama, 또는 사무실 AI를 터널로 이은 자리: http://127.0.0.1:11434/api/chat (key 필요 없음)
        //  2) 사무실 AI의 주소(ai-gate): https://사무실주소/api/chat 와 아래 key(32자 이상, 사무실 PC의 ai-gate와 같은 값)
        //  3) '' : 우리 AI 없이, 회원이 동의한 부탁만 아래 cloud 회사로 보낸다
        'url' => 'http://127.0.0.1:11434/api/chat',
        'key' => '', // 서버 담당자가 직접 넣는다. 저장소·대화에 적지 않는다
        'model' => 'kkakkaba-ai', // Ollama에 받아 둔 모델 이름 (docs/AI_챗봇_켜는_순서.md)
        'timeout' => 120, // 초, 1~300. 웹 서버/PHP 제한 시간도 이보다 길게 설정
        'dir' => 'C:/xampp/tmp/talk-ai', // 웹 루트 밖, PHP 실행 계정만 읽기·쓰기
        'perMinute' => 6, 'perDay' => 100, // 최근 60초 / UTC 날짜 기준
        // 바깥 AI 회사의 API (선택: 카페24 LLM Router, OpenAI, 클로드). key가 비어 있으면 꺼져 있다. 회원이 화면에서 동의한 부탁만 나간다.
        // 켜기 전에: 유료 API로 계약하고, 개인정보 처리방침에 회사 이름·보내는 내용·국외 이전을 적는다.
        'cloud' => [
            'name' => '', // 회원에게 보여 줄 회사 이름
            'key' => '',  // 서버 담당자가 직접 넣는다. 저장소·대화에 적지 않는다
            'chatUrl' => '', 'chatModel' => '', // 예: https://회사주소/v1/chat/completions, 클로드는 https://api.anthropic.com/v1/messages
            'sttUrl' => '', 'sttModel' => '',   // 예: https://회사주소/v1/audio/transcriptions
            'perDay' => 500, // 모든 회원을 합친 하루 횟수
        ],
    ],
    'talkAdmin' => [
        'secret' => '', // 자리표시: 별도로 생성한 32자 이상 비밀값. 쇼핑 서버와 동일하게 설정
        'dir' => 'C:/xampp/tmp/talk-admin', // 웹 루트 밖, nonce 재사용 방지
    ],
    // 앱을 닫아도 오는 알림 (push.php). dir은 웹 루트 밖이어야 한다. 열쇠가 처음 한 번 저절로 생기고, 지우면 모두 알림을 다시 켜야 한다
    // 패스키 로그인 (passkey-api.php). 기본 꺼짐. dir은 웹 루트 밖. jwtKey는 setup-config.php가 만들고, 공개키를 homeserver.yaml jwt_config에 넣는다.
    // Synapse에 authlib가 있어야 한다(pip install "matrix-synapse[jwt]"). 켜기 전에 서버 담당 점검을 받는다
    'passkey' => ['on' => false, 'dir' => 'C:/xampp/talk-passkey', 'jwtKey' => 'C:/xampp/kg-talk-keys/passkey.key', 'issuer' => 'kkb-passkey', 'audience' => 'synapse'],
    'push' => ['dir' => 'C:/xampp/talk-push', 'url' => 'https://kkakkabatalk.com/_matrix/push/v1/notify'],
    // 통화 중계 (call-relay.php, Cloudflare Realtime TURN). 비워 두면 꺼짐. 값은 이 파일에만 두고 채팅·저장소에 붙이지 않는다
    // 'turnKeyId' => '32자리 Key ID', 'turnApiToken' => 'API 토큰',
    // 다시 가입한 계정의 가입·초대 포인트 막기 (returning.php). 끄면(on false) 탈퇴 기록을 남기지 않는다. 켜는 것과 기간은 운영자 승인 뒤
    // secret은 설치할 때 서버에서 만든다: php -r "echo bin2hex(random_bytes(32));"  같은 값을 쇼핑 서버 설정 talk.returnSecret에도 넣는다
    'returning' => ['on' => false, 'days' => 365, 'secret' => ''],
    // 관리자 임시 번호 (temp-pass.php, 관리 화면). 처음에는 꺼 둔다. 켜기는 총관리자가 2단계 인증을 켜고 72시간 지난 뒤, 서버 PC에서만
    // waitIfDevices: 회원 기기가 최근 30일 안에 쓰였으면 24시간 기다린 뒤 만든다. social 'refuse': 간편 로그인 회원에게는 만들지 않고 그쪽으로 안내
    // since: on을 true로 바꾼 한국 시각('YYYY-MM-DD HH:MM'). 이 시각부터 24시간 뒤에 만들 수 있다. 껐다 켜면 since도 다시 적는다. 없으면 만들기를 막는다
    'tempPass' => ['on' => false, 'since' => '', 'waitIfDevices' => true, 'social' => 'refuse', 'perDay' => 5],
    // true면 2단계 인증을 켜지 않은 관리자는 관리 화면(2단계 인증 켜기)만 본다. 모든 관리자가 켠 것을 확인한 뒤 켠다
    'requireTwoStep' => false,
    // 톡 링크 카드 (link-card.php). 기본 꺼짐. true면 서버가 회원이 보낸 https 주소를 대신 열어 제목과 그림을 읽는다. 켜기는 운영자 승인 뒤
    'linkCard' => false,
];
