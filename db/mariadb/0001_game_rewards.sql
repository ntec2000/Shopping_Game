-- 쇼핑 게임 + 리워드 스키마 (MariaDB 10.6+, InnoDB, utf8mb4)
SET NAMES utf8mb4;
-- 상태: 초안. 운영 DB(path2027)에 적용하기 전에 기존 회원·할인권 테이블과 이름 충돌을 확인할 것.
-- 원칙: 금액·포인트는 BIGINT 정수, 비율은 permille INT, 시간은 UTC DATETIME(3), 원장은 append-only.
-- user_id는 까까바 회원 키와 같은 CHAR(36) ascii_bin UUID (kova_stage_wallet_profiles.user_id).
-- 기존 kova_* 테이블은 수정하지 않는다. FK도 걸지 않는다 (탈퇴·파기 절차를 기존 시스템이 소유).

CREATE TABLE IF NOT EXISTS kg_app_config (
  config_key     VARCHAR(64)  NOT NULL PRIMARY KEY,
  config_value   JSON         NOT NULL,
  policy_version VARCHAR(32)  NOT NULL,
  updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_auction_items (
  id                     VARCHAR(36)  NOT NULL PRIMARY KEY,
  name                   VARCHAR(200) NOT NULL,
  category               VARCHAR(50)  NOT NULL,
  start_price            BIGINT UNSIGNED NOT NULL,       -- P (1,000원 단위, A-11)
  purchase_rate_permille INT UNSIGNED NOT NULL,          -- 낙찰 구매가 비율 (기본 100 = 10%)
  status                 ENUM('DRAFT','OPEN','CLOSED') NOT NULL DEFAULT 'DRAFT',
  created_at             DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT chk_price_unit CHECK (start_price > 0 AND start_price % 1000 = 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_rounds (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  auction_id       VARCHAR(36)  NOT NULL,
  start_price      BIGINT UNSIGNED NOT NULL,
  bid_price        BIGINT UNSIGNED NOT NULL,
  current_price    BIGINT       NOT NULL,                -- 아웃 시 음수 가능성은 없지만 부호 있는 타입
  tolerance        BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status           ENUM('ACTIVE','WON','BUSTED') NOT NULL DEFAULT 'ACTIVE',
  request_count    INT UNSIGNED NOT NULL DEFAULT 0,
  next_request_at  DATETIME(3)  NOT NULL,
  item_time_cut    TINYINT(1)   NOT NULL DEFAULT 0,
  item_extend      TINYINT(1)   NOT NULL DEFAULT 0,
  item_auto        TINYINT(1)   NOT NULL DEFAULT 0,
  active_flag      TINYINT GENERATED ALWAYS AS (IF(status = 'ACTIVE', 1, NULL)) STORED,
  version          INT UNSIGNED NOT NULL DEFAULT 0,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_one_active_round (user_id, active_flag),  -- 사용자당 진행 중 라운드 1개 (NULL은 중복 허용)
  KEY ix_auto (status, item_auto, next_request_at),
  CONSTRAINT fk_round_auction FOREIGN KEY (auction_id) REFERENCES kg_auction_items (id),
  CONSTRAINT chk_bid CHECK (bid_price > 0 AND bid_price < start_price)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_round_events (
  round_id         VARCHAR(36)  NOT NULL,
  seq              INT UNSIGNED NOT NULL,
  idempotency_key  VARCHAR(64)  NOT NULL,
  request_hash     CHAR(64)     NOT NULL,                -- 같은 키 다른 payload 409 판정용
  rate_permille    INT UNSIGNED NOT NULL,
  decrease         BIGINT UNSIGNED NOT NULL,
  price_before     BIGINT       NOT NULL,
  price_after      BIGINT       NOT NULL,
  status_after     ENUM('ACTIVE','WON','BUSTED') NOT NULL,
  is_auto          TINYINT(1)   NOT NULL DEFAULT 0,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (round_id, seq),
  UNIQUE KEY uq_round_idem (round_id, idempotency_key),
  CONSTRAINT fk_event_round FOREIGN KEY (round_id) REFERENCES kg_rounds (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 까까바 할인권 원장 호출 기록 (독립 잔액 아님, 대사용)
CREATE TABLE IF NOT EXISTS kg_coupon_ledger (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  round_id         VARCHAR(36)  NULL,
  op               ENUM('HOLD','SETTLE','RELEASE') NOT NULL,
  quantity         INT UNSIGNED NOT NULL,
  external_hold_id VARCHAR(64)  NULL,
  idempotency_key  VARCHAR(64)  NOT NULL,
  result           ENUM('PENDING','OK','FAILED','UNKNOWN') NOT NULL DEFAULT 'PENDING',
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_coupon_idem (idempotency_key),
  KEY ix_coupon_round (round_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 리워드 포인트: 별도 자산, append-only 원장
CREATE TABLE IF NOT EXISTS kg_reward_wallets (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  balance          BIGINT       NOT NULL DEFAULT 0,
  video_carry_ms   INT UNSIGNED NOT NULL DEFAULT 0,
  next_video_unit  INT UNSIGNED NOT NULL DEFAULT 1,
  timer_next_claim_at DATETIME(3) NULL,
  attendance_streak TINYINT UNSIGNED NOT NULL DEFAULT 0,
  attendance_last_day DATE      NULL,                   -- KST 날짜
  reserve_for      DATE         NULL,                   -- 예약 보상 받을 KST 날짜
  invite_applied   TINYINT(1)   NOT NULL DEFAULT 0,
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT chk_balance CHECK (balance >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_reward_ledger (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount           BIGINT       NOT NULL,                -- 취소는 음수 역분개
  reason           VARCHAR(64)  NOT NULL,
  source_key       VARCHAR(128) NOT NULL,                -- 예: attendance:2026-12-10, video:{user}:{unit}
  policy_version   VARCHAR(32)  NOT NULL,
  balance_after    BIGINT       NOT NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_source (user_id, source_key),
  KEY ix_user_time (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mission_claims (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  mission_id       VARCHAR(32)  NOT NULL,                -- attendance, timer, reserve, invite, game_win
  period_key       VARCHAR(32)  NOT NULL,                -- KST 날짜 또는 회차
  claimed_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, mission_id, period_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_video_assets (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  title            VARCHAR(200) NOT NULL,
  store_name       VARCHAR(100) NOT NULL,
  duration_ms      INT UNSIGNED NOT NULL,
  hls_url          VARCHAR(500) NULL,                    -- 재생 경로 (예: /video_clips/intro.mp4). 서명 URL은 이후 단계
  content_hash     CHAR(64)     NOT NULL,
  campaign_id      VARCHAR(36)  NULL,
  status           ENUM('UPLOADED','READY','PUBLISHED','BLOCKED') NOT NULL DEFAULT 'UPLOADED',
  rights_expire_at DATETIME(3)  NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_content_hash (content_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_video_sessions (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  video_id         VARCHAR(36)  NOT NULL,
  last_seq         INT UNSIGNED NOT NULL DEFAULT 0,
  last_state       VARCHAR(16)  NOT NULL DEFAULT 'paused',
  last_position_ms INT UNSIGNED NOT NULL DEFAULT 0,
  last_seen_at     DATETIME(3)  NOT NULL,
  ended            TINYINT(1)   NOT NULL DEFAULT 0,
  KEY ix_user_active (user_id, ended)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_video_watch_intervals (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  video_id         VARCHAR(36)  NOT NULL,
  start_ms         INT UNSIGNED NOT NULL,
  end_ms           INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, video_id, start_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_daily_reward_counters (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kst_date         DATE         NOT NULL,
  counter          VARCHAR(32)  NOT NULL,                -- video_units, timer_claims, game_wins
  value            INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kst_date, counter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_coupon_exchange_orders (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id          VARCHAR(32)  NOT NULL,
  cost_points      BIGINT UNSIGNED NOT NULL,
  idempotency_key  VARCHAR(64)  NOT NULL,
  status           ENUM('PENDING','SETTLED','RELEASED','UNKNOWN') NOT NULL DEFAULT 'PENDING',
  external_coupon_id VARCHAR(64) NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_user_idem (user_id, idempotency_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_outbox (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  topic            VARCHAR(64)  NOT NULL,
  payload          JSON         NOT NULL,
  status           ENUM('NEW','SENT','FAILED') NOT NULL DEFAULT 'NEW',
  attempts         INT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_outbox_due (status, next_attempt_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_audit_logs (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor            VARCHAR(64)  NOT NULL,
  action           VARCHAR(64)  NOT NULL,
  target           VARCHAR(128) NOT NULL,
  detail           JSON         NULL,                    -- 토큰·개인정보 기록 금지
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_audit_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 모든 변경 요청의 멱등 처리 (같은 키 + 같은 payload → 저장된 응답, 다른 payload → 409)
CREATE TABLE IF NOT EXISTS kg_idempotency (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idem_key         VARCHAR(64)  NOT NULL,
  route            VARCHAR(100) NOT NULL,
  request_hash     CHAR(64)     NOT NULL,
  status_code      SMALLINT UNSIGNED NOT NULL,
  response_json    MEDIUMTEXT   NOT NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, idem_key),
  KEY ix_idem_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 요청 속도 제한 (사용자·분 단위)
CREATE TABLE IF NOT EXISTS kg_rate_limits (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  window_start     DATETIME     NOT NULL,
  hits             INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 게임 할인권 자체 원장 (코바지갑과 분리, 2026-12-10 결정 D-3). 잔액 + 예약(hold) 상태.
CREATE TABLE IF NOT EXISTS kg_coupon_wallets (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  available        INT          NOT NULL DEFAULT 0,
  held             INT          NOT NULL DEFAULT 0,
  CONSTRAINT chk_coupon_avail CHECK (available >= 0 AND held >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_coupon_holds (
  hold_id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  quantity         INT UNSIGNED NOT NULL,
  state            ENUM('HELD','SETTLED','RELEASED') NOT NULL DEFAULT 'HELD',
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 자체 로그인: 서버가 발급한 게스트 계정 (나중에 까까바 회원과 연결)
CREATE TABLE IF NOT EXISTS kg_accounts (
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  kind             ENUM('GUEST','KAKKABA') NOT NULL DEFAULT 'GUEST',
  linked_member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, -- 까까바 회원 UUID (연동 후)
  token_version    INT UNSIGNED NOT NULL DEFAULT 1,                    -- 올리면 기존 쿠키 무효
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_linked (linked_member_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
