import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLine, draw, rank, sample, secureInt } from '../src/lotto/lotto.ts';

const ok = (l: number[]) => l.length === 6 && new Set(l).size === 6 && l.every((n) => n >= 1 && n <= 45) && l.every((n, i) => i === 0 || l[i - 1]! < n);

test('한 줄: 1~45 중복 없는 6개, 오름차순', () => { for (let i = 0; i < 5000; i++) assert.ok(ok(pickLine())); });
test('반자동: 고정 포함, 제외 미포함', () => {
  for (let i = 0; i < 2000; i++) {
    const l = pickLine([7, 33], [1, 2, 3, 45]);
    assert.ok(ok(l) && l.includes(7) && l.includes(33) && ![1, 2, 3, 45].some((n) => l.includes(n)));
  }
  assert.throws(() => pickLine([1, 2, 3, 4, 5, 6]));
  assert.throws(() => pickLine([46]));
  assert.throws(() => pickLine([5], [5]));
  assert.throws(() => pickLine([], Array.from({ length: 40 }, (_, i) => i + 1)));
});
test('가상 추첨: 보너스는 본번호와 겹치지 않음', () => {
  for (let i = 0; i < 5000; i++) { const d = draw(); assert.ok(ok(d.main) && !d.main.includes(d.bonus) && d.bonus >= 1 && d.bonus <= 45); }
});
test('등수 판정 (동행복권 기준)', () => {
  const d = { main: [1, 2, 3, 4, 5, 6], bonus: 7 };
  assert.equal(rank([1, 2, 3, 4, 5, 6], d), 1);
  assert.equal(rank([1, 2, 3, 4, 5, 7], d), 2);
  assert.equal(rank([1, 2, 3, 4, 5, 8], d), 3);
  assert.equal(rank([1, 2, 3, 4, 7, 8], d), 4); // 보너스는 2등에만 쓰인다
  assert.equal(rank([1, 2, 3, 9, 7, 8], d), 5);
  assert.equal(rank([1, 2, 10, 9, 7, 8], d), 0);
});
test('Fisher–Yates: rng 고정 시 결정적, 모든 순열 경로 사용', () => {
  assert.deepEqual(sample([1, 2, 3], 3, () => 0), [1, 2, 3]);
  assert.deepEqual(sample([1, 2, 3], 3, (n) => n - 1), [3, 1, 2]);
});
test('공정성: 번호별 등장 빈도가 고르다 (카이제곱)', () => {
  const N = 60000, c = new Array(46).fill(0);
  for (let i = 0; i < N; i++) for (const n of pickLine()) c[n]++;
  const e = (N * 6) / 45, chi = c.slice(1).reduce((s, o) => s + (o - e) ** 2 / e, 0);
  assert.ok(chi < 80, `chi2=${chi.toFixed(1)}`); // 자유도 44, p≈0.001 경계 ≈ 78.7
  assert.throws(() => secureInt(0));
});
