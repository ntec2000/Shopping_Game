-- 광고 자리 대상 고르기(스위치 adtarget): 가게가 성별·나이대·지역과 보여 줄 사람 수를 고른다. NULL이면 지금처럼 모두에게.
-- 동의한 성인 회원(kg_people)만 받는다. 고르는 일은 서버에서만 하고, 가게에는 50명 이상 어림수만 보인다.
-- 몇 명에게 보였는지는 통계처럼 날마다 바뀌는 소금 값(kg_stat_seen)으로 하루 한 번만 세고, 그 기록은 이틀 안에 지워진다.
ALTER TABLE kg_ad_slots
  ADD COLUMN IF NOT EXISTS target JSON NULL,
  ADD COLUMN IF NOT EXISTS shown INT UNSIGNED NOT NULL DEFAULT 0;
