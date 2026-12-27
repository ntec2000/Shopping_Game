import { test } from 'node:test';
import assert from 'node:assert/strict';
import { month, mutual, personTopic, readCareer, skillsOf } from '../src/talk/app/career.ts';

test('경력: 이상한 값은 버리고, 지금 하는 일이 먼저 오고, 날짜 모양을 맞춘다', () => {
  assert.deepEqual(readCareer(null), { head: '', items: [], skills: [] });
  assert.deepEqual([month('2024.3'), month('2024-13'), month('어제'), month('2024/11')], ['2024-03', '', '', '2024-11']);
  const v = readCareer({ head: ` 제빵사\n${'가'.repeat(200)}`, items: [{ k: 'job', title: '예전 일', from: '2010-01', to: '2015-02' }, { k: 'job', title: '지금 일', from: '2015-03' }, { k: 'x', title: '모름' }, { k: 'toString', title: '모름' }, { k: 'school' }, 3], skills: ['제빵', '제빵', '', 5, 'Excel', 'excel'] });
  assert.equal(v.head.length, 120); assert.deepEqual(v.items.map((x) => x.title), ['지금 일', '예전 일']); assert.deepEqual(v.skills, ['제빵', 'Excel']);
  assert.equal(readCareer({ items: Array.from({ length: 99 }, () => ({ k: 'cert', title: 'a' })) }).items.length, 30); assert.equal(skillsOf(Array.from({ length: 50 }, (_, i) => `기술${i}`)).length, 20);
});
test('사람 찾기: 명함 글에는 직함·분야·기술만, 함께 아는 친구는 같은 방의 내 친구만 센다', () => {
  assert.equal(personTopic('제빵사', '', ['빵', '커피']), '제빵사 · 빵 · 커피');
  const f = new Set(['a', 'b', 'c']); assert.equal(mutual('z', f, [['z', 'a', 'b', 'q'], ['z', 'a'], ['c', 'q']]), 2);
  assert.equal(mutual('z', f, [['z', 'a', ...Array.from({ length: 200 }, (_, i) => `u${i}`)]]), 0);
});
