-- 일 줄: 큰 상품·송장 표를 50줄씩 나눠 처리한다. 판매자 화면이 열려 있는 동안 조금씩 진행하고, 닫았다 열면 이어서 한다. 스위치 malljobs
CREATE TABLE IF NOT EXISTS kg_mall_jobs (
  id         CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id    CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  type       VARCHAR(12) NOT NULL,
  rows_json  MEDIUMTEXT NULL,
  total      INT UNSIGNED NOT NULL,
  done       INT UNSIGNED NOT NULL DEFAULT 0,
  ok_count   INT UNSIGNED NOT NULL DEFAULT 0,
  failed_json MEDIUMTEXT NOT NULL,
  state      VARCHAR(10) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_shop (shop_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
