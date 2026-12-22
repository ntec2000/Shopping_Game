import { test } from 'node:test';
import assert from 'node:assert/strict';
import { risky } from '../src/mall/ad-words.ts';
test('광고 금지어 안내는 서버 규칙과 같다', () => {
  for (const w of ['카1지1노', '까지노', '파워볼', 'ｃａｓｉｎｏ', '19금 영상', '성인용품']) assert.ok(risky(w), w);
  for (const w of ['18금 목걸이', '대마도 여행', '입술 보호제', '토토로 인형', '전술 게임', '성인 피아노', '미성년자 할인', '미술 학원']) assert.ok(!risky(w), w);
});
