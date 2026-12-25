-- 0065 되돌리기: 추천인 1:2 표와 옮기기 표시. kg_invites는 그대로라 1번 자리 초대 기록은 남는다
DROP TABLE IF EXISTS kg_referrals;
DELETE FROM kg_app_config WHERE config_key = 'referrals.backfill';
