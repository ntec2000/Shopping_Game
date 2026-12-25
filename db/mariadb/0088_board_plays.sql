-- 전략 보드게임: 서버가 정한 씨앗. 회원마다 게임 하나에 한 줄이고, 끝난 판을 확인하면 지운다. 기보는 저장하지 않는다. 여러 번 실행해도 같다.
-- 되돌리기: DROP TABLE kg_board_plays;
CREATE TABLE IF NOT EXISTS kg_board_plays (
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  game       VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id         CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seed       INT UNSIGNED NOT NULL,
  started_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, game)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
