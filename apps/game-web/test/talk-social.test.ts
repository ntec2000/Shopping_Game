import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, groupRoom, handOver, roleOf } from '../src/talk/kit/groups.ts';
import { board, commentContent, communitySpace, postContent } from '../src/talk/kit/community.ts';
import { feed, ilchon, ilchonName, shortPost, storyPost } from '../src/talk/kit/feed.ts';
import { canForward, checkLock, dueForRedaction, newLock, retentionContent, reviewDevices, secretRoom, ttlLeft, withTtl } from '../src/talk/kit/secure.ts';
import { reactionContent } from '../src/talk/kit/reactions.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

let n = 0;
const ev = (sender: string, type: string, content: Record<string, unknown>, ts = ++n * 1000, redacted = false): TEvent => ({ event_id: `$e${++n}`, sender, type, origin_server_ts: ts, content, redacted });

test('단체톡방: 방장·부방장 권한, 오픈채팅 규칙', () => {
  const r = groupRoom({ name: ' 동네 모임 ', invite: ['@a:x', '@b:x', '@me:x', 'bad'], me: '@me:x', managers: ['@a:x'] });
  assert.equal(r.name, '동네 모임'); assert.deepEqual(r.invite, ['@a:x', '@b:x']);
  assert.equal(r.power_level_content_override.users['@a:x'], 50);
  assert.equal(roleOf(100), 'owner'); assert.equal(roleOf(50), 'manager');
  assert.ok(can('kick', 50, 0) && !can('kick', 50, 50) && !can('kick', 0, 0) && !can('promote', 50, 0));
  const o = groupRoom({ name: '오픈', open: true, alias: 'kkb-open', me: '@me:x', invite: ['@a:x'] });
  assert.equal(o.preset, 'public_chat'); assert.deepEqual(o.invite, []);
  assert.equal((o.initial_state[0]!.content as { history_visibility: string }).history_visibility, 'joined');
  assert.throws(() => groupRoom({ name: 'x', open: true, alias: 'A!', me: '@me:x' }));
  assert.deepEqual(handOver({ users: { '@me:x': 100 } }, '@me:x', '@a:x').users, { '@me:x': 50, '@a:x': 100 });
  assert.throws(() => handOver({ users: { '@me:x': 50 } }, '@me:x', '@a:x'));
});

test('밴드식 커뮤니티: 공지 먼저, 최근 활동 순, 댓글·좋아요 수', () => {
  const sp = communitySpace('등산 모임', '@me:x', 'talk.x');
  assert.equal(sp.space.creation_content.type, 'm.space'); assert.equal(sp.child('!r:x', 'a').content.via[0], 'talk.x');
  const p1 = ev('@a:x', 'm.room.message', postContent('첫 글', '안녕하세요'), 1000);
  const p2 = ev('@b:x', 'm.room.message', postContent('공지', '규칙'), 2000);
  const p3 = ev('@c:x', 'm.room.message', postContent('지운 글', 'x'), 3000, true);
  const c1 = ev('@b:x', 'm.room.message', commentContent(p1.event_id, '반가워요'), 5000);
  const l1 = ev('@b:x', 'm.reaction', reactionContent(p1.event_id, '👍')), l2 = ev('@b:x', 'm.reaction', reactionContent(p1.event_id, '❤️'));
  const list = board([p1, p2, p3, c1, l1, l2], [p2.event_id]);
  assert.deepEqual(list.map((p) => p.title), ['공지', '첫 글']);
  assert.equal(list[1]!.comments, 1); assert.equal(list[1]!.likes, 1, '한 사람 좋아요는 한 번'); assert.equal(list[1]!.preview, '안녕하세요');
  assert.throws(() => postContent('', 'x'));
});

test('스토리·쓰레드 모아 보기, 일촌', () => {
  const s1 = ev('@a:x', 'm.room.message', storyPost('바다 다녀왔어요', [{ url: 'mxc://x/1' }]), 1000);
  const fake = ev('@b:x', 'm.room.message', storyPost('남의 방에 쓴 글'), 1500);
  const s2 = ev('@b:x', 'm.room.message', shortPost('오늘 경매 대박'), 2000);
  const rep = ev('@a:x', 'm.room.message', { msgtype: 'm.text', body: 'ㅋㅋ', 'm.relates_to': { rel_type: 'm.thread', event_id: s2.event_id } });
  const f = feed([{ roomId: '!a', owner: '@a:x', events: [s1, fake] }, { roomId: '!b', owner: '@b:x', events: [s2, rep] }]);
  assert.deepEqual(f.map((x) => x.text), ['오늘 경매 대박', '바다 다녀왔어요']);
  assert.equal(f[0]!.replies, 1); assert.ok(f[0]!.short); assert.equal(f[1]!.photos.length, 1);
  assert.throws(() => storyPost('x', [{ url: 'https://evil/1.jpg' }]));
  assert.throws(() => shortPost('가'.repeat(501)));
  const st = [ilchonName('@me:x', '단짝'), ilchonName('@a:x', '베프')];
  assert.equal(ilchon(st, '@me:x', '@a:x').status, 'ilchon');
  assert.equal(ilchon([st[0]!], '@me:x', '@a:x').status, 'asked');
  assert.equal(ilchon([st[1]!], '@me:x', '@a:x').status, 'asked-me');
});

test('텔레그램식 보안: 암호화 방, 자동 삭제, 사라지는 메시지, 전달 금지', () => {
  const r = secretRoom('', ['@a:x'], '@me:x');
  assert.equal(r.initial_state[0]!.type, 'm.room.encryption'); assert.ok(r.is_direct); assert.equal(r.name, '비밀 대화');
  assert.deepEqual(retentionContent('day'), { max_lifetime: 86_400_000 }); assert.deepEqual(retentionContent('off'), {});
  const m = ev('@me:x', 'm.room.message', withTtl({ msgtype: 'm.text', body: '비밀' }, 30), 10_000);
  const other = ev('@a:x', 'm.room.message', withTtl({ msgtype: 'm.text', body: '남의 것' }, 5), 10_000);
  assert.deepEqual(dueForRedaction([m, other], '@me:x', 39_000), []);
  assert.deepEqual(dueForRedaction([m, other], '@me:x', 40_000), [m.event_id], '내 것만, 기한이 되면');
  assert.equal(ttlLeft(m, 25_000), 15);
  assert.ok(!canForward(m) && canForward(ev('@a:x', 'm.room.message', { msgtype: 'm.text', body: 'x' })));
});

test('앱 잠금: 쉬운 번호 거절, 5번 틀리면 잠금', async () => {
  await assert.rejects(newLock('1111')); await assert.rejects(newLock('1234')); await assert.rejects(newLock('12'));
  let rec = await newLock('2580', 1000);
  assert.ok((await checkLock(rec, '2580', 0)).ok);
  for (let i = 0; i < 4; i++) rec = (await checkLock(rec, '0000', 0)).rec;
  const r5 = await checkLock(rec, '0000', 0);
  assert.equal(r5.waitMs, 30_000);
  assert.equal((await checkLock(r5.rec, '2580', 1000)).ok, false, '잠긴 동안은 맞아도 안 열림');
  assert.ok((await checkLock(r5.rec, '2580', 31_000)).ok);
});

test('기기 점검: 지금 기기 먼저, 30일 안 쓴 기기 표시, IP 일부 가림', () => {
  const d = reviewDevices([{ device_id: 'A', last_seen_ts: 0, last_seen_ip: '1.2.3.4' }, { device_id: 'B', last_seen_ts: 40 * 86_400_000 }], 'B', 41 * 86_400_000);
  assert.equal(d[0]!.device_id, 'B'); assert.ok(d[0]!.current && !d[0]!.stale); assert.ok(d[1]!.stale); assert.equal(d[1]!.ip, '1.2.*.*');
});
