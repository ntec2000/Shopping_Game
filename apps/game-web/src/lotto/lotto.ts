/**
 * 재미용 번호 뽑기 (한국 로또 6/45 규칙을 따름, 실제 복권 판매·당첨금과 무관)
 * - 1~45에서 중복 없이 6개, 오름차순 정렬. 보너스는 남은 39개 중 1개 (동행복권 추첨과 같은 방식)
 * - 난수: crypto.getRandomValues + 거절 표본추출(모듈로 편향 없음), 섞기: Fisher–Yates
 * - 순수 함수라 rng를 바꿔 끼워 테스트한다.
 */
export const MAX = 45, PICK = 6;
export type Rng = (n: number) => number; // 0 이상 n 미만 정수

/** 난수를 한 번에 256개씩 받아 두고 하나씩 쓴다(모의 추첨 수백만 번도 빠르게) */
const words = new Uint32Array(256);
let at = words.length;
const word = () => { if (at === words.length) { crypto.getRandomValues(words); at = 0; } return words[at++]!; };

/** 0 ≤ x < n 균등 난수 (Uint32 거절 표본추출) */
export const secureInt: Rng = (n) => {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError('n');
  const limit = 2 ** 32 - (2 ** 32 % n);
  for (;;) { const x = word(); if (x < limit) return x % n; }
};

/** Fisher–Yates로 pool에서 k개를 뽑는다 (앞에서부터 부분 섞기) */
export function sample(pool: readonly number[], k: number, rng: Rng = secureInt): number[] {
  const a = [...pool];
  if (k > a.length) throw new RangeError('k');
  for (let i = 0; i < k; i++) { const j = i + rng(a.length - i); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, k);
}

const range = () => Array.from({ length: MAX }, (_, i) => i + 1);
const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX;

/** 한 줄(6개) 뽑기. fixed = 꼭 넣을 번호(반자동, 최대 5개), excluded = 뺄 번호 */
export function pickLine(fixed: readonly number[] = [], excluded: readonly number[] = [], rng: Rng = secureInt): number[] {
  const fx = [...new Set(fixed)], ex = new Set(excluded);
  if (!fx.every(valid) || ![...ex].every(valid)) throw new RangeError('번호는 1~45');
  if (fx.length > PICK - 1) throw new RangeError('고정 번호는 5개까지');
  if (fx.some((n) => ex.has(n))) throw new RangeError('고정과 제외가 겹쳐요');
  const pool = range().filter((n) => !ex.has(n) && !fx.includes(n));
  if (pool.length < PICK - fx.length) throw new RangeError('남은 번호가 부족해요');
  return [...fx, ...sample(pool, PICK - fx.length, rng)].sort((x, y) => x - y);
}

/**
 * 여러 줄 만들기: 줄끼리 같은 번호가 limit개를 넘지 않게 고른다(고정 번호는 세지 않음).
 * 고정·제외가 많아 맞출 수 없으면 가장 덜 겹치는 줄을 쓰고 ok를 false로 알린다.
 */
export function pickSet(count: number, make: () => number[], limit = PICK, fixed: readonly number[] = [], tries = 200): { lines: number[][]; ok: boolean } {
  const lines: number[][] = [];
  let ok = true;
  const same = (a: readonly number[], b: readonly number[]) => a.filter((n) => !fixed.includes(n) && b.includes(n)).length;
  while (lines.length < count) {
    let best: number[] = [], least = Infinity;
    for (let t = 0; t < tries && least > limit; t++) {
      const l = make(), over = lines.reduce((m, x) => Math.max(m, same(l, x)), 0);
      if (over < least) { best = l; least = over; }
    }
    if (least > limit) ok = false;
    lines.push(best);
  }
  return { lines, ok };
}

/** 모의 추첨: 당첨 번호 6개 + 보너스 1개 */
export function draw(rng: Rng = secureInt): { main: number[]; bonus: number } {
  const s = sample(range(), PICK + 1, rng);
  return { main: s.slice(0, PICK).sort((x, y) => x - y), bonus: s[PICK]! };
}

/** 등수 (동행복권 기준: 1등 6개, 2등 5개+보너스, 3등 5개, 4등 4개, 5등 3개) — 0은 낙첨 */
export function rank(line: readonly number[], d: { main: readonly number[]; bonus: number }): 0 | 1 | 2 | 3 | 4 | 5 {
  const hit = line.filter((n) => d.main.includes(n)).length;
  if (hit === 6) return 1;
  if (hit === 5) return line.includes(d.bonus) ? 2 : 3;
  return hit === 4 ? 4 : hit === 3 ? 5 : 0;
}

/** 공 색 (실제 추첨 공과 같은 10단위 색) */
export const ballTone = (n: number) => n <= 10 ? 'y' : n <= 20 ? 'b' : n <= 30 ? 'r' : n <= 40 ? 'g' : 'n';
