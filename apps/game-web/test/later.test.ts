import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { addPlan, local, morning, quick, readPlans, sortPlans } from '../src/talk/app/later.ts';
import { readCard } from '../src/talk/app/anniv.ts';
import { readLook, TPL, TPLS } from '../src/talk/app/greet.ts';
const DAY = 86_400_000, now = new Date(2026, 11, 25, 5, 40).getTime(), plan = (id: string, at: number) => ({ id, room: '!r:x', at, content: { body: 'a' } });
test('먼 날 예약: 서버 기간 안으로 들어온 것만 맡기고, 지난 것은 저절로 보내지 않는다', () => {
  const s = sortPlans([plan('late', now - 1), plan('soon', now + 30_000), plan('ready', now + DAY), plan('wait1', now + DAY + 1)], now, DAY);
  assert.deepEqual([s.missed.map((x) => x.id), s.ready.map((x) => x.id), s.wait.map((x) => x.id)], [['late', 'soon'], ['ready'], ['wait1']]);
});
test('적어 둔 예약은 모양이 맞는 것만, 30개와 크기 한도까지', () => {
  assert.equal(readPlans([plan('okay', 1), { id: 'x' }, null, { ...plan('okay2', 1), room: 'bad' }, { ...plan('okay3', 1), at: NaN }]).length, 1); assert.deepEqual(readPlans('x'), []);
  let list = readPlans([]); for (let i = 0; i < 30; i++) list = addPlan(list, plan(`plan${i}`, i)); assert.equal(addPlan(list, plan('plan0', 9)).length, 30, '같은 번호는 바꾼다');
  assert.throws(() => addPlan(list, plan('more', 1))); assert.throws(() => addPlan([], { ...plan('big1', 1), content: { body: '가'.repeat(17_000) } }));
});
test('바로 고르는 시각과 기념일 아침', () => {
  assert.deepEqual(quick(now).map(([, t]) => local(t)), ['2026-12-25T06:40', '2026-12-25T19:00', '2026-12-26T09:00', '2026-12-26T12:00']); assert.equal(quick(new Date(2026, 11, 25, 18, 30).getTime()).length, 3);
  assert.equal(local(morning(now, 3)), '2026-12-28T09:00'); assert.equal(local(morning(now, 0)), '2026-12-25T09:00'); assert.equal(morning(new Date(2026, 11, 25, 10).getTime(), 0), 0);
});
test('카드: 그림 파일이 모두 있고, 옛 카드도 열리고, 받은 꾸밈은 정해진 것만', () => {
  for (const k of TPLS) { assert.ok(existsSync(new URL(`../public/greet/${k}.svg`, import.meta.url)), k); assert.ok(TPL[k][3].every((t) => t.length <= 300)); }
  const old = readCard({ id: 'card12', text: '축하', design: 'flower' })!; assert.equal(old.tpl, 'rose'); assert.equal(old.gift, false);
  const bad = readCard({ id: 'card12', text: '축하', design: 'cake', tpl: 'constructor', gift: true, st: { font: 'x"y', ink: 'red;}', fx: 'toString', size: 'l', bold: 1 } })!; assert.equal(bad.tpl, 'cake'); assert.deepEqual(bad.st, { font: '', size: 'l', ink: '', align: 'center', fx: '', bold: false }); assert.equal(bad.gift, true);
  assert.equal(readCard({ id: 'card12', text: '추모', tpl: 'mum', gift: true })!.gift, false); assert.equal(readLook({ fx: 'pop' }, 'candle').fx, '');
});
