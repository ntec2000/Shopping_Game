-- 추천 카드 집계·정액 포인트 봉투. 기존 표는 바꾸지 않는다.
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS kg_ctx_catalog (
  id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  entry JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO kg_ctx_catalog (id, entry) VALUES
('food-donkatsu', '{"id":"food-donkatsu","kind":"info","topic":"food","words":["돈가스","돈까스","카츠","tonkatsu"],"title":"근처 돈가스 매장","sub":"오늘 할인권 쓸 수 있는 곳","emoji":"🍽️","route":"#/stores?q=돈가스"}'),
('movie-week', '{"id":"movie-week","kind":"info","topic":"movie","words":["영화","극장","시사회","movie"],"title":"이번 주 영화·공연","sub":"내 동네 상영·행사","emoji":"🎬","route":"#/events?q=영화"}'),
('auction-live', '{"id":"auction-live","kind":"info","topic":"auction","words":["경매","흥정","싸게"],"title":"지금 진행 중인 경매","emoji":"🔨","route":"#/live"}');

CREATE TABLE IF NOT EXISTS kg_ctx_sent (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kst_date DATE NOT NULL,
  PRIMARY KEY (user_id, kst_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_ctx_impressions (
  card_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kst_date DATE NOT NULL,
  shown BIGINT UNSIGNED NOT NULL,
  clicked BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (card_id, kst_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_envelopes (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  from_user CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount INT UNSIGNED NOT NULL,
  share_count TINYINT UNSIGNED NOT NULL,
  each_amount INT UNSIGNED NOT NULL,
  opened TINYINT UNSIGNED NOT NULL DEFAULT 0,
  memo VARCHAR(30) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  refunded_at DATETIME(3) NULL,
  refund_amount INT UNSIGNED NOT NULL DEFAULT 0,
  KEY ix_from (from_user, created_at),
  KEY ix_expiry (refunded_at, expires_at, id),
  KEY ix_from_expiry (from_user, refunded_at, expires_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kg_envelope_opens (
  envelope_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (envelope_id, user_id),
  KEY ix_receiver (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
