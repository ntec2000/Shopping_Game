import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Auction2Mock } from '../src/api/auction2-mock.ts';
import { auction2Hash, verifyCandy } from '../src/auction/auction2-proof.ts';
import type { Auction2Room, Auction2Rooms } from '../src/api/types.ts';

const start = 1800000000000;
const fixture = () => {
  const mock = new Auction2Mock();
  const rooms = (now = start, user = 'me') => mock.call('GET', '/v1/auction2/rooms', {}, user, true, now, user) as Promise<Auction2Rooms>;
  const bid = (id: string, amount: unknown, now = start, user = 'me') => mock.call('POST', `/v1/auction2/${id}/bid`, { amount }, user, true, now, user) as Promise<Auction2Room>;
  return { mock, rooms, bid };
};
const rejects = (job: Promise<unknown>, code: string) => assert.rejects(job, (e: unknown) => (e as { code: string }).code === code);
const privateFields = ['top', 'leader', 'leaderMe', 'endsAt', 'winner', 'winnerMe', 'price', 'awardedPoints', 'reveal', 'nonce', 'bids', 'hint', 'unique'];

test('기본 꺼짐, 세 방과 비어 있는 기록', async () => {
  const { mock, rooms } = fixture();
  await rejects(mock.call('GET', '/v1/auction2/rooms', {}, '나'), 'FEATURE_OFF');
  const d = await rooms(); assert.equal(d.rooms.length, 3); assert.equal(d.nickname, 'me');
  assert.deepEqual(d.history, { sealed: [], unique: [], candy: [] });
});

test('봉인 한 번 · 남의 금액과 순위 숨김 · 두 번째 금액', async () => {
  const { rooms, bid } = fixture(); const r = (await rooms()).rooms[0]!;
  await bid(r.id, 9000); await rejects(bid(r.id, 8000), 'BID_LIMIT');
  const other = await bid(r.id, 5000, start, 'you');
  assert.deepEqual(other.myAmounts, [5000]); assert.equal(other.participantCount, 2);
  for (const key of privateFields) assert.ok(!(key in other), key);
  const read = (await rooms(start, 'you')).rooms[0]!;
  assert.deepEqual(read, other);
  const past = (await rooms(start + 300000)).history.sealed![0]!;
  assert.equal(past.price, 5000); assert.equal(past.winnerMe, true); assert.equal(past.awardedPoints, 0);
  await rejects(bid(r.id, 10000, start + 300000, 'you'), 'BID_ENDED');
});

test('봉인 동률은 접수 순서, 혼자면 시작가, 빈 회차는 낙찰자 없음', async () => {
  const { rooms, bid } = fixture(); let d = await rooms();
  await bid(d.rooms[0]!.id, 5000, start, 'you'); await bid(d.rooms[0]!.id, 5000, start, 'me');
  d = await rooms(start + 300000); assert.equal(d.history.sealed![0]!.winner, 'you');
  await bid(d.rooms[0]!.id, 5000, start + 300000);
  d = await rooms(start + 600000); assert.equal(d.history.sealed![0]!.price, 1000);
  d = await rooms(start + 900000); assert.equal(d.history.sealed![0]!.winner, null);
});

test('유일가 10원 · 자기 중복 차단 · 겹침 힌트 없음 · 최저 유일가', async () => {
  const { rooms, bid } = fixture(); const r = (await rooms()).rooms[1]!;
  for (const amount of [0, -10, 11, 1.5, '10', true, null, [], Number.MAX_SAFE_INTEGER]) await rejects(bid(r.id, amount), 'BAD_AMOUNT');
  await bid(r.id, 10); await rejects(bid(r.id, 10), 'BID_DUPLICATE');
  await bid(r.id, 10, start, 'you'); const mine = await bid(r.id, 20);
  for (const key of privateFields) assert.ok(!(key in mine), key);
  assert.deepEqual(mine.myAmounts, [10, 20]);
  const past = (await rooms(start + 300000)).history.unique![0]!;
  assert.equal(past.price, 20); assert.equal(past.winnerMe, true);
});

test('유일가 다섯 번 및 세 방 합친 초당 두 번', async () => {
  const { rooms, bid } = fixture(); const d = await rooms(), r = d.rooms[1]!;
  await bid(r.id, 10); await bid(r.id, 20);
  await rejects(bid(d.rooms[0]!.id, 1000), 'BID_RATE');
  for (let i = 3; i <= 5; i++) await bid(r.id, i * 10, start + i * 1000);
  await rejects(bid(r.id, 60, start + 6000), 'BID_LIMIT');
});

test('겹친 금액만 있으면 낙찰자 없음, 최근 다섯 회차', async () => {
  const { rooms, bid } = fixture(); const r = (await rooms()).rooms[1]!;
  await bid(r.id, 10); await bid(r.id, 10, start, 'you');
  let d = await rooms(start + 300000); assert.equal(d.history.unique![0]!.winner, null);
  for (let i = 2; i <= 7; i++) d = await rooms(start + i * 300000);
  assert.equal(d.history.unique!.length, 5);
  assert.ok(d.history.unique![0]!.endsAt! > d.history.unique![1]!.endsAt!);
});

test('깜짝 마감은 최고가 공개 · 선두 연속 입찰 차단 · 원문은 마감 뒤만', async () => {
  const { rooms, bid } = fixture(); const r = (await rooms()).rooms[2]!;
  assert.match(r.commitment!, /^[a-f0-9]{64}$/);
  assert.equal(r.reveal, undefined); assert.equal(r.endsAt, undefined);
  await bid(r.id, 1000); await rejects(bid(r.id, 1100), 'BID_LEADING');
  await rejects(bid(r.id, 1000, start, 'you'), 'BAD_AMOUNT');
  const high = await bid(r.id, 1100, start, 'you'); assert.equal(high.top, 1100); assert.equal(high.leaderMe, true);
  const past = (await rooms(start + 300000, 'you')).history.candy![0]!;
  assert.equal(past.commitment, r.commitment); assert.equal(past.price, 1100); assert.equal(await verifyCandy(past), true);
  assert.equal(await verifyCandy({ ...past, commitment: '0'.repeat(64) }), false);
  assert.equal(await verifyCandy({ ...past, endsAt: past.latestAt }), false);
  assert.equal(await verifyCandy(r), false);
});

test('공개 약속 원문은 PHP와 같은 UTF-8 형식', async () => {
  const id = 'a'.repeat(32), nonce = 'ab'.repeat(32), endMs = start + 123;
  const commitment = await auction2Hash(`${id}:${endMs}:${nonce}`);
  assert.equal(commitment, '5198a93addcb3d3f57f4a2701eb6b8d07f822e70457ab852ecb5c8334d2af020');
});

test('동시 봉인 요청은 한 번만, 닉네임과 예상 밖 필드 확인', async () => {
  const { mock, rooms, bid } = fixture(); const r = (await rooms()).rooms[0]!;
  await rejects(mock.call('POST', `/v1/auction2/${r.id}/bid`, { amount: 1000 }, '', true, start), 'NICK_REQUIRED');
  await rejects(mock.call('POST', `/v1/auction2/${r.id}/bid`, { amount: 1000, points: 999 }, 'me', true, start), 'UNKNOWN_FIELD');
  const results = await Promise.allSettled([bid(r.id, 1000), bid(r.id, 2000)]);
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
});

test('새 화면은 lazy import, 메뉴 한 줄, 꺼진 기본값, 비공개 기능 요청만 별도 mock 로딩', () => {
  const src = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  assert.match(src('main.ts'), /case '#\/auction2':.*lazy.*import\('\.\/pages\/auction2\.ts'\)/);
  assert.equal((src('menu/catalog.ts').match(/I\('#\/auction2'/g) ?? []).length, 1);
  assert.match(src('ui/features.ts'), /OPT_IN[^\n]*'auction2'[^\n]*\n[^\n]*OPT_IN\.includes\(f\) \? flags\[f\] === true/);
  assert.match(src('api/mock.ts'), /await import\('\.\/auction2-mock\.ts'\)/);
  assert.doesNotMatch(src('pages/auction2.ts'), /innerHTML|\.style\b/);
  assert.match(src('auction2.css'), /min-height: 44px/);
});
