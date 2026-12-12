-- v9: 까까 텃밭·주간 경품 응모·경매 상품 상세(사진 여러 장, 관리자 입력)·고가/가전 경매 예시 18개
-- 순서: 0017 다음. 여러 번 실행해도 안전(IF NOT EXISTS / INSERT IGNORE).
SET NAMES utf8mb4;

-- 까까 텃밭: 사용자당 1행. 물방울은 포인트가 아니라 텃밭 안에서만 쓰는 값.
CREATE TABLE IF NOT EXISTS kg_farm (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  crop        VARCHAR(16) NULL,
  grow        INT UNSIGNED NOT NULL DEFAULT 0,
  drops       INT UNSIGNED NOT NULL DEFAULT 0,
  last_day    DATE NULL,                 -- 하루 물방울 받은 날 (KST)
  streak      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  harvests    INT UNSIGNED NOT NULL DEFAULT 0,
  act_day     DATE NULL,                 -- 활동 물방울 계산 날
  act_given   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 주간 경품 응모: 하루 1장 (포인트·돈으로 살 수 없음)
CREATE TABLE IF NOT EXISTS kg_raffle_tickets (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day         DATE NOT NULL,
  week        CHAR(8) CHARACTER SET ascii NOT NULL,   -- 예: 2026-W50
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, day),
  KEY ix_week (week)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 추첨 결과 (주마다 1행, 처음 조회될 때 한 번만 뽑는다)
CREATE TABLE IF NOT EXISTS kg_raffle_draws (
  week        CHAR(8) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  seed        VARCHAR(80) NOT NULL,
  entrants    INT UNSIGNED NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL,
  drawn_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 경매 상품 상세 (관리자 입력). 값이 있으면 data/auctions.json 보다 우선.
CREATE TABLE IF NOT EXISTS kg_auction_meta (
  auction_id  VARCHAR(36) NOT NULL PRIMARY KEY,
  detail      TEXT NULL,
  spec_json   TEXT NULL,        -- {condition, listPrice, checks[], box[], warranty}
  photos_json TEXT NULL,        -- ["uploads/auc-...webp", ...] 최대 6장
  credit      VARCHAR(120) NULL, -- 사진 제공자
  source_url  VARCHAR(300) NULL, -- 원문(제공처) 링크
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 고가·가전 경매 예시 (브랜드·실제 판매 상품 아님)
INSERT IGNORE INTO kg_auction_items (id, name, category, start_price, purchase_rate_permille, status) VALUES
 ('p-bag-flap', '램스킨 체인 숄더백', '패션·잡화', 6800000, 100, 'OPEN'),
 ('p-down', '구스다운 프리미엄 패딩', '패션·잡화', 2400000, 100, 'OPEN'),
 ('p-sneaker-ltd', '한정판 가죽 스니커즈', '패션·잡화', 890000, 100, 'OPEN'),
 ('p-watch-chrono', '크로노그래프 다이버 시계', '시계·주얼리', 8500000, 100, 'OPEN'),
 ('p-diamond-1ct', '1캐럿 다이아몬드 반지', '시계·주얼리', 9900000, 100, 'OPEN'),
 ('p-necklace', '18K 꽃잎 모티브 목걸이', '시계·주얼리', 3200000, 100, 'OPEN'),
 ('p-tv-110', '110인치 마이크로 LED TV', '가전·가구', 98000000, 100, 'OPEN'),
 ('p-audio', '하이엔드 진공관 오디오 세트', '가전·가구', 15000000, 100, 'OPEN'),
 ('p-oven', '빌트인 스팀 오븐', '가전·가구', 7800000, 100, 'OPEN'),
 ('p-chair', '디자이너 라운지 체어', '가전·가구', 6200000, 100, 'OPEN'),
 ('p-scooter', '프리미엄 전기 스쿠터', '모빌리티', 5400000, 100, 'OPEN'),
 ('p-painting', '신진 작가 유화 원화 (100호)', '수집품', 20000000, 100, 'OPEN'),
 ('p-celadon', '청자 상감 매병 재현품', '수집품', 3000000, 100, 'OPEN'),
 ('p-pen', '수제 만년필 한정판', '수집품', 1500000, 100, 'OPEN'),
 ('p-fridge', '4도어 대용량 냉장고 (전시 상품)', '가전·가구', 3290000, 100, 'OPEN'),
 ('p-washer', '드럼 세탁기·건조기 세트 (리퍼브)', '가전·가구', 2590000, 100, 'OPEN'),
 ('p-robot', '물걸레 겸용 로봇청소기 (미개봉)', '가전·가구', 1490000, 100, 'OPEN'),
 ('p-aircon', '2in1 스탠드·벽걸이 에어컨 (이월 상품)', '가전·가구', 2890000, 100, 'OPEN');

-- v9 작은 기능: 친구 초대 코드·초대 기록, 매장 단골 스탬프
-- (오늘의 미션·건강 미션은 기존 kg_mission_claims 를 씀, 건강 기록 자체는 기기에만 저장)
CREATE TABLE IF NOT EXISTS kg_invite_codes (
  code        CHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_invite_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_invites (
  invitee_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,  -- 초대받은 사람은 1번만
  inviter_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_inviter (inviter_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_stamps (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  store_id    VARCHAR(16) NOT NULL,
  stamps      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  rewards     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 주간 랭킹: 이번 주 적립 합계를 빨리 구하려고 시간 인덱스 추가
ALTER TABLE kg_reward_ledger ADD INDEX IF NOT EXISTS ix_time (created_at);
