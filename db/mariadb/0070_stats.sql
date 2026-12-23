-- 통계(스위치 stats). 누가 봤는지는 남기지 않고 수만 남긴다. 새 표만 만들고 기존 표는 건드리지 않는다.
-- 0065~0069는 통합 스레드(추천·광고줄) 자리로 비워 둔다.

-- 회원이 스스로 넣고 동의한 것만. 광고 타겟 고르기도 이 표를 함께 쓴다(같은 내용의 표를 또 만들지 않는다)
CREATE TABLE kg_people (
  uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  agreed_ms BIGINT NULL,                 -- 아래 세 가지 가운데 하나라도 동의해 둔 상태면 마지막 동의 시각, 모두 거두면 NULL
  sex ENUM('f','m') NULL, sex_ms BIGINT NULL,             -- *_ms = 항목마다 동의한 시각. 거두면 값과 함께 바로 NULL
  born SMALLINT UNSIGNED NULL, born_ms BIGINT NULL,       -- 태어난 해. 만 14세가 안 된 사람은 받지 않는다
  region VARCHAR(10) NULL, region_ms BIGINT NULL,         -- 시·도까지만
  bday CHAR(5) CHARACTER SET ascii COLLATE ascii_bin NULL, -- MM-DD, 생일 쿠폰에 따로 동의한 회원만
  bday_ms BIGINT NULL,
  bday_set_ms BIGINT NULL,               -- 생일을 넣거나 바꾼 때. 1년에 한 번만 바꾸게 하려고 생일을 지워도 1년은 남긴다
  KEY idx_bday (bday)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 지운 날. 하루 한 번만 지우려고 둔다
CREATE TABLE kg_stat_sweep (id TINYINT UNSIGNED NOT NULL PRIMARY KEY, day DATE NOT NULL) ENGINE=InnoDB;
INSERT INTO kg_stat_sweep VALUES (1, '2026-01-01');

-- 같은 사람을 두 번 세지 않으려는 임시 표. 날(달)마다 바뀌는 소금으로 만든 값만 두고, 소금과 함께 지운다
CREATE TABLE kg_stat_salt (
  span CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, -- 2026-12-23 또는 2026-12
  salt BINARY(32) NOT NULL
) ENGINE=InnoDB;
CREATE TABLE kg_stat_seen (
  span CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  who BINARY(16) NOT NULL,
  k BINARY(16) NOT NULL,
  PRIMARY KEY (span, who, k)
) ENGINE=InnoDB;

-- 센 수. sc = 종류와 주인 자리(가게·광고·스토리·게시판)를 섞은 값
CREATE TABLE kg_stat_n (
  sc BINARY(16) NOT NULL,
  what VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day DATE NOT NULL,
  hour TINYINT UNSIGNED NOT NULL,
  target VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  src VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  kind VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  n INT UNSIGNED NOT NULL,
  PRIMARY KEY (sc, what, day, hour, target, src),
  KEY idx_kind (kind, day, what)
) ENGINE=InnoDB;
-- 동의한 회원의 성별·나이대·지역 수(한 달에 한 사람 한 번). 읽을 때 10명 미만 칸을 숨긴다
CREATE TABLE kg_stat_who (
  sc BINARY(16) NOT NULL,
  what VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day DATE NOT NULL,
  dim ENUM('sex','age','region') NOT NULL,
  cell VARCHAR(10) NOT NULL,
  n INT UNSIGNED NOT NULL,
  PRIMARY KEY (sc, what, day, dim, cell)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 주인이 통계를 연 게시판만 센다. 열 때마다 톡 서버가 지금 방장인지 확인하고, 마지막에 연 방장을 적어 둔다
CREATE TABLE kg_stat_rooms (
  room VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  since_ms BIGINT NOT NULL,
  KEY idx_owner (owner_id)
) ENGINE=InnoDB;
CREATE TABLE kg_stat_prefs (
  uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  weekly TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;
-- 광고 두 개 비교: 키워드가 같은 내 광고 두 개를 사람마다 하나씩만 보인다
CREATE TABLE kg_ad_pairs (
  id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  shop_id CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  a CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  b CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  started_ms BIGINT NOT NULL,
  ended_ms BIGINT NULL,
  KEY idx_shop (shop_id, started_ms),
  KEY idx_live (ended_ms)
) ENGINE=InnoDB;
