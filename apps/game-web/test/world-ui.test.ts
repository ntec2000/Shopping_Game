import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MatrixClient, stateOf, type Room } from '../src/talk/matrix.ts';
import { fakeMatrix, listen } from './fake-matrix.ts';
import { VIEWED, ROLES, viewOnce } from '../src/talk/kit/world.ts';
import { MINI, PIN_UNTIL, MOMENT, momentToday, momentContent, miniShare } from '../src/talk/kit/world2.ts';
import { recentStickers } from '../src/talk/kit/media.ts';
import { canView, openOnce, deleteOpened, OPENED, saveRole, roles, pinFor, activePins, streak, miniPath, eventOf } from '../src/talk/world-wire.ts';
import { EMOJI, RECENT_EMOJI, recentEmoji } from '../src/talk/room-plus.ts';
import { readProfileExtra, savePublicProfile, PUBLIC_PROFILE, monthBirthdays, publicStatus } from '../src/talk/profile-extra-data.ts';
import { emptyProfile, setStatus, setLinks, setBirthday, PROFILE2 } from '../src/talk/kit/profile2.ts';
import { storyRoom } from '../src/talk/kit/feed.ts';
import { befriend } from '../src/talk/friends.ts';
import { moments, postMoment, validMoment } from '../src/talk/moment-data.ts';

const me = '@minsu:kkakkabatalk.test', you = '@jiyu:kkakkabatalk.test';
const wait = async (ok: () => boolean) => { for (let n = 0; n < 300; n++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail('왕복 응답 시간 초과'); };

test('새 톡 화면 흐름: 두 계정 Matrix 왕복', async (t) => {
  let now = Date.now(); const server = fakeMatrix({ now: () => now }), base = await listen(server), clients: MatrixClient[] = [];
  const login = async (name: string) => { const c = new MatrixClient(await MatrixClient.login(name, 'test', base), base); clients.push(c); void c.start(); await wait(() => c.ready); return c; };
  try {
    const a = await login('minsu'), b = await login('jiyu'), id = await a.openDm(you);
    await wait(() => b.rooms.get(id)?.invite === true); await b.join(id);
    await wait(() => a.rooms.get(id)?.members[you]?.membership === 'join' && b.rooms.get(id)?.invite === false);
    const ar = () => a.rooms.get(id)!, br = () => b.rooms.get(id)!;
    let tx = 0;
    const send = async (c: MatrixClient, content: Record<string, unknown>) => { const n = ar().msgs.length; await c.event(id, 'm.room.message', content, `world.${++tx}`); await wait(() => ar().msgs.length > n && br().msgs.length === ar().msgs.length); return br().msgs.at(-1)!; };

    await t.test('한 번만 사진: 업로드·열람·재접속 차단·작성자 원본 삭제', async () => {
      const url = await a.upload(new Blob(['photo'], { type: 'image/jpeg' }), 'once.jpg');
      const m = await send(a, viewOnce({ msgtype: 'm.image', body: '사진', url }));
      assert.equal(canView(ar(), m, me), false); assert.equal(canView(br(), m, you), true);
      assert.equal(await (await openOnce(b, br(), m, 'opened.1')).blob.text(), 'photo');
      assert.equal(canView(br(), m, you), false); assert.equal(a.account.has(VIEWED), false);
      assert.equal(ar().mine.has(VIEWED), false);
      await assert.rejects(openOnce(b, br(), m, 'opened.2'));
      const again = await login('jiyu'); assert.equal(canView(again.rooms.get(id)!, m, you), false); again.stop();
      await wait(() => ar().extra.some((e) => e.type === OPENED));
      await deleteOpened(b, br(), now); assert.equal(ar().msgs.find((x) => x.id === m.id)?.deleted, undefined);
      await deleteOpened(a, ar(), now); await wait(() => br().msgs.find((x) => x.id === m.id)?.deleted === true);
    });
    await t.test('삭제 실패는 서버 성공으로 처리하지 않고 원본 유지', async () => {
      const url = await a.upload(new Blob(['kept'], { type: 'image/jpeg' }), 'keep.jpg');
      const m = await send(a, viewOnce({ msgtype: 'm.image', body: '사진', url }));
      await openOnce(b, br(), m, 'opened.keep'); await wait(() => ar().extra.some((e) => e.content.eventId === m.id));
      const original = a.remove; a.remove = async () => { throw new Error('삭제 거부'); };
      await assert.rejects(deleteOpened(a, ar(), now), /삭제 거부/); a.remove = original;
      assert.equal(br().msgs.find((x) => x.id === m.id)?.deleted, undefined);
    });
    await t.test('1:1 대화 불꽃: 양쪽 메시지·단체방 제외', async () => {
      await send(a, { msgtype: 'm.text', body: '안녕' }); await send(b, { msgtype: 'm.text', body: '반가워' });
      assert.equal(streak(br(), you, now)?.todayDone, true); assert.equal(streak(ar(), me, now)?.days, 1);
      assert.equal(streak({ ...ar(), title: '단체방' }, me, now), null);
    });
    await t.test('역할 이름표: 방장만 저장·상대 수신·삭제', async () => {
      await saveRole(a, ar(), you, '총무'); await wait(() => roles(br()).users[you] === '총무');
      await assert.rejects(saveRole(b, br(), me, '방장'));
      await assert.rejects(b.setState(id, ROLES, { users: { [me]: '가짜' } }));
      await saveRole(a, ar(), you, null); await wait(() => !roles(br()).users[you]);
    });
    await t.test('공지 1·7·30일: 기간·만료·권한 확인', async () => {
      const m = await send(a, { msgtype: 'm.text', body: '공지 내용' });
      for (const [key, days] of [['day', 1], ['week', 7], ['month', 30]] as const) {
        await pinFor(a, ar(), m.id, key, now);
        await wait(() => stateOf(br(), PIN_UNTIL)[m.id] === now + days * 86400000 && br().pinned.includes(m.id));
        assert.ok(activePins(br(), now).includes(m.id)); assert.ok(!activePins(br(), now + days * 86400000).includes(m.id));
      }
      await pinFor(b, br(), m.id, 'day', now); // 1:1에서는 둘 다 올릴 수 있다
      const g = await a.openGroup('모임', [b.session.userId]); await wait(() => b.rooms.has(g)); await b.join(g);
      await a.send(g, '모임 공지', 'g-notice');
      await wait(() => b.rooms.get(g)?.msgs.some((x) => x.body === '모임 공지') === true);
      await assert.rejects(pinFor(b, b.rooms.get(g)!, b.rooms.get(g)!.msgs.at(-1)!.id, 'day', now)); // 단체방은 관리자만
    });
    await t.test('최근 이모티콘: 실제 전송·계정별 저장·재접속', async () => {
      for (const c of [a, b]) for (const emoji of EMOJI.slice(0, 2)) { await send(c, { msgtype: 'm.text', body: emoji, 'com.kkakkabatalk.emoji': true }); await c.setAccount(RECENT_EMOJI, { items: recentStickers(recentEmoji(c), emoji) }); }
      const again = await login('minsu'); assert.deepEqual(recentEmoji(again), [EMOJI[1], EMOJI[0]]); again.stop();
      assert.equal(recentStickers(Array.from({ length: 30 }, (_, i) => String(i)), 'new').length, 24);
    });
    await t.test('작은 앱 카드: 양방향·외부 주소 거부', async () => {
      assert.equal(miniPath((await send(a, miniShare('games'))).content), '#/play');
      assert.equal(miniPath((await send(b, miniShare('quiz'))).content), '#/quiz');
      assert.equal(miniPath({ msgtype: MINI, [MINI]: { id: 'https://evil.test' } }), null);
      assert.equal(miniPath({ msgtype: MINI, [MINI]: { id: 'games', url: 'https://evil.test' } }), '#/play');
    });
    await t.test('프로필 링크: 5개·https·상대 조회·비공개 연도 분리', async () => {
      const links = Array.from({ length: 5 }, (_, i) => ({ label: `링크 ${i + 1}`, url: `https://example.com/${i}` }));
      const p = setLinks(emptyProfile(), links); await a.setAccount(PROFILE2, { birthday: { y: 1990, m: 12, d: 19 } });
      await savePublicProfile(a, { links: p.links, birthday: { y: 1990, m: 12, d: 19 } });
      const received = await b.profile(me); assert.equal(readProfileExtra(received.extra).links.length, 5);
      assert.equal(readProfileExtra(received.extra).birthday?.y, undefined); assert.equal(b.account.has(PROFILE2), false);
      assert.equal((a.account.get(PROFILE2)?.birthday as { y: number }).y, 1990);
      assert.throws(() => setLinks(p, [...links, links[0]!])); assert.throws(() => setLinks(p, [{ label: '위험', url: 'http://example.com' }]));
      await assert.rejects(savePublicProfile(a, { links: [...links, links[0]!] }));
      await savePublicProfile(b, { links: [links[0]] }); assert.equal(readProfileExtra((await a.profile(you)).extra).links.length, 1);
    });
    await t.test('상태 표시 기간: 모두 적용·만료 후 빈 값·예전 상태 미노출', async () => {
      for (const ttl of ['hour', 'today', 'week', 'never'] as const) {
        const p = setStatus(emptyProfile(), '잠시 쉬어요', undefined, ttl, now);
        await savePublicProfile(b, { status: p.status }); const got = await a.profile(you);
        assert.equal(got.status, '잠시 쉬어요');
        if (p.status?.until) assert.equal(publicStatus(got.extra, '예전 상태', p.status.until), '');
      }
      const past = setStatus(emptyProfile(), '지난 상태', undefined, 'hour', now - 7200000);
      await savePublicProfile(b, { status: past.status }); assert.equal((await a.profile(you)).status, '');
    });
    await t.test('이번 달 생일: 공개한 월일만·오늘 표시·공개 철회', async () => {
      const date = new Date(now + 9 * 3600000), p = setBirthday(emptyProfile(), date.getUTCMonth() + 1, date.getUTCDate());
      await savePublicProfile(b, { birthday: p.birthday }); const birthday = readProfileExtra((await a.profile(you)).extra).birthday;
      assert.equal(monthBirthdays([{ id: you, birthday }, { id: me }], now)[0]?.today, true);
      await savePublicProfile(b, { birthday: undefined }); assert.equal(monthBirthdays([{ id: you, birthday: readProfileExtra((await a.profile(you)).extra).birthday }], now).length, 0);
    });
    await t.test('오늘의 순간: 스토리 두 방·올리기 전 가림·하루 한 번·다음 날 초기화', async () => {
      await befriend(a, you); await befriend(b, me);
      const make = async (c: MatrixClient, peer: MatrixClient) => { const request = storyRoom(c.session.userId, [peer.session.userId]); const rid = await c.create({ ...request, initial_state: [...request.initial_state, { type: 'com.kkakkabatalk.kind', state_key: '', content: { kind: 'story' } }] }); await wait(() => peer.rooms.get(rid)?.invite === true); await peer.join(rid); await wait(() => c.rooms.get(rid)?.members[peer.session.userId]?.membership === 'join' && peer.rooms.get(rid)?.invite === false); return rid; };
      const mine = await make(a, b), theirs = await make(b, a);
      now = momentToday(now) + 60000;
      const front = await a.upload(new Blob(['front'], { type: 'image/jpeg' }), 'front.jpg'), back = await b.upload(new Blob(['back'], { type: 'image/jpeg' }), 'back.jpg');
      await postMoment(a, a.rooms.get(mine)!, front, back, now); await wait(() => moments(b, now).waiting === 1);
      assert.equal(moments(b, now).items.length, 0);
      await postMoment(b, b.rooms.get(theirs)!, back, front, now); await wait(() => moments(a, now).items.length === 2 && moments(b, now).items.length === 2);
      assert.equal(await (await b.image(front)).text(), 'front'); assert.equal(await (await a.image(back)).text(), 'back');
      await assert.rejects(postMoment(a, a.rooms.get(mine)!, front, back, now));
      assert.equal(moments(a, now + 86400000).posted, false);
      assert.equal(validMoment({ ...eventOf(a.rooms.get(mine)!.msgs[0]!), content: { ...momentContent(front, back, now), [MOMENT]: { front: 'https://evil.test', back, day: 0, late: false } } }), false);
      const locked = { ...a.rooms.get(mine)!, encrypted: true } as Room;
      await assert.rejects(postMoment(a, locked, front, back, now + 86400000));
    });
  } finally { clients.forEach((c) => c.stop()); server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
});

test('새 화면의 입력 경계·안전한 링크·lazy 연결', async () => {
  assert.equal(readProfileExtra({ links: [null, { label: 'x', url: 'javascript:alert(1)' }], status: { text: [], until: Infinity }, birthday: { m: 13, d: 99 } }).links.length, 0);
  assert.equal(readProfileExtra({ birthday: { m: 2, d: 30 } }).birthday, undefined);
  assert.equal(miniPath({ msgtype: MINI, [MINI]: [] }), null);
  const ui = await readFile(new URL('../src/talk/world-ui.ts', import.meta.url), 'utf8');
  const profile = await readFile(new URL('../src/talk/profile-extra.ts', import.meta.url), 'utf8');
  const story = await readFile(new URL('../src/pages/story.ts', import.meta.url), 'utf8');
  assert.match(ui, /캡처는 막을 수 없어요/); assert.match(ui, /await dataUrl\(blob\)/); assert.doesNotMatch(ui + profile, /innerHTML|style:/);
  assert.match(profile, /바깥 주소/); assert.match(profile, /noopener noreferrer/); assert.match(story, /import\('\.\.\/talk\/moment-ui.ts'\)/);
  assert.equal(typeof PUBLIC_PROFILE, 'string');
});

test('추가 프로필을 지원하지 않는 서버는 저장 성공으로 처리하지 않는다', async () => {
  const server = fakeMatrix({ profileExtra: false }), base = await listen(server);
  const a = new MatrixClient(await MatrixClient.login('minsu', 'test', base), base);
  const b = new MatrixClient(await MatrixClient.login('jiyu', 'test', base), base);
  try {
    await assert.rejects(savePublicProfile(a, { links: [{ label: '예시', url: 'https://example.com' }] }));
    assert.equal(a.account.has(PUBLIC_PROFILE), false);
    assert.equal((await b.profile(me)).extra, undefined);
  } finally { a.stop(); b.stop(); server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
});
