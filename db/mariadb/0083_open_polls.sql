-- 오픈 투표: 주소를 아는 회원이 이름 없이 한 번씩 고르는 투표. 여러 번 실행해도 같다.
-- 표에는 회원 번호를 적지 않는다. voter는 투표마다 다른 salt로 만든 값이고, 투표가 끝나면 salt를 지워 누구의 표인지 알 수 없게 한다.
CREATE TABLE IF NOT EXISTS kg_open_polls (
  id         CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title      VARCHAR(40) NOT NULL,
  note       VARCHAR(200) NOT NULL DEFAULT '',
  options    LONGTEXT NOT NULL CHECK (JSON_VALID(options)),
  salt       CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  ends_at    DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_open_polls_user (user_id, created_at),
  KEY ix_open_polls_end (ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_open_poll_votes (
  poll_id CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  voter   CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  pick    TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (poll_id, voter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
