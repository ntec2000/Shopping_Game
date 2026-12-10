-- 가격 맞히기 퀴즈를 미니게임 세션에 추가
ALTER TABLE kg_minigame_sessions MODIFY kind ENUM('memory','shoot','quiz') NOT NULL;
