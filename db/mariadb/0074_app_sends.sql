-- 까까바 앱으로 포인트 보내기(할인권으로 바뀜). 까까바 서버가 서명해서 가져가고(pull) 알린다(ack). 우리 서버는 밖으로 부르지 않는다.
CREATE TABLE IF NOT EXISTS kg_app_sends (
  id         CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,     -- 까까바 회원 번호. 탈퇴하면 끝난 줄은 비운다
  member_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 회원 번호의 해시. 탈퇴 뒤에도 한 달 한도를 세는 데만 쓴다
  points     INT UNSIGNED NOT NULL,
  vouchers   SMALLINT UNSIGNED NOT NULL,
  face_won   INT UNSIGNED NOT NULL,
  status     ENUM('pending','done','returned') NOT NULL DEFAULT 'pending',
  reason     VARCHAR(200) NULL,
  created_ms BIGINT NOT NULL,
  expires_ms BIGINT NOT NULL,           -- 까까바는 이 뒤에 발급하지 않는다(7일)
  pulled_ms  BIGINT NULL,               -- 까까바가 처음 가져간 때
  cancel_ms  BIGINT NULL,               -- 가져간 뒤 회원이 취소를 부탁한 때(까까바가 '발급 안 함'으로 답해야 돌려준다)
  done_ms    BIGINT NULL,
  both_ms    BIGINT NULL,               -- 돌려준 뒤 까까바가 발급했다고 알린 때(둘 다 나감). 관리자가 까까바와 정리한다
  KEY ix_status (status, created_ms),
  KEY ix_user (user_id, created_ms),
  KEY ix_member (member_key, created_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 톡 계정과 까까바 회원의 연결: 회원이 톡 화면에서 이름 일부를 보고 '맞아요'를 눌러야 보내기가 열린다
CREATE TABLE IF NOT EXISTS kg_app_links (
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  member_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name_hint    VARCHAR(20) NULL,        -- 가린 이름만(예: 김*수)
  linked_ms    BIGINT NOT NULL,
  confirmed_ms BIGINT NULL,
  UNIQUE KEY uq_member (member_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 연결·끊기 기록(해시만): 끊은 뒤 7일 동안 다시 잇지 않는다
CREATE TABLE IF NOT EXISTS kg_app_link_log (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_key   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  what       ENUM('link','confirm','reject','unlink') NOT NULL,
  at_ms      BIGINT NOT NULL,
  KEY ix_user (user_key, at_ms),
  KEY ix_member (member_key, at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 서버끼리 요청의 한 번만 쓰는 번호(재전송 막기). 15분 지난 것은 요청 때 지운다
CREATE TABLE IF NOT EXISTS kg_link_nonces (
  nonce  VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  at_ms  BIGINT NOT NULL,
  KEY ix_at (at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 전체 하루 한도를 셀 때 잠그는 날짜 줄(한국 날짜). 겹친 보내기가 함께 한도를 넘지 않게 한다
CREATE TABLE IF NOT EXISTS kg_app_send_days (
  day DATE NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
