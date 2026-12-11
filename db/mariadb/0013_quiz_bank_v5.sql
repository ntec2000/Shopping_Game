-- v5: 상식 퀴즈 문제 은행 (scripts/gen-quiz.py가 만든 파일, 직접 고치지 말고 스크립트를 고쳐서 다시 만드세요)
-- 0010 다음에 실행. 그림(media) 칸 추가. 자동 문제(번호 1~999999)만 바꾸고, 관리자가 추가한 문제(1000000번부터)는 그대로 둔다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_quiz_questions (
  id INT UNSIGNED NOT NULL PRIMARY KEY, category VARCHAR(20) NOT NULL, question VARCHAR(200) NOT NULL,
  answer VARCHAR(80) NOT NULL, wrong1 VARCHAR(80) NOT NULL, wrong2 VARCHAR(80) NOT NULL, wrong3 VARCHAR(80) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1, KEY ix_cat (category, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_quiz_runs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  category VARCHAR(20) NOT NULL, items JSON NOT NULL, answered TINYINT UNSIGNED NOT NULL DEFAULT 0, correct TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), finished_at DATETIME(3) NULL, KEY ix_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_quiz_stats (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, category VARCHAR(20) NOT NULL,
  answered INT UNSIGNED NOT NULL DEFAULT 0, correct INT UNSIGNED NOT NULL DEFAULT 0, best TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE kg_quiz_questions ADD COLUMN IF NOT EXISTS media VARCHAR(60) NULL AFTER wrong3;
DELETE FROM kg_quiz_questions WHERE id < 1000000;
-- 문제는 0013_quiz_part01.sql 부터 번호 순서대로 이어서 실행하세요 (파일 하나가 약 1.5MB).
