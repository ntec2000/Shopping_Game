-- 화투(맞고·고스톱·코이코이) 지금 판과 전적. 회원·게임마다 한 줄이고, 포인트·돈과 이어지지 않는다. 여러 번 실행해도 같다.
CREATE TABLE IF NOT EXISTS kg_hwatu (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  game        VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  match_id    CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  level       TINYINT UNSIGNED NOT NULL,
  deck        VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  done        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  first       TINYINT UNSIGNED NOT NULL DEFAULT 0,
  mult        TINYINT UNSIGNED NOT NULL DEFAULT 1,
  plays       INT UNSIGNED NOT NULL DEFAULT 0,
  wins        INT UNSIGNED NOT NULL DEFAULT 0,
  draws       INT UNSIGNED NOT NULL DEFAULT 0,
  streak      INT UNSIGNED NOT NULL DEFAULT 0,
  best_streak INT UNSIGNED NOT NULL DEFAULT 0,
  best_points INT UNSIGNED NOT NULL DEFAULT 0,
  marks       LONGTEXT NOT NULL DEFAULT '{}' CHECK (JSON_VALID(marks)),
  recent      LONGTEXT NOT NULL DEFAULT '[]' CHECK (JSON_VALID(recent)),
  PRIMARY KEY (user_id, game)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
