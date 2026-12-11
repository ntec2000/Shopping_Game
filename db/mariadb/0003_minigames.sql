-- 미니게임(카드 뒤집기·상품 격파 슈팅) 세션. 판정에 필요한 배치·출현표는 서버에만 있고, 결과는 서버가 계산한다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_minigame_sessions (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind         ENUM('memory','shoot') NOT NULL,
  store_id     VARCHAR(16)  NULL,
  state_json   MEDIUMTEXT   NOT NULL,
  status       ENUM('ACTIVE','DONE','EXPIRED') NOT NULL DEFAULT 'ACTIVE',
  started_at   DATETIME(3)  NOT NULL,
  finished_at  DATETIME(3)  NULL,
  reward       INT UNSIGNED NOT NULL DEFAULT 0,
  KEY idx_user_status (user_id, kind, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
