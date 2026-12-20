import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalPeriod, goalsMock, type GoalsMockContext } from '../src/api/goals-mock.ts';
import type { GoalsDaily, GoalsTeam, GoalsClips, Store } from '../src/api/types.ts';

const DAY = 86400000;
const context = (): GoalsMockContext => ({ state: { claims: [], clips: [] }, enabled: true,
  now: Date.parse('2026-12-21T00:00:00+09:00'),
  stores: [{ id: 's', name: '시험 매장', items: Array.from({ length: 21 }, (_, i) => ({ id: `i${i}`, name: `상품${i}`, price: 1000 })) } as Store],
  count: () => 0, room: () => 800, credit: (amount) => amount, save: () => {},
});
const error = (fn: () => unknown, code: string) => assert.throws(fn, (e: unknown) => (e as { code: string }).code === code);
test('KST 자정·월요일·연도 경계와 같은 날 네 목표', () => {
  const c = context();
  assert.equal(goalPeriod(c.now - 1).week, '2026-12-14');
  assert.equal(goalPeriod(c.now).week, '2026-12-21');
  assert.equal(goalPeriod(Date.parse('2027-01-01T00:00:00+09:00')).week, '2026-12-28');
  for (let i = 0; i < 366; i++) {
    c.now += DAY;
    const d = goalsMock(c, 'GET', '/v1/goals/daily') as GoalsDaily;
    assert.equal(d.tasks.length, 4); assert.equal(new Set(d.tasks.map((x) => x.id)).size, 4);
    assert.ok(!d.tasks.some((t) => t.id.includes('steps')));
    const same = goalsMock({ ...c, now: c.now + DAY - 1 }, 'GET', '/v1/goals/daily') as GoalsDaily;
    assert.deepEqual(d.tasks, same.tasks);
  }
});
test('꺼진 기능·위조 필드·미달성·중복 보상·한도', () => {
  const c = context();
  error(() => goalsMock({ ...c, enabled: false }, 'GET', '/v1/goals/daily'), 'FEATURE_OFF');
  error(() => goalsMock(c, 'POST', '/v1/goals/daily/claim', { points: 9999 }), 'UNKNOWN_FIELD');
  error(() => goalsMock(c, 'POST', '/v1/goals/daily/claim'), 'NOT_DONE');
  c.count = () => 10; c.room = () => 299;
  let credits = 0; c.credit = (n) => { credits++; return n; };
  error(() => goalsMock(c, 'POST', '/v1/goals/daily/claim'), 'DAILY_CAP');
  assert.equal(credits, 0); assert.equal(c.state.claims.length, 0);
  c.room = () => 300;
  assert.deepEqual(goalsMock(c, 'POST', '/v1/goals/daily/claim'), { credited: 300 });
  error(() => goalsMock(c, 'POST', '/v1/goals/daily/claim'), 'ALREADY_CLAIMED');
  assert.equal(credits, 1);
});
test('팀 목표는 고정·한 사람 독점 불가·주 변경·나가기', () => {
  const c = context(); c.count = () => 1000;
  error(() => goalsMock(c, 'POST', '/v1/goals/team/create', { metric: 'steps' }), 'BAD_METRIC');
  error(() => goalsMock(c, 'POST', '/v1/goals/team/create', { metric: 'games', target: 1 }), 'UNKNOWN_FIELD');
  const v = goalsMock(c, 'POST', '/v1/goals/team/create', { metric: 'games' }) as GoalsTeam;
  assert.equal(v.team!.sum, 30); assert.equal(v.team!.target, 60); assert.equal(v.canClaim, false);
  assert.deepEqual(Object.keys(v.team!.members[0]!), ['nickname', 'contribution']);
  error(() => goalsMock(c, 'POST', '/v1/goals/team/claim'), 'NOT_DONE');
  error(() => goalsMock(c, 'POST', '/v1/goals/team/create', { metric: 'games' }), 'TEAM_ACTIVE');
  goalsMock(c, 'POST', '/v1/goals/team/leave');
  assert.equal((goalsMock(c, 'GET', '/v1/goals/team') as GoalsTeam).team, null);
  goalsMock(c, 'POST', '/v1/goals/team/create', { metric: 'checkins' }); c.now += 7 * DAY;
  assert.equal((goalsMock(c, 'GET', '/v1/goals/team') as GoalsTeam).team, null);
});
test('미리보기는 실제 초대나 가짜 팀 보상을 만들지 않음·실패도 속도 제한', () => {
  const c = context();
  for (let i = 0; i < 5; i++) error(() => goalsMock(c, 'POST', '/v1/goals/team/join', { code: 'ABCDEFGH' }), 'NOT_FOUND');
  error(() => goalsMock(c, 'POST', '/v1/goals/team/join', { code: 'ABCDEFGH' }), 'RATE_LIMITED');
  c.now += 60000;
  error(() => goalsMock(c, 'POST', '/v1/goals/team/join', { code: 'ABCDEFGH' }), 'NOT_FOUND');
});
test('상품 20개·재담기·7일 정확한 경계·제거·매장 링크 정보', () => {
  const c = context();
  for (let i = 0; i < 20; i++) goalsMock(c, 'POST', '/v1/goals/clips', { itemId: `i${i}` });
  error(() => goalsMock(c, 'POST', '/v1/goals/clips', { itemId: 'i20' }), 'CLIP_LIMIT');
  c.now += 1000;
  const v = goalsMock(c, 'POST', '/v1/goals/clips', { itemId: 'i0' }) as GoalsClips;
  assert.equal(v.rows.length, 20); assert.equal(v.rows[0]!.storeId, 's'); assert.equal(v.rows[0]!.itemId, 'i0');
  assert.equal(Date.parse(v.rows[0]!.expiresAt), c.now + 7 * DAY);
  c.now += 7 * DAY - 1;
  assert.equal((goalsMock(c, 'GET', '/v1/goals/clips') as GoalsClips).rows.length, 1);
  c.now++;
  assert.deepEqual(goalsMock(c, 'GET', '/v1/goals/clips'), { rows: [] });
  goalsMock(c, 'POST', '/v1/goals/clips', { itemId: 'i20' });
  assert.deepEqual(goalsMock(c, 'POST', '/v1/goals/clips/remove', { itemId: 'i20' }), { rows: [] });
  error(() => goalsMock(c, 'POST', '/v1/goals/clips', { itemId: 'missing' }), 'NOT_FOUND');
});
test('화면은 lazy import·기능 차단·이름 있는 입력·수량 버튼 보존', () => {
  const src = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  assert.match(src('main.ts'), /case '#\/goals'.+lazy\(.+import\('\.\/pages\/goals.ts'\)/);
  assert.match(src('ui/features.ts'), /OPT_IN[^\n]*'goals'[^\n]*\n[^\n]*OPT_IN\.includes\(f\) \? flags\[f\] === true/);
  assert.match(src('pages/play.ts'), /order\?\.stepper\(i.id, i.name\), clipButton\?\.\(i.id, i.name\)/);
  assert.doesNotMatch(src('pages/goals.ts'), /innerHTML|style:/);
  assert.match(src('goals.css'), /min-height: 44px/);
  assert.match(src('goals.css'), /repeat\(3, minmax\(0, 1fr\)\)/);
});
