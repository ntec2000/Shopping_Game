-- 탈퇴 이유: 누가 썼는지 남기지 않는다. 고른 이유와 짧은 글, 날짜만 1년 동안 둔다. 여러 번 실행해도 같다.
CREATE TABLE IF NOT EXISTS kg_leave_reasons (
  id     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  why    VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  note   VARCHAR(200) NOT NULL DEFAULT '',
  day    DATE NOT NULL,
  PRIMARY KEY (id),
  KEY ix_leave_day (day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
