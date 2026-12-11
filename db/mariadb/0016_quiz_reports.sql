-- v6: 퀴즈 문제 신고. 한 사람은 한 문제를 한 번만 신고. 서로 다른 사람 신고가 quizBank.autoHideReports(기본 5)에 닿으면 문제를 자동으로 끈다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_quiz_reports (
  question_id INT UNSIGNED NOT NULL,
  user_id     CHAR(36)     NOT NULL,
  reason      VARCHAR(16)  NOT NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (question_id, user_id),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
