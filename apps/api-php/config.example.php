<?php
// 서버의 /kg-api/config.php 로 복사해서 값만 채우세요. 웹 루트(/www) 안에 두지 말고, 저장소에 커밋하지 마세요.
return [
    'KG_DB_DSN'         => 'mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4',
    'KG_DB_USER'        => 'kg_api',
    'KG_DB_PASS'        => '여기에 비밀번호',
    'KG_ENV'            => 'staging',             // 운영 전환 시 production
    'KG_AUTH'           => 'guest',               // 자체 게스트 계정 (결정 D-2)
    'KG_REQUIRE_TALK_LOGIN' => '0', // 시험 전 기본 꺼짐. 1이면 게스트 발급과 비로그인 회원 API 차단. 화면 호환 검증 필요
    'KG_TRUSTED_PROXY'  => '', // 신뢰할 프록시 IP(쉼표 구분)의 마지막 X-Forwarded-For만 사용, 빈 값이면 무시
    'KG_SECRET'         => '여기에 64자 무작위 값', // php -r "echo bin2hex(random_bytes(32));"
    'KG_LINK_SECRET'    => '', // 까까바 앱 회원 연결용 공유 키 (32자 이상). 까까바 개발 쪽과 같은 값. 비워 두면 연결 기능 꺼짐
    'KG_MATRIX_URL'     => '', // 선택: 채팅 계정 로그인. 이 서버에서 닿는 Synapse 주소 (예: http://127.0.0.1:8008). 비우면 꺼짐
    'KG_MATRIX_SERVER_NAME' => '', // 채팅 서버 이름 (Matrix ID의 : 뒤). 다른 서버의 계정은 거절
    'KG_TALK_ADMIN_URL'    => '', // 선택: 관리자 화면의 톡 관리 (예: https://kkakkabatalk.com/talk-api/talk-admin.php). 비우면 꺼짐
    'KG_TALK_ADMIN_SECRET' => '', // 위 주소와 나눠 갖는 서명 키 (32자 이상). 톡 서버 talk-api-config.php의 talkAdmin.secret과 같은 값
    'KG_TALK_ADMINS'    => '', // 선택: 쇼핑몰 입점을 승인할 톡 관리자 목록 파일. 톡 서버와 같은 PC일 때만 (예: C:/xampp/talk-handles/admins.json)
    'KG_ADMIN_USER'     => '', // 관리자 아이디. 아래 세 값은 /kg-admin-setup.php 로 만든다 (한 번 쓰고 지우기)
    'KG_ADMIN_PASS_HASH'=> '', // 관리자 비밀번호 해시 (password_hash 결과, 비밀번호 원문은 넣지 않음)
    'KG_ADMIN_TOTP'     => '', // OTP 비밀 (Base32, 휴대폰 인증 앱에 등록)
    'KG_ADMIN_IPS'      => '', // 선택: 관리자 접속 허용 IP, 쉼표로 구분 (비우면 제한 없음)
    'KG_AD_BANK'        => '', // 선택: 매장 광고 포인트 입금 계좌 안내 문구 (예: '○○은행 123-456-789 패스파인더랩스'). 비우면 "준비 중"
    'KG_AD_CONTACT'     => '', // 선택: 매장 광고 문의 연락처 (전화·이메일)
    'KG_KOPIS_KEY'      => '', // 선택: 전국 공연 정보 KOPIS 서비스키 (kopis.or.kr > 공연예술통합전산망 Open API). 비우면 예시 데이터
    'KG_TOUR_KEY'       => '', // 선택: 축제·행사 TourAPI 일반 인증키(Decoding) (data.go.kr > 한국관광공사_국문 관광정보 서비스_GW). 비우면 예시 데이터
    'KG_YOUTUBE_KEY'    => '', // 선택: 노래방 반주 찾기 YouTube Data API v3 키 (Google Cloud Console). 이 서버 주소에서만 쓰게 제한하기. 비우면 찾기 꺼짐
    'KG_CACHE_DIR'      => '', // 선택: 공연·행사 캐시 폴더 (웹 루트 밖, 쓰기 가능). 비우면 시스템 임시 폴더
    'KG_COMPANY_NAME'   => '패스파인더랩스', // 운영사 정보 (화면 아래 표시). 사실과 다른 값은 넣지 마세요
    'KG_COMPANY_CEO'    => '', 'KG_COMPANY_ADDRESS' => '', 'KG_COMPANY_PHONE' => '', 'KG_COMPANY_EMAIL' => '',
    'KG_COMPANY_BIZNO'  => '', 'KG_COMPANY_MAILORDER' => '', // 사업자등록번호, 통신판매업 신고번호 (미정이면 비움)
    'KG_TERMS_URL'      => '', 'KG_PRIVACY_URL' => '', // 이용약관·개인정보처리방침 주소 (https)
    'KG_AI_KEY'         => '', // 선택: 관리자 AI 초안 도우미 (Anthropic API 키). 비우면 꺼짐. 회원 정보는 보내지 않음
    'KG_AI_MODEL'       => 'claude-haiku-5-5',
    'KG_ALLOWED_ORIGIN' => 'https://kkakkaba.com', // 여러 개면 쉼표로. www.kkakkaba.com 은 자동 허용
    'KG_COUPONS'        => 'kg',                  // 게임 할인권 자체 원장 (결정 D-3)
    'KG_BASE_PATH'      => '/api',
];
