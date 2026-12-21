ALTER TABLE kg_shop_orders ADD review_stars TINYINT UNSIGNED NULL CHECK(review_stars BETWEEN 1 AND 5), ADD review_text VARCHAR(500) NULL;
