-- 0036은 톡 가게 주문. 기존 주문은 매장 수령으로 유지한다.
ALTER TABLE kg_mall_orders
  ADD COLUMN IF NOT EXISTS shipping_json TEXT NULL CHECK (shipping_json IS NULL OR JSON_VALID(shipping_json)),
  MODIFY pickup_at DATETIME(3) NULL,
  MODIFY pickup_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin NULL,
  MODIFY status ENUM('placed','accepted','ready','picked','canceled','noshow','shipped','delivered','returning','exchanging','returned') NOT NULL DEFAULT 'placed';
