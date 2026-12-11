-- v5: 매장 광고 포인트 (회원 포인트와 완전히 따로, 현금으로 못 바꿈). 1P = 1원.
-- 흐름: 관리자가 주문 등록(입금 대기) → 계좌 입금 확인 → 관리자가 "입금 확인" → 광고 포인트 적립 → 홍보 기간에 사용.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_ad_orders (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id     VARCHAR(16)  NOT NULL,
  amount_won   INT UNSIGNED NOT NULL,
  points       INT UNSIGNED NOT NULL,
  depositor    VARCHAR(40)  NOT NULL,
  memo         VARCHAR(200) NULL,
  status       ENUM('REQUESTED','PAID','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
  created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  decided_at   DATETIME(3)  NULL,
  KEY idx_store (store_id, created_at),
  KEY idx_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_ad_ledger (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  store_id    VARCHAR(16)  NOT NULL,
  delta       INT          NOT NULL,
  kind        ENUM('DEPOSIT','SPEND','ADJUST') NOT NULL,
  ref         VARCHAR(40)  NOT NULL,
  memo        VARCHAR(200) NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_ref (ref),
  KEY idx_store (store_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE kg_stores ADD COLUMN IF NOT EXISTS promo_until DATETIME NULL AFTER promo;
