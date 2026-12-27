CREATE TABLE kg_shop_slots (
 shop CHAR(36) CHARACTER SET ascii NOT NULL,goods VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
 at_ms BIGINT NOT NULL, unit ENUM('hour','day','night') NOT NULL, capacity INT NOT NULL,
 taken INT NOT NULL DEFAULT 0, PRIMARY KEY(shop,goods,at_ms), CHECK(taken BETWEEN 0 AND capacity)
) CHARACTER SET utf8mb4;
ALTER TABLE kg_shop_orders ADD slot_qty INT NOT NULL DEFAULT 0;
