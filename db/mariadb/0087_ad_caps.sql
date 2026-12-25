-- 관리자 배너의 노출 제한. 비우면 제한 없음. 여러 번 실행해도 같다.
ALTER TABLE kg_ads
  ADD COLUMN IF NOT EXISTS per_day  TINYINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS max_show INT UNSIGNED NULL;
