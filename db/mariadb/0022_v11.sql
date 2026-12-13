-- v11 최종판: 적립 편의 기능(보너스 코드·오늘의 질문·누락 문의), 서버 오류 기록, 성능 색인.
-- 0021 다음에 실행. kova_* 표는 건드리지 않음.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS kg_bonus_codes (
  code        VARCHAR(16) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  points      INT UNSIGNED NOT NULL,
  max_uses    INT UNSIGNED NOT NULL,
  used        INT UNSIGNED NOT NULL DEFAULT 0,
  expires_on  DATE NOT NULL,
  status      ENUM('ON','OFF') NOT NULL DEFAULT 'ON',
  memo        VARCHAR(60) NOT NULL DEFAULT '',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_bonus_redeems (
  code        VARCHAR(16) CHARACTER SET ascii NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (code, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_polls (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  question     VARCHAR(80) NOT NULL,
  options_json VARCHAR(400) NOT NULL,
  starts_on    DATE NOT NULL,
  ends_on      DATE NOT NULL,
  status       ENUM('ON','OFF') NOT NULL DEFAULT 'ON',
  KEY ix_on (status, starts_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_poll_votes (
  poll_id     BIGINT UNSIGNED NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  choice      TINYINT UNSIGNED NOT NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (poll_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_point_inquiries (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  about        VARCHAR(40) NOT NULL,
  memo         VARCHAR(300) NOT NULL DEFAULT '',
  status       ENUM('OPEN','DONE') NOT NULL DEFAULT 'OPEN',
  answer       VARCHAR(300) NULL,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  answered_at  DATETIME(3) NULL,
  KEY ix_user (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 서버 오류 기록 (개인정보 없이 종류·경로·메시지 앞부분, 30일 지나면 자동 삭제)
CREATE TABLE IF NOT EXISTS kg_error_log (
  id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  kind     VARCHAR(60) NOT NULL,
  path     VARCHAR(120) NOT NULL,
  message  VARCHAR(200) NOT NULL,
  KEY ix_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 성능 색인: 랭킹(기간별 적립 합계)·미니게임 판 수 집계
CREATE INDEX IF NOT EXISTS ix_time_user ON kg_reward_ledger (created_at, user_id, amount);
CREATE INDEX IF NOT EXISTS ix_user_kind_done ON kg_minigame_sessions (user_id, status, kind);
