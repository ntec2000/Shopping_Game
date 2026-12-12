-- (선택, 권장) 앱 전용 DB 계정: kg_* 표만 읽고 쓰기. kova_* 코바지갑 표는 손대지 못하게 한다.
-- phpMyAdmin "SQL" 탭에서 root(또는 관리자)로 실행. 비밀번호는 직접 정해서 바꿔 넣는다.
-- 1) 계정 만들기
CREATE USER IF NOT EXISTS 'kg_app'@'localhost' IDENTIFIED BY '여기에_긴_비밀번호';
-- 2) 아래 SELECT 를 실행하면 GRANT 문들이 결과로 나온다 → 결과를 복사해 다시 실행한다.
SELECT CONCAT('GRANT SELECT, INSERT, UPDATE, DELETE ON `', table_schema, '`.`', table_name, '` TO ''kg_app''@''localhost'';') AS grant_sql
FROM information_schema.tables WHERE table_schema = 'path2027' AND table_name LIKE 'kg\_%';
-- 3) config.php 의 DB 계정을 kg_app 으로 바꾼다. 새 표(SQL 0022 등)를 만들 때는 관리자 계정으로 실행하고 2)를 다시 한다.
-- 표 만들기·지우기(CREATE/DROP/ALTER) 권한은 주지 않는다.
