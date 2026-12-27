-- 기존 주문은 계산 근거를 추정하지 않는다.
ALTER TABLE kg_mall_orders ADD COLUMN IF NOT EXISTS pricing_json JSON NULL;
