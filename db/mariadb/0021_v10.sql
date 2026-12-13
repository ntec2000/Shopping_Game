-- v10 까까바 흥정 게임쇼핑: 매장 판매자 정보·사장님 코드, 팝업 광고(1주), 매장 무료 경품, 찜, 후기, 타임세일, 후기 신고.
-- 법적 확인이 필요한 기능(실물 경매·보증금·구독 입찰·구인·커뮤니티)은 넣지 않음. 손님 결제 없음. 순서: 0020 다음
SET NAMES utf8mb4;

-- 매장 신원정보(전자상거래법 판매자 정보 표시용)·동네·지도 링크·사장님 코드(해시만)
ALTER TABLE kg_stores
  ADD COLUMN IF NOT EXISTS ceo_name    VARCHAR(20)  NULL AFTER promo_until,
  ADD COLUMN IF NOT EXISTS biz_no      VARCHAR(12)  NULL AFTER ceo_name,
  ADD COLUMN IF NOT EXISTS closed_days VARCHAR(40)  NULL AFTER biz_no,
  ADD COLUMN IF NOT EXISTS parking     VARCHAR(40)  NULL AFTER closed_days,
  ADD COLUMN IF NOT EXISTS map_url     VARCHAR(300) NULL AFTER parking,
  ADD COLUMN IF NOT EXISTS area        VARCHAR(30)  NULL AFTER map_url,
  ADD COLUMN IF NOT EXISTS owner_key   CHAR(64) CHARACTER SET ascii NULL AFTER area;

-- 광고 원장: 시작 전 취소한 팝업 광고의 광고 포인트 되돌림(REFUND)
ALTER TABLE kg_ad_ledger MODIFY kind ENUM('DEPOSIT','SPEND','ADJUST','REFUND') NOT NULL;

CREATE TABLE IF NOT EXISTS kg_popup_ads (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16)  NOT NULL,
  order_id    BIGINT UNSIGNED NULL,           -- 계좌이체 주문 (실물 경매 보상이면 NULL)
  week_start  DATE NOT NULL,                  -- 월요일
  title       VARCHAR(40)  NOT NULL,
  body        VARCHAR(80)  NULL,
  status      ENUM('PENDING_PAY','PENDING_REVIEW','SCHEDULED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING_PAY',
  views       INT UNSIGNED NOT NULL DEFAULT 0,
  clicks      INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_week (week_start, status), KEY ix_store (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_store_prizes (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16)  NOT NULL,
  title       VARCHAR(40)  NOT NULL,
  terms       VARCHAR(120) NULL,
  value_won   INT UNSIGNED NOT NULL,
  qty         SMALLINT UNSIGNED NOT NULL,
  mode        ENUM('FIRST_COME','RAFFLE') NOT NULL,
  valid_until DATE NOT NULL,
  status      ENUM('PENDING','OPEN','DRAWN','CLOSED','REJECTED') NOT NULL DEFAULT 'PENDING',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_store (store_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_prize_claims (
  prize_id    BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code        CHAR(10) CHARACTER SET ascii NULL,    -- 받은 사람만 (응모는 추첨 뒤)
  won         TINYINT(1) NOT NULL DEFAULT 0,
  used_at     DATETIME(3) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (prize_id, user_id), UNIQUE KEY uq_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_favorites (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind        ENUM('store') NOT NULL,
  ref         VARCHAR(24) NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, kind, ref), KEY ix_ref (kind, ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 후기: 매장에서 경품을 사용한 사람만, 매장마다 1개. 별점 없이 칭찬 키워드
CREATE TABLE IF NOT EXISTS kg_reviews (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16) NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  keywords    VARCHAR(80) NOT NULL,
  body        VARCHAR(100) NULL,
  reply       VARCHAR(100) NULL,
  hidden_until DATETIME(3) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_store_user (store_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_timesales (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16) NOT NULL,
  title       VARCHAR(40) NOT NULL,
  normal_price INT UNSIGNED NOT NULL,
  sale_price  INT UNSIGNED NOT NULL,
  starts_at   DATETIME(3) NOT NULL,
  ends_at     DATETIME(3) NOT NULL,
  status      ENUM('PENDING','OPEN','REJECTED') NOT NULL DEFAULT 'PENDING',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_time (status, ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 후기 신고. 같은 사람은 1번, 3번이면 자동 숨김
CREATE TABLE IF NOT EXISTS kg_reports (
  kind        ENUM('review') NOT NULL,
  ref         BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason      VARCHAR(20) NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (kind, ref, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 임시조치·삭제 처리 기록 (관리자)
CREATE TABLE IF NOT EXISTS kg_takedowns (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind        VARCHAR(10) NOT NULL,
  ref         BIGINT UNSIGNED NOT NULL,
  action      ENUM('HIDE30','RESTORE','DELETE') NOT NULL,
  memo        VARCHAR(200) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
