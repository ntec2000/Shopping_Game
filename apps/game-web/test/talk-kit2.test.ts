import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, toggle, reactionContent } from '../src/talk/kit/reactions.ts';
import { applyEdits, canDeleteForAll, canEdit, editContent } from '../src/talk/kit/edit.ts';
import { notices, pin, unpin } from '../src/talk/kit/pins.ts';
import { POLL_END, POLL_RESPONSE, POLL_START, pollEnd, pollStart, pollVote, tally } from '../src/talk/kit/poll.ts';
import { drawer, search } from '../src/talk/kit/drawer.ts';
import { pending, scheduleRequest } from '../src/talk/kit/schedule.ts';
import { cardContent, readCard } from '../src/talk/kit/card.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

let n = 0;
const ev = (sender: string, type: string, content: Record<string, unknown>, ts = ++n * 1000, redacted = false): TEvent =>
  ({ event_id: `$e${n}`, sender, type, origin_server_ts: ts, content, redacted });
const msg = (sender: string, body: string, ts?: number) => ev(sender, 'm.room.message', { msgtype: 'm.text', body }, ts);

test('공감: 같은 사람 중복은 한 번, 지운 공감은 빼고, 내 것은 취소', () => {
  const m = msg('@a:x', '안녕');
  const r1 = ev('@b:x', 'm.reaction', reactionContent(m.event_id, '❤️'));
  const r2 = ev('@b:x', 'm.reaction', reactionContent(m.event_id, '❤️'));
  const r3 = ev('@me:x', 'm.reaction', reactionContent(m.event_id, '❤️'));
  const r4 = ev('@c:x', 'm.reaction', reactionContent(m.event_id, '👍'), undefined, true);
  const s = aggregate([m, r1, r2, r3, r4], '@me:x').get(m.event_id)!;
  assert.deepEqual(s.map((x) => [x.key, x.count]), [['❤️', 2]]);
  assert.deepEqual(toggle(s, '❤️'), { send: false, redact: r3.event_id });
  assert.deepEqual(toggle(s, '👍'), { send: true, redact: null });
});

test('수정·삭제: 본인 수정만, 가장 늦은 것, 삭제 표시', () => {
  const m = msg('@a:x', '오타 있음');
  const e1 = ev('@a:x', 'm.room.message', editContent(m, '고친 글 1'));
  const e2 = ev('@a:x', 'm.room.message', editContent(m, '고친 글 2'));
  const bad = ev('@b:x', 'm.room.message', editContent(m, '남이 고침'));
  const gone = ev('@a:x', 'm.room.message', { msgtype: 'm.text', body: 'x' }, undefined, true);
  const s = applyEdits([m, e1, e2, bad, gone]);
  assert.deepEqual(s.get(m.event_id), { body: '고친 글 2', edited: true, deleted: false });
  assert.equal(s.get(gone.event_id)!.deleted, true);
  assert.equal(s.has(e1.event_id), false, '수정 이벤트는 따로 그리지 않음');
  assert.ok(canEdit(m, '@a:x', m.origin_server_ts + 1000) && !canEdit(m, '@b:x', m.origin_server_ts));
  assert.ok(!canDeleteForAll(m, '@a:x', m.origin_server_ts + 25 * 3600_000) && canDeleteForAll(m, '@z:x', 0, true));
});

test('공지: 새 고정이 맨 앞, 지운 것은 건너뜀', () => {
  let p = pin(undefined, '$a'); p = pin(p.pinned, '$b'); p = pin(p.pinned, '$a');
  assert.deepEqual(p.pinned, ['$a', '$b']);
  assert.equal(notices(p.pinned, (id: string) => id === '$a')[0], '$b');
  assert.deepEqual(unpin(p.pinned, '$a').pinned, ['$b']);
  assert.equal(notices('엉뚱한 값').length, 0);
});

test('투표: 마지막 응답만, 마감 뒤 무시, 만든 사람만 마감, 익명은 끝날 때까지 숨김', () => {
  const st = ev('@a:x', POLL_START, pollStart('점심 뭐 먹지?', ['국밥', '짜장', '']));
  const id = st.event_id;
  const v = (who: string, ans: string[]) => ev(who, POLL_RESPONSE, pollVote(id, ans));
  const rel = [v('@b:x', ['a1']), v('@b:x', ['a2']), v('@c:x', ['a1']), v('@d:x', ['zz']), v('@me:x', ['a1'])];
  let t = tally(st, rel, '@me:x')!;
  assert.equal(t.answers.length, 2);
  assert.deepEqual(t.answers.map((a) => a.votes), [2, 1]); assert.equal(t.total, 3); assert.deepEqual(t.myVote, ['a1']);
  const fakeEnd = ev('@b:x', POLL_END, pollEnd(id));
  const end = ev('@a:x', POLL_END, pollEnd(id));
  const late = v('@c:x', ['a2']);
  t = tally(st, [...rel, fakeEnd, end, late], '@me:x')!;
  assert.ok(t.ended); assert.deepEqual(t.answers.map((a) => a.votes), [2, 1], '마감 뒤 투표 무시'); assert.deepEqual(t.winners, ['a1']);
  assert.ok(!tally(st, [...rel, fakeEnd], '@me:x')!.ended, '남은 마감 못 함');
  const hid = ev('@a:x', POLL_START, pollStart('비밀', ['예', '아니오'], { disclosed: false }));
  const h = tally(hid, [ev('@b:x', POLL_RESPONSE, pollVote(hid.event_id, ['a1']))], '@me:x')!;
  assert.ok(!h.showResults && h.answers.every((a) => a.votes === 0) && h.total === 1);
  assert.throws(() => pollStart('보기 하나', ['혼자']));
});

test('서랍·검색: 사진·파일·링크, 수정된 글로 찾기', () => {
  const img = ev('@a:x', 'm.room.message', { msgtype: 'm.image', body: 'a.jpg', url: 'mxc://x/1', info: { size: 100 } });
  const t = msg('@a:x', '여기 봐 https://kkakkaba.com/reward/#/live. 그리고 https://kkakkaba.com/reward/#/live');
  const m = msg('@b:x', '내일 만나요');
  const ed = ev('@b:x', 'm.room.message', editContent(m, '모레 만나요'));
  const d = drawer([img, t, m, ed]);
  assert.equal(d.photo.length, 1); assert.equal(d.link.length, 1); assert.equal(d.link[0]!.url, 'https://kkakkaba.com/reward/#/live');
  assert.deepEqual(search([img, t, m, ed], '모레').map((h) => h.eventId), [m.event_id]);
  assert.equal(search([m, ed], '내일').length, 0, '고치기 전 글로는 안 찾음');
  assert.equal(search([t], '여기봐').length, 1, '띄어쓰기 무시');
});

test('예약 메시지: 1분~24시간, 지난 것은 목록에서 뺌', () => {
  const now = 1_000_000;
  assert.ok('error' in scheduleRequest('!r:x', 't1', {}, now + 30_000, now));
  assert.ok('error' in scheduleRequest('!r:x', 't1', {}, now + 25 * 3600_000, now));
  const r = scheduleRequest('!r:x', 't1', { body: 'hi' }, now + 3600_000, now);
  assert.ok(!('error' in r) && r.path.endsWith('?org.matrix.msc4140.delay=3600000') && r.path.includes('!r%3Ax'));
  assert.deepEqual(pending([{ delayId: 'a', roomId: '!r:x', at: now - 1, preview: '' }, { delayId: 'b', roomId: '!r:x', at: now + 5, preview: '' }], now).map((s) => s.delayId), ['b']);
});

test('쇼핑 카드: 우리 주소만 카드로, 아니면 글로', () => {
  const c = cardContent({ kind: 'live', title: '에어프라이어', sub: '지금 40% 할인 중', emoji: '🍳', route: '#/live' });
  assert.match(c.body, /^\[가격 내림 경매\] 에어프라이어/);
  assert.equal(readCard(c)!.route, '#/live');
  const evil = { ...c, 'com.kkakkabatalk.card': { ...c['com.kkakkabatalk.card'], url: 'https://kkakkaba.com.evil.io/reward/#/live' } };
  assert.equal(readCard(evil), null);
  assert.equal(readCard({ ...c, 'com.kkakkabatalk.card': { ...c['com.kkakkabatalk.card'], kind: 'cash' } }), null);
  assert.throws(() => cardContent({ kind: 'game', title: 'x', route: 'javascript:alert(1)' }));
});
