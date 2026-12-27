import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byMonth, mark, MARK_MAX, onThisDay, oneEach, PHOTO, readMarks, shotsOf, takenAt, trail, under, type Shot } from '../src/talk/app/album.ts';
const u = (n: number | string) => `mxc://a.kr/p${n}`, ev = (id: string, sender: string, ts: number, content: Record<string, unknown>, more = {}) => ({ event_id: id, sender, type: PHOTO, origin_server_ts: ts, content, ...more });
const shot = (n: number, ts: number): Shot => ({ url: u(n), ts, by: '@a', room: '!r', id: `e${n}`, from: 'album' });
test('사진을 모으고, 지우기는 올린 사람과 관리자만', () => {
  const evs = [ev('1', '@a', 100, { items: [{ u: u(1), d: 50 }, { u: u(2) }, { u: 'http://x/y' }] }), ev('2', '@b', 200, { items: [{ u: u(3), d: 999 }] }), ev('3', '@b', 300, { del: [u(1)] }), ev('4', '@a', 400, { del: [u(2)] }), ev('5', '@boss', 500, { del: [u(3)] }), ev('6', '@a', 600, { items: [{ u: u(4) }] }, { redacted: true })];
  assert.deepEqual(shotsOf('!r', evs, (x) => x === '@boss').map((s) => [s.url, s.ts]), [[u(1), 50]]);
});
test('찍은 때: 사진 속 날짜, 없으면 파일 날짜, 앞날은 지금', () => {
  const b = new TextEncoder().encode('Exif\0\0 2021:05:03 10:20:30\0 2020:12:25 09:00:00\0'), now = new Date(2026, 0, 1).getTime();
  assert.equal(takenAt(b, 1, now), new Date(2020, 11, 25, 9).getTime()); assert.equal(takenAt(new Uint8Array(10), 777, now), 777); assert.equal(takenAt(new Uint8Array(0), now + 5, now), now);
});
test('과거 같은 날과 달 묶음', () => {
  const now = new Date(2026, 11, 25, 9).getTime(), a = shot(1, new Date(2025, 11, 25, 20).getTime()), b = shot(2, new Date(2023, 11, 25).getTime()), c = shot(3, new Date(2025, 11, 24).getTime()), d = shot(4, now);
  assert.deepEqual(onThisDay([b, a, c, d], now).map((x) => [x.years, x.shots.length]), [[1, 1], [3, 1]]);
  assert.deepEqual(byMonth(oneEach([b, a, c, d, a])).map((x) => [x.key, x.shots.length]), [['2026-12', 1], ['2025-12', 2], ['2023-12', 1]]);
});
test('하위 앨범: 안 보이는 윗 앨범이나 서로 물린 앨범도 사라지지 않는다', () => {
  const rows = [{ id: 'a', up: '' }, { id: 'b', up: 'a' }, { id: 'c', up: 'b' }, { id: 'd', up: 'none' }, { id: 'x', up: 'y' }, { id: 'y', up: 'x' }, { id: 'z', up: 'x' }], ids = (up: string) => under(rows, up).map((r) => r.id);
  assert.deepEqual(trail(rows, 'c'), ['a', 'b', 'c']); assert.deepEqual(ids('a'), ['b']);
  const seen = new Set<string>(), walk = (up: string) => { for (const i of ids(up)) if (!seen.has(i)) { seen.add(i); walk(i); } }; walk('');
  assert.deepEqual([...seen].sort(), rows.map((r) => r.id).sort());
});
test('즐겨찾기와 보관 표시', () => {
  const m = mark(readMarks({ fav: [u(1), 'x', u(1)] }), 'put', [u(2)], true); assert.deepEqual(m, { fav: [u(1)], put: [u(2)] }); assert.deepEqual(mark(m, 'fav', [u(1)], false).fav, []);
  assert.throws(() => mark({ fav: Array.from({ length: MARK_MAX }, (_, i) => u(i)), put: [] }, 'fav', [u('new')], true), RangeError);
});
