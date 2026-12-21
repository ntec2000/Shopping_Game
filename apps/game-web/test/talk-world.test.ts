import { test } from 'node:test';
import assert from 'node:assert/strict';
import { togetherStart, togetherJoin, togetherLeave, togetherState, scoreContent, roomBoard, duelResult, couponContent, readCoupon, storeChannel,
  summaryRequest, summaryLines, guessLang, needsTranslate, translateKey } from '../src/talk/kit/together.ts';
import { nudgeContent, urgentContent, urgentStatus, chatStreak, addTodo, toggleTodo, sortTodos, viewOnce, canOpenOnce, slowWait, setRole, myActivity } from '../src/talk/kit/world.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

let n = 0;
const ev = (sender: string, ts: number, content: Record<string, unknown>, type = 'm.room.message'): TEvent => ({ event_id: `$${++n}`, sender, type, origin_server_ts: ts, content });

test('함께 깎기: 시작 전 참여만, 단계별 할인', () => {
  const es = [ev('@a', 1, togetherStart(7, 100, '사과')), ev('@b', 2, togetherJoin(7)), ev('@c', 3, togetherJoin(7)), ev('@d', 4, togetherJoin(7)),
    ev('@d', 5, togetherLeave(7)), ev('@a', 6, togetherLeave(7)), ev('@e', 150, togetherJoin(7)), ev('@x', 7, togetherJoin(8))];
  const s = togetherState(es, 7, 50)!;
  assert.deepEqual(s.members.sort(), ['@a', '@b', '@c']);
  assert.equal(s.off, 3); assert.deepEqual(s.next, { need: 2, off: 5 }); assert.equal(s.open, true);
  assert.equal(togetherState(es, 9, 0), null);
  assert.throws(() => togetherStart(0, 1, 'x'));
});

test('방 순위·대결', () => {
  const es = [ev('@a', 1, scoreContent('brick', 50, '벽돌')), ev('@b', 2, scoreContent('brick', 80, '벽돌')), ev('@a', 3, scoreContent('brick', 80, '벽돌')),
    ev('@c', 4, scoreContent('maze', 999, '미로'))];
  const b = roomBoard(es, 'brick');
  assert.deepEqual(b.map((r) => [r.user, r.score, r.rank]), [['@b', 80, 1], ['@a', 80, 1]]);
  assert.equal(duelResult(es, 'brick', '@a', '@b', 0, 10).winner, 'draw');
  assert.equal(duelResult(es, 'brick', '@a', '@b', 0, 2).winner, '@b');
  assert.equal(duelResult(es, 'brick', '@a', '@z', 0, 10).winner, '@a');
  assert.throws(() => scoreContent('Bad Id', 1, 'x'));
});

test('매장 쿠폰은 우리 주소·기한만', () => {
  const c = couponContent({ storeId: 'mart-1', title: '라면 10%', until: 1000, couponId: 'C-1234' }, 0);
  assert.equal(readCoupon(c, 500)!.expired, false);
  assert.equal(readCoupon(c, 2000)!.expired, true);
  const bad = { ...c, 'com.kkakkabatalk.coupon': { ...c['com.kkakkabatalk.coupon'], url: 'https://evil.example/x' } };
  assert.equal(readCoupon(bad, 0), null);
  assert.throws(() => couponContent({ storeId: 'mart-1', title: 'x', until: 1, couponId: 'C-1234' }, 5));
  assert.equal(storeChannel('까까바 마트', 'mart-1', '@me').room_alias_name, 'store-mart-1');
});

test('AI 요약: 비밀방 막기, 3개 이상, 30개보다 적으면 짧은 정리, 세 줄', () => {
  const es = Array.from({ length: 40 }, (_, i) => ev('@a', i, { msgtype: 'm.text', body: `메시지 ${i}` }));
  assert.equal(summaryRequest(es, 0, (x) => x, { encrypted: true }).ok, false);
  assert.equal(summaryRequest(es, 37, (x) => x, { encrypted: false }).ok, false);
  const few = summaryRequest(es, 20, (x) => x, { encrypted: false }); assert.ok(few.ok && few.body.kind === 'note');
  const r = summaryRequest(es, -1, () => '민수', { encrypted: false });
  assert.ok(r.ok && r.count === 40 && r.body.kind === 'summary' && r.body.lines[0] === '민수: 메시지 0');
  assert.deepEqual(summaryLines('1. 첫째\n\n- 둘째\n• 셋째\n넷째'), ['첫째', '둘째', '셋째']);
});

test('번역 말풍선', async () => {
  assert.equal(guessLang('안녕하세요'), 'ko'); assert.equal(guessLang('こんにちは'), 'ja');
  assert.equal(guessLang('你好朋友'), 'zh'); assert.equal(guessLang('hello there'), 'en'); assert.equal(guessLang('123 !!'), 'other');
  assert.equal(needsTranslate('hello there', 'ko', true), true);
  assert.equal(needsTranslate('hello there', 'ko', false), false);
  assert.equal(needsTranslate('안녕', 'ko', true), false);
  assert.equal(await translateKey('a', 'ko'), await translateKey('a', 'ko'));
  assert.notEqual(await translateKey('a', 'ko'), await translateKey('a', 'en'));
});

test('콕 찌르기·꼭 확인', () => {
  assert.match(nudgeContent('@a', '@b', '민수', '지유', '어깨를', 0, 20_000).body, /민수님이 지유님을 콕 찔렀어요 어깨를/);
  assert.throws(() => nudgeContent('@a', '@b', 'a', 'b', '', 15_000, 20_000));
  const e = ev('@a', 100, urgentContent({ msgtype: 'm.text', body: '내일 9시' }, ['@b', '@c', '@b']));
  const s = urgentStatus(e, new Map([['@b', 150], ['@c', 50]]));
  assert.deepEqual([s.read, s.unread, s.done], [['@b'], ['@c'], false]);
});

test('대화 불꽃', () => {
  const D = 86_400_000, base = 20 * D; // KST 09:00
  const es = [0, 1, 2, 3].flatMap((d) => [ev('@a', base + d * D, { body: 'hi' }), ev('@b', base + d * D + 1, { body: 'yo' })]);
  assert.deepEqual(chatStreak(es, '@a', '@b', base + 3 * D + 5), { days: 4, todayDone: true, badge: '🔥' });
  assert.equal(chatStreak(es, '@a', '@b', base + 4 * D + 5).days, 4); // 오늘 아직이면 어제까지
  assert.equal(chatStreak(es, '@a', '@b', base + 6 * D).days, 0);
});

test('할 일·한 번만 보기·천천히 모드', () => {
  const m = ev('@a', 1, { msgtype: 'm.text', body: '  보고서   내기 ' });
  let l = addTodo([], '!r', m, 50); l = addTodo(l, '!r', m);
  assert.equal(l.length, 1); assert.equal(l[0]!.text, '보고서 내기');
  l = addTodo(l, '!r', ev('@a', 2, { body: '늦은 일' }), 10);
  assert.deepEqual(sortTodos(toggleTodo(l, m.event_id), 20).map((t) => t.text), ['늦은 일', '보고서 내기']);
  const v = ev('@a', 1, viewOnce({ msgtype: 'm.image', body: 'x.jpg', url: 'mxc://a/b' }));
  assert.equal(canOpenOnce(v, '@b', []), true); assert.equal(canOpenOnce(v, '@b', [v.event_id]), false); assert.equal(canOpenOnce(v, '@a', []), false);
  assert.throws(() => viewOnce({ msgtype: 'm.text', body: 'x' }));
  assert.equal(slowWait(30, 1000, 0, 11_000), 20_000); assert.equal(slowWait(30, 1000, 50, 11_000), 0);
});

test('역할 이름표·내 소식', () => {
  let r = setRole(undefined, '@a', '총무', 'mint'); r = setRole(r, '@b', '막내');
  r = setRole(r, '@b', null);
  assert.deepEqual(r, { users: { '@a': '총무' }, colors: { '총무': 'mint' } });
  const mine = ev('@me', 1, { body: 'hi' });
  const es = [mine, ev('@a', 2, { 'm.relates_to': { rel_type: 'm.annotation', event_id: mine.event_id, key: '❤️' } }, 'm.reaction'),
    ev('@b', 3, { body: 're', 'm.relates_to': { 'm.in_reply_to': { event_id: mine.event_id } } }),
    ev('@c', 4, { body: '@me', 'm.mentions': { user_ids: ['@me'] } }), ev('@c', 5, { body: 'x' })];
  assert.deepEqual(myActivity(es, '@me').map((a) => a.kind), ['mention', 'reply', 'reaction']);
});
