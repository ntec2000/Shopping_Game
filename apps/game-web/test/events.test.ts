import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, badge, filterEvents, safeHref, type EventItem } from '../src/events/events.ts';

const T = '2026-12-12';
const ev = (id: string, start: string, end: string, extra: Partial<EventItem> = {}): EventItem =>
  ({ id, src: 'x', kind: 'show', title: id, place: '', region: '서울', genre: '', start, end, href: null, ...extra });

test('날짜 더하기는 한국 날짜 기준', () => { assert.equal(addDays(T, 1), '2026-12-13'); assert.equal(addDays('2026-12-31', 1), '2027-01-01'); });
test('배지: 진행 중·오늘 끝·D-n', () => {
  assert.equal(badge(ev('a', '2026-12-01', '2026-12-20'), T), '진행 중');
  assert.equal(badge(ev('a', '2026-12-01', T), T), '오늘 끝');
  assert.equal(badge(ev('a', '2026-12-15', '2026-12-15'), T), 'D-3');
});
test('필터: 끝난 것 빼고, 지역·종류·날짜, 진행 중 먼저', () => {
  const xs = [ev('끝남', '2026-11-01', '2026-12-11'), ev('나중', '2026-12-20', '2026-12-21'), ev('지금', '2026-12-01', '2026-12-31'),
    ev('부산', T, T, { region: '부산' }), ev('축제', T, T, { kind: 'festival' })];
  assert.deepEqual(filterEvents(xs, {}, T).map((e) => e.id), ['부산', '지금', '축제', '나중']);
  assert.deepEqual(filterEvents(xs, { region: '부산' }, T).map((e) => e.id), ['부산']);
  assert.deepEqual(filterEvents(xs, { kind: 'festival' }, T).map((e) => e.id), ['축제']);
  assert.deepEqual(filterEvents(xs, { from: '2026-12-20', to: '2026-12-20' }, T).map((e) => e.id), ['나중', '지금']);
});
test('링크는 https만', () => { assert.equal(safeHref('javascript:alert(1)'), null); assert.equal(safeHref('http://a.com/x'), null); assert.ok(safeHref('https://www.kopis.or.kr/a')); });
