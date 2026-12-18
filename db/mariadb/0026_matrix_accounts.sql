-- 채팅(까까바톡, Matrix) 계정과 쇼핑 계정 연결. POST /v1/auth/matrix
-- kg_accounts.linked_member_id는 까까바 회원 UUID 자리라 Matrix ID는 따로 둔다.
CREATE TABLE IF NOT EXISTS kg_matrix_accounts (
  matrix_user_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id        CHAR(36)     CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_matrix_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
