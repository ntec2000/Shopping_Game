-- v10 까까바 게임쇼핑: 매장 정보·사장님 코드, 팝업 광고(1주), 매장 경품, 구인, 내림 경매·흥정·보증금, 구독 회원(모의),
-- 함께 깎기, 찜, 후기, 타임세일, 신고, 동네 커뮤니티. 실제 결제 없음(계좌이체 + 관리자 확인). 순서: 0020 다음, 여러 번 실행해도 안전.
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

-- 광고 원장: 실물 경매 수령 보상(BARTER), 환불 처리(REFUND)
ALTER TABLE kg_ad_ledger MODIFY kind ENUM('DEPOSIT','SPEND','ADJUST','BARTER','REFUND') NOT NULL;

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

CREATE TABLE IF NOT EXISTS kg_store_jobs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16)  NOT NULL,
  title       VARCHAR(40)  NOT NULL,
  pay_hour    INT UNSIGNED NOT NULL,
  days        VARCHAR(30)  NOT NULL,
  hours       VARCHAR(30)  NOT NULL,
  detail      VARCHAR(200) NULL,
  status      ENUM('PENDING','OPEN','HIDDEN','REJECTED') NOT NULL DEFAULT 'PENDING',
  expires_at  DATETIME(3) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_store (store_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 내림 경매(시간이 갈수록 값이 내려감, 최저 판매가에서 멈춤) + 흥정. 낙찰 대금은 매장에 직접 결제(앱은 돈을 받지 않음)
CREATE TABLE IF NOT EXISTS kg_deals (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id      VARCHAR(16)  NOT NULL,
  title         VARCHAR(40)  NOT NULL,
  detail        VARCHAR(200) NULL,
  normal_price  INT UNSIGNED NOT NULL,
  start_price   INT UNSIGNED NOT NULL,
  floor_price   INT UNSIGNED NOT NULL,
  starts_at     DATETIME(3) NOT NULL,
  ends_at       DATETIME(3) NOT NULL,
  pickup_hours  SMALLINT UNSIGNED NOT NULL DEFAULT 48,
  group_cut     TINYINT(1) NOT NULL DEFAULT 0,
  status        ENUM('PENDING','OPEN','SOLD','ENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
  winner_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  sold_price    INT UNSIGNED NULL,
  sold_at       DATETIME(3) NULL,
  pickup_user   DATETIME(3) NULL,
  pickup_store  DATETIME(3) NULL,
  no_show       TINYINT(1) NOT NULL DEFAULT 0,
  barter_given  TINYINT(1) NOT NULL DEFAULT 0,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_status (status, ends_at), KEY ix_store (store_id), KEY ix_winner (winner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_deal_offers (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  deal_id     BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  price       INT UNSIGNED NOT NULL,
  counter     INT UNSIGNED NULL,
  status      ENUM('OPEN','COUNTERED','ACCEPTED','DECLINED','EXPIRED') NOT NULL DEFAULT 'OPEN',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_deal (deal_id, status), KEY ix_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 입찰 보증금(비회원): 떨어지면 전액 반환, 낙찰되면 대금에 포함. 입금·반환은 관리자가 확인
CREATE TABLE IF NOT EXISTS kg_deposits (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  deal_id     BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_won  INT UNSIGNED NOT NULL,
  depositor   VARCHAR(40) NOT NULL,
  status      ENUM('REQUESTED','HELD','APPLIED','REFUND_DUE','REFUNDED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  decided_at  DATETIME(3) NULL,
  UNIQUE KEY uq_deal_user (deal_id, user_id), KEY ix_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 구독 회원(모의): 자동 결제 없음. 계좌이체 확인 → 30일, 해지해도 남은 기간 유지
CREATE TABLE IF NOT EXISTS kg_memberships (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  price_won   INT UNSIGNED NOT NULL,
  depositor   VARCHAR(40) NOT NULL,
  status      ENUM('REQUESTED','ACTIVE','CANCELLED','REJECTED') NOT NULL DEFAULT 'REQUESTED',
  starts_at   DATETIME(3) NULL,
  until_at    DATETIME(3) NULL,
  cancelled_at DATETIME(3) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_user (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_group_cuts (
  deal_id     BIGINT UNSIGNED NOT NULL,
  sharer_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  helper_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (deal_id, sharer_id, helper_id), KEY ix_helper (helper_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_favorites (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind        ENUM('store','deal') NOT NULL,
  ref         VARCHAR(24) NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, kind, ref), KEY ix_ref (kind, ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 후기: 실물 경매 수령·경품 사용한 사람만, 매장마다 1개. 별점 없이 칭찬 키워드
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

-- 공통 신고 (구인·후기·글·댓글). 같은 사람은 1번, 3번이면 자동 숨김
CREATE TABLE IF NOT EXISTS kg_reports (
  kind        ENUM('job','review','post','comment') NOT NULL,
  ref         BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason      VARCHAR(20) NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (kind, ref, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 동네 커뮤니티 (기본 꺼짐). 임시조치(hidden_until)는 정보통신망법 제44조의2 절차용
CREATE TABLE IF NOT EXISTS kg_posts (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  area        VARCHAR(30) NOT NULL,
  board       ENUM('ask','food','daily','share') NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body        VARCHAR(500) NOT NULL,
  comments    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  hidden_until DATETIME(3) NULL,
  deleted     TINYINT(1) NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_area (area, board, id), KEY ix_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_comments (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  post_id     BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body        VARCHAR(200) NOT NULL,
  hidden_until DATETIME(3) NULL,
  deleted     TINYINT(1) NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_post (post_id, id), KEY ix_user (user_id, created_at)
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
