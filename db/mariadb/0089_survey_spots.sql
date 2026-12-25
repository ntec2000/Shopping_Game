-- 앱 안 설문 카드: 관리자가 고른 설문과 보일 자리·기간. 0085 다음에 넣는다. 여러 번 실행해도 같다.
-- 되돌리기: DROP TABLE kg_survey_spots;
CREATE TABLE IF NOT EXISTS kg_survey_spots (
  spot      ENUM('home','mall','game') NOT NULL,
  survey_id CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  starts_at DATETIME(3) NOT NULL,
  ends_at   DATETIME(3) NOT NULL,
  PRIMARY KEY (spot, survey_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
