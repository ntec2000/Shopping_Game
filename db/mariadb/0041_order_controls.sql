CREATE TABLE IF NOT EXISTS kg_hidden_gifts (
    shop_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    goods VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (shop_id,goods),
    FOREIGN KEY (shop_id) REFERENCES kg_talk_shops(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kg_reward_blocks (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    at_ms BIGINT UNSIGNED NOT NULL,
    reason VARCHAR(64) CHARACTER SET ascii NOT NULL,
    ip_hash CHAR(64) CHARACTER SET ascii NULL,
    KEY recent (at_ms,id)
) ENGINE=InnoDB;
