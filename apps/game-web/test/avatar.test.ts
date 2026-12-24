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
  for (const a of SAMPLES) { const b = safe({ a }).a; for (const k of Object.keys(a) as (keyof typeof a)[]) if (k !== 'shape' && k !== 'body') assert.equal(b[k], a[k], k); for (const [k, v] of Object.entries(a.shape)) assert.equal(b.shape[k as 'jaw'], v); }
  for (const p of PEOPLE2) assert.deepEqual(safe({ p }).p, p);
  for (const bad of [null, 3, 'x', [], { a: { hair: '__proto__', mood: 'toString', skin: 99, shape: { jaw: 50, eyeW: 'x' }, body: { build: 9 } }, p: { hair: -1, wear: {} } }]) { const m = safe(bad); assert.ok(HAIRS.some((h) => h[0] === m.a.hair)); assert.ok(Object.hasOwn(MOODS, m.a.mood)); assert.ok(m.a.skin < 7); assert.equal(m.a.shape.jaw, 0); assert.equal(m.a.body.build, 0); assert.ok(m.p.hair >= 1); }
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
test('실사 몽타주: 고를 수 있는 그림이 빠짐없이 있다', async () => {
  const { existsSync } = await import('node:fs'), P = await import('../src/talk/avatar-photo.ts'), { FACES } = await import('../src/talk/face-mix-data.ts'), has = (n: string) => assert.ok(existsSync(new URL(`../public/avatar-mix/${n}.webp`, import.meta.url)), n);
  has('pick-glasses'); has('pick-lash'); for (const k of ['lug', 'ring', 'neck']) has(`pick-${k}`); for (const g of ['w', 'm'] as const) {
    for (const k of ['face', 'brows', 'eyes', 'nose', 'mouth', 'hair', 'top', 'hat', 'people', 'body']) has(`pick-${g}-${k}`);
    assert.equal(FACES[g].length, P.FACE_N); for (let i = 1; i <= P.FACE_N; i++) { has(`${g}${i}`); has(`${g}${i}b`); } P.PHOTO_TOP.forEach((_, i) => { has(`${g}c${i}`); const b = P.bodyOf(i, g === 'm'); assert.ok(P.PHOTO_BODY[g][b], `${g} ${i}`); }); P.PHOTO_BODY[g].forEach((_, i) => { has(`${g}f${i + 1}`); has(`${g}f${i + 1}s`); }); P.PHOTO_HAIR[g].forEach((_, i) => i && has(`${g}h${i}`)); P.PHOTO_HAT[g].forEach((_, i) => i && has(`${g}t${i}`));
    assert.equal(P.MIXES.filter((m) => m.man === (g === 'm')).length, 33);
  }
});
test('몽타주 그림을 바꾸면 주소도 바뀐다: 휴대폰에 옛 그림이 남지 않게', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'), { createHash } = await import('node:crypto'), { ART } = await import('../src/talk/avatar-photo.ts'), sum = createHash('sha256');
  for (const d of ['avatar-mix', 'avatar-toon', 'avatar-flat']) { const at = new URL(`../public/${d}/`, import.meta.url); for (const f of readdirSync(at).filter((x) => x.endsWith('.webp')).sort()) sum.update(`${d}/${f}`).update(readFileSync(new URL(f, at))); }
  assert.equal(ART, `?v=${sum.digest('hex').slice(0, 8)}`);
});
test('3D 카툰: 고를 수 있는 그림이 빠짐없이 있고 실사와 따로 저장된다', async () => {
  const { existsSync } = await import('node:fs'), P = await import('../src/talk/avatar-photo.ts'), { TOON_FACES } = await import('../src/talk/face-toon-data.ts'), { likely } = await import('../src/talk/face-mix.ts'), has = (n: string) => assert.ok(existsSync(new URL(`../public/avatar-toon/${n}.webp`, import.meta.url)), n);
  for (const k of ['glasses', 'lash', 'lug', 'ring', 'neck']) has(`pick-${k}`);
  for (const g of ['w', 'm'] as const) {
    for (const k of ['face', 'brows', 'eyes', 'nose', 'mouth', 'hair', 'top', 'hat', 'people']) has(`pick-${g}-${k}`);
    assert.equal(TOON_FACES[g].length, P.TOON_N); for (let i = 1; i <= P.TOON_N; i++) { has(`${g}${i}`); has(`${g}${i}b`); } P.PHOTO_TOP.forEach((_, i) => has(`${g}c${i}`)); P.PHOTO_HAIR[g].forEach((_, i) => i && has(`${g}h${i}`)); P.PHOTO_HAT[g].forEach((_, i) => i && has(`${g}t${i}`));
    const list = P.people(true, g === 'm'); assert.equal(list.length, P.TOON_N); for (const m of list) assert.deepEqual(P.safeMix(JSON.parse(JSON.stringify(m))), m); // 목록 밖의 번호가 있으면 여기서 걸린다
  }
  assert.equal(P.safeMix({ ...P.TOONS[0], face: 23, full: true }).face, 0); assert.equal(P.safeMix({ ...P.TOONS[0], full: true }).full, false); assert.equal(P.safeMix({ ...P.MIXES[0], face: 23 }).face, 23);
  assert.ok(likely(TOON_FACES.w[19]!.shape, false, true).eyes < P.TOON_N);
  const two = safe({ photo: true, mix: P.TOONS[3], spare: P.MIXES[2] }); assert.equal(two.mix.toon, true); assert.deepEqual(two.spare, P.MIXES[2]); assert.equal('spare' in safe({}), false);
});
test('2D: 남녀 30명씩 그림과 자리 값이 있고, 옛 2D로 만든 값도 그대로 읽는다', async () => {
  const { existsSync } = await import('node:fs'), P = await import('../src/talk/avatar-photo.ts'), { FLAT, FLAT_BG } = await import('../src/talk/avatar-flat-data.ts'), { likelyLine } = await import('../src/talk/face-mix.ts');
  for (const g of ['w', 'm'] as const) { assert.equal(FLAT[g].length, P.LINE_N); for (const n of ['pick-' + g + '-people', ...FLAT[g].map((_, i) => g + (i + 1))]) assert.ok(existsSync(new URL(`../public/avatar-flat/${n}.webp`, import.meta.url)), n); FLAT[g].forEach((f, i) => { assert.equal(f.bg, P.line(g === 'm', i).back); assert.equal(FLAT[g][likelyLine(f.shape, g === 'm')]!.shape.eyeW, f.shape.eyeW); }); }
  assert.deepEqual(P.LINE_BACK.slice(0, 3), [...FLAT_BG]);
  const l = { man: true, who: 4, glasses: 3, back: 7 }; assert.deepEqual(safe({ flat: true, line: l }).line, l); assert.equal(P.safeLine({ man: false, who: 11, glasses: 3 }).glasses, 0); assert.deepEqual(P.safeLine({ who: 30, back: 'x' }), { man: false, who: 0, glasses: 0, back: 0 });
  assert.equal('line' in safe({ flat: true, p: PEOPLE2[3] }), false);
});
test('실사 몽타주: 저장한 값은 그대로, 깨진 값은 처음 값으로', async () => {
  const { blank, MIXES, safeMix } = await import('../src/talk/avatar-photo.ts');
  for (const m of MIXES) assert.deepEqual(safeMix(JSON.parse(JSON.stringify(m))), m);
  const m = { ...MIXES[9]!, moles: [1, 4], freckle: true, size: { jaw: -.5, eyeW: 1 } }; assert.deepEqual(safe({ photo: true, mix: m }).mix, m); assert.equal(safe({ photo: true }).photo, true); assert.equal(safe({}).photo, false);
  const old = structuredClone(MIXES[0]!) as Partial<typeof m>; delete old.lug; delete old.ring; delete old.neck; delete (old as { stud?: number }).stud; delete old.full; delete old.body; assert.deepEqual(safeMix(old), MIXES[0]); // 전신이 생기기 전에 저장한 값
  const whole = { ...m, full: true, body: 13, lug: 3, ring: 8, neck: 7, stud: 5, size: { tall: 1, build: -.5, smile: .5 } }; assert.deepEqual(safeMix(JSON.parse(JSON.stringify(whole))), whole);
  assert.deepEqual(safeMix({ man: true, face: 99, eyes: -2, nose: 'x', moles: [77, 'a'], size: { jaw: 9, no: 1 }, body: 99, lug: -1, ring: 'x', full: 'yes' }), MIXES.find((x) => x.man)); assert.deepEqual(safeMix(null), MIXES[0]);
  for (const man of [true, false]) assert.deepEqual(safeMix(blank(man, 5)), blank(man, 5));
});
test('실사 몽타주: 셀카 비율과 같은 얼굴을 고른다', async () => {
  const { FACES } = await import('../src/talk/face-mix-data.ts'), { likely } = await import('../src/talk/face-mix.ts');
  FACES.w.forEach((f) => { const got = likely(f.shape, false); for (const [k, r] of [['eyes', 'eyeW'], ['nose', 'noseW'], ['mouth', 'mouthW'], ['face', 'jaw']] as const) assert.equal(FACES.w[got[k]]!.shape[r], f.shape[r]); });
  const { blank, safeMix } = await import('../src/talk/avatar-photo.ts');
  for (const man of [false, true]) FACES[man ? 'm' : 'w'].forEach((f) => { const m = { ...blank(man), ...likely(f.shape, man) }; assert.deepEqual(safeMix(JSON.parse(JSON.stringify(m))), m); }); // 뒤 번호 얼굴도 저장한 뒤 그대로
});
test('이어 붙이기: 밑얼굴과의 차이만 옮기고 가장자리는 그대로 둔다', async () => {
  const { add } = await import('../src/talk/face-mix.ts'), im = (c: number) => new Uint8ClampedArray(40 * 40 * 4).fill(c), under = im(200); add(under, im(90), im(150), 40, 40);
  assert.equal(under[(20 * 40 + 20) * 4], 120); assert.equal(under[0], 200); assert.equal(under[(20 * 40 + 20) * 4 + 3], 200);
});
test('가상 인물 표시: 사진 주소만 받고 나머지는 버린다', async () => {
  const { readLook } = await import('../src/talk/look-data.ts');
  assert.equal(readLook({ virtual: 'mxc://a.com/x1' }).virtual, 'mxc://a.com/x1'); for (const v of [true, 'https://a.com/x', { of: 1 }, '']) assert.equal(readLook({ virtual: v }).virtual, undefined);
});

test('옷장은 깨진 값을 거르고 12개까지만 읽는다', async () => {
  const { readCloset, writeCloset, CLOSET, safe } = await import('../src/talk/avatar-mine.ts'), box = new Map<string, string>(), was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } } });
  try {
    const one = { look: safe({}), pic: 'data:image/jpeg;base64,AA' };
    assert.equal(writeCloset(Array(15).fill(one)), true); assert.equal(readCloset().length, CLOSET); assert.deepEqual(readCloset()[0], one);
    box.set('kkb-avatar-closet', JSON.stringify([null, { pic: 'https://x' }, one])); assert.equal(readCloset().length, 1); box.set('kkb-avatar-closet', '{'); assert.deepEqual(readCloset(), []);
  } finally { if (was) Object.defineProperty(globalThis, 'localStorage', was); else delete (globalThis as { localStorage?: unknown }).localStorage; }
});

test('체형: 가운데는 그대로, 끝까지 밀어도 뒤집히지 않는다', async () => {
  const { FIGURES, stretch } = await import('../src/talk/avatar3d/model.ts');
  for (const n of ['pelvis', 'spine_01', 'spine_03', 'clavicle_l', 'upperarm_r', 'thigh_l', 'calf_r', 'head', 'hand_l']) { assert.deepEqual(stretch(n, {}), [1, 1, 1]); for (const v of [-1, 1]) for (const x of stretch(n, Object.fromEntries(FIGURES.map((k) => [k, v])))) assert.ok(x > .5 && x < 1.8, `${n} ${x}`); }
});
test('수영복은 19세 이상에게만: 목록 뒤쪽에만 있고 상체 옷과 이어지지 않는다', async () => {
  const { bodiesOf, bodyOf, PHOTO_BODY, PHOTO_TOP, WATER } = await import('../src/talk/avatar-photo.ts');
  for (const man of [false, true]) { const g = man ? 'm' : 'w', wet = /수영복|래시가드/; assert.ok(!bodiesOf(man, false).some((x) => wet.test(x))); assert.ok(PHOTO_BODY[g].slice(WATER[g]).every((x) => wet.test(x))); assert.equal(bodiesOf(man, true).length, PHOTO_BODY[g].length); PHOTO_TOP.forEach((_, i) => assert.ok(bodyOf(i, man) < WATER[g])); }
});
