-- 경매 상품 확장 (고가 상품 포함 20개, 예시). 하루 6개를 날짜별로 무작위 진열한다 (서버 Game::auctions).
SET NAMES utf8mb4;
-- 상세 설명·그림은 kg-api/data/auctions.json. 상품명에 실제 브랜드를 쓰지 않는다.
INSERT INTO kg_auction_items (id, name, category, start_price, purchase_rate_permille, status) VALUES
 ('a-earbuds', '노이즈캔슬링 무선 이어폰', '디지털', 189000, 100, 'OPEN'),
 ('a-airfryer', '5.5L 에어프라이어', '주방', 129000, 100, 'OPEN'),
 ('a-sneakers', '데일리 러닝화', '패션', 99000, 100, 'OPEN'),
 ('a-giftset', '제철 과일 선물세트', '식품', 59000, 100, 'OPEN'),
 ('a-vacuum', '무선 핸디 청소기', '가전', 249000, 100, 'OPEN'),
 ('a-tote', '이탈리아산 송아지 가죽 토트백', '명품 잡화', 2890000, 100, 'OPEN'),
 ('a-watch', '스위스 오토매틱 기계식 시계', '명품 시계', 8900000, 100, 'OPEN'),
 ('a-diamond', '1캐럿 랩그로운 다이아 귀걸이', '주얼리', 3200000, 100, 'OPEN'),
 ('a-coat', '캐시미어 100% 롱코트', '명품 의류', 1490000, 100, 'OPEN'),
 ('a-scarf', '실크 트윌 스카프 90cm', '명품 잡화', 390000, 100, 'OPEN'),
 ('a-laptop', '16인치 고성능 노트북', '디지털', 3490000, 100, 'OPEN'),
 ('a-tv', '65인치 OLED TV', '가전', 2790000, 100, 'OPEN'),
 ('a-espresso', '반자동 에스프레소 머신', '주방', 1290000, 100, 'OPEN'),
 ('a-golf', '카본 페이스 골프 드라이버', '스포츠', 890000, 100, 'OPEN'),
 ('a-sunglass', '티타늄 프레임 선글라스', '명품 잡화', 420000, 100, 'OPEN'),
 ('a-ebike', '접이식 전기 자전거', '모빌리티', 1590000, 100, 'OPEN'),
 ('a-perfume', '니치 향수 100ml', '뷰티', 320000, 100, 'OPEN'),
 ('a-ring', '18K 골드 체인 팔찌', '주얼리', 1180000, 100, 'OPEN'),
 ('a-camera', '풀프레임 미러리스 카메라', '디지털', 2990000, 100, 'OPEN'),
 ('a-hanwoo', '1++ 한우 선물세트 2kg', '식품', 390000, 100, 'OPEN')
ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), start_price = VALUES(start_price), status = 'OPEN';
