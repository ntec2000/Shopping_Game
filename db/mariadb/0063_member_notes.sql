-- 관리자 회원 관리: 관리자만 보는 메모. 기록은 kg_admin_audit(ip_hash='members')에 남긴다
CREATE TABLE IF NOT EXISTS kg_member_notes (
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  memo       VARCHAR(1000) NOT NULL DEFAULT '',
  updated_by VARCHAR(255) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
