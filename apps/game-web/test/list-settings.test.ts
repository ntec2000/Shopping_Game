import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatrixClient, twins } from '../src/talk/matrix.ts';
import { HIDDEN } from '../src/talk/kit/world2.ts';
import { hiddenRooms, markedUnread, putFolder, putHidden, putUnread, roomFolders, roomHidden, roomTags } from '../src/talk/list-settings.ts';
import { fakeMatrix, listen } from './fake-matrix.ts';

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail('설정 왕복 응답 시간 초과');
};
for (const flow of ['folder', 'unread', 'hidden'] as const) test(`대화 목록 ${flow}: 두 계정과 재접속 왕복`, async () => {
  const server = fakeMatrix(), base = await listen(server), clients: MatrixClient[] = [];
  const login = async (name: string) => {
    const c = new MatrixClient(await MatrixClient.login(name, 'test', base), base);
    clients.push(c); void c.start(); await until(() => c.ready); return c;
  };
  try {
    const a = await login('minsu'), b = await login('jiyu');
    const id = await a.openDm(b.session.userId);
    await until(() => b.rooms.get(id)?.invite === true); await b.join(id);
    await until(() => !!a.rooms.get(id) && b.rooms.get(id)?.invite === false);
    const r = a.rooms.get(id)!, other = b.rooms.get(id)!;
    if (flow === 'folder') {
      await a.setFav(id, true);
      await putFolder(a, [r], '가족'); await putFolder(a, [r], '친구');
      const again = await login('minsu');
      assert.deepEqual(roomFolders([again.rooms.get(id)!]), ['가족', '친구']);
      assert.deepEqual(roomTags(again.rooms.get(id)!)['m.favourite'], { order: 0.5 });
      assert.deepEqual(roomFolders([other]), []);
      await putFolder(a, [r], '가족', false);
      await until(() => roomFolders([again.rooms.get(id)!]).length === 1);
      assert.deepEqual(roomFolders([again.rooms.get(id)!]), ['친구']);
      await assert.rejects(putFolder(a, [r], '  '));
    } else if (flow === 'unread') {
      await putUnread(a, [r], true);
      const again = await login('minsu');
      assert.equal(markedUnread(again.rooms.get(id)!), true);
      assert.equal(markedUnread(other), false);
      await a.read(r); // 방을 열면 표시가 사라진다
      await until(() => !markedUnread(again.rooms.get(id)!));
    } else {
      const duplicate = await a.create({ preset: 'private_chat', invite: [b.session.userId] });
      await until(() => b.rooms.get(duplicate)?.invite === true); await b.join(duplicate);
      await until(() => !!a.rooms.get(duplicate));
      await putHidden(a, r, true);
      const again = await login('minsu');
      assert.equal(roomHidden(again, again.rooms.get(id)!), true);
      assert.equal(roomHidden(again, again.rooms.get(duplicate)!), true);
      assert.equal(roomHidden(b, other), false);
      assert.equal(twins(a.rooms, r, a.session.userId).length, 2);
      await putHidden(a, r, false);
      await until(() => !roomHidden(again, again.rooms.get(id)!));
      assert.deepEqual(hiddenRooms(again), []);
      a.account.set(HIDDEN, { rooms: [null, 1, {}, '!valid:x', 'https://bad', '!valid:x'] });
      assert.deepEqual(hiddenRooms(a), ['!valid:x']);
    }
    r.encrypted = true;
    await putFolder(a, [r], '암호화'); await putUnread(a, [r], true);
    assert.equal(roomFolders([r]).includes('암호화'), false);
    assert.equal(markedUnread(r), false);
    const before = hiddenRooms(a);
    await putHidden(a, r, true);
    assert.deepEqual(hiddenRooms(a), before);
    r.mine.set('m.tag', { tags: { 'u.잘못된 값': '문자열', 'u.정상': {}, 'u.': {} } });
    assert.deepEqual(roomFolders([r]), ['정상']);
  } finally { clients.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
});
