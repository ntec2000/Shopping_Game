-- v4: 하루 한 번 즐길거리(룰렛·선물 상자·오늘의 운세 확인) 결과. 생년월일 같은 운세 입력값은 서버에 저장하지 않는다.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS kg_fun_daily (
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  day         DATE NOT NULL,
  kind        ENUM('roulette','gift','fortune') NOT NULL,
  prize       INT UNSIGNED NOT NULL DEFAULT 0,
  slot        TINYINT UNSIGNED NULL,
  credited    INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, day, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
