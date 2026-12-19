-- 톡 계정은 새 쇼핑 계정에 연결한다. 기존 게스트 포인트는 이전하지 않는다.
CREATE TABLE IF NOT EXISTS kg_matrix_accounts (
  matrix_id VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_matrix_account FOREIGN KEY (user_id) REFERENCES kg_accounts(user_id)
) ENGINE=InnoDB;

-- 토큰 원문은 저장하지 않는다. 만료된 토큰은 upstream 검증에서 거부한다.
CREATE TABLE IF NOT EXISTS kg_matrix_tokens (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  idem_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_matrix_token_account FOREIGN KEY (user_id) REFERENCES kg_accounts(user_id)
  ,UNIQUE KEY uq_matrix_request (user_id, idem_key)
) ENGINE=InnoDB;
