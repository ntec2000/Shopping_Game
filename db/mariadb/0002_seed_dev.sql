-- 개발·스테이징 전용 시드. 운영 DB에 넣지 말 것 (상품·값 모두 예시).
SET NAMES utf8mb4;
INSERT INTO kg_auction_items (id, name, category, start_price, purchase_rate_permille, status) VALUES
 ('a-earbuds',  '노이즈캔슬링 무선 이어폰', '디지털', 189000, 100, 'OPEN'),
 ('a-airfryer', '5.5L 에어프라이어',       '주방',   129000, 100, 'OPEN'),
 ('a-sneakers', '데일리 러닝화',           '패션',    99000, 100, 'OPEN'),
 ('a-giftset',  '제철 과일 선물세트',      '식품',    59000, 100, 'OPEN'),
 ('a-vacuum',   '무선 핸디 청소기',        '가전',   249000, 100, 'OPEN')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO kg_video_assets (id, title, store_name, duration_ms, content_hash, status) VALUES
 ('v1', '동네 빵집 오늘의 갓 구운 빵', '성수 베이커리', 35000, SHA2('v1', 256), 'PUBLISHED'),
 ('v2', '겨울 패딩 3벌 비교 착용',     '망원 셀렉트숍', 48000, SHA2('v2', 256), 'PUBLISHED'),
 ('v3', '전통시장 제철 귤 고르는 법',  '청과 상회',     25000, SHA2('v3', 256), 'PUBLISHED'),
 ('v4', '5분 완성 에어프라이어 간식',  '까까바 키친',   42000, SHA2('v4', 256), 'PUBLISHED')
ON DUPLICATE KEY UPDATE title = VALUES(title);
