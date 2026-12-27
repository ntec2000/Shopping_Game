-- 무료 이색 경매. 시각은 UTC, 보상 날짜는 KST. 재실행해도 회차를 덮어쓰지 않는다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_auction2_rounds (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  mode ENUM('sealed','unique','candy') NOT NULL,
  item_id VARCHAR(36) NOT NULL,
  start_price BIGINT UNSIGNED NOT NULL,
  win_points INT UNSIGNED NOT NULL,
  starts_at DATETIME(3) NOT NULL,
  window_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NOT NULL,
  latest_at DATETIME(3) NOT NULL,
  nonce CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  commitment CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('live','ended') NOT NULL DEFAULT 'live',
  winner_member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  win_price BIGINT UNSIGNED NULL,
  awarded_points INT UNSIGNED NOT NULL DEFAULT 0,
  KEY idx_mode_history (mode, status, ends_at, id),
  KEY idx_winner (winner_member_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_auction2_slots (
  mode ENUM('sealed','unique','candy') NOT NULL PRIMARY KEY,
  round_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO kg_auction2_slots (mode) VALUES ('sealed'),('unique'),('candy');
CREATE TABLE IF NOT EXISTS kg_auction2_bids (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  round_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  amount BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_round (round_id, id),
  KEY idx_member_rate (member_id, created_at),
  KEY idx_member_round (member_id, round_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kg_auction2_awards (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kst_date DATE NOT NULL,
  round_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (user_id, kst_date),
  UNIQUE KEY uq_round (round_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
