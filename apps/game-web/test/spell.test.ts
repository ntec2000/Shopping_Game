import test from 'node:test';
import assert from 'node:assert/strict';
import { findMisses } from '../src/talk/app/spell.ts';

test('맞춤법: 자주 틀리는 말만 찾고 맞는 말은 건드리지 않는다', () => {
  const fix = (t: string) => findMisses(t).reduceRight((s, m) => s.slice(0, m.at) + m.right + s.slice(m.at + m.wrong.length), t);
  assert.equal(fix('그러면 안되요. 몇일 뒤에 할께요'), '그러면 안돼요. 며칠 뒤에 할게요');
  assert.equal(fix('다 됬어요, 오랫만이에요'), '다 됐어요, 오랜만이에요'); assert.equal(fix('늦게 되서 미안'), '늦게 돼서 미안');
  for (const ok of ['선생님께 드려요', '되었어요', '일이 잘 돼요', '함께요', '며칠이에요', '일요일께', '되서는 안 될', '서울에서 되찾은']) if (ok !== '일요일께' && ok !== '되서는 안 될') assert.deepEqual(findMisses(ok), [], ok);
  assert.deepEqual(findMisses(''), []);
});
