import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actOf, ACTS } from '../src/talk/earn-data.ts';
import { activityMock } from '../src/api/activity-mock.ts';
import { commentContent } from '../src/talk/kit/community.ts';
import { ANSWER } from '../src/talk/app/club3.ts';
import { W, W_CLOCK } from '../src/talk/work-data.ts';

test('활동 포인트: 보낸 것을 활동으로 나누고, 고친 글·후기·모르는 것은 세지 않는다', () => {
  const m = (x: object) => actOf('m.room.message', { msgtype: 'm.text', body: '안녕', ...x });
  assert.deepEqual([m({}), m({ 'com.kkakkabatalk.listing': {} }), m({ 'com.kkakkabatalk.article': {} }), m({ 'com.kkakkabatalk.story': {} }), m(commentContent('$a', '네'))], ['talk', 'market', 'post', 'post', 'comment']);
  assert.equal(m({ 'com.kkakkabatalk.article': {}, 'm.relates_to': { rel_type: 'm.replace' } }), null);
  assert.deepEqual([actOf(ANSWER, {}), actOf(W.done, {}), actOf(W_CLOCK, {}), actOf('com.kkakkabatalk.tradereview', {}), actOf('m.reaction', {})], ['answer', 'work', 'work', null, null]);
});
test('활동 포인트: 활동마다 하루 한 번이고 없는 활동은 거절한다', () => {
  const led = new Map<string, number>(), o = (day: string) => ({ day, points: () => [...led.values()].reduce((a, b) => a + b, 0), has: (k: string) => led.has(k), credit: (a: number, _w: string, k: string) => led.has(k) ? 0 : (led.set(k, a), a) });
  const go = (act: string, day = '2026-12-20') => (activityMock('POST', { act }, o(day)) as { credited: number }).credited;
  assert.deepEqual([go('talk'), go('talk'), go('ai'), go('talk', '2026-12-21')], [30, 0, 30, 30]);
  for (const bad of ['review', 'constructor', '']) assert.throws(() => go(bad));
  const v = activityMock('GET', {}, o('2026-12-20')) as { rows: { id: string; done: boolean }[] };
  assert.equal(v.rows.length, Object.keys(ACTS).length); assert.deepEqual(v.rows.filter((x) => x.done).map((x) => x.id), ['talk', 'ai']);
});
test('활동 하나마다: 좋아요·댓글·글 종류를 가르고 고친 글과 대화는 빼기', async () => {
  const { eventOf } = await import('../src/talk/earn-data.ts');
  const A = 'com.kkakkabatalk.article';
  assert.deepEqual(eventOf('m.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: '$x', key: '❤️' } }), { kind: 'like' });
  assert.deepEqual(eventOf('m.room.message', { body: '좋아요', 'm.relates_to': { rel_type: 'm.thread', event_id: '$x' } }), { kind: 'comment' });
  assert.equal(eventOf('m.room.message', { body: '고침', 'm.relates_to': { rel_type: 'm.replace', event_id: '$x' } }), null);
  assert.equal(eventOf('m.room.message', { msgtype: 'm.text', body: '안녕' }), null);
  assert.deepEqual(eventOf('m.room.message', { body: 'x', [A]: { body: '짧아' } }), { kind: 'post', short: true });
  assert.deepEqual(eventOf('m.room.message', { body: 'x', [A]: { body: '오늘 동네 빵집에 다녀왔어요. 정말 맛있었어요' } }), { kind: 'post', short: false });
  assert.deepEqual(eventOf('m.room.message', { body: 'x', [A]: { body: '사진', photos: ['mxc://a/b'] } }), { kind: 'media' });
  assert.deepEqual(eventOf('m.room.message', { body: '사진 1장', 'com.kkakkabatalk.story': { photos: [{ url: 'mxc://a/b' }] }, [A]: { tags: [] } }), { kind: 'media' });
  assert.deepEqual(eventOf('m.room.message', { body: 'x', [A]: { body: '가'.repeat(300) } }), { kind: 'blog' });
});
test('활동 계급: 이등병부터 대장까지 19단계, 기본값은 사용자가 정한 표', async () => {
  const { RANKS } = await import('../src/ui/rank.ts');
  assert.equal(RANKS.length, 19); assert.equal(RANKS.at(-1)![0], '대장'); assert.ok(RANKS.every(([, n], i) => i === 0 || n > RANKS[i - 1]![1]));
  assert.deepEqual(RANKS.slice(1).map((r) => r[1]), [10_000, 20_000, 30_000, 50_000, 60_000, 70_000, 80_000, 100_000, 120_000, 130_000, 150_000, 170_000, 180_000, 200_000, 230_000, 250_000, 280_000, 300_000]); // 사용자가 정한 진급 기준(12-26)
  assert.deepEqual(RANKS.slice(4, 9).map((r) => r[2]), [200, 300, 500, 600, 700]); // 하사~준위 축하 포인트
});
test('통화, 사진첩, 축하 카드도 활동으로 센다', async () => {
  const { eventOf, EVENTS } = await import('../src/talk/earn-data.ts');
  const { CALL_LOG } = await import('../src/talk/p2p/signal.ts'), log = (sec: number) => eventOf('m.room.message', { body: '통화', [CALL_LOG]: { sec } });
  assert.deepEqual([log(60), log(59), log(NaN)], [{ kind: 'call' }, null, null]);
  assert.deepEqual(eventOf('com.kkakkabatalk.photo', { items: [{ u: 'mxc://a/b' }] }), { kind: 'photo' }); assert.equal(eventOf('com.kkakkabatalk.photo', { del: ['mxc://a/b'] }), null);
  assert.deepEqual(eventOf('m.room.message', { body: '축하해요', 'com.kkakkabatalk.card': { design: 'cake' } }), { kind: 'greet' }); assert.ok(Object.keys(EVENTS).length >= 20);
});
