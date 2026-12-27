DELETE FROM kg_favorites WHERE kind='item';
ALTER TABLE kg_favorites MODIFY kind ENUM('store') NOT NULL;
DROP TABLE kg_mall_pages;
ALTER TABLE kg_mall_items DROP COLUMN draft_page;
