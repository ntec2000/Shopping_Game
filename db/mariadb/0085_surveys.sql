-- 앱 전체 설문: 주소를 아는 회원이 이름 없이 답하는 설문. 여러 번 실행해도 같다.
-- 답에는 회원 번호를 적지 않는다. voter는 설문마다 다른 salt로 만든 값이고, 설문이 끝나면 salt를 지워 누구의 답인지 알 수 없게 한다.
CREATE TABLE IF NOT EXISTS kg_surveys (
  id         CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title      VARCHAR(40) NOT NULL,
  note       VARCHAR(200) NOT NULL DEFAULT '',
  questions  LONGTEXT NOT NULL CHECK (JSON_VALID(questions)),
  salt       CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  ends_at    DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_surveys_user (user_id, created_at),
  KEY ix_surveys_end (ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_survey_answers (
  survey_id CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  voter     CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  answers   LONGTEXT NOT NULL CHECK (JSON_VALID(answers)),
  PRIMARY KEY (survey_id, voter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
