import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeNotices, bookState, datesState, readQuestions, canNudge, NOTICE, NOTICE_OFF, NUDGE, readNotice, ageFits, albumPhotos, answer, applyState, asked, onlyAsked, ANSWER, clubInfo, CLUB_ALBUM, gatherState, isFull, makeTool, missionState, readMyTools, perPerson, readClub, readFiles, readTool, SEEN, seenBy, sortMembers, splitState, surveyState, todoState, voteState, type Tool } from '../src/talk/app/club3.ts';
import { bumpedAt, findListings, mannerTemp, newListing, tradeScores } from '../src/talk/app/market.ts';
import { moneyCaution } from '../src/talk/app/safety.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

const DAY = 86_400_000, T0 = Date.UTC(2026, 11, 20, 1);
let n = 0; const ev = (sender: string, v: Record<string, unknown>, ts = T0 + ++n, type = ANSWER): TEvent => ({ event_id: `$${++n}`, sender, type, origin_server_ts: ts, content: type === ANSWER ? answer('$p', v) : v });
const tool = <K extends Tool['t']>(x: Extract<Tool, { t: K }>) => makeTool(x as Tool, T0) as Extract<Tool, { t: K }>;
const base = { topic: '운동', intro: '', area: '', ageMin: 0, ageMax: 0, cap: 0, spots: [], welcome: '' };

test('모임 정보: 나이대를 섞지 않고, 정원과 연락처를 확인한다', () => {
  assert.throws(() => clubInfo({ ...base, ageMin: 16, ageMax: 30 }), /나눠/);
  assert.throws(() => clubInfo({ ...base, ageMax: 40 }), /나눠/);
  assert.equal(clubInfo({ ...base, ageMin: 14, ageMax: 18 }).ageMax, 18);
  const i = clubInfo({ ...base, ageMin: 19, cap: 2, intro: '문의 010-1234-5678' });
  assert.ok(!i.intro.includes('1234'));
  assert.deepEqual([ageFits(i, null), ageFits(i, 18), ageFits(i, 70), ageFits(readClub({}), null)], [false, false, true, true]);
  assert.deepEqual([isFull(i, 1), isFull(i, 2), isFull(readClub({}), 999)], [false, true, false]);
  assert.deepEqual(readClub({ topic: 'x', cap: 1.5, spots: 'no' }), { ...base, topic: '' });
});
test('투표: 복수 선택, 항목 추가, 마감 뒤 표는 빼기', () => {
  const v = tool({ t: 'vote', options: ['토', '일'], multi: true, names: true, add: true, until: T0 + DAY });
  const s = voteState([ev('@a', { picks: ['토', '일'] }), ev('@b', { picks: ['토'] }), ev('@b', { add: '금' }), ev('@b', { picks: ['금', '없는것'] }), ev('@c', { picks: ['일'] }, T0 + 2 * DAY)], '$p', v, '@b', T0);
  assert.deepEqual(s.rows.map((r) => [r.text, r.users.length]), [['토', 1], ['일', 1], ['금', 1]]); assert.deepEqual([s.total, s.mine, s.closed], [2, ['금'], false]);
  const one = voteState([ev('@a', { picks: ['토', '일'] })], '$p', { ...v, multi: false, add: false }, '@a', T0 + 2 * DAY); assert.deepEqual([one.mine, one.closed], [['토'], true]);
  assert.throws(() => tool({ t: 'vote', options: ['하나'], multi: false, names: false, add: false, until: 0 }));
  assert.throws(() => tool({ t: 'vote', options: ['만원 내기', '안 함'], multi: false, names: false, add: false, until: 0 }), /쓸 수 없는/);
});
test('설문, 할 일, 나눠 내기', () => {
  const s = tool({ t: 'survey', questions: [{ q: '크기', options: ['M', 'L'] }, { q: '하고 싶은 말', options: [] }], until: 0 });
  const r = surveyState([ev('@a', { answers: ['M', '좋아요'] }), ev('@a', { answers: ['L', '바꿨어요'] }), ev('@b', { answers: ['XL', ''] })], '$p', s, '@a', T0);
  assert.deepEqual([r.total, r.rows[0]!.counts, r.rows[1]!.texts], [2, [{ text: 'M', n: 0 }, { text: 'L', n: 1 }], ['바꿨어요']]);
  const t = tool({ t: 'todo', items: ['돗자리', '물'] }), d = todoState([ev('@a', { item: 0, on: true }), ev('@b', { item: 1, on: true }), ev('@b', { item: 1, on: false }), ev('@b', { item: 9, on: true })], '$p', t, '@a');
  assert.deepEqual(d.map((x) => [x.users.length, x.mine]), [[1, true], [0, false]]);
  assert.equal(perPerson(10000, 3), 3334); assert.deepEqual(splitState([ev('@a', { paid: true }), ev('@b', { paid: true }), ev('@b', { paid: false })], '$p', '@a'), { users: ['@a'], mine: true });
});
test('미션: 하루 한 번, 서버 시각으로 세고 이어 온 날을 보여 준다', () => {
  const m = tool({ t: 'mission', title: '걷기', days: 5, start: T0 });
  const s = missionState([ev('@a', { check: true }, T0), ev('@a', { check: true }, T0 + 1000), ev('@a', { check: true }, T0 + DAY), ev('@b', { check: true }, T0 - DAY), ev('@b', { check: true }, T0 + 9 * DAY)], '$p', m, '@a', T0 + 2 * DAY);
  assert.deepEqual(s.rows, [{ user: '@a', done: 2, run: 2, rate: 40 }]); assert.equal(s.doneToday, false); assert.equal(s.proofs.length, 3);
});
test('같이해요: 글쓴이 포함 정원, 취소하면 다음 사람, 마감은 글쓴이만', () => {
  const g = tool({ t: 'gather', kind: 'do', at: T0 + DAY, place: '공원', cap: 2, price: 0 });
  const list = [ev('@a', { join: true }), ev('@b', { join: true }), ev('@b', { close: true })];
  let s = gatherState(list, '$p', '@me', g, T0); assert.deepEqual([s.going, s.waiting, s.full, s.closed], [['@me', '@a'], ['@b'], true, false]);
  s = gatherState([...list, ev('@a', { join: false }), ev('@me', { close: true, room: '!r:x' })], '$p', '@me', g, T0); assert.deepEqual([s.going, s.closed, s.room], [['@me', '@b'], true, '!r:x']);
  assert.throws(() => tool({ ...g, at: T0 - 1 }), /뒤로/);
});
test('남이 보낸 이상한 모양은 읽지 않는다', () => {
  for (const x of [null, 1, {}, { t: 'vote', options: 'a' }, { t: 'todo', items: [] }, { t: 'split', total: -1, people: 2 }, { t: 'mission', title: 'a', days: 999, start: 1 }, { t: 'gather', cap: 1e9, at: 1 }]) assert.equal(readTool(x), null);
  assert.deepEqual(readFiles([{ url: 'https://x', name: 'a' }, { url: 'mxc://s/a', name: '../a.pdf', size: -1 }]), [{ url: 'mxc://s/a', name: '.._a.pdf', size: 0, type: '' }]);
  const ack = [ev('@a', { [SEEN]: { post: '$p' } }, T0, SEEN), ev('@b', { [SEEN]: { post: '$p', ok: true } }, T0, SEEN)];
  assert.deepEqual([seenBy(ack, '$p').length, seenBy(ack, '$p', true)], [2, ['@b']], '필독은 확인 단추를 누른 사람만');
  const n = (id: string, who: string, v: object) => ({ ...ev(who, { msgtype: 'm.text', body: '글', [NOTICE]: v }, T0, 'm.room.message'), event_id: id }), boss = (u: string) => u === '@boss';
  const list = [n('$pin', '@x', {}), n('$old', '@boss', { until: T0 + 10 }), n('$late', '@boss', { later: true }), n('$fake', '@x', { later: true })];
  assert.deepEqual(activeNotices(list, ['$pin', '$old'], boss, T0 + 20), ['$pin', '$late'], '기간이 지난 공지와 운영진이 아닌 사람의 예약 공지는 빠진다');
  assert.deepEqual(activeNotices([...list, ev('@x', { post: '$late' }, T0, NOTICE_OFF)], [], boss, T0), ['$late']); assert.deepEqual(activeNotices([...list, ev('@boss', { post: '$late' }, T0, NOTICE_OFF)], [], boss, T0), []);
  assert.equal(canNudge([ev('@boss', { [NUDGE]: '$p' }, T0, 'm.room.message')], '$p', T0 + 1000), false); assert.equal(canNudge([ev('@boss', { [NUDGE]: '$p' }, T0, 'm.room.message')], '$p', T0 + 86_400_000), true);
  assert.deepEqual(readNotice({ [NOTICE]: { must: 'yes', until: 'x', to: [1, '@a'] } }), { must: false, later: false, until: 0, to: ['@a'] });
  assert.deepEqual(seenBy([ev('@a', { [SEEN]: { post: '$p' } }, T0, SEEN), ev('@a', { [SEEN]: { post: '$p' } }, T0, SEEN), ev('@b', { [SEEN]: { post: '$x' } }, T0, SEEN)], '$p'), ['@a']);
  assert.equal(albumPhotos([ev('@a', { [CLUB_ALBUM]: { name: '소풍', photos: ['mxc://s/a', 'http://x'] } }, T0, CLUB_ALBUM)])[0]!.photos.length, 1);
  const m = [{ name: '가', power: 0, joined: 1, posts: 5, last: 9 }, { name: '나', power: 50, joined: 2, posts: 1, last: 3 }];
  assert.deepEqual([sortMembers(m, 'role')[0]!.name, sortMembers(m, 'new')[0]!.name, sortMembers(m, 'active')[0]!.name, sortMembers(m, 'quiet')[0]!.name], ['나', '나', '가', '나']);
});
test('장터: 검색과 정렬, 끌어올리기 하루 한 번, 후기는 거래한 두 사람만', () => {
  const l = (id: string, price: number, category: 'books' | 'sports' = 'books') => ({ event: id, at: price, listing: newListing({ id, seller: '@s', title: `책 ${id}`, body: '깨끗해요', price, category, photos: ['mxc://s/a'], dong: '역삼동' }, 1) });
  const all = [l('1', 3000), l('2', 0), l('3', 500, 'sports')], q = { text: '', category: '', sort: 'low' as const, open: true, free: false, liked: null };
  assert.deepEqual(findListings(all, q).map((x) => x.event), ['2', '3', '1']); assert.deepEqual(findListings(all, { ...q, category: 'sports' }).length, 1); assert.deepEqual(findListings(all, { ...q, text: '역삼', liked: new Set(['1']) }).map((x) => x.event), ['1']); assert.equal(findListings(all, { ...q, free: true })[0]!.event, '2');
  assert.equal(bumpedAt(0, [1000, DAY, DAY + 5, 2 * DAY]), 2 * DAY);
  const s = tradeScores([{ event: '1', seller: '@s', buyer: '@b' }], [{ sender: '@b', event: '1', tags: ['친절해요'] }, { sender: '@b', event: '1', tags: ['불친절해요'] }, { sender: '@x', event: '1', tags: ['불친절해요'] }, { sender: '@s', event: '1', tags: ['불친절해요', 'zz'] }]);
  assert.deepEqual([s.get('@s')!.good, s.get('@s')!.bad, s.get('@b')!.bad], [1, 0, 1]);
  const one = [{ event: '1', seller: '@s', buyer: '@b' }], b = { sender: '@b', event: '1', tags: ['친절해요'] };
  assert.deepEqual([mannerTemp(one, [b], '@s'), mannerTemp(one, [b, { sender: '@s', event: '1', tags: ['불친절해요'] }], '@s'), mannerTemp(one, [b, { sender: '@s', event: '1', tags: ['불친절해요'] }], '@b')], [36.5, 37, 35.5]); // 한쪽만 남긴 후기는 아직 세지 않는다
});
test('계좌번호 주의: 전화번호에는 뜨지 않는다', () => {
  assert.deepEqual(['110-123-456789', '국민 12345678901234로 입금해 주세요', '010-1234-5678', '내일 3시에 봐요', '2026-12-20 송금 말고 만나요'].map(moneyCaution), [true, true, false, false, false]);
});
test('설문: 여러 개 고르기와 별점 평균', () => {
  const s = tool({ t: 'survey', questions: [{ q: '가고 싶은 곳', options: ['산', '바다', '강'], kind: 'multi' }, { q: '맛', options: [], kind: 'star' }], until: 0 });
  const r = surveyState([ev('@a', { answers: ['산 / 바다', '5'] }), ev('@b', { answers: ['바다', '2'] }), ev('@c', { answers: ['바다', '99'] })], '$p', s, '@a', T0);
  assert.deepEqual(r.rows[0]!.counts.map((x) => x.n), [1, 3, 0]); assert.equal(r.rows[1]!.mean, 3.5);
});
test('설문: 점수, 건너뛰는 질문, 개인정보를 묻는 질문은 막기', () => {
  const s = tool({ t: 'survey', questions: [{ q: '얼마나 좋았나요?', options: ['1', '2', '3', '4', '5', '6', '7'], kind: 'scale', ends: ['별로예요', '아주 좋아요'] }, { q: '더 하고 싶은 말', options: [], opt: true }], until: 0 });
  assert.equal(s.questions[0]!.options.length, 7); assert.deepEqual([s.questions[0]!.ends, s.questions[1]!.opt], [['별로예요', '아주 좋아요'], true]);
  const r = surveyState([ev('@a', { answers: ['7', ''] }), ev('@b', { answers: ['4', '또 해요'] }), ev('@c', { answers: ['8', ''] })], '$p', s, '@a', T0);
  assert.deepEqual([r.rows[0]!.mean, r.rows[0]!.n, r.rows[1]!.texts, r.total], [5.5, 2, ['또 해요'], 3]);
  for (const q of ['주민등록번호를 적어 주세요', '연락처를 남겨 주세요', '집 주소는?', '비밀번호는?']) assert.throws(() => tool({ t: 'survey', questions: [{ q, options: [] }], until: 0 }), /개인정보/);
  tool({ t: 'survey', questions: [{ q: '전화와 문자 중 뭐가 편해요?', options: ['전화', '문자'] }], until: 0 });
  assert.equal(readQuestions([{ q: '', options: [] }]), null); assert.equal(readQuestions(Array.from({ length: 30 }, () => ({ q: 'a' })))!.length, 20);
});
test('날짜 맞추기: 가장 많이 되는 날, 글쓴이만 정하기', () => {
  const t = tool({ t: 'dates', slots: ['2026-12-28T19:00', '2026-12-27', '2026-12-28T19:00', '2026-02-31', '내일', '2026-12-30'], until: T0 + DAY });
  assert.deepEqual(t.slots, ['2026-12-27', '2026-12-28T19:00', '2026-12-30']);
  const list = [ev('@a', { marks: ['yes', 'yes', 'no'] }), ev('@b', { marks: ['maybe', 'yes', 'x'] }), ev('@b', { marks: ['maybe', 'yes', 'no'] }), ev('@c', { marks: ['yes', 'maybe', ''] }), ev('@d', { marks: ['yes', 'no', 'no'] }, T0 + 2 * DAY)];
  const s = datesState(list, '$p', t, '@b', '@a', T0); assert.deepEqual([s.best, s.mine, s.people.length, s.closed], [['2026-12-27', '2026-12-28T19:00'], ['maybe', 'yes', 'no'], 3, false]);
  assert.equal(datesState([...list, ev('@b', { fix: '2026-12-30' })], '$p', t, '@b', '@a', T0).fixed, '');
  const f = datesState([...list, ev('@a', { fix: '2026-12-30' }, T0 + 3 * DAY)], '$p', t, '@b', '@a', T0); assert.deepEqual([f.fixed, f.closed], ['2026-12-30', true]);
  assert.throws(() => tool({ t: 'dates', slots: ['2026-12-27'], until: 0 }), /2개/); assert.equal(readTool({ t: 'dates', slots: [1, null] }), null);
});
test('예약: 먼저 누른 사람이 자리, 취소하면 다음 사람', () => {
  const t = tool({ t: 'book', slots: ['10시', '11시'], cap: 1 }), list = [ev('@a', { slot: '10시', on: true }), ev('@b', { slot: '10시', on: true }), ev('@b', { slot: '없는 때', on: true })];
  assert.deepEqual(bookState(list, '$p', t, '@b')[0], { slot: '10시', users: ['@a'], waiting: ['@b'], mine: 1 });
  assert.deepEqual(bookState([...list, ev('@a', { slot: '10시', on: false })], '$p', t, '@b')[0]!.users, ['@b']);
});

test('모임 찾기 소개에는 주제, 동네, 나이, 소개만 나오고 모이는 곳과 환영 인사는 나오지 않는다', async () => {
  const { listText, readClub } = await import('../src/talk/app/club3.ts');
  const i = readClub({ topic: '운동', area: '역삼동', ageMin: 19, intro: '아침 달리기', spots: ['우리 집 앞'], welcome: '비밀 인사' });
  assert.equal(listText(i), '운동, 역삼동, 19세 이상\n아침 달리기'); assert.equal(listText(readClub({})), '');
});

const Q = [{ q: '또 올 건가요?', options: ['네', '아니요'] }, { q: '아쉬운 점', options: ['맛', '값'], kind: 'multi' as const, when: { q: 0, is: ['아니요'] } }, { q: '얼마면 좋을까요?', options: [], when: { q: 1, is: ['값'] } }];
test('조건 질문: 앞의 답에 맞을 때만 묻고, 앞의 답이 바뀌면 뒤의 답을 비운다', () => {
  const s = tool({ t: 'survey', questions: Q, until: 0 }); assert.deepEqual(s.questions.map((q) => q.when), [undefined, { q: 0, is: ['아니요'] }, { q: 1, is: ['값'] }]);
  assert.deepEqual([asked(Q, ['', '', '']), asked(Q, ['아니요', '맛 / 값', '']), asked(Q, ['네', '값', ''])], [[true, false, false], [true, true, true], [true, false, false]]);
  assert.deepEqual(onlyAsked(Q, ['네', '값', '천 원']), ['네', '', '']);
  const r = surveyState([ev('@a', { answers: ['아니요', '값', '천 원'] }), ev('@b', { answers: ['네', '값', '공짜'] })], '$p', s, '@a', T0);
  assert.deepEqual([r.rows[1]!.n, r.rows[1]!.counts.map((x) => x.n), r.rows[2]!.texts, r.rows[1]!.when], [1, [0, 1], ['천 원'], { q: 0, is: ['아니요'] }], '묻지 않은 질문의 답은 세지 않는다');
  for (const when of [{ q: 1, is: ['맛'] }, { q: 5, is: ['네'] }, { q: -1, is: ['네'] }, { q: 0, is: ['없는 보기'] }, { q: '0', is: ['네'] }, 'x', null]) assert.equal(readQuestions([Q[0], { q: 'a', options: ['맛', '값'], when }])![1]!.when, undefined, JSON.stringify(when));
});
test('신청서: 확정은 글쓴이만, 정원까지만, 고치면 다시 확인', () => {
  const t = tool({ t: 'apply', questions: Q, cap: 1, until: T0 + DAY }), at = (l: TEvent[], me = '@a') => applyState(l, '$p', '@host', t, me, T0);
  const list = [ev('@a', { answers: ['네', '값', 'x'] }), ev('@b', { answers: ['아니요', '맛', ''] }), ev('@b', { pick: { user: '@b', ok: 'yes' } }), ev('@host', { pick: { user: '@a', ok: 'yes' } }), ev('@host', { pick: { user: '@b', ok: 'yes' } })];
  let s = at(list); assert.deepEqual([s.rows.map((x) => [x.user, x.ok]), s.mine!.said, s.yes, s.full], [[['@a', 'yes'], ['@b', '']], ['네', '', ''], 1, true]);
  s = at([...list, ev('@a', { answers: ['아니요', '맛', ''] })]); assert.deepEqual(s.rows.map((x) => [x.user, x.ok]), [['@b', ''], ['@a', '']]);
  s = at([...list, ev('@a', { cancel: true }), ev('@host', { pick: { user: '@b', ok: 'yes' } }, T0 + 2 * DAY), ev('@c', { answers: ['네', '', ''] }, T0 + 2 * DAY)]); assert.deepEqual([s.rows.map((x) => [x.user, x.ok]), s.mine], [[['@b', 'yes']], null], '마감 뒤 확정은 되고 신청은 안 된다');
  assert.equal(at([ev('@a', { answers: 'x' }), ev('@host', { pick: { user: '@z', ok: 'yes' } }), ev('@host', { pick: 'x' })]).rows.length, 0);
  assert.throws(() => tool({ t: 'apply', questions: Q, cap: 501, until: 0 }), /정원/); assert.throws(() => tool({ t: 'apply', questions: [{ q: '연락처를 남겨 주세요', options: [] }], cap: 0, until: 0 }), /개인정보/);
});
test('앱 안 설문 카드: 정한 화면에서만, 저장소를 못 읽으면 보이지 않는다', async () => {
  const { readSeen, spotOf } = await import('../src/ui/survey-seen.ts');
  assert.deepEqual(['', '#/', '#/mall?x=1', '#/play', '#/talk', '#/mall/cart'].map(spotOf), ['home', 'home', 'mall', 'game', null, null]);
  assert.deepEqual([readSeen(() => null), readSeen(() => '{"day":"2026-12-25","ids":["a",1]}'), readSeen(() => 'null')], [{ day: '', ids: [] }, { day: '2026-12-25', ids: ['a'] }, { day: '', ids: [] }]);
  assert.equal(readSeen(() => { throw new Error('막힘'); }), null); assert.equal(readSeen(() => '{'), null);
});

test('직접 지은 이름: 글에 함께 실리고, 내 목록은 틀린 것과 겹친 것을 버린다', () => {
  const t = makeTool({ t: 'todo', items: ['컵'], name: '  준비물 나누기 ' }, T0); assert.equal(t.name, '준비물 나누기'); assert.equal(readTool(t)!.name, '준비물 나누기'); assert.equal('name' in readTool({ t: 'todo', items: ['컵'] })!, false);
  assert.deepEqual(readMyTools({ list: [{ name: '메뉴', t: 'vote' }, { name: '메뉴', t: 'todo' }, { name: '', t: 'vote' }, { name: 'x', t: '__proto__' }, null] }), [{ name: '메뉴', t: 'vote' }]); assert.deepEqual(readMyTools(undefined), []);
});
