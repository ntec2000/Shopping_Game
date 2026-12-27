import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatrixClient, applySync, stateOf, sharedOf, type SyncRes } from '../src/talk/matrix.ts';
import { EMOJI, validPlus, asEvent, roomEvents, roomPlans, saveMessage, savedTodos, savedBookmarks, changeMember, expireMessages, readOnly } from '../src/talk/room-plus.ts';
import { voiceContent, locationContent, readLocation } from '../src/talk/kit/media.ts';
import { nudgeContent, urgentContent, silent, SLOW, TODOS, toggleTodo } from '../src/talk/kit/world.ts';
import { BOOKMARKS, channelRoom } from '../src/talk/kit/extras.ts';
import { noteContent, notesOf, albumContent, ALBUM } from '../src/talk/kit/world2.ts';
import { TOGETHER, togetherStart, togetherJoin, togetherLeave, togetherState, SCORE, scoreContent, roomBoard } from '../src/talk/kit/together.ts';
import { groupBuyStart, groupBuyJoin, groupBuyState, rsvpContent, rsvpCount, duesSummary, challengeStart, checkIn, challengeBoard } from '../src/talk/app/together2.ts';
import { ROOM_EVENT, validate } from '../src/talk/app/calendar.ts';
import { withTtl } from '../src/talk/kit/secure.ts';
import { fakeMatrix, listen } from './fake-matrix.ts';
import { readFile } from 'node:fs/promises';

const me = '@minsu:kkakkabatalk.test', you = '@jiyu:kkakkabatalk.test';
const wait = async (ok: () => boolean) => { for (let n = 0; n < 300; n++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail('왕복 응답 시간 초과'); };

test('더하기: 두 계정의 기능별 Matrix 왕복', async (t) => {
  let now = Date.now(); const server = fakeMatrix({ schedule: true, now: () => now }), base = await listen(server);
  const clients: MatrixClient[] = [];
  const login = async (name: string) => { const c = new MatrixClient(await MatrixClient.login(name, 'test', base), base); clients.push(c); void c.start(); await wait(() => c.ready); return c; };
  try {
    const a = await login('minsu'), b = await login('jiyu'), room = await a.openGroup('도구 시험', [you]);
    await wait(() => b.rooms.get(room)?.invite === true); await b.join(room);
    await wait(() => a.rooms.get(room)?.members[you]?.membership === 'join' && b.rooms.get(room)?.invite === false);
    const ar = () => a.rooms.get(room)!, br = () => b.rooms.get(room)!;
    let tx = 0;
    const send = async (c: MatrixClient, content: Record<string, unknown>) => { const count = ar().msgs.length; await c.event(room, 'm.room.message', content, `plus.${++tx}`); await wait(() => ar().msgs.length > count && br().msgs.length === ar().msgs.length); return br().msgs.at(-1)!; };

    await t.test('음성 업로드·수신·파일 내려받기', async () => {
      const blob = new Blob(['test audio'], { type: 'audio/ogg' }), url = await a.upload(blob, 'voice.ogg');
      const m = await send(a, voiceContent(url, 3000, blob.size, [])); assert.ok(validPlus(asEvent(m)));
      assert.equal(await (await b.media(url)).text(), 'test audio');
      await send(b, { msgtype: 'm.text', body: '음성 받았어요' });
    });
    await t.test('일회성 위치', async () => { const m = await send(a, locationContent(37.5, 127, 10)); assert.deepEqual(readLocation(m.content!), { lat: 37.5, lon: 127, acc: 10 }); await send(b, locationContent(37.6, 127.1)); });
    await t.test('자체 이모지 조합 16개', async () => { assert.equal(EMOJI.length, 16); for (const [i, body] of EMOJI.entries()) assert.ok(validPlus(asEvent(await send(i % 2 ? a : b, { msgtype: 'm.text', body, 'com.kkakkabatalk.emoji': true })))); });
    await t.test('콕 찌르기·꼭 확인·조용히 보내기', async () => {
      assert.match((await send(a, nudgeContent(me, you, '민수', '지유'))).body, /콕/);
      const u = await send(b, urgentContent({ msgtype: 'm.text', body: '꼭 읽기' }, [me])); assert.deepEqual(u.mentions, [me]);
      await b.enableSilentRule(); await wait(() => b.account.has('m.push_rules'));
      assert.match(JSON.stringify(b.account.get('m.push_rules')), /com.kkakkabatalk.silent/);
      assert.equal((await send(a, silent({ msgtype: 'm.text', body: '조용히' }))).content?.['com.kkakkabatalk.silent'], true);
    });
    await t.test('계정별 할 일·책갈피 저장과 재접속', async () => {
      const m = await send(a, { msgtype: 'm.text', body: '우유 사기' }); await saveMessage(b, br(), m, 'todo'); await saveMessage(b, br(), m, 'bookmark');
      assert.equal(savedTodos(b)[0]?.text, '우유 사기'); assert.equal(savedBookmarks(b)[0]?.eventId, m.id); assert.equal(a.account.has(TODOS), false); assert.equal(a.account.has(BOOKMARKS), false);
      await b.setAccount(TODOS, { items: toggleTodo(savedTodos(b), m.id) });
      const again = await login('jiyu'); assert.equal(savedTodos(again)[0]?.done, true); assert.equal(savedBookmarks(again)[0]?.eventId, m.id); again.stop();
      await saveMessage(b, br(), m, 'bookmark'); assert.equal(savedBookmarks(b).length, 0);
    });
    await t.test('노트와 사진 여러 장 앨범', async () => {
      await send(a, noteContent('준비물', '물과 수건')); assert.equal(notesOf(roomEvents(br())).length, 1);
      const urls = await Promise.all([a.upload(new Blob(['photo1'], { type: 'image/jpeg' }), 'one.jpg'), a.upload(new Blob(['photo2'], { type: 'image/png' }), 'two.png')]);
      await a.setShared(ar(), ALBUM, 'album1', albumContent(undefined, me, '모임 사진', urls)); await wait(() => sharedOf(br(), ALBUM).length === 1);
      assert.deepEqual(sharedOf(br(), ALBUM)[0]!.content.photos, urls); assert.equal(await (await b.image(urls[1]!)).text(), 'photo2'); await send(b, noteContent('사진 확인', '두 장 받았어요'));
    });
    await t.test('공동구매 받은 기록 집계 (화면의 모집·참여는 성인 확인 전 차단)', async () => {
      await send(a, groupBuyStart({ id: 'buy1', storeId: 'store1', item: '사과', price: 10000, salePrice: 9000, goal: 2, maxQty: 3, deadline: now + 3600000, pickup: '매장 수령' }, now));
      await send(b, groupBuyJoin('buy1', 2)); assert.equal(groupBuyState(roomEvents(ar()), 'buy1', now)?.total, 2);
      await send(b, groupBuyJoin('buy1', 0)); assert.equal(groupBuyState(roomEvents(ar()), 'buy1', now)?.people, 0);
    });
    await t.test('방 일정 생성·모임 참석·출석·회비 기록·삭제', async () => {
      const event = validate({ id: 'meet1', title: '동네 산책', start: now + 600000, end: now + 3600000, kind: 'meetup', roomId: room });
      await a.setShared(ar(), ROOM_EVENT, event.id, event); await wait(() => roomPlans(br()).length === 1);
      await send(b, rsvpContent(event.id, 'yes')); assert.deepEqual(rsvpCount(roomEvents(ar()), event.id).yes, [you]);
      await send(a, { msgtype: 'm.notice', body: '출석 기록', 'com.kkakkabatalk.attendance': { id: event.id, member: you, at: now } });
      const d = { id: event.id, member: you, amount: 1000, paidAt: now };
      await send(a, { msgtype: 'm.notice', body: '회비 기록', 'com.kkakkabatalk.dues': d }); assert.equal(duesSummary([d], [you], 1000).total, 1000);
      await b.setShared(br(), ROOM_EVENT, 'meet2', { ...event, id: 'meet2' }); await wait(() => roomPlans(ar()).length === 2); // 방장이 아니어도 일정을 올린다
      // 남의 칸은 쓸 수 없고, 같은 이름으로 올려도 내 것은 그대로다
      await assert.rejects(b.setState(room, ROOM_EVENT, { items: {} }, a.session.userId));
      await b.setState(room, ROOM_EVENT, { title: '가로채기', start: 1 }, event.id); await b.setShared(br(), ROOM_EVENT, event.id, { ...event, title: '가로채기' });
      await wait(() => roomPlans(ar()).length === 3); assert.deepEqual(roomPlans(ar()).filter((e) => e.by === a.session.userId).map((e) => e.title), [event.title]);
      await b.setShared(br(), ROOM_EVENT, event.id, null); await assert.rejects(b.setShared(br(), ROOM_EVENT, event.id, null, a.session.userId));
      await a.setShared(ar(), ROOM_EVENT, 'meet2', null, b.session.userId); await a.setShared(ar(), ROOM_EVENT, event.id, null); await wait(() => roomPlans(br()).length === 0);
    });
    await t.test('챌린지 매일 인증 중복 집계 방지', async () => {
      const ch = { id: 'challenge1', title: '매일 산책', days: 7, start: now, goal: 'checkin' as const };
      await send(a, challengeStart(ch)); await send(b, checkIn(ch.id)); await send(b, checkIn(ch.id)); assert.equal(challengeBoard(roomEvents(ar()), ch)[0]?.done, 1);
    });
    await t.test('함께 깎기 참여·취소', async () => {
      await send(a, togetherStart(7, now + 3600000, '사과')); await send(b, togetherJoin(7)); assert.equal(togetherState(roomEvents(ar()), 7, now)?.count, 2);
      await send(b, togetherLeave(7)); assert.equal(togetherState(roomEvents(ar()), 7, now)?.count, 1);
    });
    await t.test('이미 공유된 점수가 있을 때만 방 순위 집계', async () => {
      assert.equal(roomEvents(ar()).some((e) => SCORE in e.content), false);
      await send(a, scoreContent('run', 100, '달리기')); await send(b, scoreContent('run', 200, '달리기'));
      assert.deepEqual(roomBoard(roomEvents(ar()), 'run').map((r) => [r.user, r.score]), [[you, 200], [me, 100]]);
    });
    await t.test('내 사라지는 메시지만 삭제', async () => {
      const m = await send(a, withTtl({ msgtype: 'm.text', body: '잠깐' }, 5)); await expireMessages(b, br(), now + 6000); assert.equal(br().msgs.find((v) => v.id === m.id)?.deleted, undefined);
      await expireMessages(a, ar(), now + 6000); await wait(() => br().msgs.find((v) => v.id === m.id)?.deleted === true);
    });
    await t.test('입력 중 표시와 4초 제한·정지', async () => {
      await a.typing(room, true, now); await wait(() => (br().mine.get('m.typing')?.user_ids as string[] | undefined)?.includes(me) === true);
      await a.typing(room, false, now + 1); await wait(() => (br().mine.get('m.typing')?.user_ids as string[] | undefined)?.length === 0);
      await b.typing(room, true, now); await wait(() => (ar().mine.get('m.typing')?.user_ids as string[] | undefined)?.includes(you) === true);
    });
    await t.test('천천히 모드 일반 참여자 제한·방장 예외', async () => {
      await a.setState(room, SLOW, { seconds: 10 }); await wait(() => stateOf(br(), SLOW).seconds === 10);
      await assert.rejects(b.event(room, 'm.room.message', { msgtype: 'm.text', body: '너무 빠름' }, 'too-fast'), /천천히/);
      await send(a, { msgtype: 'm.text', body: '방장 안내' }); await a.setState(room, SLOW, { seconds: 0 }); await wait(() => stateOf(br(), SLOW).seconds === 0); await send(b, { msgtype: 'm.text', body: '이제 보냄' });
    });
    await t.test('지원 확인된 서버 예약은 즉시 전달되지 않음', async () => {
      assert.equal(await a.supportsSchedule(), true); const before = br().msgs.length;
      assert.equal(typeof await a.schedule(room, { msgtype: 'm.text', body: '예약 도착' }, 'schedule1', Date.now() + 65000), 'string');
      assert.equal(br().msgs.length, before); now += 66000; await wait(() => br().msgs.some((m) => m.body === '예약 도착'));
    });
    await t.test('방장 부방장 지정·해제·내보내기와 권한 검사', async () => {
      await assert.rejects(changeMember(b, br(), me, 'promote')); await changeMember(a, ar(), you, 'promote');
      await wait(() => (stateOf(br(), 'm.room.power_levels').users as Record<string, number>)[you] === 50);
      await changeMember(a, ar(), you, 'promote'); await wait(() => (stateOf(br(), 'm.room.power_levels').users as Record<string, number>)[you] === 0);
      await changeMember(a, ar(), you, 'kick'); await wait(() => !b.rooms.has(room));
    });
    await t.test('초대만 받고 들어오지 않은 사람도 내보내기', async () => {
      const id = await a.create(channelRoom('초대 시험', me)); await a.invite(id, you); await wait(() => a.rooms.get(id)?.members[you]?.membership === 'invite');
      await assert.rejects(changeMember(a, a.rooms.get(id)!, you, 'promote')); await changeMember(a, a.rooms.get(id)!, you, 'kick'); await wait(() => a.rooms.get(id)?.members[you]?.membership === 'ban'); // 내보내면 링크로도 못 돌아온다
      await assert.rejects(changeMember(a, a.rooms.get(id)!, you, 'kick')); await assert.rejects(changeMember(b, a.rooms.get(id)!, you, 'unban'));
      await changeMember(a, a.rooms.get(id)!, you, 'unban'); await wait(() => a.rooms.get(id)?.members[you]?.membership === 'leave');
    });
    await t.test('운영자 전용 채널 생성·초대·수락', async () => {
      const id = await a.create(channelRoom('소식 채널', me)); await a.invite(id, you); await wait(() => b.rooms.get(id)?.invite === true); await b.join(id); await wait(() => b.rooms.get(id)?.invite === false);
      assert.equal(stateOf(b.rooms.get(id)!, 'm.room.power_levels').events_default, 50); await a.send(id, '채널 소식', 'channel1'); await wait(() => b.rooms.get(id)?.msgs.length === 1);
      assert.equal(readOnly(b.rooms.get(id)!, you), true); assert.equal(readOnly(a.rooms.get(id)!, me), false);
      await assert.rejects(b.send(id, '구독자가 쓴 글', 'channel-denied'));
    });
  } finally { clients.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('더하기: 미지원 서버 예약 차단', async () => {
  const s = fakeMatrix(), base = await listen(s), c = new MatrixClient(await MatrixClient.login('minsu', 'test', base), base);
  try { assert.equal(await c.supportsSchedule(), false); await assert.rejects(c.schedule('!r:x', { body: '예약' }, 'no', Date.now() + 65000), /지원하지/); } finally { c.stop(); s.closeAllConnections(); s.close(); }
});

test('더하기: 잘못된 이벤트·설정·외부 경로를 화면 경계에서 제외', () => {
  const event = (content: Record<string, unknown>) => ({ event_id: '$1', sender: me, type: 'm.room.message', origin_server_ts: 1, content });
  for (const c of [
    { [TOGETHER]: { action: 'start', roundId: 1, startsAt: Infinity, item: '사과' } },
    { 'com.kkakkabatalk.groupbuy': { action: 'join', id: 'a', qty: NaN } },
    { 'com.kkakkabatalk.challenge': { action: 'start', id: 'a', title: '돈 걸고 내기', days: 7, start: 1, goal: 'checkin' } },
    { msgtype: 'm.location', geo_uri: 'javascript:alert(1)' },
    { msgtype: 'm.location', geo_uri: 'geo:91,1' },
    { msgtype: 'm.audio', url: 'https://evil.test/file', info: { duration: 1, size: 1, mimetype: 'audio/ogg' } },
    { msgtype: 'com.kkakkabatalk.note', body: 'x'.repeat(3000), 'com.kkakkabatalk.note': { title: [] } },
    { [ALBUM]: { name: '앨범', photos: ['javascript:alert(1)'] } },
    { 'com.kkakkabatalk.score': { game: 'run', score: 100 }, [TOGETHER]: { action: 'start', roundId: 1, item: [], startsAt: Infinity } },
  ]) assert.equal(validPlus(event(c)), false);
  const c = new MatrixClient({ userId: me, token: 'test' });
  applySync(c.rooms, { next_batch: '1', rooms: { join: { '!a:x': { state: { events: [{ type: ROOM_EVENT, state_key: me, event_id: '$cal', sender: me, origin_server_ts: 1, content: { items: { 1: { title: '일정', start: 1, kind: 'personal', route: 'https://evil.test' } } } }] } } } } } as SyncRes);
  assert.equal(roomPlans(c.rooms.get('!a:x')!)[0]?.route, undefined);
  c.account.set(TODOS, { items: [null, { text: [] }] }); c.account.set(BOOKMARKS, { items: 'invalid' }); assert.deepEqual(savedTodos(c), []); assert.deepEqual(savedBookmarks(c), []);
});

test('더하기: 암호화 방의 기능 전송·저장·관리 차단', async () => {
  const c = new MatrixClient({ userId: me, token: 'test' });
  applySync(c.rooms, { next_batch: '1', rooms: { join: { '!s:x': { state: { events: [{ type: 'm.room.encryption', sender: me, state_key: '', content: {} }] } } } } });
  const r = c.rooms.get('!s:x')!;
  await assert.rejects(c.event(r.id, 'm.room.message', { body: 'x' }, 'secret'), /암호화/);
  await assert.rejects(c.typing(r.id, true), /암호화/);
  await assert.rejects(c.schedule(r.id, { body: 'x' }, 'secret', Date.now() + 65000), /암호화/);
  await assert.rejects(saveMessage(c, r, { id: '$1', sender: me, body: '비밀', ts: 1 }, 'todo'));
  await expireMessages(c, r);
});

test('더하기: lazy 연결·별도 CSS·CSP 내려받기·위험 DOM 금지', async () => {
  const src = await readFile(new URL('../src/talk/room-plus.ts', import.meta.url), 'utf8'), page = await readFile(new URL('../src/pages/talk-room.ts', import.meta.url), 'utf8');
  assert.match(page, /import\('\.\.\/talk\/room-plus\.ts'\)/); assert.match(src, /import\('\.\/room-plus\.css'\)/); assert.doesNotMatch(src, /innerHTML|watchPosition|viewOnce\(/);
  assert.match(src, /getTracks\(\)\.forEach/); assert.match(src, /rel: 'noreferrer noopener'/); assert.match(src, /h\('audio'/); assert.match(src, /revokeObjectURL/);
});
