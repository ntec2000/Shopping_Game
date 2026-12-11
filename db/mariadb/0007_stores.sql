-- 매장 직접 등록 (매장·상품·사진 → 게임 반영) + 쉬운 게임 5종 세션 종류.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_stores (
  id          VARCHAR(16)  NOT NULL PRIMARY KEY,
  owner_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name        VARCHAR(40)  NOT NULL,
  type        VARCHAR(20)  NOT NULL,
  intro       VARCHAR(200) NULL,
  hue         SMALLINT UNSIGNED NOT NULL DEFAULT 260,
  status      ENUM('PENDING','APPROVED','HIDDEN') NOT NULL DEFAULT 'PENDING',
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_owner (owner_id),
  KEY idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_store_items (
  id          VARCHAR(24)  NOT NULL PRIMARY KEY,
  store_id    VARCHAR(16)  NOT NULL,
  name        VARCHAR(40)  NOT NULL,
  price       INT UNSIGNED NOT NULL,
  img         VARCHAR(120) NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_store (store_id),
  CONSTRAINT fk_item_store FOREIGN KEY (store_id) REFERENCES kg_stores (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE kg_minigame_sessions MODIFY kind VARCHAR(16) NOT NULL;
