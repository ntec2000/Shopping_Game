ALTER TABLE kg_store_items ADD detail VARCHAR(500) NOT NULL DEFAULT '', ADD photos_json TEXT NULL;
CREATE TABLE kg_month_plans (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, store_id VARCHAR(16) NOT NULL,
 plan_month CHAR(7) NOT NULL, depositor VARCHAR(40) NOT NULL, prizes VARCHAR(500) NOT NULL,
 amount_won INT NOT NULL, status ENUM('PENDING','APPROVED','REJECTED') DEFAULT 'PENDING',
 created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), decided_at DATETIME(3),
 active_month VARCHAR(7) AS (IF(status='REJECTED',NULL,RTRIM(plan_month))) STORED,
 UNIQUE(store_id,active_month), INDEX(plan_month,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE kg_plan_stock (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, plan_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(40) NOT NULL, kind VARCHAR(12) NOT NULL, remaining INT UNSIGNED NOT NULL, INDEX(plan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE kg_wheel_entries (
 store_id VARCHAR(16), kst_date DATE, user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin,
 slice_id VARCHAR(32) NOT NULL, prize_id BIGINT UNSIGNED NULL, kind VARCHAR(12) NOT NULL, img VARCHAR(255),
 PRIMARY KEY(store_id,kst_date,user_id), UNIQUE(prize_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE kg_haggle (
 id BIGINT PRIMARY KEY, prices TEXT NOT NULL, entries MEDIUMTEXT NOT NULL, tick INT NOT NULL DEFAULT 0,
 winner CHAR(36)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Replace just the v14 policy fields. Preserve feature flags and other overrides.
INSERT IGNORE INTO kg_app_config(config_key,config_value,policy_version) VALUES ('policy','{}','v14');
UPDATE kg_app_config SET config_value=JSON_SET(config_value,
 '$.daily',JSON_EXTRACT('{"total":50000,"caps":{"timer":2000,"video":8000,"mini":4800,"quiz":3000,"auction":4000,"gift":2000,"roulette":4000,"fortune":200,"jackpot":2000,"farm":6000,"mission":600,"invite":3000,"stamp":2000,"health":200,"perk":3000,"code":2000,"cashback":1000,"etc":1000,"lounge":3000}}','$'),
 '$.attendanceRewards',JSON_ARRAY(3000,3000,4000,4000,5000,5000,6000),
 '$.attendanceWeekBonus',70000,
 '$.exchange',JSON_ARRAY(JSON_OBJECT('id','cp-1000','title','까까바 1,000원 할인권','costPoints',1000,'faceValueWon',1000,'validDays',30),
 JSON_OBJECT('id','item-coupon','title','게임 아이템 할인권 1장','costPoints',2000,'faceValueWon',0,'validDays',30))
), policy_version='v14' WHERE config_key='policy';
