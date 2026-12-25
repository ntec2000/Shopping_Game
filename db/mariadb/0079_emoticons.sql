-- 이모티콘 샵(스위치 emoticon): 회원이 포인트로 받은 유료 세트. 무료 세트는 앱에만 있고 여기 적지 않는다.
-- 원장에는 decor:emo-… 로 차감된다(포인트 현황의 '아이템'). 선물이면 from_user에 보낸 회원이 남고, 그 회원이 탈퇴하면 비운다.
CREATE TABLE IF NOT EXISTS kg_emoticons (
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  set_id     VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  points     INT UNSIGNED NOT NULL,
  from_user  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, set_id),
  KEY ix_emoticons_from (from_user, created_at),
  KEY ix_emoticons_new (created_at, set_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
