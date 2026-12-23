-- 까까바에서 휴대폰 본인 확인을 마친 연결인지(couponguard). 켜기 전에 이은 연결은 비어 있어 보낼 수 없다
ALTER TABLE kg_app_links ADD COLUMN IF NOT EXISTS verified_ms BIGINT NULL;
