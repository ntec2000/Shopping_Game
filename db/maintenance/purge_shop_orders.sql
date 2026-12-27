-- 매일 별도로 실행한다. 마지막 변경 후 5년이 지난 주문과 연결 이력을 함께 지운다.
-- 한 번에 1,000건까지 처리하며 남은 주문은 다음 실행 때 처리한다.
DELETE FROM kg_shop_orders
WHERE updated_ms < TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', UTC_TIMESTAMP(3) - INTERVAL 5 YEAR) DIV 1000
ORDER BY updated_ms, id
LIMIT 1000;
