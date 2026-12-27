import test from 'node:test';
import assert from 'node:assert/strict';
import { daily, postStats, readCover } from '../src/talk/app/cover.ts';

const DAY = 86_400_000, now = Date.UTC(2026, 11, 23, 3); // 한국 12시
const ev = (id: string, ts: number, content: Record<string, unknown>) => ({ event_id: id, type: 'm.room.message', sender: '@a:x', origin_server_ts: ts, content }) as never;

test('커버: 우리 사진 주소만, 위치는 0~100, 글자는 정해진 값만', () => {
  assert.deepEqual(readCover({ img: 'https://evil/x.png', pos: 140, ink: 'red', intro: 'a'.repeat(3000) }), { img: '', pos: 100, ink: 'dark', intro: 'a'.repeat(2000), field: '' });
  assert.equal(readCover({ img: 'mxc://kkakkabatalk.test/AbC-1' }).img, 'mxc://kkakkabatalk.test/AbC-1');
});

test('통계: 글마다 댓글 수, 날마다 받은 댓글을 한국 날짜로', () => {
  const evs = [ev('$p1', now - 2 * DAY, { body: '첫 글' }), ev('$c1', now - DAY, { body: '댓글', 'm.relates_to': { rel_type: 'm.thread', event_id: '$p1' } }), ev('$c2', now, { body: '댓글2', 'm.relates_to': { rel_type: 'm.thread', event_id: '$p1' } })];
  const posts = postStats(evs); assert.equal(posts.length, 1); assert.equal(posts[0]!.comments, 2);
  assert.deepEqual(daily(evs, new Set(['$p1']), 3, now), [0, 1, 1]);
});
