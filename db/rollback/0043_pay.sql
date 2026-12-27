ALTER TABLE kg_mall_orders DROP COLUMN IF EXISTS pay_state;
ALTER TABLE kg_shop_orders DROP COLUMN IF EXISTS deposit, DROP COLUMN IF EXISTS pay_state;
DROP TABLE IF EXISTS kg_pay_events,kg_pay_orders;
