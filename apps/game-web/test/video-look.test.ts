import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlain, needsCamera, needsFace, PLAIN, readVideoLook, strength } from '../src/talk/video-look.ts';

test('영상 꾸미기: 이상한 값은 처음 값으로 돌리고 고른 것이 없으면 카메라 그대로', () => {
  assert.deepEqual(readVideoLook(null), PLAIN); assert.ok(isPlain(PLAIN));
  assert.deepEqual(readVideoLook({ who: 'x', beauty: 'constructor', power: 900, tone: '__proto__', bg: 'http://a', sticker: '🔪', avatar: 'toString', scene: 1, follow: 'yes' }), PLAIN);
  assert.equal(readVideoLook({ text: 'a\u202Eb'.padEnd(80, 'c') }).text.length, 30); assert.ok(!isPlain(readVideoLook({ text: '안녕' })));
});
test('캐릭터만 쓰면 카메라를 켜지 않고, 표정을 따라 할 때만 켠다', () => {
  const a = readVideoLook({ who: 'avatar' }); assert.equal(needsCamera(a), false); assert.equal(needsFace(a), false); assert.equal(isPlain(a), false);
  const b = { ...a, follow: true }; assert.equal(needsCamera(b), true); assert.equal(needsFace(b), true);
});
test('보정 세기는 고른 만큼만', () => {
  assert.ok(strength(PLAIN).every((x) => x === 0));
  const a = strength({ ...PLAIN, beauty: 'pretty', power: 100 }), b = strength({ ...PLAIN, beauty: 'pretty', power: 50 }); a.forEach((x, i) => assert.ok(Math.abs(x - b[i]! * 2) < 1e-9 && x <= 1));
});
