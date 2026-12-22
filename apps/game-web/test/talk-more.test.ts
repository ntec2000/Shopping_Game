import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFriend, block, friendList, friendQr, readFriendQr, rename, setFlag, statusContent } from '../src/talk/kit/contacts.ts';
import { badgeCount, folderTag, folders, muteRule, sortRooms, type RoomInfo } from '../src/talk/kit/roomlist.ts';
import { channelRoom, forwardContent, keywordRule, toggleBookmark, typingText } from '../src/talk/kit/extras.ts';
import { locationContent, readLocation, recentStickers, stickerContent, voiceContent, waveform } from '../src/talk/kit/media.ts';
import { withTtl } from '../src/talk/kit/secure.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

const ev = (content: Record<string, unknown>, type = 'm.room.message'): TEvent => ({ event_id: '$1', sender: '@a:x', type, origin_server_ts: 1, content });

test('친구: 즐겨찾기 먼저·가나다순·숨김/차단 제외·검색, QR', () => {
  let d = addFriend(undefined, '@kim:talk.x', 1); d = addFriend(d, '@lee:talk.x', 2); d = addFriend(d, '@park:talk.x', 3); d = addFriend(d, '@choi:talk.x', 4);
  d = setFlag(d, '@park:talk.x', 'fav', true); d = setFlag(d, '@choi:talk.x', 'hidden', true); d = rename(d, '@lee:talk.x', '가나 이모');
  const names = new Map([['@kim:talk.x', '김철수'], ['@park:talk.x', '박영희']]);
  const l = friendList(d, names, ['@kim:talk.x']);
  assert.deepEqual(l.map((r) => r.name), ['박영희', '가나 이모']);
  assert.deepEqual(friendList(d, names, [], '철 수').map((r) => r.id), ['@kim:talk.x']);
  assert.throws(() => addFriend(d, 'kim', 5));
  assert.deepEqual(block(undefined, '@x:t', true), { ignored_users: { '@x:t': {} } });
  assert.equal(readFriendQr(friendQr('@kim:talk.x')), '@kim:talk.x');
  assert.equal(readFriendQr('https://evil.example/talk/add#%40kim%3Atalk.x'), null);
  assert.equal(statusContent('  오늘도 화이팅\n'.repeat(10)).status_msg.length, 60);
});

test('채팅방 목록: 나와의 채팅·고정·최근 순, 폴더, 알림 끈 방은 숫자에서 뺌', () => {
  const r = (roomId: string, lastTs: number, extra: Partial<RoomInfo> = {}): RoomInfo => ({ roomId, name: roomId, lastTs, unread: 0, tags: {}, ...extra });
  const rooms = [r('a', 10, { unread: 2 }), r('b', 30, { muted: true, unread: 5 }), r('pin2', 1, { tags: { 'm.favourite': { order: 0.9 } } }),
    r('pin1', 1, { tags: { 'm.favourite': { order: 0.1 }, 'u.가족': {} } }), r('me', 0, { isSelf: true }), r('c', 20, { markedUnread: true })];
  assert.deepEqual(sortRooms(rooms).map((x) => x.roomId), ['me', 'pin1', 'pin2', 'b', 'c', 'a']);
  assert.deepEqual(sortRooms(rooms, { folder: '가족' }).map((x) => x.roomId), ['pin1']);
  assert.deepEqual(sortRooms(rooms, { unread: true }).map((x) => x.roomId), ['b', 'c', 'a']);
  assert.deepEqual(folders(rooms), ['가족']); assert.equal(folderTag(' 회사 ').tag, 'u.회사');
  assert.equal(badgeCount(rooms), 3);
  assert.equal(muteRule('!r:x').conditions[0]!.pattern, '!r:x');
});

test('전달·책갈피·입력 중·키워드·채널', () => {
  const fwd = forwardContent(ev({ msgtype: 'm.text', body: 'hi', 'm.relates_to': { 'm.in_reply_to': { event_id: '$0' } } }));
  assert.deepEqual(fwd, { msgtype: 'm.text', body: 'hi' });
  assert.throws(() => forwardContent(ev(withTtl({ msgtype: 'm.text', body: 's' }, 30))));
  let b = toggleBookmark(undefined, { roomId: '!r', eventId: '$1', preview: '중요', at: 1 });
  assert.equal(b.length, 1); b = toggleBookmark(b, { roomId: '!r', eventId: '$1', preview: '', at: 2 }); assert.equal(b.length, 0);
  const nm = (id: string) => id.slice(1, 2);
  assert.equal(typingText(['@me', '@a', '@b', '@c'], '@me', nm), 'a님 외 2명이 입력 중…');
  assert.equal(typingText(['@me'], '@me', nm), '');
  assert.equal(keywordRule('경매').body.pattern, '경매'); assert.throws(() => keywordRule('*'));
  const ch = channelRoom('까까바 소식', '@me:x', 'kkb-news');
  assert.equal(ch.power_level_content_override.events_default, 50); assert.equal(ch.power_level_content_override.events['m.reaction'], 0);
});

test('음성·위치·이모티콘', () => {
  const w = waveform(Float32Array.from({ length: 1000 }, (_, i) => (i % 10) / 10), 100);
  assert.equal(w.length, 100); assert.ok(w.every((v) => v >= 0 && v <= 1024));
  const v = voiceContent('mxc://x/a', 65_400, 1000, w);
  assert.equal(v.body, '음성 메시지 (1:05)'); assert.ok('org.matrix.msc3245.voice' in v);
  assert.throws(() => voiceContent('https://x/a.ogg', 1, 1, []));
  const loc = locationContent(37.5665, 126.978, 20);
  assert.equal(loc.geo_uri, 'geo:37.5665,126.978;u=20');
  assert.deepEqual(readLocation(loc), { lat: 37.5665, lon: 126.978, acc: 20 });
  assert.equal(readLocation({ geo_uri: 'javascript:alert(1)' }), null); assert.throws(() => locationContent(91, 0));
  assert.equal(stickerContent({ id: 'a', body: '하이', url: 'mxc://x/s', w: 128, h: 128 }).info.w, 128);
  assert.deepEqual(recentStickers(['a', 'b'], 'b'), ['b', 'a']);
});
import { removeFriend as rmF, skipSuggest as skipS, addFriend as addF } from '../src/talk/kit/contacts.ts';
test('친구 지우기는 다시 추가 칸에 남고, 다시 추가하면 빠진다. 추천 숨기기는 겹치지 않는다', () => {
  let d = addF(undefined, '@kim:talk.x', 1); d = rmF(d, '@kim:talk.x', 9);
  assert.deepEqual(d.gone, { '@kim:talk.x': 9 }); assert.equal(d.friends['@kim:talk.x'], undefined);
  d = addF(d, '@kim:talk.x', 10); assert.deepEqual(d.gone, {});
  d = skipS(skipS(d, '@lee:talk.x'), '@lee:talk.x'); assert.deepEqual(d.skip, ['@lee:talk.x']);
  assert.equal(rmF(d, '@nobody:talk.x', 11), d); // 친구가 아니면 그대로
});

test('들어옴·나감 안내 줄과 날짜 고르기', async () => {
  const { noteOf, noteText, applySync } = await import('../src/talk/matrix.ts');
  const { parseDate, realDate } = await import('../src/ui/date-pick.ts');
  assert.deepEqual(noteOf('', 'join', 'a', 'a', 'public'), { kind: 'join', how: 'link' });
  assert.deepEqual(noteOf('invite', 'join', 'a', 'a', 'invite'), { kind: 'join', how: 'invite' });
  assert.equal(noteOf('join', 'join', 'a', 'a', 'public'), null); // 이름·사진 바꾸기
  assert.deepEqual(noteOf('join', 'leave', 'a', 'b', ''), { kind: 'kick' });
  assert.deepEqual(noteOf('join', 'leave', 'a', 'a', ''), { kind: 'leave' });
  assert.deepEqual(noteOf('ban', 'leave', 'a', 'b', ''), { kind: 'unban' });
  assert.equal(noteOf('invite', 'leave', 'a', 'a', ''), null);
  assert.equal(noteText('join', ['민수', '지유'], '', 'link'), '민수님, 지유님이 들어왔어요 (초대 링크)');
  assert.equal(noteText('ban', ['하나'], '민수'), '민수님이 하나님을 내보냈어요. 다시 들어올 수 없어요');
  const rooms = new Map(), mem = (id: string, u: string, s: string, m: string, ts: number) => ({ type: 'm.room.member', event_id: id, sender: s, state_key: u, origin_server_ts: ts, content: { membership: m, displayname: u } });
  const state = [{ type: 'm.room.create', event_id: '$c', sender: 'a', state_key: '', origin_server_ts: 1, content: {} }, { type: 'm.room.name', event_id: '$n', sender: 'a', state_key: '', origin_server_ts: 1, content: { name: '모임' } }, { type: 'm.room.join_rules', event_id: '$j', sender: 'a', state_key: '', origin_server_ts: 1, content: { join_rule: 'public' } }, mem('$a', 'a', 'a', 'join', 1)];
  applySync(rooms as never, { rooms: { join: { '!r': { state: { events: state }, timeline: { events: [mem('$b', 'b', 'b', 'join', 2), mem('$b2', 'b', 'b', 'join', 3), mem('$k', 'b', 'a', 'ban', 4)] } } } } } as never);
  const r = rooms.get('!r') as { msgs: unknown[]; notes: { body: string; sender: string }[]; members: Record<string, { membership: string; since?: number }> };
  assert.equal(r.msgs.length, 0); assert.deepEqual(r.notes.map((m) => m.body), ['b님이 들어왔어요 (초대 링크)', 'a님이 b님을 내보냈어요. 다시 들어올 수 없어요']);
  assert.equal(r.members.b!.membership, 'ban'); assert.equal(r.members.b!.since, 4);
  assert.equal(parseDate('19650315'), '1965-03-15'); assert.equal(parseDate('1965.3.5'), '1965-03-05');
  assert.equal(parseDate('19650230'), ''); assert.equal(realDate(1899, 12, 31), ''); assert.equal(parseDate('20991231', undefined, '2026-12-22'), '');
});

test('참여 신청 안내 줄', async () => {
  const { noteOf, noteText } = await import('../src/talk/matrix.ts');
  assert.deepEqual(noteOf('', 'knock', '@a:x', '@a:x', 'knock'), { kind: 'knock' });
  assert.equal(noteOf('knock', 'leave', '@a:x', '@o:x', 'knock'), null); // 거절은 줄을 남기지 않는다
  assert.equal(noteText('knock', ['가나']), '가나님이 참여를 신청했어요');
});
