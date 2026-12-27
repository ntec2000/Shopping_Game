import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lostAt, POSES } from '../src/pages/face-play.ts';

test('표정 놀이방: 평소 표정을 기준으로 웃음·깜빡임·따라 하기를 가린다', () => {
  const calm = { mouthSmileLeft: 0.1, mouthSmileRight: 0.1, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1, jawOpen: 0.05 };
  assert.equal(lostAt('smile', calm, calm), false); assert.equal(lostAt('smile', { ...calm, mouthSmileLeft: 0.7, mouthSmileRight: 0.7 }, calm), true);
  assert.equal(lostAt('smile', { mouthSmileLeft: 0.5, mouthSmileRight: 0.5 }, { mouthSmileLeft: 0.4, mouthSmileRight: 0.4 }), false); // 원래 웃는 얼굴은 덜 민감하게
  assert.equal(lostAt('stare', { ...calm, eyeBlinkLeft: 0.9 }, calm), true);
  const open = POSES.find((p) => p[1] === '입 크게 벌리기')!; assert.equal(open[2]({ jawOpen: 0.6 }, calm), true); assert.equal(open[2]({ jawOpen: 0.2 }, calm), false);
});
