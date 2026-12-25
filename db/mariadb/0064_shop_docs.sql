-- 가게 사업자등록증 사진 (features.shopdocs, 기본 꺼짐). 사진은 암호화 파일로 웹 폴더 밖에 두고, 이 표에는 파일 이름과 날짜만 둔다.
-- 가게 하나에 한 장. 기한(expires_ms)이 지나면 앱이 읽지 않고, 한 시간마다 20개씩 지운다.
CREATE TABLE IF NOT EXISTS kg_shop_docs (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_ms BIGINT UNSIGNED NOT NULL,
  checked_ms BIGINT UNSIGNED NULL DEFAULT NULL,
  expires_ms BIGINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_shop (shop_id),
  KEY idx_owner (owner_id),
  KEY idx_expires (expires_ms),
  KEY idx_file (file)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
