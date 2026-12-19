import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Msg, Room } from '../src/talk/matrix.ts';
import { CONTACT, KEYWORDS, contactOf, keywordHit, keywordWords, savedKeywords, canRoomState, canInviteLink, canCloseLink,
  isLinkRoom, roomSearch, firstOnDate, exportChatText, loadedMessages } from '../src/talk/room-more-data.ts';

const me = '@me:example.org', alice = '@alice:example.org', bob = '@bob:example.org';
const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const msg = (id: string, body: string, extra: Partial<Msg> = {}): Msg => ({ id, body, sender: alice, ts: at(19), ...extra });
const room = (msgs: Msg[] = []): Room => ({ id: '!room:example.org', title: '우리 방', msgs, members: {
  [me]: { name: '나', membership: 'join' }, [alice]: { name: '앨리스', membership: 'join' }, [bob]: { name: '보람', membership: 'join' },
}, encrypted: false, invite: false, unread: 0, reads: {}, prev: '', extra: [], pinned: [], fav: false, state: new Map(), mine: new Map() });
function state(r: Room, type: string, content: Record<string, unknown>) {
  r.state.set(`${type}|`, { event_id: '$state', sender: me, type, content, origin_server_ts: at(19) });
}
const contact = (user_id: unknown, name: unknown = '친구') => contactOf({ [CONTACT]: { user_id, name } });

test('연락처: Matrix 아이디와 이름만 엄격하게 읽어요', () => {
  assert.deepEqual(contact(alice), { userId: alice, name: '친구' });
  assert.deepEqual(contact('@a.b_=/+-:chat.example.org:8448', '<친구>'), { userId: '@a.b_=/+-:chat.example.org:8448', name: '<친구>' });
  for (const id of ['', 'alice:example.org', '@alice', '@:example.org', '@a:', '@a:bad host', '@a:bad..host', '@a:-bad.org', '@a:bad-.org', '@a:example.org:0', '@a:example.org:65536', '@a:example.org:abc', '@a:example.org/path', '@a:example.org\n', 1, null]) assert.equal(contact(id), null, String(id));
  assert.equal(contact(`@${'a'.repeat(252)}:x`)?.userId.length, 255);
  assert.equal(contact(`@${'a'.repeat(253)}:x`), null);
  assert.ok(contact(alice, '가'.repeat(40)));
  for (const name of ['', '   ', '가'.repeat(41), '친구\n관리자', '\0', 12, null, {}]) assert.equal(contact(alice, name), null);
  for (const value of [null, [], '', {}, { [CONTACT]: [] }, { [CONTACT]: { userId: alice, name: '친구' } }]) assert.equal(contactOf(value), null);
});

test('키워드: 빈 값·잘못된 값·중복을 빼고 최대 10개만 읽어요', () => {
  assert.deepEqual(keywordWords(['  사과  ', 'APPLE', 'apple', '', null, 10, '가'.repeat(21), '줄\n바꿈']), ['사과', 'APPLE']);
  assert.equal(keywordWords(Array.from({ length: 15 }, (_, i) => `말${i}`)).length, 10);
  assert.deepEqual(keywordWords(['가'.repeat(20)]), ['가'.repeat(20)]);
  assert.deepEqual(keywordWords({ words: ['사과'] }), []);
  assert.equal(keywordHit(['APPLE', '사과'], 'I like apples'), 'APPLE');
  assert.equal(keywordHit(['사과', 'APPLE'], '사과 APPLE'), '사과');
  assert.equal(keywordHit(['a.b'], 'axb'), null);
  assert.equal(keywordHit(['a.b'], 'A.B'), 'a.b');
  assert.equal(keywordHit(['', '   '], '아무 글'), null);
  assert.equal(keywordHit(['사과'], ''), null);
});

test('키워드는 pushrules가 아닌 계정 데이터에서 복사해 읽어요', () => {
  const account = new Map<string, Record<string, unknown>>([[KEYWORDS, { words: ['사과', 'APPLE', 'apple'] }], ['m.push_rules', { words: ['다른 말'] }]]);
  const words = savedKeywords({ account });
  assert.deepEqual(words, ['사과', 'APPLE']); words.push('추가');
  assert.deepEqual(savedKeywords({ account }), ['사과', 'APPLE']);
  account.set(KEYWORDS, { words: '잘못된 값' }); assert.deepEqual(savedKeywords({ account }), []);
  assert.deepEqual(savedKeywords({ account: new Map() }), []);
});

test('검색: 수정된 본문·띄어쓰기·대소문자·보낸 사람을 반영해요', () => {
  const r = room([msg('$a', 'Hello World', { ts: at(18) }), msg('$b', 'HELLO world', { sender: bob }),
    msg('$c', '고친 내용', { content: { msgtype: 'm.text', body: '원래 내용' } })]);
  assert.deepEqual(roomSearch([r], 'helloworld').map((h) => h.eventId), ['$b', '$a']);
  assert.deepEqual(roomSearch([r], 'hello', alice).map((h) => h.eventId), ['$a']);
  assert.deepEqual(roomSearch([r], '고친').map((h) => h.eventId), ['$c']);
  assert.deepEqual(roomSearch([r], '원래'), []);
  assert.deepEqual(roomSearch([r], '  '), []);
});

test('검색: 지운 글·투표·한 번 보기·첨부·수정 이벤트는 빼요', () => {
  const r = room([msg('$ok', '사과'), msg('$gone', '사과', { deleted: true }), msg('$poll', '사과', { poll: true }),
    msg('$once', '사과', { content: { 'com.kkakkabatalk.view_once': true } }),
    msg('$badOnce', '사과', { content: { 'com.kkakkabatalk.view_once': false } }),
    msg('$image', '사과', { image: { mxc: 'mxc://example.org/a' } }),
    msg('$file', '사과', { file: { mxc: 'mxc://example.org/a', size: 1 } }),
    msg('$edit', '사과', { content: { msgtype: 'm.text', 'm.relates_to': { rel_type: 'm.replace', event_id: '$old' } } })]);
  assert.deepEqual(roomSearch([r], '사과').map((h) => h.eventId), ['$ok']);
});

test('여러 방 검색: 중복 제거·최신순·50개 이후의 보낸 사람도 찾아요', () => {
  const a = room([msg('$same', '검색'), ...Array.from({ length: 60 }, (_, i) => msg(`$${i}`, '검색', { sender: bob, ts: at(19) + i }))]);
  const b = room([msg('$same', '검색'), msg('$past', '검색', { ts: at(18) })]); b.id = '!other:example.org';
  assert.equal(roomSearch([a, b], '검색').length, 62);
  assert.deepEqual(roomSearch([a, b], '검색', alice).map((h) => h.eventId), ['$same', '$past']);
  b.msgs[0]!.deleted = true;
  assert.deepEqual(roomSearch([a, b], '검색', alice).map((h) => h.eventId), ['$past']);
  assert.equal(a.msgs[0]!.deleted, undefined);
});

test('날짜 이동: 기기 시간대의 그날 이후 첫 유효 메시지를 찾아요', () => {
  const r = room([msg('$past', '전날', { ts: at(18, 23, 59) }), msg('$gone', '삭제', { ts: at(19, 0), deleted: true }),
    msg('$once', '사진', { ts: at(19, 1), content: { 'com.kkakkabatalk.view_once': true } }),
    msg('$poll', '투표', { ts: at(19, 2), poll: true }), msg('$first', '시작', { ts: at(19, 3) }), msg('$bob', '다음', { sender: bob, ts: at(20) })]);
  assert.equal(firstOnDate([r], '2026-12-19'), '$first');
  assert.equal(firstOnDate([r], '2026-12-19', bob), '$bob');
  for (const date of ['', 'bad', '2026-02-30', '2026-13-01', '2026-12-21']) assert.equal(firstOnDate([r], date), null);
});

test('내보내기: BOM·날짜 줄·이름과 시각·첨부 이름만 넣어요', () => {
  const r = room([msg('$b', '둘째 날', { sender: me, ts: at(19, 9, 5) }), msg('$a', '안녕\n반가워요', { ts: at(18, 8, 3) }),
    msg('$image', '원래 본문', { image: { mxc: 'mxc://example.org/secret' }, content: { filename: '사진.jpg' } }),
    msg('$file', '문서.pdf', { file: { mxc: 'mxc://example.org/secret2', size: 12 } })]);
  const text = exportChatText([r], me);
  assert.equal(text.charCodeAt(0), 0xfeff);
  assert.match(text, /--------------- 2026-12-18 ---------------\r\n\[앨리스\] \[08:03\] 안녕\n반가워요/);
  assert.match(text, /\[나\] \[09:05\] 둘째 날/);
  assert.match(text, /사진\.jpg/); assert.match(text, /문서\.pdf/);
  assert.ok(!text.includes('mxc://')); assert.ok(!text.includes('원래 본문'));
  assert.ok(text.indexOf('2026-12-18') < text.indexOf('2026-12-19'));
});

test('내보내기: 지운 메시지와 한 번 보기는 본문·파일명을 숨겨요', () => {
  const r = room([msg('$gone', '삭제된 비밀', { deleted: true }), msg('$once', '비밀 사진', { image: { mxc: 'mxc://example.org/a' },
    content: { filename: '비밀.jpg', 'com.kkakkabatalk.view_once': true } })]);
  const text = exportChatText([r, r], me);
  assert.equal(text.match(/\(볼 수 없는 메시지\)/g)?.length, 2);
  assert.ok(!text.includes('비밀')); assert.ok(!text.includes('mxc://'));
  assert.equal(loadedMessages([room([msg('$bad', '글', { ts: NaN })])]).length, 0);
  assert.ok(exportChatText([], me).startsWith('\uFEFF'));
});

test('권한: 사용자별·상태별·기본 권한을 적용하고 비정상 값은 거절해요', () => {
  const r = room();
  assert.equal(canRoomState(r, me, 'm.room.name'), false);
  state(r, 'm.room.power_levels', { users: { [me]: 50 }, events: { 'm.room.name': 60, 'm.room.topic': 40 } });
  assert.equal(canRoomState(r, me, 'm.room.name'), false);
  assert.equal(canRoomState(r, me, 'm.room.topic'), true);
  assert.equal(canRoomState(r, me, 'm.room.avatar'), true);
  state(r, 'm.room.power_levels', { users_default: 40, state_default: 40 });
  assert.equal(canRoomState(r, me, 'm.room.name'), true);
  for (const value of ['0', NaN, Infinity, {}]) {
    state(r, 'm.room.power_levels', { users: { [me]: 100 }, state_default: value });
    assert.equal(canRoomState(r, me, 'm.room.name'), false);
  }
  state(r, 'm.room.power_levels', { users: { [me]: 100 } });
  r.encrypted = true; assert.equal(canRoomState(r, me, 'm.room.name'), false);
  r.encrypted = false; r.invite = true; assert.equal(canRoomState(r, me, 'm.room.name'), false);
  r.invite = false; r.members[me]!.membership = 'leave'; assert.equal(canRoomState(r, me, 'm.room.name'), false);
});

test('초대 링크: 이름 있는 단체방의 방장이면서 join_rules 권한이 있어야 해요', () => {
  const r = room(); state(r, 'm.room.power_levels', { users: { [me]: 100 } });
  assert.equal(canInviteLink(r, me), true);
  state(r, 'm.room.power_levels', { users: { [me]: 50 }, events: { 'm.room.join_rules': 0 } });
  assert.equal(canInviteLink(r, me), false);
  state(r, 'm.room.power_levels', { users: { [me]: 100 }, events: { 'm.room.join_rules': 101 } });
  assert.equal(canInviteLink(r, me), false);
  state(r, 'm.room.power_levels', { users: { [me]: 100 } });
  r.title = '  '; assert.equal(isLinkRoom(r, me), false); assert.equal(canInviteLink(r, me), false);
  r.title = '이름 있는 1:1'; r.members[bob]!.membership = 'leave';
  assert.equal(isLinkRoom(r, me), false); assert.equal(canInviteLink(r, me), false);
});

test('초대 링크: 켜 둔 링크는 사람이 줄거나 방 이름이 없어져도 방장이 끌 수 있어요', () => {
  const r = room(); state(r, 'm.room.power_levels', { users: { [me]: 100 }, state_default: 50 });
  assert.equal(canCloseLink(r, me), false);
  state(r, 'm.room.join_rules', { join_rule: 'public' }); r.members = { [me]: r.members[me]! }; r.title = '';
  assert.equal(canInviteLink(r, me), false); assert.equal(canCloseLink(r, me), true); assert.equal(canCloseLink(r, alice), false);
});
