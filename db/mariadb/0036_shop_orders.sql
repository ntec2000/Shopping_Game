-- API-ORDERS.md. 기존 매장 픽업 및 입점 쇼핑몰 주문과 분리한다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_talk_shops (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  room VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(100) NOT NULL,
  biz VARCHAR(40) NOT NULL,
  created_ms BIGINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_room (room),
  KEY idx_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_shop_orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shop_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  buyer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipient_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  channel ENUM('delivery','parcel','pickup','visit','gift','trip','quote') NOT NULL,
  state ENUM('placed','accepted','rejected','canceled','cooking','shipped','done','returning','refunded') NOT NULL DEFAULT 'placed',
  lines_json MEDIUMTEXT NOT NULL CHECK (JSON_VALID(lines_json)),
  tip BIGINT UNSIGNED NOT NULL DEFAULT 0,
  total BIGINT UNSIGNED NOT NULL,
  refunded BIGINT UNSIGNED NOT NULL DEFAULT 0,
  at_ms BIGINT UNSIGNED NULL,
  until_ms BIGINT UNSIGNED NULL,
  carrier VARCHAR(60) NULL,
  parcel_no VARCHAR(80) NULL,
  created_ms BIGINT UNSIGNED NOT NULL,
  updated_ms BIGINT UNSIGNED NOT NULL,
  done_ms BIGINT UNSIGNED NULL,
  KEY idx_buyer_page (buyer_id, id),
  KEY idx_buyer_waiting (buyer_id, state),
  KEY idx_shop_page (shop_id, id),
  KEY idx_shop_day (shop_id, created_ms),
  KEY idx_month (created_ms),
  KEY idx_retention (updated_ms),
  CONSTRAINT fk_shop_orders_shop FOREIGN KEY (shop_id) REFERENCES kg_talk_shops (id),
  CHECK (refunded <= total),
  CHECK (until_ms IS NULL OR at_ms IS NULL OR until_ms >= at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_shop_order_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  at_ms BIGINT UNSIGNED NOT NULL,
  actor ENUM('buyer','seller','admin','system') NOT NULL,
  actor_id VARCHAR(255) COLLATE utf8mb4_bin NULL,
  action VARCHAR(32) NOT NULL,
  reason VARCHAR(255) NULL,
  KEY idx_history (order_id, id),
  CONSTRAINT fk_shop_log_order FOREIGN KEY (order_id) REFERENCES kg_shop_orders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 직접 수정·삭제는 막고 보관 기간이 끝나면 주문과 함께 제거한다.
CREATE TRIGGER IF NOT EXISTS kg_shop_log_no_update BEFORE UPDATE ON kg_shop_order_log
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order history is append only';
CREATE TRIGGER IF NOT EXISTS kg_shop_log_no_delete BEFORE DELETE ON kg_shop_order_log
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order history is append only';
