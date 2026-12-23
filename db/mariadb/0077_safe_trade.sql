-- 중고·직거래 안심거래와 택배 조회 (스위치 features.safetrade, 처음엔 꺼 둠). 서버 점검 전 초안
-- 돈은 우리가 갖고 있지 않는다: 결제사 에스크로(구매 확정 전 정산 보류)에 맡기고, 이 표는 단계와 기록만 남긴다
CREATE TABLE IF NOT EXISTS kg_trades (
 id CHAR(32) PRIMARY KEY,
 listing VARCHAR(255) NOT NULL,            -- 톡 방의 판매 글 이벤트 아이디(내용은 서버에 두지 않는다)
 seller CHAR(36) NOT NULL, buyer CHAR(36) NOT NULL,
 title VARCHAR(80) NOT NULL, price BIGINT UNSIGNED NOT NULL, ship_fee BIGINT UNSIGNED NOT NULL DEFAULT 0, fee BIGINT UNSIGNED NOT NULL DEFAULT 0,
 how VARCHAR(8) NOT NULL,                  -- meet(직접 만남) | parcel(택배)
 state VARCHAR(16) NOT NULL DEFAULT 'ready', -- ready → paid → shipped → delivered → done | canceled | dispute → refunded/partial/done
 pay_order CHAR(32) NULL,                  -- kg_pay_orders.id (kind 'trade')
 carrier VARCHAR(16) NULL, parcel_no VARCHAR(20) NULL,
 confirm_by_ms BIGINT NULL,                -- 이때까지 구매 확정이 없으면 자동 확정(배송 완료 뒤 7일, 만남 거래는 결제 뒤 3일)
 rev INT UNSIGNED NOT NULL DEFAULT 0,      -- 겹친 요청은 rev로 하나만 통과
 created_ms BIGINT NOT NULL, updated_ms BIGINT NOT NULL,
 KEY (listing), KEY (seller, created_ms), KEY (buyer, created_ms), KEY sweep (state, confirm_by_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- 지우지 않는 기록(전자상거래법 거래 기록 5년). 고치거나 지우는 API는 두지 않는다
CREATE TABLE IF NOT EXISTS kg_trade_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, trade CHAR(32) NOT NULL, what VARCHAR(24) NOT NULL, actor CHAR(36) NULL,
 amount BIGINT NOT NULL DEFAULT 0, note VARCHAR(200) NULL, at_ms BIGINT NOT NULL, KEY (trade, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- 택배사 조회 결과(어댑터가 채움). 우리 가게 주문(kg_mall_orders)도 같은 표를 쓴다
CREATE TABLE IF NOT EXISTS kg_parcel_status (
 carrier VARCHAR(16) NOT NULL, parcel_no VARCHAR(20) NOT NULL, state VARCHAR(16) NOT NULL, -- moving | out | delivered | unknown
 detail VARCHAR(200) NULL, checked_ms BIGINT NOT NULL, delivered_ms BIGINT NULL,
 PRIMARY KEY (carrier, parcel_no), KEY (state, checked_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
