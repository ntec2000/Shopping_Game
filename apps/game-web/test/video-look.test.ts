import test from 'node:test';
import assert from 'node:assert/strict';
import { KNOBS, LIPS, PRESETS, readBeauty } from '../src/ui/beauty.ts';
import { isPlain, needsCamera, needsFace, PLAIN, readVideoLook, stickerSpots, strength } from '../src/talk/video-look.ts';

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
  const nums = (l: typeof PLAIN) => Object.values(strength(l)).filter((x) => typeof x === 'number'); assert.ok(nums(PLAIN).every((x) => x === 0));
  const a = nums({ ...PLAIN, beauty: 'pretty', power: 100 }), b = nums({ ...PLAIN, beauty: 'pretty', power: 50 }); a.forEach((x, i) => assert.ok(Math.abs(x - b[i]! * 2) < 1e-9 && x <= 1));
});
test('저장한 보정 값: 한계를 넘기거나 이상한 값은 버린다', () => {
  assert.equal(readBeauty(null), null); assert.equal(readBeauty({ smooth: '1' }), null);
  const b = readBeauty({ smooth: 9, eyes: -3, slim: NaN, lip: .2, lipColor: 'url(x)' })!; assert.equal(b.smooth, .8); assert.equal(b.eyes, 0); assert.equal(b.slim, 0); assert.equal(b.lip, .2); assert.equal(b.lipColor, LIPS[0]![0]);
  for (const [, p] of Object.values(PRESETS)) for (const [key, , max] of KNOBS) assert.ok(p[key] <= max);
});
test('스티커는 여러 개, 예전에 하나만 고른 값도 읽고, 서로 겹치지 않는다', () => {
  assert.deepEqual(readVideoLook({ sticker: '🎩' }).stickers, ['🎩']); const all = readVideoLook({ stickers: ['🎩', '👑', '🎀', '🌸', '💕', '🕶️', '🎩', '🔪', ''] }).stickers; assert.equal(all.length, 6); assert.ok(needsFace({ ...PLAIN, stickers: ['🕶️'] })); assert.ok(!isPlain({ ...PLAIN, stickers: ['🌸'] }));
  const top = stickerSpots(all).filter((x) => x.on === 'top'); assert.equal(stickerSpots(all).length, 6);
  for (const [i, a] of top.entries()) for (const b of top.slice(i + 1)) assert.ok(Math.hypot(a.side - b.side, a.up - b.up) > (a.size + b.size) / 2 * .6, `${a.e} ${b.e}`);
});
