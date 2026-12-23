-- DB 점검(12-23)에서 나온 색인·칸 맞춤 제안. 값은 바꾸지 않는다. 여러 번 실행해도 된다.
SET NAMES utf8mb4;
-- 1. 방송 경매: 입찰한 회원 번호 칸을 지갑의 회원 번호 칸과 같은 글자 규칙으로(1초마다 부르는 조회)
ALTER TABLE kg_stream_bids MODIFY bidder CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
-- 2. 1분마다 쌓이는 요청 횟수 줄을 날짜로 찾아 지울 수 있게
ALTER TABLE kg_rate_limits ADD INDEX IF NOT EXISTS ix_window (window_start);
-- 3. 선물 받을 것 수(모든 톡 가게 주문을 훑던 조회)
ALTER TABLE kg_shop_orders ADD INDEX IF NOT EXISTS idx_recipient (recipient_id, state);
-- 4. 까까바로 보내기의 하루 전체 합계
ALTER TABLE kg_app_sends ADD INDEX IF NOT EXISTS ix_created (created_ms);
-- 5. 관리자의 숨긴 후기 목록
ALTER TABLE kg_mall_reviews ADD INDEX IF NOT EXISTS idx_recent (hidden, created_at);
-- 6. 관리자 화면: 날짜별 주문 수, 날짜별 적립
ALTER TABLE kg_mall_orders ADD INDEX IF NOT EXISTS idx_created (created_at);
ALTER TABLE kg_daily_reward_counters ADD INDEX IF NOT EXISTS ix_day (kst_date, counter, value);
-- 7. 결제 되돌림 확인
ALTER TABLE kg_pay_events ADD INDEX IF NOT EXISTS ix_what (what, order_id);
