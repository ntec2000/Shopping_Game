import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TEvent } from '../src/talk/kit/event.ts';
import { ageOn, ageBand, allowed, reportBody, hideByReports, spamCheck, strangerLinkBlocked, maskPii, bannedWord, WAGER } from '../src/talk/app/safety.ts';
import { expand, dueReminders, validate, monthGrid, toIcs, upsert, fromAuction, actionOf, type CalEvent } from '../src/talk/app/calendar.ts';
import { verifyDong, dongValid, nearbyStores, localPost, distanceKm } from '../src/talk/app/local.ts';
import { newListing, setStatus, offerContent, tradeReview, priceLabel } from '../src/talk/app/market.ts';
import { groupBuyStart, groupBuyJoin, groupBuyState, rsvpContent, rsvpCount, attendCode, attendOk, duesSummary, challengeStart, checkIn, challengeBoard } from '../src/talk/app/together2.ts';
import { liveItem, liveBid, liveState } from '../src/talk/app/live.ts';
import { readStampQr, canStamp, stampCard, newReview, reviewSummary, assistantRequest, assistantPicks } from '../src/talk/app/store.ts';
import { addToCart, quote, orderRequest, canMove, setQty, type Product } from '../src/talk/app/mall.ts';

let n = 0;
const ev = (sender: string, ts: number, content: Record<string, unknown>): TEvent => ({ event_id: `$${++n}`, sender, type: 'm.room.message', origin_server_ts: ts, content });
const H = 3_600_000, D = 86_400_000;

test('안전: 나이·신고·도배·개인정보·금지어', () => {
  assert.equal(ageOn({ y: 2012, m: 12, d: 19 }, new Date(2026, 11, 18)), 13);
  assert.equal(ageBand(13), 'child'); assert.equal(ageBand(18), 'teen'); assert.equal(ageBand(19), 'adult');
  assert.equal(allowed('child', 'chat'), false); assert.equal(allowed('child', 'chat', true), true);
  assert.equal(allowed('teen', 'marketPost'), false); assert.equal(allowed('teen', 'game'), true);
  assert.match(reportBody('scam', ' 선입금\n요구 ').reason, /^\[scam\] 선입금 요구$/);
  assert.equal(hideByReports(['a', 'b', 'a']), false); assert.equal(hideByReports(['a', 'b', 'c']), true);
  const log = Array.from({ length: 20 }, (_, i) => ({ at: 1000 + i, text: `m${i}` }));
  assert.equal(spamCheck(log, 'x', 2000).why, 'burst');
  assert.equal(spamCheck([{ at: 0, text: '광고' }, { at: 1, text: '광 고' }, { at: 2, text: '광고' }], '광고', 3).why, 'repeat');
  assert.equal(strangerLinkBlocked(false, 0, 'bit.ly/x 보세요'), true); assert.equal(strangerLinkBlocked(true, 0, 'https://a.com'), false);
  const m = maskPii('연락 010-1234-5678, 950101-1234567, a@b.com');
  assert.equal(m.found, true); assert.ok(!/1234-5678|1234567|a@b/.test(m.text));
  assert.ok(bannedWord('전 자 담 배 팝니다', true)); assert.equal(bannedWord('맥주 맛있어요'), null); assert.equal(bannedWord('사설 토토 홍보'), '토토'); assert.equal(bannedWord('유모차 팝니다', true), null);
  assert.ok(WAGER.test('1만원 걸고 내기'));
});

test('캘린더: 반복·31일·알림·ics', () => {
  const base = new Date(2026, 0, 31, 9, 0).getTime();
  const mon: CalEvent = validate({ id: 'm', title: '월말 정산', start: base, kind: 'personal', repeat: { freq: 'monthly', count: 4 }, remind: [10, 10, 0] });
  const occ = expand([mon], base, base + 400 * D);
  assert.deepEqual(occ.map((o) => new Date(o.start).getMonth()), [0, 2, 4, 6]); // 2월·4월·6월 31일 없음
  assert.deepEqual(mon.remind, [0, 10]);
  const wk = validate({ id: 'w', title: '운동', start: new Date(2026, 11, 14, 7).getTime(), kind: 'challenge', repeat: { freq: 'weekly', byDay: [1, 3, 5], until: new Date(2026, 11, 31).getTime() } });
  assert.equal(expand([wk], 0, Infinity).length, 8); // 12/14 월 ~ 12/30 수
  const a = fromAuction(7, base, '사과');
  assert.equal(dueReminders([a], base - 6 * 60_000, base - 4 * 60_000).length, 1);
  assert.equal(dueReminders([a], base - 4 * 60_000, base).length, 0);
  assert.deepEqual(actionOf(a), { label: '경매 들어가기', route: '#/live' });
  assert.throws(() => validate({ id: 'x', title: ' ', start: 0, kind: 'personal' }));
  assert.throws(() => validate({ id: 'x', title: 'a', start: 0, kind: 'personal', route: 'https://evil' }));
  const g = monthGrid(2026, 11); assert.equal(g.length, 42); assert.equal(g.filter((c) => c.inMonth).length, 31);
  const ics = toIcs([wk]); assert.match(ics, /RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=\d{8}T\d{6}Z;BYDAY=MO,WE,FR/); assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(upsert(upsert([], a), { ...a, title: '바뀜' }).length, 1);
});

test('동네·중고 거래', () => {
  const dong = { code: '1168010100', name: '역삼동', lat: 37.5006, lon: 127.0364, radiusKm: 1.5 };
  const auth = verifyDong(dong, { lat: 37.501, lon: 127.04, accuracy: 30 }, 0);
  assert.equal(dongValid(auth, 29 * D), true); assert.equal(dongValid(auth, 31 * D), false);
  assert.throws(() => verifyDong(dong, { lat: 35.1, lon: 129.0, accuracy: 30 }, 0));
  assert.ok(Math.abs(distanceKm({ lat: 37.5665, lon: 126.978 }, { lat: 35.1796, lon: 129.0756 }) - 325) < 5);
  const near = nearbyStores(dong, [{ id: 'a', name: '먼곳', lat: 37.53, lon: 127.03, category: 'mart' }, { id: 'b', name: '가까운곳', lat: 37.501, lon: 127.037, category: 'mart' }]);
  assert.deepEqual(near.map((s) => s.id), ['b']);
  const p = localPost({ kind: 'lost', title: '지갑 찾아요', body: '연락 010-1111-2222', photos: [], dong: dong.code }, auth, 1);
  assert.equal(p.masked, true);
  assert.throws(() => localPost({ kind: 'news', title: 'a', body: 'b', photos: [], dong: 'other' }, auth, 1));
  const l = newListing({ id: 'L1', seller: '@s', title: '유모차', body: '깨끗해요', price: 50000, category: 'kids', photos: ['mxc://a/b'], dong: 'x' }, 0);
  assert.equal(priceLabel(0), '나눔');
  assert.throws(() => newListing({ ...l, title: '전자담배 기기' }, 0));
  assert.throws(() => newListing({ ...l, category: 'alcohol' as never }, 0));
  assert.equal(offerContent(l, 45000, 0)['com.kkakkabatalk.offer'].price, 45000);
  assert.throws(() => offerContent(l, 60000, 0)); assert.throws(() => offerContent(l, 1, 5));
  assert.throws(() => setStatus(l, 'sold', '@x'));
  const sold = setStatus(setStatus(l, 'reserved', '@s'), 'sold', '@s');
  assert.throws(() => setStatus(sold, 'selling', '@s'));
  assert.equal(tradeReview(sold, '@b', '@b', ['친절해요', '없는 태그'], []).to, '@s');
});

test('공동구매·모임·챌린지', () => {
  const g = { id: 'g1', storeId: 'mart', item: '귤 5kg', price: 20000, salePrice: 15000, goal: 3, maxQty: 2, deadline: 10 * D, pickup: '역삼점' };
  assert.match(groupBuyStart(g, 0).body, /25%/);
  const es = [ev('@o', 1, groupBuyStart(g, 0)), ev('@a', 2, groupBuyJoin('g1', 5)), ev('@b', 3, groupBuyJoin('g1', 1)), ev('@b', 4, groupBuyJoin('g1', 0)), ev('@c', 5, groupBuyJoin('g1', 1)), ev('@d', 11 * D, groupBuyJoin('g1', 1))];
  const s = groupBuyState(es, 'g1', 1 * D)!;
  assert.deepEqual([s.people, s.total, s.mine('@a'), s.reached, s.result], [2, 3, 2, false, 'open']);
  assert.equal(groupBuyState(es, 'g1', 11 * D)!.result, 'failed');
  const r = rsvpCount([ev('@a', 1, rsvpContent('m', 'yes')), ev('@a', 2, rsvpContent('m', 'no')), ev('@b', 3, rsvpContent('m', 'yes'))], 'm');
  assert.deepEqual([r.yes, r.no], [['@b'], ['@a']]);
  const code = attendCode('m', 'sec', 5 * H);
  assert.equal(attendOk('m', 'sec', code, 5 * H, 7 * H, 5 * H + 30_000), true);
  assert.equal(attendOk('m', 'sec', code, 5 * H, 7 * H, 8 * H), false);
  assert.deepEqual(duesSummary([{ member: '@a', amount: 10000, paidAt: 0 }], ['@a', '@b'], 10000).unpaid, ['@b']);
  assert.throws(() => challengeStart({ id: 'c', title: '만원 걸고 내기', days: 7, start: 0, goal: 'checkin' }));
  const c = { id: 'c', title: '물 마시기', days: 3, start: 0, goal: 'checkin' as const };
  const b = challengeBoard([ev('@a', 1 * H, checkIn('c')), ev('@a', 2 * H, checkIn('c')), ev('@a', D + H, checkIn('c')), ev('@a', 2 * D + H, checkIn('c')), ev('@b', H, checkIn('c')), ev('@b', 5 * D, checkIn('c'))], c);
  assert.deepEqual(b.map((x) => [x.user, x.done, x.complete]), [['@a', 3, true], ['@b', 1, false]]);
});

test('라이브 경매: 올림폭·연장·진행자 입찰 불가', () => {
  const item = { id: 'i1', title: '한우 세트', start: 10000, step: 1000, opensAt: 0, seconds: 60 };
  const es = [ev('@h', 0, liveItem(item)), ev('@a', 1000, liveBid('i1', 10000)), ev('@b', 2000, liveBid('i1', 10500)), ev('@b', 3000, liveBid('i1', 11000)),
    ev('@b', 4000, liveBid('i1', 12000)), ev('@h', 5000, liveBid('i1', 20000)), ev('@a', 55_000, liveBid('i1', 12000)), ev('@a', 70_000, liveBid('i1', 99000))];
  const s = liveState(es, '@h', 'i1', 64_000)!;
  assert.equal(s.top!.user, '@a'); assert.equal(s.top!.amount, 12000); assert.equal(s.bids, 3);
  assert.equal(s.endsAt, 65_000); assert.equal(s.status, 'open');
  assert.equal(liveState(es, '@h', 'i1', 70_000)!.status, 'sold');
  assert.equal(liveState(es, '@x', 'i1', 0), null);
});

test('도장·리뷰·AI 도우미', () => {
  const now = 1_000_000_000;
  const sig = 'a'.repeat(43);
  assert.ok(readStampQr(`kkbstamp:v1:mart:${Math.floor(now / 300_000)}:${sig}`, now));
  assert.equal(readStampQr(`kkbstamp:v1:mart:1:${sig}`, now), null);
  const stamps = [{ storeId: 'mart', at: now }];
  assert.equal(canStamp(stamps, 'mart', now + H), false); assert.equal(canStamp(stamps, 'mart', now + D), true);
  assert.deepEqual(stampCard(Array.from({ length: 12 }, (_, i) => ({ storeId: 'mart', at: i })), 'mart', 1), { count: 2, goal: 10, reward: false });
  const rv = newReview({ storeId: 'mart', author: '@a', rating: 5, tags: ['친절해요', 'x'], text: '좋아요 010-1234-5678', photos: [], at: now }, stamps, []);
  assert.deepEqual(rv.tags, ['친절해요']); assert.ok(!rv.text.includes('1234'));
  assert.throws(() => newReview({ ...rv, storeId: 'other' }, stamps, []));
  assert.throws(() => newReview(rv, stamps, [rv]));
  assert.deepEqual(reviewSummary([rv, { ...rv, rating: 4 }]).avg, 4.5);
  const cat = [{ id: 'p1', name: '제주 귤', price: 15000, category: '과일' }, { id: 'p2', name: '라면', price: 4000, category: '면' }];
  assert.equal(assistantRequest('귤 추천해줘 내 번호 010-1234-5678', cat).items[0]!.id, 'p1');
  assert.ok(!assistantRequest('귤 010-1234-5678', cat).question.includes('1234'));
  assert.deepEqual(assistantPicks({ picks: [{ id: 'p1', why: '달아요 https://evil.x' }, { id: 'nope' }] }, cat).map((p) => [p.item.id, p.why.trim()]), [['p1', '달아요']]);
});

test('쇼핑몰: 장바구니·금액·주문(결제는 매장만)', () => {
  const p: Product = { id: 'p1', storeId: 's1', name: '귤', price: 20000, salePrice: 15000, options: [{ id: '5kg', name: '5kg', extra: 0, stock: 3 }, { id: '10kg', name: '10kg', extra: 12000, stock: 1 }], stock: 4, maxPerOrder: 3, active: true };
  assert.throws(() => addToCart([], p, 1));
  let cart = addToCart([], p, 2, '5kg'); cart = addToCart(cart, p, 1, '5kg');
  assert.throws(() => addToCart(cart, p, 1, '5kg'));
  cart = addToCart(cart, p, 1, '10kg');
  const q = quote(cart, new Map([['p1', p]]), { amount: 5000, minOrder: 30000, storeId: 's1' });
  assert.deepEqual([q.subtotal, q.discount, q.total, q.ok], [15000 * 3 + 27000, 5000, 67000, true]);
  assert.equal(quote(cart, new Map([['p1', { ...p, active: false }]])).ok, false);
  assert.equal(quote(cart, new Map([['p1', { ...p, adult: true }]]), undefined, false).ok, false);
  assert.throws(() => orderRequest(q, 'card', 2 * H, 0, 'k'.repeat(20)));
  assert.equal(orderRequest(q, 'store', 2 * H, 0, 'k'.repeat(20)).expectTotal, 67000);
  assert.throws(() => orderRequest(q, 'store', 10 * 60_000, 0, 'k'.repeat(20)));
  assert.equal(canMove('placed', 'accepted'), true); assert.equal(canMove('picked', 'canceled'), false);
  assert.equal(setQty(cart, 0, 0).length, 1);
});
