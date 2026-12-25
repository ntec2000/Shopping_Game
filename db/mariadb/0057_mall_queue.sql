-- 가게 줄서기(1:1). 줄 선 사람은 가게 주인과 자기 자신만 안다. 이름·전화는 두지 않는다. 운영 승인 전에는 스위치 mallqueue가 꺼져 있다
CREATE TABLE IF NOT EXISTS kg_mall_queue (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  shop_id    CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day        DATE NOT NULL,
  no         SMALLINT UNSIGNED NOT NULL,
  party      TINYINT UNSIGNED NOT NULL,
  status     ENUM('waiting','called','seated','left','skipped') NOT NULL DEFAULT 'waiting',
  created_at DATETIME(3) NOT NULL,
  called_at  DATETIME(3) NULL,
  active_user CHAR(36) CHARACTER SET ascii COLLATE ascii_bin AS (IF(status IN ('waiting','called'), RTRIM(user_id), NULL)) PERSISTENT,
  UNIQUE KEY uq_no (shop_id, day, no),
  UNIQUE KEY uq_active (shop_id, active_user),
  KEY idx_shop (shop_id, day, status),
  KEY idx_user (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
