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
-- After migration run apps/api-php/bin/backfill-coupon-names.php once.
