ALTER TABLE kg_mall_items
  ADD COLUMN suggest_name VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    AS (JSON_UNQUOTE(JSON_EXTRACT(data,'$.name'))) PERSISTENT,
  ADD INDEX idx_suggest (status,suggest_name,shop_id);
