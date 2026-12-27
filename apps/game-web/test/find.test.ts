import { test } from 'node:test';
import assert from 'node:assert/strict';
import { around, finder, pickBest } from '../src/menu/find.ts';
test('앱 전체 찾기: 띄어쓰기, 초성, 비슷한 말', () => {
  const f = finder('고스톱'); assert.ok(f('친구들과 고 스톱 치는 방') > f('맞고 한 판')); assert.ok(f('화투 패 팔아요') > 0); assert.equal(f('김밥 두 줄'), 0); assert.ok(f.like.includes('맞고'));
  assert.ok(finder('ㄱㅅㅌ')('고스톱 모임') > 0); assert.equal(finder('')('아무 글'), 0);
  assert.ok(finder('독산 미용실')('독산동 헤어 살롱') > 0, '낱말마다 비슷한 말'); assert.equal(finder('독산 미용실')('독산동 분식'), 0, '낱말은 모두 있어야');
  assert.equal(finder('회')('회원 모집').valueOf() > 0, true); assert.equal(finder('회')('초밥집'), 0, '한 글자는 비슷한 말로 넓히지 않는다');
  assert.deepEqual(pickBest(['맞고', '고스톱 방', '김밥'], f, (x) => x), ['고스톱 방', '맞고']);
  assert.match(around(`${'가'.repeat(60)} 고스톱 치실 분 ${'나'.repeat(60)}`, '고스톱', []), /^….*고스톱.*…$/);
});
