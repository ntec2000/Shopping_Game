ALTER TABLE kg_mall_reviews
  ADD COLUMN IF NOT EXISTS photos_json TEXT NULL CHECK (photos_json IS NULL OR JSON_VALID(photos_json));
