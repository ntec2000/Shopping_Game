CREATE TABLE IF NOT EXISTS kg_return_reviews (
 seq BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 source ENUM('talk','mall') NOT NULL, order_ref VARCHAR(32) CHARACTER SET ascii NOT NULL,
 cycle BIGINT UNSIGNED NOT NULL, actor CHAR(36) CHARACTER SET ascii NOT NULL,
 reason VARCHAR(200) NOT NULL, at_ms BIGINT UNSIGNED NOT NULL,
 UNIQUE KEY once_per_request(source,order_ref,cycle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS kg_coupon_names (
 coupon_id CHAR(20) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 shop_id CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 title VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO kg_coupon_names(coupon_id,shop_id,title)
 SELECT j.cid,s.id,j.title FROM kg_mall_shops s,
 JSON_TABLE(s.data,'$.coupons[*]' COLUMNS(cid VARCHAR(20) PATH '$.id', title VARCHAR(255) PATH '$.title')) j
 ON DUPLICATE KEY UPDATE title=VALUES(title);
