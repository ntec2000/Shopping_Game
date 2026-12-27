CREATE TABLE IF NOT EXISTS kg_campaigns (
 id CHAR(32) PRIMARY KEY, shop CHAR(16) NOT NULL, title VARCHAR(40) NOT NULL, url VARCHAR(240) NOT NULL,
 keywords VARCHAR(1600) NOT NULL, cpc INT NOT NULL, daily_limit INT NOT NULL, state VARCHAR(16) DEFAULT 'pending',
 KEY(shop), KEY(state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS kg_clicks (
 campaign CHAR(32) NOT NULL, uid CHAR(36) NOT NULL, day_kst DATE NOT NULL, cost INT NOT NULL,
 PRIMARY KEY(campaign,day_kst,uid)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS kg_ad_views (
 uid CHAR(36) NOT NULL, ad CHAR(64) NOT NULL, day_kst DATE NOT NULL, started BIGINT NOT NULL, confirmed BIGINT,
 PRIMARY KEY(uid,day_kst,ad), KEY(uid,confirmed)
) ENGINE=InnoDB;
