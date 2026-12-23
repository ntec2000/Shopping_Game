-- 중고·직거래 안심거래와 택배 조회 (스위치 features.safetrade, 처음엔 꺼 둠). 서버 점검 2차 초안
-- 번호 칸은 모두 ascii_bin(kg_pay_orders와 이을 때 글자 규칙 오류 방지)
CREATE TABLE IF NOT EXISTS kg_trade_offers (                -- 판매자가 먼저 등록한 값. 구매자는 이 번호로만 결제(가격 위조 방지)
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 listing VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,  -- 톡 판매 글 이벤트 아이디(글 내용은 서버에 두지 않음)
 seller CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 title VARCHAR(80) NOT NULL, price BIGINT UNSIGNED NOT NULL, ship_fee BIGINT UNSIGNED NOT NULL DEFAULT 0,
 how VARCHAR(8) CHARACTER SET ascii NOT NULL,                -- meet | parcel
 created_ms BIGINT NOT NULL, closed_ms BIGINT NULL,
 KEY (listing), KEY (seller, created_ms),
 CONSTRAINT offer_price CHECK (price > 0 AND price <= 10000000), CONSTRAINT offer_how CHECK (how IN ('meet','parcel'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS kg_trades (
 id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 offer CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 listing VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 seller CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, buyer CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price BIGINT UNSIGNED NOT NULL, ship_fee BIGINT UNSIGNED NOT NULL DEFAULT 0, fee BIGINT UNSIGNED NOT NULL DEFAULT 0,
 how VARCHAR(8) CHARACTER SET ascii NOT NULL,
 state VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'ready',
 open_listing VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin GENERATED ALWAYS AS (IF(state IN ('canceled','done','refunded','partial'), NULL, listing)) STORED, -- 진행 중인 거래는 글 하나에 하나
 pay_order CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
 carrier VARCHAR(16) CHARACTER SET ascii NULL, parcel_no VARCHAR(20) CHARACTER SET ascii NULL,
 meet_code_hash CHAR(64) CHARACTER SET ascii NULL,           -- 만나서 거래: 구매자 앱이 보여 주는 번호의 해시
 ship_by_ms BIGINT NULL, confirm_by_ms BIGINT NULL, meet_by_ms BIGINT NULL,
 rev INT UNSIGNED NOT NULL DEFAULT 0, created_ms BIGINT NOT NULL, updated_ms BIGINT NOT NULL,
 UNIQUE KEY one_open (open_listing), UNIQUE KEY one_pay (pay_order), UNIQUE KEY one_parcel (carrier, parcel_no),
 KEY (seller, created_ms), KEY (buyer, created_ms), KEY sweep (state, updated_ms),
 CONSTRAINT trade_price CHECK (price > 0), CONSTRAINT trade_how CHECK (how IN ('meet','parcel')),
 CONSTRAINT trade_state CHECK (state IN ('ready','paid','shipped','delivered','confirming','done','canceling','canceled','dispute','refunding','refunded','partial')),
 CONSTRAINT trade_people CHECK (seller <> buyer)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS kg_trade_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, trade CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, what VARCHAR(24) NOT NULL,
 actor CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, amount BIGINT NOT NULL DEFAULT 0, note VARCHAR(200) NULL, at_ms BIGINT NOT NULL,
 KEY (trade, id), KEY (at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- 기록은 고치지 못하게. 지우기는 보존 기간이 끝난 것만 새벽 작업이 한다(@kg_trade_purge를 켠 세션만)
CREATE TRIGGER IF NOT EXISTS kg_trade_events_no_update BEFORE UPDATE ON kg_trade_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'trade events are append-only';
CREATE TRIGGER IF NOT EXISTS kg_trade_events_no_delete BEFORE DELETE ON kg_trade_events FOR EACH ROW BEGIN IF COALESCE(@kg_trade_purge, 0) <> 1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'trade events are kept'; END IF; END;
CREATE TABLE IF NOT EXISTS kg_parcel_status (
 carrier VARCHAR(16) CHARACTER SET ascii NOT NULL, parcel_no VARCHAR(20) CHARACTER SET ascii NOT NULL,
 state VARCHAR(16) CHARACTER SET ascii NOT NULL, detail VARCHAR(200) NULL, accepted_ms BIGINT NULL, checked_ms BIGINT NOT NULL, delivered_ms BIGINT NULL,
 PRIMARY KEY (carrier, parcel_no), KEY (state, checked_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
