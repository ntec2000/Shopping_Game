import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoName, noName, CONSENT, heldInvite, holdInvite, inviteIn, social, stageOf, TERMS_V } from '../src/ui/access-gate.ts';
import { asking, canAnswer, type Room } from '../src/talk/matrix.ts';

const c = (ready: boolean, consent?: Record<string, unknown>) => ({ ready, account: new Map(consent ? [[CONSENT, consent]] : []) });
test('메뉴는 로그인하고 가입을 끝까지 마친 뒤에만 열린다', () => {
  const agreed = { v: TERMS_V, age14: true };
  assert.equal(stageOf(null, false), 'login');
  assert.equal(stageOf(null, true), 'login');
  assert.equal(stageOf(c(false), false), 'wait'); // 계정 기록을 받기 전에는 메뉴를 먼저 보이지 않는다
  assert.equal(stageOf(c(true), false), 'welcome');
  assert.equal(stageOf(c(true, agreed), false), 'welcome'); // 약관만 동의했다
  assert.equal(stageOf(c(true, { ...agreed, done: true }), false), 'open');
});
test('가입을 마친 기기는 연결 전에도 열리고, 약관이 바뀌면 다시 안내한다', () => {
  assert.equal(stageOf(c(false), true), 'open');
  assert.equal(stageOf(c(true, { v: 'old', age14: true, done: true }), true), 'welcome');
});

test('초대 링크의 코드는 가입을 마칠 때까지 하루만 기억한다', () => {
  const box = new Map<string, string>(), old = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
  try {
    assert.equal(inviteIn('#/join?c=ABCD-2345'), 'ABCD-2345');
    for (const bad of ['#/join', '#/join?c=', '#/join?c=ABCD2345&x=1', '#/join?c=<img>1234', '#/talk?c=ABCD2345']) assert.equal(inviteIn(bad), '');
    holdInvite('ABCD2345'); assert.equal(heldInvite(), 'ABCD2345');
    const [key] = [...box.keys()]; box.set(key!, JSON.stringify(['ABCD2345', Date.now() - 86_400_001])); assert.equal(heldInvite(), '');
    box.set(key!, '{'); assert.equal(heldInvite(), '');
    holdInvite('ABCD2345'); holdInvite(''); assert.equal(box.size, 0);
  } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: old }); }
});
test('들어가기 신청은 초대와 내보내기 권한이 모두 있는 사람만 받는다', () => {
  const room = (p: object) => ({ members: { '@a:x': { membership: 'join' }, '@b:x': { membership: 'knock' } }, state: new Map([['m.room.power_levels|', { content: p }]]) }) as unknown as Room;
  assert.deepEqual(asking(room({})), ['@b:x']);
  const levels = { users: { '@a:x': 100, '@m:x': 50 }, invite: 50, kick: 50 };
  assert.ok(canAnswer(room(levels), '@a:x') && canAnswer(room(levels), '@m:x'));
  assert.ok(!canAnswer(room(levels), '@z:x') && !canAnswer(room({ ...levels, invite: 100 }), '@m:x'));
});
test('간편 로그인이 붙인 이름만 자동 이름으로 본다', () => {
  for (const x of ['kakao_5271777833', ' Naver_ab-c', '@google_1', '', '  ']) assert.ok(autoName(x), x);
  for (const x of ['홍길동', '카카오_친구', 'my kakao_1', 'kakao']) assert.ok(!autoName(x), x);
  assert.ok(social('@kakao_1:x') && social('@naver_a:x') && !social('@minsu:x') && !social('@my_kakao_1:x'));
});
test('이름을 정하지 않은 회원: 아이디가 그대로 이름인 사람도 고르게 한다', () => {
  for (const x of ['minsu', ' Minsu ', '', 'kakao_12']) assert.ok(noName('@minsu:x', x), x); for (const x of ['김민수', 'minsu k', '민수']) assert.ok(!noName('@minsu:x', x), x);
});
