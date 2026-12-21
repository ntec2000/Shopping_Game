CREATE TABLE kg_reward_policy (
 id TINYINT PRIMARY KEY CHECK(id=1),points INT NOT NULL CHECK(points BETWEEN 0 AND 100),
 daily_limit INT NOT NULL CHECK(daily_limit BETWEEN 0 AND 10)
);
INSERT INTO kg_reward_policy VALUES(1,10,10);
ALTER TABLE kg_ad_views ADD awarded INT NULL, ADD INDEX idx_ad_days(day_kst,confirmed);
UPDATE kg_ad_views v JOIN kg_reward_ledger l ON l.user_id=v.uid AND BINARY l.source_key=BINARY CONCAT('ad:',v.day_kst,':',v.ad) SET v.awarded=l.amount WHERE v.confirmed IS NOT NULL;
