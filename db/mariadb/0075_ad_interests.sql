-- 관심사 맞춤 광고(스위치 adtarget 안): 회원이 맞춤 광고 설정에서 직접 고른 관심사만. 대화·검색·보는 화면에서 짐작하지 않는다.
-- 고정 목록 id를 쉼표로 이은 값(food,style,sports,travel,tech,home,pets,money). 민감한 정보(건강 상태·종교·정치 등)는 목록에 없다.
-- 맞춤 광고 동의(agreed_ms)를 거두면 함께 지운다. 표 구조만 바뀌고 기존 값은 바꾸지 않는다.
ALTER TABLE kg_people
  ADD COLUMN IF NOT EXISTS interests VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN IF NOT EXISTS interests_ms BIGINT NULL;
