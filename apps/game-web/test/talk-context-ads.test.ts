import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CTX_DEFAULT, CTX_SAMPLE, giveCtxConsent, withdrawCtxConsent, muteTopic, loadCatalog, roomAllows, matchText, isSensitive,
  canShow, cardFor, safeOpen, tally, impressionBatch, CTX_LIMITS, type CtxInput,
} from '../src/talk/app/context-ads.ts';

const T0 = Date.UTC(2026, 11, 19, 3);
const on = giveCtxConsent(CTX_DEFAULT, T0);
const cat = loadCatalog(CTX_SAMPLE, T0);
const room = { encrypted: false, ttl: false, hidden: false };
const base = (text: string, extra: Partial<CtxInput> = {}): CtxInput =>
  ({ text, room: '!a', roomInfo: room, band: 'adult', prefs: on, catalog: cat, log: [], now: T0, ...extra });

test('동의 전에는 꺼짐, 동의하면 켜지고 철회하면 다시 꺼짐', () => {
  assert.equal(cardFor(base('돈가스 먹고 싶다', { prefs: CTX_DEFAULT })).card, null);
  assert.ok(cardFor(base('오늘 돈가스를 먹고 싶은데')).card);
  assert.equal(cardFor(base('돈가스', { prefs: withdrawCtxConsent(on) })).card, null);
});

test('사용자 예시: 돈가스 → 매장, 영화 → 행사. 보내는 쪽·받는 쪽 앱이 같은 글로 같은 카드', () => {
  const a = cardFor(base('나 오늘 돈가스 먹고 싶어')).card!;
  assert.equal(a.id, 'food-donkatsu'); assert.equal(a.label, 'info');
  assert.ok(a.url.startsWith('https://kkakkaba.com/reward/#/stores?q='));
  const b = cardFor(base('오늘 영화 보고 싶은데', { room: '!b' })).card!;
  assert.equal(b.id, 'movie-week');
  const recv = cardFor(base('나 오늘 돈가스 먹고 싶어', { band: 'teen' })).card!;   // 받는 사람 기기
  assert.equal(recv.id, a.id);
});

test('비밀방·사라지는 방·숨긴 방·14세 미만은 꺼짐', () => {
  for (const r of [{ ...room, encrypted: true }, { ...room, ttl: true }, { ...room, hidden: true }]) assert.equal(roomAllows(on, r, 'adult'), false);
  assert.equal(roomAllows(on, room, 'child'), false);
  assert.equal(cardFor(base('돈가스', { senderBlocked: true })).card, null);
});

test('민감한 글·개인정보가 든 글에는 안 붙음', () => {
  assert.ok(isSensitive('병원 갔다가 돈가스'));
  assert.equal(cardFor(base('대출 받아서 영화 볼까')).card, null);
  assert.equal(cardFor(base('돈가스 010-1234-5678 로 연락')).card, null);
});

test('광고 끄기·주제 그만 보기·영문 단어 경계', () => {
  const noAds = { ...on, ads: false };
  assert.equal(cardFor(base('커피 마시자', { prefs: noAds })).card, null);
  assert.equal(cardFor(base('커피 마시자')).card!.label, 'ad');
  assert.equal(cardFor(base('영화 보자', { prefs: muteTopic(on, 'movie') })).card, null);
  assert.equal(matchText('cafeteria food', cat, on, 'adult', T0), null);
  assert.ok(matchText('want coffee', cat, on, 'adult', T0));
});

test('횟수 제한: 같은 방 3분 간격, 같은 카드 30분, 한 시간 6개', () => {
  const r1 = cardFor(base('돈가스'));
  assert.equal(cardFor(base('영화', { log: r1.log, now: T0 + 60_000 })).card, null);
  assert.ok(cardFor(base('영화', { log: r1.log, now: T0 + CTX_LIMITS.perRoomGapMs })).card);
  assert.equal(canShow(r1.log, 'food-donkatsu', '!z', T0 + 10 * 60_000), false);
  const many = Array.from({ length: 6 }, (_, i) => ({ at: T0 + i, id: 'x' + i, room: 'r' + i }));
  assert.equal(canShow(many, 'y', 'q', T0 + 100), false);
});

test('목록 검사: 남의 주소·나쁜 모양·기간 지난 광고는 버림', () => {
  const bad = loadCatalog([
    { id: 'x1', kind: 'ad', topic: 'food', words: ['피자'], title: '피자', route: 'https://evil.example' },
    { id: 'X!', kind: 'ad', topic: 'food', words: ['피자'], title: '피자', route: '#/live' },
    { id: 'x3', kind: 'ad', topic: 'food', words: ['피자'], title: '피자', route: '#/live', until: T0 - 1 },
    { id: 'x4', kind: 'gift', topic: 'food', words: ['피자'], title: '피자', route: '#/live' },
    { id: 'ok', kind: 'ad', topic: 'food', words: ['피자', 'a'], title: '피자', route: '#/live' },
  ], T0);
  assert.deepEqual(bad.map((e) => e.id), ['ok']);
  assert.deepEqual(bad[0]!.words, ['피자']);
  assert.equal(loadCatalog('nope', T0).length, 0);
  assert.equal(safeOpen('https://evil.example/reward/#/live'), null);
  assert.ok(safeOpen('https://kkakkaba.com/reward/#/live'));
});

test('집계는 카드 번호·날짜·횟수만, 지난 날짜만 올림', () => {
  let l = tally([], 'food-donkatsu', T0);
  l = tally(l, 'food-donkatsu', T0, true);
  assert.deepEqual(l, [{ id: 'food-donkatsu', day: '2026-12-19', shown: 1, clicked: 1 }]);
  assert.equal(impressionBatch(l, T0).length, 0);
  assert.deepEqual(Object.keys(impressionBatch(l, T0 + 86_400_000)[0]!).sort(), ['clicked', 'day', 'id', 'shown']);
});
test('같은 단어에 정보와 승인된 광고가 함께 걸리면 광고가 먼저', () => {
  const both = loadCatalog([...CTX_SAMPLE, { id: 'c-1', kind: 'ad', topic: 'food', words: ['돈가스'], title: '광고 골목 수제 돈가스', sub: '오늘만', emoji: '🍽️', route: '#/stores?q=돈가스' }], T0);
  assert.equal(matchText('오늘 돈가스 먹을래', both, on, 'adult', T0)?.entry.id, 'c-1');
});
import { officialName } from '../src/talk/app/community2.ts';
test('공식 광장과 헷갈리는 모임 이름은 막는다', () => {
  for (const n of ['까까바톡 광장', '까까바톡  광장!', '까까바 공식', 'KKAKKABA TALK square']) assert.ok(officialName(n), n);
  for (const n of ['동네 광장', '까치 모임', '까까바 러닝']) assert.ok(!officialName(n), n);
});
