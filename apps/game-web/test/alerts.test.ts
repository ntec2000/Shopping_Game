import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySync, type Rooms, type SyncRes, type MatrixClient } from '../src/talk/matrix.ts';
import { collect } from '../src/talk/alerts.ts';

const ME = '@me:t', A = '@a:t', NOW = 30 * 864e5;
const ev = (type: string, sender: string, content: object, extra: object = {}) => ({ type, sender, origin_server_ts: NOW - 1000, event_id: '$' + Math.random(), content, ...extra });
const create = (sender: string, content: object) => ev('m.room.create', sender, content, { state_key: '' });
const member = (who: string) => ev('m.room.member', who, { membership: 'join', displayname: who.slice(1, 2) }, { state_key: who });
const msg = (who: string, body: string) => ev('m.room.message', who, { msgtype: 'm.text', body });

test('알림: 내 스토리 댓글, 1촌 신청, 안 읽은 대화만 모으고 남의 스토리와 내가 쓴 글은 뺀다', () => {
  const rooms: Rooms = new Map();
  applySync(rooms, { next_batch: 's', rooms: {
    join: {
      '!story:t': { timeline: { events: [create(ME, { 'com.kkakkabatalk.kind': 'story' }), member(ME), member(A), msg(A, '멋져요'), msg(ME, '고마워요')] } },
      '!other:t': { timeline: { events: [create(A, { 'com.kkakkabatalk.kind': 'story' }), member(A), member(ME), msg(A, '내 글')] } },
      '!dm:t': { timeline: { events: [create(A, {}), member(A), member(ME), msg(A, '안녕')] }, unread_notifications: { notification_count: 2 } },
    },
    invite: { '!chon:t': { invite_state: { events: [create(A, { 'com.kkakkabatalk.kind': 'chon' }), ev('m.room.topic', A, { topic: '1촌 해요' }, { state_key: '' })] } } },
  } } as unknown as SyncRes);
  const c = { session: { userId: ME }, rooms } as unknown as MatrixClient;
  const got = collect(c, NOW).map((a) => `${a.kind}:${a.text}`).sort();
  assert.deepEqual(got, ['chon:1촌 해요', 'comment:멋져요', 'msg:새 메시지 2개']);
});

test('알림: 내 글의 좋아요는 글마다 한 사람에 한 줄, 내가 누른 것과 없는 글은 뺀다', () => {
  const rooms: Rooms = new Map(), post = { ...msg(ME, '오늘 구운 빵'), event_id: '$post' }, clap = (who: string, id: string, at: number) => ({ ...ev('com.kkakkabatalk.clap', who, { 'com.kkakkabatalk.clap': { post: id, n: 1 } }), origin_server_ts: NOW - at });
  applySync(rooms, { next_batch: 's', rooms: { join: { '!story:t': { timeline: { events: [create(ME, { 'com.kkakkabatalk.kind': 'story' }), member(ME), member(A), post, clap(A, '$post', 500), clap(A, '$post', 300), clap(ME, '$post', 200), clap(A, '$gone', 100)] } } } } } as unknown as SyncRes);
  const got = collect({ session: { userId: ME }, rooms } as unknown as MatrixClient, NOW);
  assert.deepEqual(got.map((a) => [a.kind, a.text, a.ts, a.href]), [['like', '오늘 구운 빵', NOW - 300, '#/story/!story%3At/%24post']]);
});
