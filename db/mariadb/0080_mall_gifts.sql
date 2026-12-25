-- 기프트 샵(스위치 giftshop): 회원이 쇼핑몰 상품을 다른 회원에게 선물한다. 받는 사람이 받기를 눌러야 kg_mall_orders에 주문이 생긴다.
-- 보낼 때 상품 재고를 빼 두고, 거절·취소·만료·가게 취소 가운데 하나에서 한 번만 되돌린다(state를 waiting에서 바꾼 쪽만 되돌린다).
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_mall_gifts (
  id          CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  sender      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipient   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  shop_id     CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  shop_name   VARCHAR(100) NOT NULL,
  item_id     CHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_json   TEXT NOT NULL,
  goods       INT UNSIGNED NOT NULL,
  ship        INT UNSIGNED NOT NULL,
  card        VARCHAR(80) NOT NULL DEFAULT '',
  state       ENUM('waiting','accepted','declined','canceled','expired') NOT NULL DEFAULT 'waiting',
  order_id    CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_ms  BIGINT UNSIGNED NOT NULL,
  until_ms    BIGINT UNSIGNED NOT NULL,
  done_ms     BIGINT UNSIGNED NULL,
  UNIQUE KEY uq_order (order_id),
  KEY ix_recipient (recipient, created_ms),
  KEY ix_sender (sender, created_ms),
  KEY ix_shop (shop_id, state),
  KEY ix_until (state, until_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 선물을 받지 않겠다고 한 회원
CREATE TABLE IF NOT EXISTS kg_mall_gift_off (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 선물로 생긴 주문. 받는 사람의 첫 주문·누적 금액·단골 횟수에는 넣지 않는다
ALTER TABLE kg_mall_orders ADD COLUMN IF NOT EXISTS gift_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL;
