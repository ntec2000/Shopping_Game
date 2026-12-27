-- 오늘의 포인트: 설정 잠금 → 날짜 잠금 순서. 기본은 비활성.
CREATE TABLE kg_today_points_settings (
 id TINYINT PRIMARY KEY CHECK (id = 1),
 enabled BOOLEAN NOT NULL DEFAULT 0
) ENGINE=InnoDB;
INSERT INTO kg_today_points_settings (id) VALUES (1);

CREATE TABLE kg_today_points_rules (
 effective_day DATE PRIMARY KEY,
 rules_json LONGTEXT NOT NULL CHECK (JSON_VALID(rules_json))
) ENGINE=InnoDB;

CREATE TABLE kg_today_points_days (
 day DATE PRIMARY KEY,
 generated BOOLEAN NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE kg_today_points (
 day DATE NOT NULL,
 id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 points SMALLINT UNSIGNED NOT NULL CHECK (points <= 1000),
 hot BOOLEAN NOT NULL,
 PRIMARY KEY (day, id),
 FOREIGN KEY (day) REFERENCES kg_today_points_days(day)
) ENGINE=InnoDB;

CREATE TABLE kg_today_points_fixed (
 day DATE NOT NULL,
 id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 points SMALLINT UNSIGNED NOT NULL CHECK (points <= 1000),
 hot BOOLEAN NOT NULL,
 PRIMARY KEY (day, id),
 FOREIGN KEY (day) REFERENCES kg_today_points_days(day)
) ENGINE=InnoDB;
