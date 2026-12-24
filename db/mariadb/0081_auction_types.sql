-- 이색 경매에 역경매(reverse)와 버티기 경매(japan)를 더한다. 여러 번 실행해도 같다. 이미 있는 회차는 그대로 둔다.
SET NAMES utf8mb4;
ALTER TABLE kg_auction2_rounds MODIFY mode ENUM('sealed','unique','candy','reverse','japan') NOT NULL;
ALTER TABLE kg_auction2_slots MODIFY mode ENUM('sealed','unique','candy','reverse','japan') NOT NULL;
INSERT IGNORE INTO kg_auction2_slots (mode) VALUES ('reverse'),('japan');
