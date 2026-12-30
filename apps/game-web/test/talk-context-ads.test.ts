import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forMe, NO_LIKES } from '../src/talk/app/likes.ts';
import {
  CTX_DEFAULT, CTX_SAMPLE, giveCtxConsent, withdrawCtxConsent, muteTopic, loadCatalog, roomAllows,
  canShow, cardFor, safeOpen, tally, impressionBatch, CTX_LIMITS, type CtxInput,
} from '../src/talk/app/context-ads.ts';

const T0 = Date.UTC(2026, 11, 19, 3);
const on = giveCtxConsent(CTX_DEFAULT, T0);
const cat = loadCatalog(CTX_SAMPLE, T0).filter((e) => e.topic !== 'shop'); // 분류 카드 하나씩만 두고 횟수를 센다
const room = { encrypted: false, ttl: false, hidden: false };
/** 고른 관심사로 추린 카드. 글은 어디에도 넣지 않는다 */
const base = (picked: string[], extra: Partial<CtxInput> = {}): CtxInput => {
  const prefs = extra.prefs ?? on;
  return { room: '!a', roomInfo: room, band: 'adult', prefs, picks: forMe(cat, { ...NO_LIKES, picked }, prefs, 'adult', T0, 20), log: [], now: T0, ...extra };
};

test('동의 전에는 꺼짐, 동의하면 켜지고 철회하면 다시 꺼짐. 대화를 읽던 옛 동의는 다시 묻는다', () => {
  assert.equal(cardFor(base(['food'], { prefs: CTX_DEFAULT })).card, null);
  assert.equal(cardFor(base(['food'])).card!.id, 'food-donkatsu');
  assert.equal(cardFor(base(['food'], { prefs: withdrawCtxConsent(on) })).card, null);
  assert.equal(cardFor(base(['food'], { prefs: { ...on, consentVersion: 2 } })).card, null);
});

test('직접 고른 관심사로만 고르고, 고른 것이 없으면 아무것도 붙지 않는다', () => {
  assert.equal(cardFor(base([])).card, null);
  const c = cardFor(base(['movie'])).card!;
  assert.deepEqual([c.id, c.label], ['movie-week', 'info']); assert.ok(c.url.startsWith('https://kkakkaba.com/reward/#/events?q='));
});

test('대화 글은 광고를 고르는 코드에 들어가지 않는다(2026-12-26 사용자 결정)', () => {
  const src = (f: string) => readFileSync(new URL(`../src/talk/${f}`, import.meta.url), 'utf8');
  const at = src('room-tools.ts'), fn = at.slice(at.indexOf('export function ctxCard('), at.indexOf('export function openCtxSetting('));
  assert.ok(fn.length > 100); assert.doesNotMatch(fn, /\.body|content\??\.(body|formatted_body)/);
  assert.match(fn, /m\.sender === client\?\.session\.userId\) return null/, '보낸 사람에게는 붙이지 않는다');
  for (const f of ['app/context-ads.ts', 'app/likes.ts']) assert.doesNotMatch(src(f), /\btext: string|\.body\b/, f);
});

test('비밀방·사라지는 방·숨긴 방·14세 미만은 꺼짐', () => {
  for (const r of [{ ...room, encrypted: true }, { ...room, ttl: true }, { ...room, hidden: true }]) assert.equal(roomAllows(on, r, 'adult'), false);
  assert.equal(roomAllows(on, room, 'child'), false);
});

test('광고 끄기와 주제 그만 보기', () => {
  assert.equal(cardFor(base(['cafe'], { prefs: { ...on, ads: false } })).card, null);
  assert.equal(cardFor(base(['cafe'])).card!.label, 'ad');
  assert.equal(cardFor(base(['movie'], { prefs: muteTopic(on, 'movie') })).card, null);
});

test('횟수 제한: 같은 방 3분 간격, 같은 카드 30분, 한 시간 6개', () => {
  const r1 = cardFor(base(['food', 'movie']));
  assert.equal(cardFor(base(['food', 'movie'], { log: r1.log, now: T0 + 60_000 })).card, null);
  assert.equal(cardFor(base(['food', 'movie'], { log: r1.log, now: T0 + CTX_LIMITS.perRoomGapMs })).card!.id, 'movie-week', '같은 카드 대신 다음 카드');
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
import { officialName } from '../src/talk/app/community2.ts';
test('공식 광장과 헷갈리는 모임 이름은 막는다', () => {
  for (const n of ['까까바톡 광장', '까까바톡  광장!', '까까바 공식', 'KKAKKABA TALK square']) assert.ok(officialName(n), n);
  for (const n of ['동네 광장', '까치 모임', '까까바 러닝']) assert.ok(!officialName(n), n);
});
