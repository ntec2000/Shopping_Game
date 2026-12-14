ALTER TABLE kg_reward_wallets
  ADD nickname VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  ADD nickname_at DATETIME NULL,
  ADD UNIQUE KEY uq_nickname (nickname);
