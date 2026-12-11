-- 경매 아이템 추가: '할인 상한'(남은 요청 할인율 0.1~5%), '가격 보호'(아웃 1회 막기). kova_* 무관.
SET NAMES utf8mb4;
ALTER TABLE kg_rounds
  ADD COLUMN IF NOT EXISTS item_cap     TINYINT(1) NOT NULL DEFAULT 0 AFTER item_auto,
  ADD COLUMN IF NOT EXISTS item_shield  TINYINT(1) NOT NULL DEFAULT 0 AFTER item_cap,
  ADD COLUMN IF NOT EXISTS shield_armed TINYINT(1) NOT NULL DEFAULT 0 AFTER item_shield;
ALTER TABLE kg_round_events
  ADD COLUMN IF NOT EXISTS is_shielded  TINYINT(1) NOT NULL DEFAULT 0 AFTER is_auto;
