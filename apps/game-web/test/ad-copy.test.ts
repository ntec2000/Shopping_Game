import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankCopy, GUIDES, makeCopy, offRate, unproven, type Copy } from '../src/mall/ad-copy.ts';

const ok: Copy = { ...blankCopy('2027-01-02'), hook: '갓 구운 소금빵 나오는 시간', tell: '아침마다 굽는 빵을 알려 드려요', item: '소금빵', price: 2500, to: '2027-01-09', limit: '한 사람 2개까지', end: '가게 화면에서 보세요' };
const make = (o: Partial<Copy>, last = '2027-01-03') => makeCopy({ ...ok, ...o }, last);

test('8칸이 순서대로 이어지고 가격·기간·조건이 띠 광고에 들어간다', () => {
  const m = make({});
  assert.equal(m.bad, null); assert.equal(m.title, ok.hook);
  assert.equal(m.body, '소금빵 2,500원 · 1월 2일~1월 9일 · 한 사람 2개까지');
  assert.deepEqual(m.full.split('\n'), ['[광고]', ok.hook, ok.tell, '소금빵 2,500원', GUIDES[0], '기간: 1월 2일~1월 9일', GUIDES[1], '조건: 한 사람 2개까지', ok.end]);
});
test('사실 칸이 비면 그 칸을 알려 준다', () => {
  for (const [o, cell] of [[{ hook: ' ' }, 1], [{ item: '' }, 3], [{ price: 0 }, 3], [{ price: 1.5 }, 3], [{ to: '' }, 5], [{ from: '' }, 5], [{ to: '2027-01-01' }, 5], [{ limit: '' }, 7]] as [Partial<Copy>, number][]) assert.equal(make(o).bad?.cell, cell, JSON.stringify(o));
  assert.equal(make({ tell: '', end: '', guide1: '', guide2: '' }).bad, null);
});
test('할인율은 확인한 두 가격으로만 나온다', () => {
  assert.equal(offRate({ money: 'won', price: 2500, was: 3000, wasOk: true }), 16);
  assert.equal(offRate({ money: 'won', price: 2500, was: 3000, wasOk: false }), 0);
  assert.equal(offRate({ money: 'free', price: 2500, was: 3000, wasOk: true }), 0);
  assert.match(make({ was: 3000, wasOk: true }).body, /2,500원 \(16% 할인\)/);
  const no = make({ was: 3000 }); assert.equal(no.bad?.cell, 3); assert.doesNotMatch(no.body + no.full, /할인/);
  assert.equal(make({ was: 2000, wasOk: true }).bad?.cell, 3);
});
test('확인할 수 없는 말은 막고 보통 말은 둔다', () => {
  for (const w of ['50% 할인', '３０％', '30 퍼센트', '반값 행사', '동네 최저가', '맛집 1위', '피로에 효과', '마감 임박', '안 오면 후회']) assert.ok(unproven(w), w);
  for (const w of ['점심 할인', '아이폰 16프로 케이스', '아침 7시에 구워요', '2층 창가 자리']) assert.equal(unproven(w), null, w);
  assert.deepEqual([make({ limit: '최저가 보장' }).bad?.cell, make({ end: '대출 상담' }).bad?.cell], [7, 8]);
});
test('행사가 광고보다 먼저 끝나면 막고, 계속·무료·해 넘김을 적는다', () => {
  assert.equal(make({}, '2027-01-10').bad?.cell, 5);
  assert.match(make({ open: true, to: '' }, '2027-02-01').body, /1월 2일부터/);
  assert.match(make({ money: 'free' }).body, /^소금빵 무료/);
  assert.match(make({ money: 'none', price: 0 }).body, /^소금빵 · /);
  assert.match(make({ from: '2026-12-30' }).body, /· 12월 30일~2027년 1월 9일/);
});
test('띠 설명은 80자를 넘지 않는다', () => assert.equal(make({ item: '가'.repeat(30), limit: '나'.repeat(40) }).bad?.cell, 7));
