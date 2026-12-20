import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../src/talk/matrix.ts';
import { books, botDue, botNext, staleWork, W, digest, docOf, docState, hours, isQuiet, key, readQuiet, readSet, sealOf, shifts, tasksOf, tree, type Entry } from '../src/talk/work-data.ts';

const e = (by: string, id: string, v: Record<string, unknown>, at = 1): Entry => ({ by, id, at, v }), T = Date.parse('2026-12-21T09:00:00+09:00'), H = 3_600_000;
test('업무: 할 일은 맡은 사람의 표시만 센다', () => {
  const t = [e('@a', '1', { title: '재고 세기', to: ['@b', '@c'], due: 5 }), e('@a', '2', { title: '' })], of = (...m: Entry[]) => tasksOf(t, m)[0]!.state;
  assert.equal(tasksOf(t, []).length, 1);
  assert.equal(of(e('@a', '@a|1', { s: 'done' }), e('@x', '@a|1', { s: 'done' })), 'todo');
  assert.equal(of(e('@b', '@a|1', { s: 'done' })), 'doing');
  assert.equal(of(e('@b', '@a|1', { s: 'done' }), e('@c', '@a|1', { s: 'done' })), 'done');
});
test('업무: 결재는 차례대로, 내용이 바뀌면 앞의 결재는 무효', async () => {
  const doc = docOf(e('@a', 'd', { kind: 'spend', title: '비품', body: '의자', line: ['@b', '@a', '@c'], amount: 50_000 })), seal = await sealOf(doc), by = (u: string, ok: boolean) => e(u, doc.key, { ok, seal });
  assert.deepEqual(doc.line, ['@b', '@c'], '자기 글은 스스로 결재하지 못한다');
  assert.deepEqual([docState(doc, seal, []).next, docState(doc, seal, [by('@c', true)]).next, docState(doc, seal, [by('@b', true)]).next], ['@b', '@b', '@c']);
  assert.equal(docState(doc, seal, [by('@b', true), by('@c', true)]).state, 'ok');
  assert.equal(docState(doc, seal, [by('@b', false), by('@c', true)]).state, 'no');
  const changed = { ...doc, amount: 500_000 }, after = docState(changed, await sealOf(changed), [by('@b', true), by('@c', true)]);
  assert.deepEqual([after.state, after.stale], ['wait', true]);
  assert.equal(docState({ ...doc, line: [] }, seal, []).state, 'wait', '결재할 사람이 없으면 저절로 승인되지 않는다');
});
test('업무: 근태, 회의실 겹침, 조용한 때, 조직도', () => {
  const c = (sender: string, v: string, h: number) => ({ sender, v, at: T + h * H }), s = shifts([c('@a', 'out', 9), c('@a', 'in', 0), c('@a', 'in', 1), c('@b', 'out', 3), c('@c', 'in', 0), c('@c', 'out', 20)]);
  assert.deepEqual([s.length, hours(s)], [2, 9 * H]);
  assert.equal(s.find((x) => x.user === '@c')!.out, 0, '나가기를 잊은 날은 시간을 세지 않는다');
  const b = books([e('@b', '2', { room: '큰방', title: '늦게 잡음', start: T, end: T + H }, 20), e('@a', '1', { room: '큰방', title: '먼저', start: T, end: T + 2 * H }, 10), e('@c', '3', { room: '큰방', title: '이어서', start: T + 2 * H, end: T + 3 * H }, 30), e('@c', '4', { title: '거꾸로', start: 9, end: 1 })]);
  assert.deepEqual(Object.fromEntries(b.map((x) => [x.title, x.lost])), { 먼저: false, '늦게 잡음': true, 이어서: false });
  const q = readQuiet({ on: true });
  assert.deepEqual([isQuiet(q, T), isQuiet(q, T + 10 * H), isQuiet(q, T + 23 * H), isQuiet(q, T - 24 * H), isQuiet({ ...q, weekend: false }, T - 24 * H), isQuiet(readQuiet(undefined), T + 10 * H)], [false, true, true, true, false, false]);
  assert.deepEqual(tree([{ name: '주방', up: '매장' }, { name: '매장', up: '' }, { name: 'ㄱ', up: 'ㄴ' }, { name: 'ㄴ', up: 'ㄱ' }]).map((x) => [x.name, x.depth]), [['매장', 0], ['주방', 1], ['ㄱ', 0], ['ㄴ', 1]]);
  const set = readSet({ kind: '?', on: ['task', 'bad', 'toString'], depts: [{ name: 'A' }, { name: 'A' }, 3], people: { '@a': null } });
  assert.deepEqual([set.kind, set.on, set.depts.length, set.people['@a']], ['company', ['task'], 1, { dept: '', title: '' }]);
  assert.equal(key({ by: '@a', id: 'x' }), '@a|x');
});
test('업무 봇: 오늘 것과 기한이 지난 것만, 끝난 일과 밀린 예약은 빼고', () => {
  const tasks = tasksOf([e('@a', '1', { title: '재고', due: T }), e('@a', '2', { title: '어제 일', due: T - 24 * H }), e('@a', '3', { title: '내일 일', due: T + 24 * H }), e('@a', '4', { title: '끝난 일', due: T })], [e('@a', '@a|4', { s: 'done' })]);
  const plan = books([e('@a', '1', { room: '큰방', title: '회의', start: T + H, end: T + 2 * H }, 1), e('@b', '1', { room: '큰방', title: '겹침', start: T + H, end: T + 2 * H }, 2)]), text = digest(T, tasks, plan, ['지유'], (u) => u);
  assert.equal(text, '🤖 오늘의 업무\n할 일 2\n- 어제 일 (@a, 기한 지남)\n- 재고 (@a)\n일정 1\n- 10:00 회의 (큰방)\n쉬는 사람 1\n- 지유');
  assert.match(digest(T, [], [], [], (u) => u), /챙길 업무가 없어요/);
});
test('서버가 천천히 하라면 기다렸다 다시 하고, 로그인과 긴 기다림은 바로 알린다', async () => {
  const real = globalThis.fetch; let left = 0, calls = 0, wait = 1;
  globalThis.fetch = (async () => { calls++; return left-- > 0 ? Response.json({ errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: wait }, { status: 429 }) : Response.json({ ok: 1 }); }) as typeof fetch;
  const run = async (n: number, token?: string) => { left = n; calls = 0; const ok = await request('', 'POST', '/x', token, {}).then(() => true, () => false); return [ok, calls]; };
  try {
    assert.deepEqual([await run(2, 't'), await run(9, 't'), await run(1)], [[true, 3], [false, 6], [false, 1]]);
    wait = 60_000; assert.deepEqual(await run(1, 't'), [false, 1]);
  } finally { globalThis.fetch = real; }
});
test('업무 봇: 켠 사람의 앱에서만, 정한 시각 뒤에 하루 한 번', () => {
  const at = Date.parse('2026-12-21T09:00:00+09:00'), day = Math.floor((at + 9 * 3_600_000) / 86_400_000), b = { by: '@a', at: 540, room: '!r', weekday: true }, ok = { day: 0, room: '!r' };
  assert.deepEqual([botDue(b, ok, '@a', at), botDue(b, ok, '@a', at - 60_000), botDue(b, { ...ok, day }, '@a', at), botDue(b, ok, '@b', at), botDue(b, ok, '@a', at - 86_400_000), botDue({ ...b, weekday: false }, ok, '@a', at - 86_400_000), botDue(b, undefined, '@a', at), botDue({ ...b, room: '!other' }, ok, '@a', at)], [true, false, false, false, false, true, false, false]);
  const set = (bot: unknown, keep?: unknown) => readSet({ links: ['!r'], bot, keep });
  assert.deepEqual([set(b).bot, set({ ...b, room: '!x' }).bot, set({ ...b, at: 1440 }).bot, set({ ...b, at: '9' }).bot, set(null).bot, set(b, 90).keep, set(b, 1).keep, set(b, '90').keep], [b, null, null, null, null, 90, 0, 0]);
});
test('업무 봇: 다음에 올릴 시각은 24시간 안, 쉬는 날과 이미 올린 날은 건너뛴다', () => {
  const at = (s: string) => Date.parse(`${s}+09:00`), b = { by: '@a', at: 540, room: '!r', weekday: true }, mon = at('2026-12-21T09:00'), day = Math.floor((mon + 9 * 3_600_000) / 86_400_000);
  assert.deepEqual([botNext(b, 0, at('2026-12-20T20:00')), botNext(b, 0, at('2026-12-21T08:00')), botNext(b, 0, mon), botNext(b, day, at('2026-12-21T08:00')), botNext(b, 0, at('2026-12-25T10:00')), botNext({ ...b, weekday: false }, 0, at('2026-12-25T10:00')), botNext(b, 0, mon - 30_000)],
    [mon, mon, at('2026-12-22T09:00'), 0, 0, at('2026-12-26T09:00'), 0]);
});
test('보관 기간: 내가 올린 끝난 일과 지난 일정만, 기간이 지난 뒤에', () => {
  const D = 86_400_000, now = 2000 * D, e = (id: string, by: string, ago: number, v: Record<string, unknown> = {}): Entry => ({ id, by, at: now - ago * D, v });
  const tasks = [e('old', '@a', 90, { title: 'x' }), e('fresh', '@a', 90, { title: 'x' }), e('open', '@a', 90, { title: 'x' }), e('his', '@b', 90, { title: 'x' })], done = { s: 'done' };
  const marks = [e('@a|old', '@a', 40, done), e('@a|fresh', '@a', 5, done), e('@b|his', '@b', 40, done), e('@a|gone', '@a', 40, done), e('@a|gone2', '@a', 5, done)];
  const plan = [e('p1', '@a', 50, { end: now - 31 * D }), e('p2', '@a', 50, { end: now - 29 * D }), e('p3', '@b', 50, { end: now - 31 * D }), e('p4', '@a', 50, {})];
  assert.deepEqual(staleWork(now, 30, '@a', tasks, marks, plan), [[W.task, 'old'], [W.done, '@a|gone'], [W.book, 'p1']]);
  assert.deepEqual(staleWork(now, 0, '@a', tasks, marks, plan), []);
});
