import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP, clipDay, dayParts, partOf, quietHour } from '../src/talk/app/day-clip.ts';

test('하루 조각: KST 날짜, 시간대 나누기, 밤 알림 막기', () => {
  const at = (iso: string) => Date.parse(iso); // UTC 시각
  assert.equal(clipDay(at('2026-12-22T15:30:00Z')), '2026-12-23'); // KST 00:30
  assert.equal(partOf(5), '새벽'); assert.equal(partOf(6), '아침'); assert.equal(partOf(13), '낮'); assert.equal(partOf(23), '밤');
  const m = (id: string, iso: string, tag = true) => ({ id, sender: '@a:x', ts: at(iso), file: { mxc: 'mxc://x/' + id }, content: tag ? { [CLIP]: { v: 1 } } : {} });
  const r = dayParts([m('c', '2026-12-23T09:00:00Z'), m('a', '2026-12-22T23:00:00Z'), m('b', '2026-12-23T01:00:00Z', false), m('z', '2026-12-23T16:00:00Z')], '2026-12-23');
  assert.deepEqual(r.clips.map((x) => x.id), ['a', 'c']); assert.deepEqual(r.parts.map(([k, v]) => [k, v.length]), [['아침', 1], ['저녁', 1]]);
  assert.equal(quietHour('23:00'), true); assert.equal(quietHour('06:30'), true); assert.equal(quietHour('12:00'), false);
});
