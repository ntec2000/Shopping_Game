-- 격리 시험 DB에서만 실행한다. 이력이 먼저 삭제되며 트리거도 함께 제거된다.
DROP TABLE IF EXISTS kg_shop_order_log;
DROP TABLE IF EXISTS kg_shop_orders;
DROP TABLE IF EXISTS kg_talk_shops;
