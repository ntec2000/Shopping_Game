import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameFrom, change, csvCell, daysFrom, goodTimes, isEmpty, nameKey, pairOnly, pairSide, rate, roomStat, sheetRows, toCsv, type Stat, knownTop } from '../src/stats/calc.ts';
import { loadCatalog } from '../src/talk/app/context-ads.ts';

const H = 3_600_000, D = 24 * H;
test('지난 기간 비교: 0이거나 모르면 %를 말하지 않는다', () => {
  assert.deepEqual(change(150, 100), { dir: 'up', pct: 50 }); assert.deepEqual(change(50, 100), { dir: 'down', pct: 50 });
  assert.equal(change(5, 0), null); assert.equal(change(5, null), null); assert.equal(rate(3, 20), null); assert.equal(rate(3, 60), 5);
});
test('좋은 시간: 자료가 적거나 고르면 추천하지 않는다', () => {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 2));
  assert.deepEqual(goodTimes({ grid, days: 28, total: 336 }), []);
  grid[4]![19] = 40; grid[4]![18] = 10;
  assert.deepEqual(goodTimes({ grid, days: 28, total: 382 }), [{ day: 4, hour: 18, n: 50 }]);
  assert.deepEqual(goodTimes({ grid, days: 10, total: 382 }), []); assert.deepEqual(goodTimes({ grid, days: 28, total: 60 }), []);
});
test('엑셀: 수식으로 시작하는 글을 막고, 숨긴 칸은 넣지 않는다', () => {
  for (const s of ['=1+1', '+1', '-1', '@a', ' =1', '\t=1']) assert.ok(/^"?'/.test(csvCell(s)), s);
  assert.equal(csvCell('a"b,c'), '"a""b,c"'); assert.equal(csvCell(-3), '-3'); assert.ok(toCsv([['가']]).startsWith('\ufeff가'));
  const s: Stat = { kind: 'ad', scope: '', days: 7, from: '2026-12-28', to: '2027-01-03', now: 0, hours: [], busy: { grid: [], days: 0, total: 0 }, src: [], top: [], metrics: [{ key: 'show', total: 7, before: null, daily: [1, 1, 1, 1, 1, 1, 1] }],
    people: { month: '2026-12', min: 10, groups: { show: { sex: { cells: [{ cell: 'f', n: 20 }], hidden: true }, age: { cells: [], hidden: true }, region: { cells: [], hidden: false } } } } };
  const id = (x: string) => x, rows = sheetRows(s, { metric: id, src: id, cell: (_, c) => c, group: id, dim: id, top: (x) => x.id }, id);
  assert.ok(rows.some((r) => r[0] === '2027-01-03' && r[1] === 1)); assert.deepEqual(rows.at(-1), ['f', 20]); assert.equal(rows.flat().includes('age (show)'), false);
  assert.deepEqual(daysFrom('2026-12-31', 2), ['2026-12-31', '2027-01-01']);
});
test('단톡방: 받은 글로만 세고, 다 받지 않았으면 지난 기간과 비교하지 않는다', () => {
  const now = Date.parse('2026-12-23T12:00:00+09:00'), m = (sender: string, ago: number, deleted = false) => ({ sender, ts: now - ago, deleted });
  const msgs = [m('a', H), m('a', 2 * H), m('b', 3 * H), m('b', D), m('c', 8 * D), m('a', H, true)];
  const part = roomStat(msgs, [now - D], 7, now, false), all = roomStat(msgs, [], 7, now, true);
  assert.equal(part.metrics[0]!.total, 4); assert.equal(part.metrics[0]!.before, null); assert.equal(part.metrics[1]!.total, 3); assert.equal(part.metrics[2]!.total, 1);
  assert.equal(all.metrics[0]!.before, 1); assert.equal(part.metrics[0]!.daily.at(-1), 3); assert.equal(part.hours.reduce((a, b) => a + b, 0), 4); assert.equal(part.hours[47], 0); assert.equal(part.hours[46], 1);
  assert.equal(part.busy.grid[2]![11], 1); assert.equal(isEmpty(roomStat([], [], 7, now, true)), true);
});
test('광고 비교: 한 기기에는 늘 한쪽만, 여러 기기에는 반씩', () => {
  const p = 'a'.repeat(32), list = [{ id: 1, pair: `${p}:0` }, { id: 2, pair: `${p}:1` }, { id: 3 }];
  const one = pairOnly(list, 'seed'); assert.equal(one.length, 2); assert.deepEqual(pairOnly(list, 'seed'), one);
  let n = 0; for (let i = 0; i < 4000; i++) n += pairSide(p, `device-${i}`); assert.ok(n > 1850 && n < 2150, String(n));
});
test('들어온 길: 앞 화면이나 주소의 표시로만 정하고, 모르면 비워 둔다', () => {
  assert.deepEqual([[null, '#/shops?f=qr'], [null, '#/shops'], ['#/talk', '#/shops'], ['#/', '#/mall?shop=a'], ['#/work', '#/shops']].map(([a, b]) => cameFrom(a, b!)), ['qr', '', 'chat', 'home', '']);
});
test('톡 가게 상품은 이름을 바꾼 값으로만 센다: 같은 이름은 같고, 다른 이름은 다르며, 서버가 받는 글자만', () => {
  assert.equal(nameKey('호두파이'), nameKey('호두파이')); assert.notEqual(nameKey('호두파이'), nameKey('호두과자'));
  assert.match(nameKey('겨울 케이크 🎂'), /^[A-Za-z0-9]{1,64}$/);
});
test('비교 중인 광고 표시는 모양이 맞을 때만 받는다', () => {
  const e = (id: string, pair: unknown) => ({ id, kind: 'ad', topic: 'cafe', words: ['커피'], title: id, route: '#/perks', pair }), ok = `${'a'.repeat(32)}:1`;
  assert.deepEqual(loadCatalog([e('a', ok), e('b', 'x:3'), e('c', 5)], 10).map((x) => x.pair), [ok, undefined, undefined]);
});

test('이름을 모르는 것은 순위에 올리지 않고 맨 아래에 합친다', () => {
  const top = [{ id: '$fake', title: null, n: 9 }, { id: 'a', title: null, n: 5 }, { id: 'b', title: '빵', n: 3 }, { id: '$x', title: null, n: 1 }];
  assert.deepEqual(knownTop(top, (id) => id === 'a').map((x) => [x.id, x.n]), [['a', 5], ['b', 3], ['', 10]]);
  assert.deepEqual(knownTop([top[2]!], () => false), [top[2]]);
});
