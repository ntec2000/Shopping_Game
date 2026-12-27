-- 기존 kg_reports는 리뷰 전용이므로 그대로 두고 커뮤니티 신고를 분리한다.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS kg_community_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  target_id VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kst_date DATE NOT NULL,
  reason VARCHAR(16) NOT NULL,
  detail VARCHAR(300) NOT NULL DEFAULT '',
  status ENUM('open','hidden','actioned','dismissed') NOT NULL DEFAULT 'open',
  memo VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  handled_at DATETIME(3) NULL,
  UNIQUE KEY uq_reporter_target (user_id, kind, target_id),
  KEY ix_daily (user_id, kst_date),
  KEY ix_target_status (kind, target_id, status),
  KEY ix_status (status, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_sanctions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind ENUM('warn','mute','suspend','ban') NOT NULL,
  reason VARCHAR(200) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  until_at DATETIME(3) NULL,
  lifted_at DATETIME(3) NULL,
  KEY ix_user_active (user_id, lifted_at, kind, until_at),
  KEY ix_active (lifted_at, until_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
