-- 입점 쇼핑몰 (docs/API-MALL.md). 재고와 할인권은 가게 행을 잠근 뒤에만 바꾼다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_mall_shops (
  id          CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  owner_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status      ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  note        VARCHAR(200) NOT NULL DEFAULT '',
  data        MEDIUMTEXT   NOT NULL,
  rev         INT UNSIGNED NOT NULL DEFAULT 1,
  reviewed_by VARCHAR(255) NULL,
  reviewed_at DATETIME(3)  NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_owner (owner_id),
  KEY idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_items (
  id          CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id     CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status      ENUM('draft','open','hidden') NOT NULL DEFAULT 'draft',
  data        MEDIUMTEXT   NOT NULL,
  page        MEDIUMTEXT   NOT NULL,
  sold        INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_shop (shop_id),
  KEY idx_open (status, created_at),
  CONSTRAINT fk_mall_item FOREIGN KEY (shop_id) REFERENCES kg_mall_shops (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_claims (
  coupon_id   CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  order_id    CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (coupon_id, user_id),
  KEY idx_user (user_id),
  KEY idx_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_orders (
  id          CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  shop_id     CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  shop_name   VARCHAR(40)  NOT NULL,
  lines_json  MEDIUMTEXT   NOT NULL,
  total       BIGINT UNSIGNED NOT NULL,
  off         BIGINT UNSIGNED NOT NULL DEFAULT 0,
  pickup_at   DATETIME(3)  NOT NULL,
  pickup_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status      ENUM('placed','accepted','ready','picked','canceled','noshow') NOT NULL DEFAULT 'placed',
  memo        VARCHAR(100) NOT NULL DEFAULT '',
  log_json    TEXT         NOT NULL,
  created_at  DATETIME(3)  NOT NULL,
  active_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin AS (IF(status IN ('placed','accepted','ready'), RTRIM(pickup_code), NULL)) PERSISTENT,
  UNIQUE KEY uq_active (shop_id, active_code),
  KEY idx_user (user_id, created_at),
  KEY idx_shop (shop_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_asks (
  id          CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  item_id     CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  text        VARCHAR(500) NOT NULL,
  secret      TINYINT(1)   NOT NULL DEFAULT 0,
  answer      VARCHAR(500) NOT NULL DEFAULT '',
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_item (item_id, created_at),
  KEY idx_user (user_id),
  CONSTRAINT fk_mall_ask FOREIGN KEY (item_id) REFERENCES kg_mall_items (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_reviews (
  order_id    CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id     CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  stars       TINYINT UNSIGNED NOT NULL,
  text        VARCHAR(500) NOT NULL,
  opt         VARCHAR(70)  NOT NULL DEFAULT '',
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (order_id, item_id),
  KEY idx_item (item_id, created_at),
  KEY idx_user (user_id),
  CONSTRAINT fk_mall_review FOREIGN KEY (item_id) REFERENCES kg_mall_items (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_mall_photos (
  file        VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
