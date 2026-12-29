import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goodsAsks, readFacts, shopAsks } from '../src/talk/app/facts.ts';
import { putFacts, putGoods, readShop } from '../src/talk/app/shop.ts';

test('업종별 안내: 업종에 맞는 칸만 묻는다', () => {
  const n = (l: [string, string][]) => l[0]?.[0];
  assert.equal(n(shopAsks('stay', '')), '들어가는 시간'); assert.equal(n(shopAsks('etc', 'K14.0')), '진료 과목'); assert.equal(n(shopAsks('etc', 'K14.5')), '진료 과목'); assert.equal(n(shopAsks('etc', 'K14.2')), '약국 종류'); assert.equal(n(shopAsks('food', 'K01.0')), undefined);
  assert.equal(n(goodsAsks('stay', 'K19.0.0')), '인원'); assert.equal(n(goodsAsks('booking', 'K13.0.0')), '걸리는 시간'); assert.equal(n(goodsAsks('delivery', 'K01.0.0')), '원산지'); assert.equal(n(goodsAsks('delivery', 'K04.0.0')), undefined);
});
test('업종별 안내: 모르는 칸과 긴 글을 거르고 저장한 뒤에도 남는다', () => {
  assert.deepEqual(readFacts([['점심시간', ' 1시부터 2시 '], ['모르는 칸', 'x'], ['침대', 3], ['담당', 'ㄱ'.repeat(99)], null]), [['점심시간', '1시부터 2시'], ['담당', 'ㄱ'.repeat(60)]]);
  assert.deepEqual(readFacts('x'), []); assert.match(putFacts([['담당', '010-1234-5678']])[0]?.[1] ?? '', /^(?!.*1234)/);
  const goods = putGoods([], { name: '온돌방', kind: 'stay', biz: 'K19.0.0', desc: '', full: 50_000, off: 0, left: -1, st: 'on', gift: '', say: '', facts: [['인원', '최대 4명']] });
  const s = readShop({ cat: 'stay', area: '독산동', goods, facts: [['들어가는 시간', '오후 3시부터']] })!;
  assert.deepEqual([s.facts, s.goods[0]!.facts], [[['들어가는 시간', '오후 3시부터']], [['인원', '최대 4명']]]);
  assert.equal('facts' in readShop({ cat: 'food', area: '독산동', goods: [] })!, false);
});
