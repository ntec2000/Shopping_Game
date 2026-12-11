-- v4: 하루 10,000P 상한(카운터 표 재사용), 할인권 보관함, 까까바 앱 연결 코드
SET NAMES utf8mb4;
ALTER TABLE kg_coupon_exchange_orders
  MODIFY status ENUM('PENDING','SETTLED','RELEASED','UNKNOWN','HELD','ISSUED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS face_value_won INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY IF NOT EXISTS uq_coupon_code (coupon_code);

-- 게임앱이 보여 주는 1회용 연결 코드 (10분). 까까바 서버가 회원 ID와 함께 서명해 보내면 연결된다.
CREATE TABLE IF NOT EXISTS kg_link_codes (
  code        CHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at  DATETIME(3) NOT NULL,
  used_at     DATETIME(3) NULL,
  member_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
