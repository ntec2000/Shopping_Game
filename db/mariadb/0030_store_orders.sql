-- 매장 결제 픽업 예약. 상품·매장 이름과 금액은 주문 당시 값으로 남긴다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_store_orders (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  store_id VARCHAR(16) NOT NULL,
  store_name VARCHAR(40) NOT NULL,
  lines_json JSON NOT NULL,
  total BIGINT UNSIGNED NOT NULL,
  pickup_at DATETIME(3) NOT NULL,
  pickup_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status ENUM('placed','accepted','ready','picked','canceled','noshow') NOT NULL DEFAULT 'placed',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  active_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin
    AS (IF(status IN ('placed','accepted','ready'), RTRIM(pickup_code), NULL)) STORED,
  UNIQUE KEY uq_store_pickup (store_id, active_code),
  KEY idx_user_status (user_id, status),
  KEY idx_user_created (user_id, created_at, id),
  KEY idx_store_created (store_id, created_at, id),
  KEY idx_status_created (status, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
