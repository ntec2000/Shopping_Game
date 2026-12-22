-- 광고 자리 예약판: 가게가 날짜를 골라 맨 위 띠 광고 자리를 신청하고, 관리자가 승인하면 그날 보인다. 하루 3자리. 돈·포인트를 받지 않는다(셈은 정산표에서). 스위치 adslots
CREATE TABLE IF NOT EXISTS kg_ad_slots (
  id        CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id   CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day       DATE NOT NULL,
  title     VARCHAR(40) NOT NULL,
  body      VARCHAR(80) NOT NULL,
  state     VARCHAR(12) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_day (day, state),
  KEY idx_shop (shop_id, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
