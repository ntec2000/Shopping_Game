-- v4: 관리자 페이지 (/reward/admin/). 모든 관리자 동작 기록 + 광고·공지 관리 표
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_admin_audit (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ip_hash     CHAR(16) CHARACTER SET ascii NOT NULL,          -- IP 원문 대신 해시 앞부분
  action      VARCHAR(40) NOT NULL,
  ok          TINYINT(1) NOT NULL DEFAULT 1,
  detail      JSON NULL,
  KEY ix_at (at), KEY ix_ip (ip_hash, action, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_ads (
  id          VARCHAR(40) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  slot        ENUM('top','bottom','popup') NOT NULL,
  label       VARCHAR(12) NULL,
  title       VARCHAR(60) NOT NULL,
  body        VARCHAR(160) NULL,
  href        VARCHAR(300) NULL,
  cta         VARCHAR(16) NULL,
  tone        ENUM('purple','mint','ink') NULL,
  active      TINYINT(1) NOT NULL DEFAULT 1,
  starts_at   DATETIME NULL,
  ends_at     DATETIME NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
