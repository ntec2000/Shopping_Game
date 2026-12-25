-- 월정액 회원 관리(스위치 membership, 결제는 pay). 회원 자격은 지금처럼 결제 장부(kg_charged)로만 생긴다.
ALTER TABLE kg_members ADD quit_ms BIGINT NULL; -- 해지를 누른 때. 낸 기간 끝까지는 그대로 쓴다
CREATE TABLE kg_member_perks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind ENUM('win','coupon') NOT NULL,    -- 낙찰 뒤 추가 할인, 회원 전용 할인권
  ref CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(80) NOT NULL,
  saved BIGINT UNSIGNED NOT NULL,
  at_ms BIGINT NOT NULL,
  UNIQUE KEY uq_ref (kind, ref),
  KEY idx_uid (uid, at_ms),
  KEY idx_at (at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
