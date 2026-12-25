-- 상품 후기 숨기기(관리자). 숨긴 후기는 별점·후기 수에서도 빠진다. 다시 보이게 할 수 있다
ALTER TABLE kg_mall_reviews ADD COLUMN IF NOT EXISTS hidden TINYINT UNSIGNED NOT NULL DEFAULT 0;
