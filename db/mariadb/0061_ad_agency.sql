-- 광고 대행 신청: 가게가 신청하면 관리자가 확인하고 진행 상태를 바꾼다. 돈을 받지 않는다. 스위치 adagency
CREATE TABLE IF NOT EXISTS kg_ad_agency (
  id         CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id    CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  goal       VARCHAR(10) NOT NULL,
  memo       VARCHAR(500) NOT NULL,
  state      VARCHAR(10) NOT NULL,
  note       VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_shop (shop_id, created_at),
  KEY idx_state (state, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
