// 습관 정원, 식물 일지, 하루 기록, 마니또, 펫의 규칙
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, readHabits, stageOf, thirsty, toggleDay, toNext, weeks } from '../src/life/habits.ts';
import { askOf, cleanDay, cleanPlant, cleanPlantLog, dueOf, monthCells, shiftMonth } from '../src/life/nature.ts';
import { draw, missionOf, rand } from '../src/life/manito.ts';
import { dec, enc, gameOf, lock, newKeys, open, publicOf, readNote, type Line, type Note } from '../src/life/manito-room.ts';
import { act, canLeave, DAY_CAP, giveSnacks, GROW, leave, needOf, newPet, pass, readSave, stageOf as petStage, typeOf, type Pet } from '../src/life/pet.ts';

test('습관: 예전 기록을 그대로 읽고, 틀린 값은 버린다', () => {
  assert.deepEqual(readHabits([{ name: '물', days: ['2026-12-25', '2026-12-24', '2026-12-24', 'x'] }, { name: '', days: [] }, null, { name: '걷기', days: 3 }]), [{ name: '물', days: ['2026-12-24', '2026-12-25'] }]);
  assert.deepEqual(readHabits('x'), []); assert.equal(kindOf({ name: 'a', days: [] }, 1), 'tulip'); assert.equal(readHabits([{ name: 'a', days: [], plant: 'toString' }])[0]!.plant, undefined);
});
test('습관: 자라는 단계와 시들기', () => {
  assert.deepEqual([0, 1, 3, 4, 10, 20, 21, 400].map(stageOf), [0, 1, 1, 2, 3, 3, 4, 4]); assert.equal(toNext(4), 6); assert.equal(toNext(30), 0);
  const h = { name: 'a', days: ['2026-12-22'] }; assert.equal(thirsty(h, '2026-12-24'), false); assert.equal(thirsty(h, '2026-12-25'), true); assert.equal(thirsty(toggleDay(h, '2026-12-25'), '2026-12-25'), false); assert.equal(thirsty({ name: 'a', days: [] }, '2026-12-25'), false);
  const w = weeks('2026-12-25'); assert.equal(w.length, 12); assert.equal(w[11]![5], '2026-12-25'); assert.equal(w[11]![6], ''); assert.equal(w[0]![0], '2026-10-04');
});
test('식물 일지: 물 줄 차례를 셈한다', () => {
  const p = cleanPlant({ id: 'p1', name: '몬스테라', water: 7, feed: '' }), log = (date: string, kind = 'water') => cleanPlantLog({ plant: 'p1', kind, date });
  assert.deepEqual(dueOf([p], [], '2026-12-25').map((x) => [x.kind, x.left]), [['water', 0]]); assert.equal(dueOf([p], [log('2026-12-20'), log('2026-12-10'), log('2026-12-25', 'feed')], '2026-12-25')[0]!.left, 2); assert.equal(dueOf([p], [log('2026-12-10')], '2026-12-25')[0]!.left, -8);
  assert.throws(() => cleanPlant({ name: ' ' })); assert.throws(() => cleanPlant({ name: 'a', water: 1.5 })); assert.throws(() => cleanPlantLog({ kind: 'grow', date: '2026-12-25' })); assert.throws(() => cleanPlantLog({ kind: 'water', date: '어제' }));
});
test('하루 기록: 하루 한 장, 앞날은 막는다', () => {
  assert.equal(cleanDay({ id: '2026-12-25', mood: 4, text: ' 좋음 ' }, '2026-12-25').text, '좋음'); assert.throws(() => cleanDay({ id: '2026-12-26', mood: 4 }, '2026-12-25')); assert.throws(() => cleanDay({ id: '2026-12-25', mood: 6 }, '2026-12-25'));
  const c = monthCells('2026-02'); assert.equal(c.length, 28); assert.equal(c[0], '2026-02-01'); assert.equal(monthCells('2026-12').filter((x) => !x).length, 2); assert.equal(shiftMonth('2026-01', -1), '2025-12'); assert.notEqual(askOf('2026-12-24'), askOf('2026-12-25'));
});
test('마니또: 모두 한 사람씩, 자기 자신과 안 되는 짝은 빼고', () => {
  for (let k = 0; k < 200; k++) {
    const n = 3 + k % 12, p = Array.from({ length: n }, (_, i) => `u${i}`), ban: [string, string][] = n > 5 ? [['u0', 'u1'], ['u2', 'u3']] : [], got = draw(p, ban)!;
    assert.equal(got.size, n); assert.equal(new Set(got.values()).size, n); for (const [a, b] of got) { assert.notEqual(a, b); assert.ok(!ban.some((x) => x.includes(a) && x.includes(b))); assert.notEqual(got.get(b), a); }
  }
  assert.equal(draw(['a', 'b']), null); assert.equal(draw(['a', 'a', 'b']), null); assert.equal(draw(['a', 'b', 'c'], [['a', 'b']]), null);
  assert.ok(draw(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']])); // 답이 드물어도 찾는다
  const big = Array.from({ length: 60 }, (_, i) => `u${i}`); assert.equal(draw(big)!.size, 60);
  const seen = new Set(Array.from({ length: 300 }, () => rand(5))); assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4]); assert.equal(missionOf('a', '2026-12-25'), missionOf('a', '2026-12-25'));
});
test('마니또: 받는 사람만 자기 쪽지를 연다', async () => {
  const people = ['@a:x', '@b:x', '@c:x'], keys = new Map(await Promise.all(people.map(async (u) => [u, await newKeys()] as const))), pub = new Map(await Promise.all(people.map(async (u) => [u, await publicOf(keys.get(u)!)] as const)));
  const got = draw(people)!, d = await lock('game-0001', got, (u) => pub.get(u)!); assert.ok(readNote(d)); assert.ok(!JSON.stringify(Object.values(d.to)).includes('@'));
  for (const u of people) assert.equal(await open(d, u, keys.get(u)!.privateKey), got.get(u));
  await assert.rejects(open(d, '@a:x', keys.get('@b:x')!.privateKey)); // 남의 쪽지
  await assert.rejects(open({ ...d, to: { ...d.to, '@a:x': d.to['@b:x']! } }, '@b:x', keys.get('@a:x')!.privateKey)); // 바꿔 끼움
  assert.equal(new Set(Object.values(d.to).map((x) => x.length)).size, 1); await assert.rejects(crypto.subtle.exportKey('pkcs8', keys.get('@a:x')!.privateKey)); assert.deepEqual(dec(enc(new Uint8Array([0, 255]))), new Uint8Array([0, 255]));
});
test('마니또: 연 사람의 뽑기만 인정하고 틀린 모양은 버린다', () => {
  const id = 'game-0001', start: Note = { t: 'start', id, title: '방', note: '', until: '2026-12-31' }, to = { a: 'QQ==', b: 'QQ==', c: 'QQ==' }, line = (sender: string, ts: number, note: unknown): Line => ({ sender, ts, note: readNote(note)! });
  const join = (ts: number, u: string, key = 'QUJD') => line(u, ts, { t: 'join', id, key, wish: '' }), base = [line('a', 1, start), join(2, 'a'), join(3, 'b'), join(4, 'c')];
  assert.equal(gameOf(id, [...base, line('b', 5, { t: 'draw', id, eph: 'QQ==', to })])!.draw, null);
  const g = gameOf(id, [...base, line('a', 5, { t: 'draw', id, eph: 'QQ==', to }), line('b', 6, { t: 'reveal', id, to: 'c' }), line('z', 7, { t: 'reveal', id, to: 'c' }), line('c', 8, { t: 'reveal', id, to: 'c' })])!; assert.deepEqual([...g.reveals], [['b', 'c']]);
  assert.equal(gameOf(id, [...base, join(9, 'b', 'REVG')])!.joins.get('b')!.key, 'REVG'); assert.equal(gameOf('game-0002', base), null);
  for (const bad of [null, { t: 'start', id: 'x' }, { ...start, title: '' }, { ...start, until: '내일' }, { t: 'join', id, key: '<b>', wish: '' }, { t: 'draw', id, eph: 'QQ==', to: { a: 'QQ==' } }]) assert.equal(readNote(bad), null);
});

const H = 3_600_000, T = Date.UTC(2026, 11, 25), D = '2026-12-25', awake = () => false;
const hatch = (): Pet => { let p = newPet('cat', '콩이', T, D); for (let i = 0; i < 5; i++) p = act(p, 'warm', T); return p; };
test('펫: 알은 기다려 주고, 시간이 지나면 배고파진다', () => {
  const egg = newPet('dog', 'a', T, D); assert.equal(pass(egg, T + 500 * H, D, awake).food, 70); assert.throws(() => act(egg, 'feed', T));
  const p = hatch(); assert.equal(petStage(p), 1); const later = pass(p, T + 4 * H, D, awake); assert.ok(Math.abs(later.food - (70 - 18)) < .01); assert.ok(pass(p, T + 4 * H, D, () => true).food > later.food);
  // 나눠 셈해도 같다
  let q = p; for (let i = 1; i <= 48; i++) q = pass(q, T + i * H / 12, D, awake); assert.ok(Math.abs(q.food - later.food) < 1e-6);
  const gone = pass(p, T + 9999 * H, '2027-12-25', awake); assert.equal(gone.sick, true); assert.equal(gone.xp, p.xp); assert.equal(needOf(gone), 'sick'); assert.equal(act(gone, 'heal', T).sick, false); assert.equal(pass(p, T - 5 * H, D, awake).at, T - 5 * H);
});
test('펫: 하루에 자라는 양이 정해져 있고 할 수 없는 돌봄은 막는다', () => {
  let p = hatch(); for (let i = 0; i < 50; i++) p = act({ ...p, food: 10, energy: 90 }, 'feed', T); assert.equal(p.today, DAY_CAP); assert.equal(p.xp, DAY_CAP);
  assert.throws(() => act({ ...p, food: 95 }, 'feed', T)); assert.throws(() => act({ ...p, sick: true }, 'play', T)); assert.throws(() => act({ ...p, snacks: 0 }, 'snack', T)); assert.throws(() => act({ ...p, asleep: true }, 'play', T)); assert.equal(typeOf(p), 'food');
  const a = act(p, 'love', T + H); assert.equal(act(a, 'love', T + H + 1000).care.love, a.care.love);
});
test('펫: 간식은 지킨 습관만큼, 껐다 켜도 늘지 않는다', () => {
  let p = { ...hatch(), snacks: 0 }; ({ pet: p } = giveSnacks(p, 2)); assert.equal(p.snacks, 2); ({ pet: p } = giveSnacks(p, 0)); ({ pet: p } = giveSnacks(p, 2)); assert.equal(p.snacks, 2); assert.equal(giveSnacks(p, 9).n, 3);
});
test('펫: 앨범과 깨진 저장값', () => {
  const p = { ...hatch(), xp: 480 }; assert.ok(canLeave(p)); const s = leave({ pet: p, album: [] }, T); assert.equal(s.pet, null); assert.equal(s.album.length, 1); assert.equal(leave({ pet: hatch(), album: [] }, T).pet!.name, '콩이');
  assert.deepEqual(readSave(null), { pet: null, album: [] }); assert.deepEqual(readSave(JSON.parse(JSON.stringify({ pet: p, album: s.album }))), { pet: p, album: s.album });
  const bad = readSave({ pet: { kind: 'cat', name: 'x', food: 999, xp: 'a', asleep: 1, care: null }, album: [{ kind: 'constructor' }] }); assert.equal(bad.pet!.food, 100); assert.equal(bad.pet!.xp, 0); assert.equal(bad.album.length, 0); assert.equal(readSave({ pet: { kind: '__proto__', name: 'x' } }).pet, null); assert.equal(GROW[4], 320);
});

test('새 화면의 글은 모두 영어 글이 있다', async () => {
  const { readFile } = await import('node:fs/promises'), { lifeEn } = await import('../src/talk/i18n/life-en.ts');
  const { shopEn } = await import('../src/talk/i18n/shop-en.ts'), { screensEn } = await import('../src/talk/i18n/screens-en.ts'), { gamesEn } = await import('../src/talk/i18n/games-en.ts');
  const { screenText } = await import('../src/talk/i18n/screens.ts'), { en } = await import('../src/talk/i18n/en.ts'), to = screenText(en, { ...gamesEn, ...lifeEn, ...shopEn, ...screensEn });
  for (const [k, v] of Object.entries(lifeEn)) { assert.deepEqual([...v.matchAll(/\{\d\}/g)].sort().join(), [...k.matchAll(/\{\d\}/g)].sort().join(), k); assert.ok(!/[가-힣]/.test(v), v); }
  const miss: string[] = [];
  for (const f of ['life/habits', 'life/nature', 'life/day', 'life/manito', 'life/manito-ui', 'life/pet', 'pages/garden', 'pages/nature-log', 'pages/manito', 'pages/pet', 'talk/manito']) {
    const code = (await readFile(new URL(`../src/${f}.ts`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [, a, b] of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)) { const s = (a ?? b!).replace(/\$\{[^}]*\}/g, '3'); if (/[가-힣]/.test(to(s)) && !/ 주는$|^3 간격은/.test(s)) miss.push(`${f}: ${s}`); }
  }
  assert.deepEqual(miss, []);
});
