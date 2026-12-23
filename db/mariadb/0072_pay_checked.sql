-- 결제 확인 중 쓸기: 마지막으로 결제사에 조회한 때. 오래 안 본 것부터 보고, 계속 '확인 중'인 결제가 뒤의 결제를 막지 않게 한다
ALTER TABLE kg_pay_orders ADD COLUMN IF NOT EXISTS checked_ms BIGINT NULL, ADD INDEX IF NOT EXISTS pay_sweep (state, checked_ms);
