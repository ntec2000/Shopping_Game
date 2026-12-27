-- 무료 활동 목표와 상품 보관. 시각은 UTC, 날짜 키는 KST.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_goal_teams (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  code CHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  week_start DATE NOT NULL,
  metric ENUM('games','checkins') NOT NULL,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_goal_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_goal_members (
  team_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  active TINYINT UNSIGNED NOT NULL DEFAULT 1,
  joined_at DATETIME(3) NOT NULL,
  contribution SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  active_user CHAR(36) CHARACTER SET ascii COLLATE ascii_bin AS (IF(active = 1, RTRIM(user_id), NULL)) STORED,
  PRIMARY KEY (team_id, user_id),
  UNIQUE KEY uq_goal_active (active_user),
  KEY ix_goal_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_goal_claims (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind ENUM('daily','team') NOT NULL,
  period_key DATE NOT NULL,
  credited SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, kind, period_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_goal_clips (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id VARCHAR(24) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, item_id),
  KEY ix_goal_expiry (user_id, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
