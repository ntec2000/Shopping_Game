import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TEvent } from '../src/talk/kit/event.ts';
import * as W from '../src/talk/kit/world2.ts';
import * as C from '../src/talk/app/community2.ts';
import * as P from '../src/talk/kit/profile2.ts';
import * as K from '../src/talk/kit/contacts2.ts';

const T0 = Date.UTC(2026, 11, 18, 3); // KST 12:00
const ev = (p: Partial<TEvent> & { sender: string }, ts = T0): TEvent => ({ event_id: p.event_id ?? `$${Math.random()}`, type: 'm.room.message', origin_server_ts: ts, content: {}, ...p });
const mxc = 'mxc://kkakkaba.com/abc123';

test('포인트 봉투: 똑같이 나눔·한도·보낸 사람은 못 엶·서버 확인만 믿음', () => {
  const c = W.envelopeContent(1000, 3, '새해', 'e1', T0);
  assert.equal(c[W.ENVELOPE].each, 333);
  assert.equal(c[W.ENVELOPE].total, 999);
  assert.throws(() => W.envelopeContent(5000, 3, '', 'x'));
  assert.throws(() => W.envelopeContent(100, 20, '', 'x')); // 1명 5P
  const env = ev({ sender: '@a', content: c });
  const opens = [ev({ sender: '@srv', type: W.ENVELOPE_OPEN, content: { id: 'e1', user: '@b' } }), ev({ sender: '@hacker', type: W.ENVELOPE_OPEN, content: { id: 'e1', user: '@c' } })];
  const s = W.envelopeState(env, opens, '@c', T0 + 1000, '@srv')!;
  assert.deepEqual(s.people, ['@b']);
  assert.equal(s.canOpen, true);
  assert.equal(W.envelopeState(env, opens, '@a', T0, '@srv')!.canOpen, false);
  const late = W.envelopeState(env, opens, '@c', T0 + 25 * 3600_000, '@srv')!;
  assert.equal(late.expired, true); assert.equal(late.refund, 666);
});

test('흔들기·미니 프로그램·봇 검색·음성 방송', () => {
  let n = 0, t = 0;
  const d = W.shakeDetector(() => n++, () => t);
  for (const x of [0, 100, 200]) { t = x; d(20, 5, 5); }
  assert.equal(n, 1);
  t = 1000; d(20, 5, 5); t = 1100; d(20, 5, 5); t = 1200; d(20, 5, 5);
  assert.equal(n, 1, '5초 안 다시 흔들면 무시');
  assert.deepEqual(W.shakeRequest(37.56789, 126.97812, 1), { lat: 37.57, lon: 126.98, at: 1 });
  assert.match(W.miniUrl('live', '!r:x'), /^https:\/\/kkakkaba\.com\/reward\/\?from=talk&room=!r%3Ax#\/live$/);
  assert.throws(() => W.miniUrl('evil'));
  assert.deepEqual(W.parseInline('@상품 라면 '), { bot: 'products', q: '라면' });
  assert.equal(W.parseInline('@모르는봇 x'), null);
  const v = W.voiceSchedule('저녁 경매 방송', T0 + 3600_000, T0);
  const h = W.voiceAct(v, 'hand', '@b', '@b', 0);
  assert.deepEqual(h.hands, ['@b']);
  assert.throws(() => W.voiceAct(h, 'allow', '@b', '@b', 0));
  const ok = W.voiceAct(W.voiceAct(h, 'open', '', '@host', 100), 'allow', '@b', '@host', 100);
  assert.equal(W.canSpeak(ok, '@b'), true); assert.equal(W.canSpeak(ok, '@c'), false);
  assert.equal(W.canSpeak(W.voiceLounge(''), '@c'), true);
});

test('불꽃 복구·지도·공지 기간·숨은 방·하루 사진', () => {
  const day = 86_400_000, msgs: TEvent[] = [];
  for (let k = 2; k <= 6; k++) for (const s of ['@a', '@b']) msgs.push(ev({ sender: s }, T0 - k * day));
  // 어제 끊김 → 복구 가능
  const r = W.streakWithRepair(msgs, '@a', '@b', [], T0);
  assert.equal(r.days, 0); assert.equal(r.canRepair, true);
  const r2 = W.streakWithRepair(msgs, '@a', '@b', [r.gap!], T0);
  assert.equal(r2.days, 6);
  assert.equal(W.streakWithRepair(msgs, '@a', '@b', [r.gap! - 10], T0).canRepair, false, '30일에 1번');
  const pref = W.mapOn(1, [], T0);
  assert.equal(W.mapActive(pref, T0 + 3599_000), true); assert.equal(W.mapActive(pref, T0 + 3601_000), false);
  const seen = W.mapFriends([{ user: '@b', lat: 37.123456, lon: 127.98765, at: T0 }, { user: '@x', lat: 1, lon: 1, at: T0 }, { user: '@c', lat: 1, lon: 1, at: T0, hide: ['@me'] }], ['@b', '@c'], '@me', T0);
  assert.deepEqual(seen.map((s) => [s.user, s.lat]), [['@b', 37.12]]);
  const pu = W.pinUntil({ old: T0 - 1 }, '$e', 'day', T0);
  assert.deepEqual(Object.keys(pu), ['$e']);
  assert.equal(W.pinExpired(pu, '$e', T0 + 86_400_001), true);
  const hid = W.toggleHidden([], '!r');
  assert.deepEqual(W.visibleRooms([{ roomId: '!r' }, { roomId: '!s' }], hid, false), [{ roomId: '!s' }]);
  const at = W.momentToday(T0);
  const kst = new Date(at + 9 * 3600_000).getUTCHours();
  assert.ok(kst >= 10 && kst < 22, '10~22시');
  assert.equal(W.momentToday(T0 + 3600_000), at, '하루 동안 같은 시각');
  assert.throws(() => W.momentContent(mxc, mxc, at - 1));
  const m = W.momentContent(mxc, mxc, at + 3 * 60_000);
  assert.equal(m[W.MOMENT].late, true);
  const feed = [ev({ sender: '@b', content: { ...m } }, at + 1)];
  assert.equal(W.momentFeed(feed, '@me', at + 5).items.length, 0, '내가 올리기 전에는 안 보임');
  assert.equal(W.gradeColor(25_000).name, '꽃봉오리');
  assert.throws(() => W.albumContent(undefined, '@a', '여행', ['https://x.com/a.jpg']));
});

test('커뮤니티: 채널·가입 질문·추천 투표·자동 관리·대기 명단·클럽 순위', () => {
  assert.deepEqual(C.channelPower('notice'), { events_default: 50 });
  const list = [{ meta: C.channelMeta('text') }, { meta: C.channelMeta('voice', 20) }];
  assert.equal(C.visibleChannels(list, 0).length, 1);
  const o = C.onboardSetup(['욕설 금지'], ['어느 동네세요?'], ['라면', '게임']);
  assert.throws(() => C.joinAnswer(o, false, ['역삼동'], []));
  const j = C.joinAnswer(o, true, ['역삼동 010-1234-5678'], ['게임', '해킹']);
  assert.deepEqual(j.interests, ['게임']);
  assert.ok(!j.answers[0]!.includes('1234-5678'), '전화번호 가림');
  assert.deepEqual(C.readJoinAnswer(j.reason)?.interests, ['게임']);
  const re = (s: string, k: string, ts: number) => ev({ sender: s, type: 'm.reaction', content: { 'm.relates_to': { rel_type: 'm.annotation', event_id: '$p', key: k } } }, ts);
  const sc = C.votes([re('@a', C.UP, 1), re('@a', C.DOWN, 2), re('@b', C.UP, 3), re('@c', C.UP, 4)]).get('$p')!;
  assert.deepEqual(sc, { up: 2, down: 1, score: 1 }, '한 사람 마지막 표만');
  assert.ok(C.hot(10, T0) > C.hot(10, T0 - 86_400_000));
  assert.equal(C.autoMod(C.AUTOMOD_DEFAULT, '안녕', 1, 0, 0).action, 'review');
  assert.equal(C.autoMod(C.AUTOMOD_DEFAULT, '안녕', 10, 0, 0).action, 'ok');
  assert.equal(C.autoMod(C.AUTOMOD_DEFAULT, '도박 사이트', 10, 0, 0).action, 'hide');
  assert.equal(C.autoMod(C.AUTOMOD_DEFAULT, '도박', 0, -99, 100).action, 'ok', '운영진은 통과');
  const rs = (s: string, r: string, ts: number) => ev({ sender: s, content: { 'com.kkakkabatalk.meetup': { id: 'm1', rsvp: r } } }, ts);
  const w = C.rsvpWithWaitlist([rs('@a', 'yes', 1), rs('@b', 'yes', 2), rs('@c', 'yes', 3), rs('@a', 'no', 4)], 'm1', 2);
  assert.deepEqual([w.going, w.waiting], [['@b', '@c'], []], '취소하면 대기자가 올라감');
  const b = C.clubBoard([{ user: '@a', value: 5, at: T0 }, { user: '@b', value: 5, at: T0 }, { user: '@c', value: 9, at: T0 }, { user: '@x', value: 99, at: T0 }, { user: '@a', value: 9, at: T0 - 8 * 86_400_000 }], ['@a', '@b', '@c'], T0, 6);
  assert.deepEqual(b.rows.map((r) => [r.user, r.rank]), [['@c', 1], ['@a', 2], ['@b', 2]]);
  assert.equal(b.doneCount, 1);
  assert.throws(() => C.groupListing({ id: 'l', seller: '@t', title: '책', body: '깨끗', price: 1000, category: 'etc' as never, photos: [mxc], dong: '역삼동' }, 'teen', false, T0));
  assert.throws(() => C.announceAll('공지', 0));
  assert.deepEqual(C.neighborFeed([{ id: 'a', board: 'free', ts: 5 }, { id: 'b', board: 'safety', ts: 1 }], 10).map((x) => x.id), ['b', 'a']);
});

test('프로필: 공개 범위·친구 전용 사진·생일·상태 자동 지움·링크·진열장·본 사람 기본 꺼짐', () => {
  let p = P.emptyProfile();
  assert.equal(p.viewsOn, false);
  p = { ...p, friendPhoto: mxc };
  p = P.setBirthday(p, 2, 29, 2000);
  p = P.setStatus(p, '경매 중', '🔨', 'hour', T0);
  p = P.setLinks(p, [{ label: '블로그', url: 'https://blog.example.com/me' }]);
  assert.throws(() => P.setLinks(p, [{ label: 'x', url: 'https://bit.ly/abc' }]));
  assert.throws(() => P.setLinks(p, [{ label: 'x', url: 'http://example.com' }]));
  assert.throws(() => P.setBirthday(p, 2, 30));
  assert.equal(P.setBirthday(p, 5, 5, 2015, true).birthday!.y, undefined, '어린이는 연도 저장 X');
  const base = { name: '민수', photo: 'mxc://kkakkaba.com/base', earned: 0 };
  const stranger = P.profileView(p, '@me', { id: '@x', friend: false, close: false, chatted: false }, base, T0);
  const friend = P.profileView(p, '@me', { id: '@f', friend: true, close: false, chatted: true }, base, T0);
  assert.equal(stranger.photo, base.photo); assert.equal(friend.photo, mxc);
  assert.equal(stranger.birthday, undefined); assert.deepEqual(friend.birthday, { m: 2, d: 29 });
  assert.equal(friend.status, '경매 중');
  assert.equal(P.profileView(p, '@me', { id: '@f', friend: true, close: false, chatted: true }, base, T0 + 3601_000).status, undefined);
  assert.deepEqual(P.birthdaysToday([{ id: '@me', birthday: { m: 2, d: 29 } }], Date.UTC(2027, 1, 28, 3)), ['@me'], '윤년 아니면 2/28');
  assert.throws(() => P.setLook(p, { frame: 'tree' }, 100));
  assert.equal(P.setLook(p, { frame: 'tree' }, 2_000_000).frame, 'tree');
  assert.throws(() => P.setShowcase(p, ['a', 'zz'], [{ kind: 'badge', id: 'a', label: 'A' }]));
  assert.equal(P.shouldRecordView(true, false, '@a', '@b'), false);
  assert.deepEqual(P.friendshipBadges(T0 - 400 * 86_400_000, 5, T0), ['🎂 친구 1년', '🔥 불꽃 5일']);
  assert.deepEqual(P.verifiedBadges(['store', 'hack', 'sso']), ['store', 'sso']);
});

test('연락처: 번호 표준화·해시만 보냄·동의 전 안 함·추천·친구 신청 제한', async () => {
  assert.equal(K.normalizePhone('010-1234-5678'), '821012345678');
  assert.equal(K.normalizePhone('+82 10 1234 5678'), '821012345678');
  assert.equal(K.normalizePhone('1234'), null);
  assert.equal(K.normalizeEmail(' Min@Ex.com '), 'min@ex.com');
  let pr = K.defaultPrefs();
  assert.equal(K.shouldSync(pr, T0), false, '동의 전에는 맞추지 않음');
  pr = K.giveConsent(pr, T0);
  assert.equal(K.shouldSync(pr, T0), true);
  assert.equal(K.shouldSync({ ...pr, lastSync: T0 - 1000 }, T0), false, '하루 한 번');
  const { body, local } = await K.lookupRequest([{ name: '지유', phones: ['010-1234-5678', '010 1234 5678'], emails: ['x'] }], 'pepper123');
  assert.equal(body.addresses.length, 1);
  assert.ok(!JSON.stringify(body).includes('1234'), '원래 번호는 안 보냄');
  const h = body.addresses[0]!;
  assert.deepEqual(K.lookupResult({ [h]: '@jiyu:k', zz: '@x:k' }, local, '@me:k', [], []), [{ id: '@jiyu:k', contactName: '지유' }]);
  assert.equal(K.withdrawConsent(pr).consent, null);
  const s = K.suggestFriends({ id: '@me', friends: ['@a', '@b', '@c'], spaces: ['!s'], dong: '역삼동', blocked: ['@bad'], dismissed: [] },
    [{ id: '@p', friendsOf: ['@a', '@b'] }, { id: '@q', spaces: ['!s'], dong: '역삼동' }, { id: '@r', spaces: ['!s'] }, { id: '@bad', inContacts: true }]);
  assert.deepEqual(s.map((x) => x.id), ['@p', '@q']);
  const log = Array.from({ length: 30 }, (_, k) => ({ to: `@u${k}`, at: T0 - k }));
  assert.throws(() => K.friendRequest('@new', log, '', 'suggest', T0));
  assert.throws(() => K.friendRequest('@u1', [{ to: '@u1', at: T0 - 86_400_000 }], '', 'qr', T0));
});
