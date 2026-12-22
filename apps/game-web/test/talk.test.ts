import { forwardContent } from '../src/talk/kit/extras.ts';
import { aggregate, reactionContent } from '../src/talk/kit/reactions.ts';
import { POLL_RESPONSE, POLL_START, pollStart, pollVote, tally } from '../src/talk/kit/poll.ts';
import { pin } from '../src/talk/kit/pins.ts';
import { CAL, upsert } from '../src/talk/app/calendar.ts';
import { befriend, blockedOf, friendsOf, setBlocked } from '../src/talk/friends.ts';
import { myEvents } from '../src/talk/remind.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySync, fullId, isChat, MatrixClient, MatrixError, roomTitle, safeTransport, sideChats, stateOf, statesOf, threadOf, twins, unreadBy, type Rooms, type SyncRes } from '../src/talk/matrix.ts';
import { fakeMatrix, listen } from './fake-matrix.ts';

const ME = '@minsu:kkakkabatalk.test', YOU = '@jiyu:kkakkabatalk.test';
const until = async (ok: () => boolean) => { for (let i = 0; i < 200; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail('시간 안에 도착하지 않음'); };
const text = (id: string, sender: string, body: string, more = {}) => ({ type: 'm.room.message', event_id: id, sender, content: { msgtype: 'm.text', body, ...more } });
const joined = (events: unknown[], limited = false) => ({ next_batch: 's', rooms: { join: { '!a:x': { timeline: { events, limited } } } } }) as SyncRes;

test('톡: 암호화 방의 사진과 파일은 업로드 전에 차단한다', async () => {
  const c = new MatrixClient({ userId: ME, token: 'test' }, 'http://127.0.0.1:1');
  applySync(c.rooms, joined([{ type: 'm.room.encryption', sender: ME, state_key: '', content: {} }]));
  const blocked = (e: unknown) => e instanceof MatrixError && e.code === 'ENCRYPTED';
  await assert.rejects(c.sendImage('!a:x', new Blob(['image']), 1, 1, 'a'), blocked);
  await assert.rejects(c.sendFile('!a:x', new File(['file'], 'test.txt'), 'b'), blocked);
});

test('톡: 메시지 수정은 작성자만 반영하며 삭제된 내용을 되살리지 않는다', () => {
  const rooms: Rooms = new Map();
  const edit = (sender: string, body: string) => text('$edit' + body, sender, '* ' + body, { 'm.relates_to': { rel_type: 'm.replace', event_id: '$original' }, 'm.new_content': { msgtype: 'm.text', body } });
  applySync(rooms, joined([text('$original', ME, '처음'), edit(YOU, '타인'), edit(ME, '수정')]));
  assert.equal(rooms.get('!a:x')!.msgs[0]!.body, '수정');
  applySync(rooms, joined([{ type: 'm.room.redaction', sender: ME, redacts: '$original', content: {} }, edit(ME, '복구')]));
  assert.equal(rooms.get('!a:x')!.msgs[0]!.body, '삭제된 메시지예요');
});

test('톡: 두 사람이 초대·수락·송수신하고, 다시 접속해도 대화가 남는다', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    await assert.rejects(MatrixClient.login('minsu', 'wrong', base), (e: unknown) => e instanceof MatrixError && e.code === 'M_FORBIDDEN');
    const a = await enter('minsu'), b = await enter('jiyu');
    const id = await a.openDm(YOU);
    await until(() => b.rooms.get(id)?.invite === true);
    await b.join(id);
    await until(() => b.rooms.get(id)?.invite === false && a.rooms.get(id)?.members[YOU]?.membership === 'join');
    let painted = 0; a.onChange = () => { painted++; }; await new Promise((r) => setTimeout(r, 2300));
    assert.equal(painted, 0, '새 소식이 없으면 다시 그리지 않는다');
    assert.equal(await a.openDm(YOU), id, '같은 사람과는 방을 또 만들지 않는다');

    await a.send(id, '안녕 👋', 'x1'); await a.send(id, '안녕 👋', 'x1'); // 같은 번호로 다시 보내기
    await until(() => b.rooms.get(id)!.msgs.length === 1);
    await b.send(id, '반가워', 'y1');
    await until(() => a.rooms.get(id)!.msgs.length === 2);
    assert.deepEqual(a.rooms.get(id)!.msgs.map((m) => m.body), ['안녕 👋', '반가워']);

    const original = a.rooms.get(id)!.msgs[0]!;
    await a.edit(id, original, '안녕하세요', 'edit1');
    await until(() => b.rooms.get(id)!.msgs[0]?.body === '안녕하세요');
    assert.equal(b.rooms.get(id)!.msgs.length, 2, '수정은 새 메시지를 추가하지 않는다');
    assert.throws(() => b.edit(id, b.rooms.get(id)!.msgs[0]!, '다른 사람 글 수정', 'bad'), (e: unknown) => e instanceof MatrixError && e.code === 'BAD_EDIT');

    b.stop();
    await a.send(id, '자리 비운 사이', 'x2');
    const again = await enter('jiyu');
    assert.deepEqual(again.rooms.get(id)!.msgs.map((m) => m.body), ['안녕하세요', '반가워', '자리 비운 사이']);
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 같은 친구와는 대화가 하나로 보인다', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    const a = await enter('minsu'), b = await enter('jiyu');
    // 동시에 서로 말을 걸면 방이 둘 생긴다 → 둘 다 들어온 뒤에는 양쪽이 같은 방 하나를 쓴다
    const [x, y] = await Promise.all([a.openDm(YOU), b.openDm(ME)]);
    assert.notEqual(x, y);
    await until(() => a.rooms.get(y)?.invite === true && b.rooms.get(x)?.invite === true);
    await a.send(x, '먼저', 'x1'); await b.send(y, '나중', 'y1');
    assert.equal(await b.openDm(ME), y, '이미 들어간 방이 있으면 그 방');
    await a.join(y); await b.join(x);
    const both = (c: MatrixClient) => [x, y].every((id) => { const r = c.rooms.get(id); return r && !r.invite && r.msgs.length === 1 && Object.values(r.members).every((m) => m.membership === 'join'); });
    await until(() => both(a) && both(b));
    const ids = (c: MatrixClient, id: string) => twins(c.rooms, c.rooms.get(id)!, c.session.userId).map((r) => r.id);
    assert.equal(ids(a, x).length, 2);
    assert.deepEqual(ids(a, x), ids(b, y));
    assert.equal(await a.openDm(YOU), await b.openDm(ME));
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 초대받은 친구에게 말을 걸면 새 방 대신 그 초대를 수락한다', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    const a = await enter('minsu'), b = await enter('jiyu');
    const id = await a.openDm(YOU);
    await until(() => b.rooms.get(id)?.invite === true);
    assert.equal(await b.openDm(ME), id);
    await until(() => b.rooms.get(id)?.invite === false);
    assert.equal(b.rooms.size, 1);
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 단체방 읽음 수·사진·나가기', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    const a = await enter('minsu'), b = await enter('jiyu');
    const id = await a.openGroup('우리 동네', [YOU]);
    await until(() => b.rooms.get(id)?.invite === true);
    assert.equal(roomTitle(b.rooms.get(id)!, YOU), '우리 동네');
    assert.notEqual(await a.openDm(YOU), id, '이름 있는 단체방은 1:1 대화로 쓰지 않는다');
    await b.join(id);
    const jpeg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' });
    await a.sendImage(id, jpeg, 40, 30, 'p1');
    await until(() => b.rooms.get(id)?.msgs.length === 1 && a.rooms.get(id)?.msgs.length === 1);
    const got = b.rooms.get(id)!.msgs[0]!;
    assert.deepEqual([got.body, got.image?.w, got.image?.h], ['사진', 40, 30]);
    assert.deepEqual(await (await b.image(got.image!.mxc)).arrayBuffer(), await jpeg.arrayBuffer());
    await assert.rejects(b.image('https://evil.test/x'));

    const count = () => unreadBy(a.rooms.get(id)!, a.rooms.get(id)!.msgs[0]!);
    assert.equal(count(), 1);
    assert.equal(b.rooms.get(id)!.unread, 1);
    await b.read(b.rooms.get(id)!);
    await until(() => count() === 0 && b.rooms.get(id)!.unread === 0);

    await b.leave(id);
    await until(() => !b.rooms.has(id) && a.rooms.get(id)?.members[YOU]?.membership === 'leave');
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 답장·삭제·파일·프로필·알림·이전 대화', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    const a = await enter('minsu'), b = await enter('jiyu');
    const id = await a.openDm(YOU), heard: string[] = []; b.onMessage = (_, m) => heard.push(m.body);
    await until(() => b.rooms.get(id)?.invite === true);
    await a.send(id, '들어오기 전', 'm0');
    await b.join(id); await until(() => b.rooms.get(id)?.msgs.length === 1);
    assert.deepEqual(heard, [], '들어오기 전 글은 알리지 않는다');

    const A = () => a.rooms.get(id)!, B = () => b.rooms.get(id)!;
    await b.send(id, '답장이에요', 'r1', B().msgs[0]!.id);
    await until(() => A().msgs.length === 2);
    assert.equal(A().msgs[1]!.replyTo, A().msgs[0]!.id);

    await a.sendFile(id, new File(['메모'], '메모.txt', { type: 'text/plain' }), 'f1');
    await until(() => B().msgs.length === 3);
    const f = B().msgs[2]!; assert.equal(f.body, '메모.txt'); assert.equal(f.file!.size, 6);
    assert.equal(await (await b.media(f.file!.mxc)).text(), '메모');
    await assert.rejects(b.image(f.file!.mxc), '글 파일은 사진으로 그리지 않는다');
    assert.deepEqual(heard, ['메모.txt'], '남이 보낸 새 글만 알린다');

    await assert.rejects(b.remove(id, f.id, 'd0'), '남의 글은 지울 수 없다');
    await a.remove(id, f.id, 'd1');
    await until(() => B().msgs[2]!.deleted === true);
    assert.equal(B().msgs[2]!.file, undefined);

    await a.setName('민수'); await a.setAvatar(new Blob(['x'], { type: 'image/jpeg' }));
    await until(() => B().members[ME]?.name === '민수' && !!B().members[ME]?.avatar);
    assert.equal(a.me.name, '민수');

    for (let i = 0; i < 60; i++) await a.send(id, `글 ${i}`, `n${i}`);
    const again = await enter('jiyu'), R = () => again.rooms.get(id)!;
    assert.equal(R().msgs.length, 50); assert.ok(R().prev);
    await again.older(R());
    assert.deepEqual([R().msgs[0]!.body, R().msgs[2]!.deleted, R().msgs.at(-1)!.body, R().msgs.length, R().prev], ['들어오기 전', true, '글 59', 63, '']);
    assert.equal(R().members[ME]!.name, '민수', '옛 기록이 지금 이름을 덮지 않는다');
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 토큰이 거절되면 멈추고 로그아웃을 알린다', async () => {
  const server = fakeMatrix(), base = await listen(server);
  try {
    const c = new MatrixClient({ userId: ME, token: 'old' }, base); let out = 0; c.onLogout = () => { out++; };
    await c.start(); assert.equal(out, 1);
  } finally { server.closeAllConnections(); server.close(); }
});

test('톡: 고친 글·지운 글·중복·빠진 구간·나간 방', () => {
  const rooms: Rooms = new Map();
  applySync(rooms, joined([text('$1', YOU, '원래'), text('$1', YOU, '원래'), text('$2', YOU, '지울 글')]));
  const r = rooms.get('!a:x')!;
  assert.equal(r.msgs.length, 2);
  const edit = (who: string, body: string) => text('$9', who, `* ${body}`, { 'm.new_content': { body }, 'm.relates_to': { rel_type: 'm.replace', event_id: '$1' } });
  applySync(rooms, joined([edit(ME, '남이 고침'), edit(YOU, '고친 글'), { type: 'm.room.redaction', event_id: '$3', sender: YOU, content: { redacts: '$2' } }]));
  assert.deepEqual(r.msgs.map((m) => m.body), ['고친 글', '삭제된 메시지예요']);
  assert.equal(typeof r.msgs[0]!.content?.['kkb.edited'], 'number'); // 고친 글 표시('수정됨')
  applySync(rooms, joined([text('$5', YOU, '새 글')], true));
  assert.deepEqual(r.msgs.map((m) => m.id), ['$5']);
  applySync(rooms, { next_batch: 's', rooms: { leave: { '!a:x': {} } } });
  assert.equal(rooms.size, 0);
});

test('톡: 암호화된 방에는 평문을 보내지 않는다', async () => {
  const c = new MatrixClient({ userId: ME, token: 't' }, 'http://127.0.0.1:1');
  applySync(c.rooms, joined([{ type: 'm.room.encryption', event_id: '$1', sender: YOU, state_key: '', content: { algorithm: 'm.megolm.v1.aes-sha2' } }]));
  await assert.rejects(c.send('!a:x', '비밀', 'x'), (e: unknown) => e instanceof MatrixError && e.code === 'ENCRYPTED');
});

test('톡: 아이디 모양·방 이름·비밀번호를 보내도 되는 연결', () => {
  assert.equal(fullId(' Jiyu ', ME), YOU);
  assert.equal(fullId('@jiyu:other.kr', ME), '@jiyu:other.kr');
  for (const bad of ['', '지유', 'a b', '@x']) assert.equal(fullId(bad, ME), null);
  assert.equal(roomTitle({ id: '', title: '', msgs: [], encrypted: false, invite: false, unread: 0, reads: {}, prev: '', extra: [], pinned: [], fav: false, state: new Map(), mine: new Map(), members: { [ME]: { name: '민수', membership: 'join' }, [YOU]: { name: '지유', membership: 'join' } } }, ME), '지유');
  for (const [p, host, ok] of [['https:', 'a.kr', true], ['http:', 'localhost', true], ['http:', '100.66.1.2', false], ['http:', 'pc.tail1.ts.net', false], ['file:', 'localhost', false], ['http:', '100.128.0.1', false], ['http:', '192.168.0.5', false], ['http:', 'kkakkabatalk.com', false]] as const) assert.equal(safeTransport(p, host), ok, host);
});

test('톡: 공감·투표·공지·부르기·신고·목록 고정·알림 끄기가 맞는 사람에게만 보인다', async () => {
  const server = fakeMatrix(), base = await listen(server), all: MatrixClient[] = [];
  const enter = async (u: string) => { const c = new MatrixClient(await MatrixClient.login(u, 'test', base), base); all.push(c); void c.start(); await until(() => c.ready); return c; };
  try {
    const a = await enter('minsu'), b = await enter('jiyu'), id = await a.openDm(YOU);
    await until(() => b.rooms.get(id)?.invite === true); await b.join(id);
    const A = () => a.rooms.get(id)!, B = () => b.rooms.get(id)!, sums = () => aggregate(A().extra, ME).get(A().msgs[0]!.id);
    await until(() => A().members[YOU]?.membership === 'join' && !B().invite);
    await a.send(id, '@jiyu 점심 먹자', 't1', undefined, [{ userId: YOU, name: 'jiyu' }]);
    await until(() => B().msgs.length === 1);
    assert.deepEqual([B().msgs[0]!.body, B().msgs[0]!.mentions], ['jiyu 점심 먹자', [YOU]]);

    const target = B().msgs[0]!.id;
    await b.event(id, 'm.reaction', reactionContent(target, '👍'), 're1');
    await until(() => sums()?.[0]?.count === 1 && B().extra.length === 1);
    assert.equal(A().msgs.length, 1, '공감은 글로 보이지 않는다');
    await b.remove(id, B().extra[0]!.event_id, 're2');
    await until(() => !sums());

    await a.event(id, POLL_START, pollStart('메뉴', ['돈가스', '냉면']), 'p1');
    await until(() => B().msgs.at(-1)?.poll === true && A().msgs.at(-1)?.poll === true);
    const poll = () => tally(A().extra.find((e) => e.type === POLL_START)!, A().extra, ME)!;
    await b.event(id, POLL_RESPONSE, pollVote(B().msgs.at(-1)!.id, ['a2']), 'p2');
    await until(() => poll().answers[1]!.votes === 1);

    await a.setPinned(id, pin(A().pinned, target)); await until(() => B().pinned[0] === target);
    await b.report(id, target, { reason: '[spam]' });
    await a.setFav(id, true); await a.setMuted(id, true);
    await until(() => A().fav && a.muted.has(id));
    assert.deepEqual([B().fav, b.muted.size], [false, 0], '내 설정은 상대에게 보이지 않는다');
    await a.setFav(id, false); await a.setMuted(id, false);
    await until(() => !A().fav && !a.muted.has(id));

    await a.remove(id, target, 'd1');
    await until(() => B().msgs[0]!.deleted === true);
    assert.equal(B().msgs[0]!.content, undefined, '지운 글은 전달할 내용도 남지 않는다');
  } finally { all.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});

test('톡: 망가진 투표는 화면을 멈추지 않고, 고친 글의 전달 금지와 답장 인용이 새지 않는다', () => {
  const ev = (type: string, content: Record<string, unknown>) => ({ event_id: '$1', sender: YOU, type, origin_server_ts: 1, content });
  assert.equal(tally(ev(POLL_START, { [POLL_START]: { answers: [null, { id: 'a1' }] } }), [], ME)!.answers.length, 1);
  const bomb = { toString: null, valueOf: null }, T = 'org.matrix.msc1767.text'; // 글자로 바꿀 수 없는 값
  const bad = tally(ev(POLL_START, { [POLL_START]: { question: { [T]: bomb }, max_selections: bomb, answers: [{ id: 'a1', [T]: bomb }] } }), [], ME)!;
  assert.deepEqual([bad.question, bad.max, bad.answers[0]!.text], ['', 1, '']);

  const rooms: Rooms = new Map(), body = (b: string) => ({ msgtype: 'm.text', body: b });
  applySync(rooms, { next_batch: '1', rooms: { join: { '!r:x': { timeline: { events: [
    { type: 'm.room.message', event_id: '$a', sender: YOU, origin_server_ts: 1, content: { ...body('비밀'), 'com.kkakkabatalk.no_forward': true } },
    { type: 'm.room.message', event_id: '$b', sender: YOU, origin_server_ts: 2, content: { ...body('* 비밀2'), 'm.new_content': body('비밀2'), 'm.relates_to': { rel_type: 'm.replace', event_id: '$a' } } },
  ] } } } } });
  const m = rooms.get('!r:x')!.msgs[0]!;
  assert.equal(m.body, '비밀2');
  assert.throws(() => forwardContent(ev('m.room.message', m.content!)), '고쳐도 전달 금지는 남는다');

  const quoted = { ...body('> <@jiyu:x> 원래 글\n\n답장'), format: 'org.matrix.custom.html', formatted_body: '<mx-reply>원래 글</mx-reply>답장', 'm.relates_to': { 'm.in_reply_to': { event_id: '$0' } } };
  assert.deepEqual(forwardContent(ev('m.room.message', quoted)), body('답장'));
});

test('톡: 새 기기로 들어오면 비밀번호를 확인하고 나머지 기기를 로그아웃시킨다', async () => {
  const server = fakeMatrix({ devices: { minsu: ['old-phone', 'new-phone'] } }), base = await listen(server);
  try {
    const c = new MatrixClient({ ...await MatrixClient.login('minsu', 'test', base), deviceId: 'new-phone' }, base);
    await assert.rejects(c.dropOthers('wrong'), (e: unknown) => e instanceof MatrixError && e.code === 'M_FORBIDDEN'); assert.equal((await c.devices()).length, 2);
    assert.equal(await c.dropOthers('test'), 1); assert.deepEqual((await c.devices()).map((d) => d.device_id), ['new-phone']); assert.equal(await c.dropOthers('test'), 0);
  } finally { server.closeAllConnections(); server.close(); }
});

test('톡: 탈퇴는 비밀번호가 맞을 때만 되고, 그 뒤로는 로그인할 수 없다', async () => {
  const server = fakeMatrix(), base = await listen(server);
  try {
    const c = new MatrixClient(await MatrixClient.login('minsu', 'test', base), base);
    await assert.rejects(c.deactivate({ password: 'wrong' }), (e: unknown) => e instanceof MatrixError && e.code === 'M_FORBIDDEN');
    await c.loadMe(); // 아직 쓸 수 있다
    await c.deactivate({ password: 'test' });
    await assert.rejects(c.loadMe(), (e: unknown) => e instanceof MatrixError && e.status === 401);
    await assert.rejects(MatrixClient.login('minsu', 'test', base));
  } finally { server.closeAllConnections(); server.close(); }
});

test('방 상태·내 설정·우리 기능 이벤트를 받고, 게시판 같은 공간은 채팅 목록에서 뺀다', async () => {
  const s = fakeMatrix(), base = await listen(s), c = new MatrixClient(await MatrixClient.login('minsu', 'test', base), base);
  const until = async (f: () => unknown) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 30)); assert.ok(f()); };
  void c.start();
  try {
    const id = await c.create({ name: '동네 게시판', initial_state: [{ type: 'com.kkakkabatalk.kind', state_key: '', content: { kind: 'board' } }] });
    await c.setState(id, 'com.kkakkabatalk.event', { title: '모임' }, 'ev1');
    await c.event(id, 'com.kkakkabatalk.groupbuy', { item: '귤' }, 't1');
    await c.setAccount('com.kkakkabatalk.friends', { friends: {} });
    await c.setAccount('com.kkakkabatalk.translate', { on: true }, id);
    await until(() => c.rooms.get(id)?.extra.length === 1 && c.account.has('com.kkakkabatalk.friends'));
    const r = c.rooms.get(id)!;
    assert.equal(isChat(r), false);
    assert.deepEqual(statesOf(r, 'com.kkakkabatalk.event').map((e) => [e.state_key, e.content.title]), [['ev1', '모임']]);
    assert.equal(r.mine.get('com.kkakkabatalk.translate')?.on, true);
    assert.equal((stateOf(r, 'm.room.power_levels').users as Record<string, number>)[c.session.userId], 100);
  } finally { c.stop(); s.closeAllConnections(); s.close(); }
});

test('친구 추가·차단·상태 메시지·일정이 톡 계정에 남는다', async () => {
  const s = fakeMatrix(), base = await listen(s), log = async () => new MatrixClient(await MatrixClient.login('minsu', 'test', base), base);
  const c = await log(), jiyu = '@jiyu:kkakkabatalk.test';
  try {
    await befriend(c, jiyu); await befriend(c, jiyu); await setBlocked(c, jiyu, true);
    await c.setStatus('가게에 있어요');
    await c.setAccount(CAL, { events: upsert([], { id: 'a', kind: 'personal', title: '장보기', start: Date.now() + 60_000, remind: [0] }) });
    const again = await log(); void again.start();
    for (let i = 0; i < 100 && !again.ready; i++) await new Promise((r) => setTimeout(r, 20));
    again.stop();
    assert.deepEqual([Object.keys(friendsOf(again).friends), blockedOf(again)], [[jiyu], [jiyu]]);
    assert.equal((await again.profile(c.session.userId)).status, '가게에 있어요');
    assert.deepEqual(myEvents(again).map((e) => e.title), ['장보기']);
    again.account.set(CAL, { events: [{ id: 1 }, null, 'x'] });
    assert.deepEqual(myEvents(again), []); // 모양이 틀린 값은 버린다
  } finally { s.closeAllConnections(); s.close(); }
});

test('톡: 보통 글로 위장한 방 설정은 따르지 않는다', () => {
  const rooms = new MatrixClient({ userId: ME, token: 't' }).rooms;
  applySync(rooms, joined([{ type: 'm.room.name', event_id: '$n', sender: ME, state_key: '', content: { name: '진짜 이름' } }, { type: 'm.room.name', event_id: '$f', sender: YOU, content: { name: '가짜 이름' } },
    { type: 'm.room.encryption', event_id: '$e', sender: YOU, content: {} }, { type: 'm.room.pinned_events', event_id: '$p', sender: YOU, content: { pinned: ['$x'] } }]));
  const r = [...rooms.values()][0]!;
  assert.equal(r.title, '진짜 이름'); assert.ok(!r.encrypted); assert.deepEqual(r.pinned ?? [], []);
});

test('톡: 가입 신청에 적은 인사를 운영진이 볼 수 있다', () => {
  const rooms = new MatrixClient({ userId: ME, token: 't' }).rooms;
  applySync(rooms, joined([{ type: 'm.room.member', event_id: '$k', sender: YOU, state_key: YOU, content: { membership: 'knock', reason: '함께 달리고 싶어요' } }]));
  const r = [...rooms.values()][0]!;
  assert.equal(r.members[YOU]!.membership, 'knock'); assert.equal(r.state.get(`m.room.member|${YOU}`)?.content.reason, '함께 달리고 싶어요');
});

test('톡: 작은 대화는 첫 글이 있을 때만 묶고 잠근 방은 그대로 둔다', () => {
  const rooms = new MatrixClient({ userId: ME, token: 't' }).rooms, at = (id: string) => ({ 'm.relates_to': { rel_type: 'm.thread', event_id: id, 'm.in_reply_to': { event_id: id } } });
  applySync(rooms, joined([text('$a', ME, '재고 확인'), text('$b', YOU, '답 1', at('$a')), text('$c', YOU, '보통 글'), text('$d', ME, '답 2', at('$a')), text('$e', YOU, '첫 글을 못 받은 답', at('$z')), text('$f', YOU, '답의 답', at('$b'))]));
  const r = [...rooms.values()][0]!, list = r.msgs.map((m) => ({ m, room: r }));
  assert.equal(threadOf(r.msgs[0]!), undefined);
  assert.deepEqual([...sideChats(list)].map(([k, v]) => [k, v.map((x) => x.m.id)]), [['$a', ['$b', '$d']]]);
  r.encrypted = true; assert.equal(sideChats(list).size, 0);
});
