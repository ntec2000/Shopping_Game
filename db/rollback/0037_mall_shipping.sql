-- 배송 주문이 생기기 전 시험 사본 전용
ALTER TABLE kg_mall_orders
 DROP COLUMN shipping_json,
 MODIFY pickup_at DATETIME(3) NOT NULL,
 MODIFY pickup_code CHAR(4) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 MODIFY status ENUM('placed','accepted','ready','picked','canceled','noshow') NOT NULL DEFAULT 'placed';
