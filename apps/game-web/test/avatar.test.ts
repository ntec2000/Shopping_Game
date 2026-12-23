import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safe } from '../src/talk/avatar-mine.ts';
import { PEOPLE2 } from '../src/talk/avatar2d.ts';
import { BASES, EARS, GLASSES, HAIRS, HATS, MOODS, PICK, SAMPLES, TOPS } from '../src/talk/avatar3d/recipe.ts';
import { MOTION_KEYS, poseAt } from '../src/talk/avatar3d/motion.ts';
import { apng, chunks, framesOf, STICKERS } from '../src/talk/avatar-sticker-data.ts';

test('아바타 인물: 3D 남녀 20명씩, 2D 남녀 30명씩', () => {
  for (const man of [true, false]) { assert.equal(SAMPLES.filter((s) => s.man === man).length, 20); assert.equal(PEOPLE2.filter((s) => s.man === man).length, 30); }
});
test('아바타 고르기 그림: 칸 차례가 목록과 맞다', () => {
  const list = [['people', SAMPLES.length], ['base', BASES.length], ['hair', HAIRS.length], ['top', TOPS.length], ['glasses', GLASSES.length], ['hat', HATS.length], ['ear', EARS.length], ['mood', Object.keys(MOODS).length], ['motion', MOTION_KEYS.length]] as const;
  let at = 0; for (const [k, n] of list) { assert.equal(PICK[k], at, k); at += n; } assert.ok(at <= PICK.cols * PICK.rows);
});
test('아바타 저장값: 준비된 인물은 그대로, 깨진 값은 안전한 값으로', () => {
  for (const a of SAMPLES) { const b = safe({ a }).a; for (const k of Object.keys(a) as (keyof typeof a)[]) if (k !== 'shape') assert.equal(b[k], a[k], k); for (const [k, v] of Object.entries(a.shape)) assert.equal(b.shape[k as 'jaw'], v); }
  for (const p of PEOPLE2) assert.deepEqual(safe({ p }).p, p);
  for (const bad of [null, 3, 'x', [], { a: { hair: '__proto__', mood: 'toString', skin: 99, shape: { jaw: 50, eyeW: 'x' } }, p: { hair: -1, wear: {} } }]) { const m = safe(bad); assert.ok(HAIRS.some((h) => h[0] === m.a.hair)); assert.ok(Object.hasOwn(MOODS, m.a.mood)); assert.ok(m.a.skin < 7); assert.equal(m.a.shape.jaw, 0); assert.ok(m.p.hair >= 1); }
});
test('아바타 몸짓: 언제나 셀 수 있는 값이다', () => {
  for (const k of MOTION_KEYS) for (const t of [0, .4, 1.7]) { const p = poseAt(k, t); for (const v of [...Object.values(p.face), ...Object.values(p.bones).flat(), ...p.l!.to, ...p.r!.to]) assert.ok(Number.isFinite(v), k); }
});
test('아바타 스티커: 여러 장을 묶어도 차례와 크기가 맞고, 크기가 다르면 멈춘다', async () => {
  const png = (w: number) => { const u32 = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], c = (name: string, d: number[]) => [...u32(d.length), ...[...name].map((x) => x.charCodeAt(0)), ...d, 0, 0, 0, 0]; return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...c('IHDR', [...u32(w), ...u32(w), 8, 6, 0, 0, 0]), ...c('IDAT', [1, 2, 3]), ...c('IEND', [])]); };
  const out = new Uint8Array(await apng([png(4), png(4), png(4)], 100).arrayBuffer()), list = chunks(out);
  assert.deepEqual(list.map((c) => c[0]), ['IHDR', 'acTL', 'fcTL', 'IDAT', 'fcTL', 'fdAT', 'fcTL', 'fdAT', 'IEND']);
  assert.deepEqual(list.filter((c) => c[0] === 'fcTL' || c[0] === 'fdAT').map((c) => c[1][3]), [0, 1, 2, 3, 4]); assert.deepEqual([...out.slice(-4)], [0xae, 0x42, 0x60, 0x82]); // IEND의 정해진 검사값
  assert.throws(() => apng([png(4), png(5)], 100)); for (const s of STICKERS) assert.ok(MOTION_KEYS.includes(s.key) && framesOf(s) >= 4 && framesOf(s) <= 14);
});
