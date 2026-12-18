-- 프로필·등급·꾸미기(포인트로 구매)·포인트 선물 (v15). 기존 표는 바꾸지 않는다.
SET NAMES utf8mb4;

-- 프로필: 한 줄 소개, 대표 그림(이모지), 배경 테마, 붙여 둔 꾸미기(쉼표로 최대 6개)
CREATE TABLE IF NOT EXISTS kg_profiles (
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  bio        VARCHAR(60) NULL,
  avatar     VARCHAR(16) NULL,
  theme      VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'plain',
  shown      VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 포인트로 산 꾸미기 (원장에는 decor:{id} 로 차감)
CREATE TABLE IF NOT EXISTS kg_profile_items (
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id    VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  points     INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 포인트 선물 기록 (원장에는 gift:out / gift:in 으로 남는다)
CREATE TABLE IF NOT EXISTS kg_gifts (
  id          CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  from_user   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  to_user     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount      INT UNSIGNED NOT NULL,
  memo        VARCHAR(40) NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_from (from_user, created_at),
  KEY ix_to (to_user, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
