-- 소비 % 보상 원장(스위치 referralcash, 기본 꺼짐). 기록과 관리자 화면까지만: 돈을 주는 길은 없다.
-- 내가 추천한 사람(한 단계만)이 쇼핑몰에서 결제하면 (결제액 - 배송비) × 비율을 적고, 환불되면 같은 비율·추천인으로 음수 줄을 넣는다(전부 환불되면 합이 정확히 0).
-- event_key = 결제 번호 + 그때까지 환불액 + 자리. 같은 사건을 두 번 적지 않는다. '보류'는 due_ms로 볼 때 계산한다.
-- 탈퇴하면 buyer_id·referrer_id를 줄마다 새 무작위 번호로 바꾼다(합계는 남는다).
CREATE TABLE IF NOT EXISTS kg_ref_cash (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_key   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  pay_id      CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  buyer_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  referrer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slot        TINYINT UNSIGNED NOT NULL,
  pct         TINYINT UNSIGNED NOT NULL,
  base        BIGINT NOT NULL,
  amount      BIGINT NOT NULL,
  due_ms      BIGINT NOT NULL,
  created_ms  BIGINT NOT NULL,
  UNIQUE KEY uq_event (event_key),
  KEY ix_pay (pay_id, slot),
  KEY ix_referrer (referrer_id, created_ms),
  KEY ix_buyer (buyer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
