-- 추천인 1:2 (스위치 referral2). 회원 한 명에게 추천인 자리 두 개(1·2). 관계는 지우지 않고 '풀림'(released_ms)으로만 둔다.
-- 탈퇴하면 그 사람 쪽 아이디만 줄마다 새 무작위 번호로 바꾼다(Withdraw, PHP의 random_bytes). 줄을 지우면 추천인 한도(30명·하루 10명)가 다시 비기 때문.
CREATE TABLE IF NOT EXISTS kg_referrals (
  member_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slot        TINYINT UNSIGNED NOT NULL,                 -- 1: 가입 때 초대(기존 kg_invites), 2: 가입 뒤 둘째
  referrer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_ms  BIGINT NOT NULL,
  credited_ms BIGINT NULL,                               -- 환영 포인트를 준 때. 한 번 주면 다시 주지 않는다
  released_ms BIGINT NULL,                               -- 풀림(누가 풀었는지는 kg_admin_audit에만)
  PRIMARY KEY (member_id, slot),
  UNIQUE KEY uq_pair (member_id, referrer_id),
  KEY ix_ref (referrer_id, created_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 기존 초대를 1번 자리로 한 번만 옮긴다(포인트는 이미 받았으므로 credited_ms를 채운다).
-- created_at은 UTC로 저장돼 있어 세션 시간대와 상관없게 1970-01-01부터의 차이로 바꾼다(UNIX_TIMESTAMP는 세션 시간대를 탄다).
-- 이미 탈퇴한 사람은 무작위 값(SHA2로 섞어 시각·서버 번호가 드러나지 않게, 이 DB 판에는 RANDOM_BYTES가 없음)으로 넣고 풀림으로 둔다.
-- 표시 줄(referrals.backfill)이 있으면 다시 돌려도 아무것도 하지 않는다: 탈퇴로 바꾼 번호가 옛 번호로 되살아나지 않게.
INSERT IGNORE INTO kg_referrals (member_id, slot, referrer_id, created_ms, credited_ms, released_ms)
  SELECT IF(COALESCE(m.token_version, 1) = 0, CONVERT(SUBSTR(SHA2(CONCAT(UUID(), RAND(), RAND(), i.invitee_id), 256), 1, 36) USING ascii) COLLATE ascii_bin, i.invitee_id), 1,
         IF(COALESCE(r.token_version, 1) = 0, CONVERT(SUBSTR(SHA2(CONCAT(UUID(), RAND(), RAND(), i.inviter_id), 256), 1, 36) USING ascii) COLLATE ascii_bin, i.inviter_id),
         TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', i.created_at) DIV 1000,
         TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', i.created_at) DIV 1000,
         IF(COALESCE(m.token_version, 1) = 0 OR COALESCE(r.token_version, 1) = 0, TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', UTC_TIMESTAMP(3)) DIV 1000, NULL)
  FROM kg_invites i
  LEFT JOIN kg_accounts m ON m.user_id = i.invitee_id
  LEFT JOIN kg_accounts r ON r.user_id = i.inviter_id
  WHERE NOT EXISTS (SELECT 1 FROM kg_app_config WHERE config_key = 'referrals.backfill');
INSERT IGNORE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('referrals.backfill', '1', '0065');
