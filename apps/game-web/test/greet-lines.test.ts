import assert from 'node:assert/strict';
import test from 'node:test';
import { TPLS } from '../src/talk/app/greet.ts';
import { linesFor, toggleLine } from '../src/talk/app/greet-lines.ts';
import { cardState } from '../src/talk/card-state.ts';

test('카드마다 추천 글이 열 개 이상이고 겹치지 않는다', () => {
  for (const t of TPLS) { const l = linesFor(t); assert.ok(l.length >= 10, t); assert.equal(new Set(l).size, l.length, t); }
  assert.ok(!linesFor('mum').some((x) => /축하|파이팅/.test(x)));
});
test('추천 글은 더하고 다시 누르면 빠지며 300자를 넘지 않는다', () => {
  assert.equal(toggleLine('', '가'), '가'); assert.equal(toggleLine('내 글', '가'), '내 글\n가'); assert.equal(toggleLine('내 글\n가', '가'), '내 글'); assert.equal(toggleLine('x'.repeat(299), '가나'), null);
});
test('예약한 카드와 보낸 카드', () => {
  const me = '@a:t', you = '@b:t', now = Date.UTC(2026, 11, 26), day = now + 6 * 86_400_000, card = { 'com.kkakkabatalk.card': {} };
  const room = (msgs: unknown[], title = '') => ({ id: '!r', title, members: { [me]: { membership: 'join', name: 'a' }, [you]: { membership: 'join', name: 'b' } }, msgs });
  const c = (r: unknown) => ({ session: { userId: me }, rooms: new Map([['!r', r]]) }) as never;
  assert.deepEqual(cardState(c(room([])), you, day, [{ room: '!r', at: day, content: card }], now), { kind: 'booked', at: day });
  assert.equal(cardState(c(room([])), you, day, [{ room: '!r', at: day, content: {} }, { room: '!x', at: day, content: card }, { room: '!r', at: day + 30 * 86_400_000, content: card }], now), null);
  assert.deepEqual(cardState(c(room([{ sender: me, ts: now - 1000, content: card }])), you, day, [], now), { kind: 'sent', at: now - 1000 });
  assert.equal(cardState(c(room([{ sender: you, ts: now - 1000, content: card }])), you, day, [], now), null);
  assert.equal(cardState(c(room([], '단톡')), you, day, [{ room: '!r', at: day, content: card }], now), null);
});
