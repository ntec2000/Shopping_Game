-- 가게 직원: 가게 주인이 톡 아이디로 정한 사람이 주문 접수·준비·건넴만 처리한다. 누가 무엇을 했는지 남긴다(1년). 스위치 mallstaff
CREATE TABLE IF NOT EXISTS kg_mall_staff_log (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  shop_id   CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  order_id  CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  action    VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_shop (shop_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
