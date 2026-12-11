-- v4: 30분마다 열리는 실시간 경매 (모두 같은 회차를 본다). AI 참가자는 회차 번호로 정해지는 수치라 표에 넣지 않는다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_live_rounds (
  id              CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, -- KST 시작 시각 YYYYMMDDHHmm
  starts_at       DATETIME(3) NOT NULL,
  item_id         VARCHAR(40) NOT NULL,
  winner_kind     ENUM('USER','AI') NULL,
  winner_user_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  win_price       INT UNSIGNED NULL,
  won_at          DATETIME(3) NULL,
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 사전 신청·입장 (사용자당 회차 1줄)
CREATE TABLE IF NOT EXISTS kg_live_entries (
  round_id        CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (round_id, user_id),
  KEY ix_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
