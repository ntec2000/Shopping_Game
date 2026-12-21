DELETE FROM kg_reward_blocks WHERE at_ms < (UNIX_TIMESTAMP() - 30 * 86400) * 1000;
