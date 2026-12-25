/**
 * 3D·해외 인기 게임의 순수 규칙 (화면·three.js 없음 → node:test로 시험).
 */

/** 미로 만들기 (깊이 우선 탐색). n×n 칸, 결과는 (2n+1)×(2n+1) 격자: 1=벽, 0=길. 시작 (1,1), 끝 (2n-1,2n-1) */
export function makeMaze(n: number, rnd: () => number = Math.random): number[][] {
  const S = 2 * n + 1, g = Array.from({ length: S }, () => new Array<number>(S).fill(1));
  const st: [number, number][] = [[0, 0]]; g[1]![1] = 0;
  while (st.length) {
    const [x, y] = st[st.length - 1]!;
    const nb = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dy]) => [x + dx, y + dy, dx, dy] as const)
      .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < n && ny < n && g[2 * ny + 1]![2 * nx + 1] === 1);
    if (!nb.length) { st.pop(); continue; }
    const [nx, ny, dx, dy] = nb[Math.floor(rnd() * nb.length)]!;
    g[2 * y + 1 + dy]![2 * x + 1 + dx] = 0; g[2 * ny + 1]![2 * nx + 1] = 0; st.push([nx, ny]);
  }
  return g;
}

/** 볼링 점수 (10프레임). rolls = 넘어뜨린 핀 수 차례대로. 프레임별 누적 점수(끝나지 않은 프레임은 null) */
export function bowlingScore(rolls: number[]): (number | null)[] {
  const out: (number | null)[] = []; let i = 0, total = 0;
  for (let f = 0; f < 10; f++) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2];
    if (a === undefined) { out.push(null); continue; }
    if (a === 10) { if (b === undefined || c === undefined) { out.push(null); i += 1; continue; } total += 10 + b + c; i += 1; }
    else if (b === undefined) { out.push(null); i += 1; continue; }
    else if (a + b === 10) { if (c === undefined) { out.push(null); i += 2; continue; } total += 10 + c; i += 2; }
    else { total += a + b; i += 2; }
    out.push(total);
  }
  return out;
}
/** 볼링: 이번 프레임·몇 번째 공인지와 게임 끝 여부 */
export function bowlingState(rolls: number[]) {
  let i = 0;
  for (let f = 0; f < 9; f++) { if (i >= rolls.length) return { frame: f, ball: 0, done: false }; if (rolls[i] === 10) { i++; continue; } if (i + 1 >= rolls.length) return { frame: f, ball: 1, done: false }; i += 2; }
  const t = rolls.slice(i); // 10프레임
  const need = t.length >= 2 && t[0]! + t[1]! >= 10 ? 3 : 2;
  return { frame: 9, ball: t.length, done: t.length >= need };
}

/** 다트 점수: 판 중심 기준 (x, y), 판 반지름 1 = 더블 바깥선. 표준 규격 비율 */
export const DART_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export function dartScore(x: number, y: number): { score: number; label: string } {
  const r = Math.hypot(x, y);
  if (r <= 6.35 / 170) return { score: 50, label: '불스아이' };
  if (r <= 15.9 / 170) return { score: 25, label: '불' };
  if (r > 1) return { score: 0, label: '빗나감' };
  const ang = (Math.atan2(x, y) * 180 / Math.PI + 360 + 9) % 360; // 위쪽(20)부터 시계 방향
  const n = DART_ORDER[Math.floor(ang / 18)]!;
  if (r >= 162 / 170) return { score: n * 2, label: `더블 ${n}` };
  if (r >= 99 / 170 && r <= 107 / 170) return { score: n * 3, label: `트리플 ${n}` };
  return { score: n, label: String(n) };
}

/** 2048: 한 줄을 왼쪽으로 밀기. [새 줄, 얻은 점수] */
export function slideRow(row: number[]): [number[], number] {
  const v = row.filter((x) => x); const out: number[] = []; let gain = 0;
  for (let i = 0; i < v.length; i++) { if (v[i] === v[i + 1]) { out.push(v[i]! * 2); gain += v[i]! * 2; i++; } else out.push(v[i]!); }
  while (out.length < row.length) out.push(0);
  return [out, gain];
}
/** 2048: 판 전체 밀기 (dir 0=왼 1=위 2=오른 3=아래). 바뀌지 않으면 moved=false */
export function slide(b: number[][], dir: 0 | 1 | 2 | 3): { board: number[][]; gain: number; moved: boolean } {
  const n = b.length; let gain = 0;
  const get = (i: number, j: number) => dir === 0 ? b[i]![j]! : dir === 2 ? b[i]![n - 1 - j]! : dir === 1 ? b[j]![i]! : b[n - 1 - j]![i]!;
  const nb = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    const [r, g] = slideRow(Array.from({ length: n }, (_, j) => get(i, j))); gain += g;
    r.forEach((v, j) => { if (dir === 0) nb[i]![j] = v; else if (dir === 2) nb[i]![n - 1 - j] = v; else if (dir === 1) nb[j]![i] = v; else nb[n - 1 - j]![i] = v; });
  }
  return { board: nb, gain, moved: nb.some((r, i) => r.some((v, j) => v !== b[i]![j])) };
}

/** 요트 주사위: 족보별 점수 */
export const YACHT_CATS = ['1', '2', '3', '4', '5', '6', '초이스', '포카드', '풀하우스', '스몰 스트레이트', '라지 스트레이트', '요트'] as const;
export function yachtScore(d: number[], cat: number): number {
  const cnt = [0, 0, 0, 0, 0, 0, 0]; d.forEach((v) => cnt[v]!++); const sum = d.reduce((a, b) => a + b, 0);
  const has = (s: number[]) => s.every((v) => cnt[v]! > 0);
  if (cat < 6) return cnt[cat + 1]! * (cat + 1);
  switch (cat) {
    case 6: return sum;
    case 7: return cnt.some((x) => x >= 4) ? sum : 0;
    case 8: return (cnt.includes(3) && cnt.includes(2)) || cnt.includes(5) ? sum : 0;
    case 9: return has([1, 2, 3, 4]) || has([2, 3, 4, 5]) || has([3, 4, 5, 6]) ? 15 : 0;
    case 10: return has([1, 2, 3, 4, 5]) || has([2, 3, 4, 5, 6]) ? 30 : 0;
    default: return cnt.includes(5) ? 50 : 0;
  }
}
/** 1~6 윗칸 합이 63 이상이면 보너스 35 */
export const yachtBonus = (sc: (number | null)[]) => sc.slice(0, 6).reduce<number>((a, b) => a + (b ?? 0), 0) >= 63 ? 35 : 0;

/** 네모 로직 줄 힌트 (연속 칸 길이 목록) */
export const nonoClue = (line: number[]) => { const out: number[] = []; let k = 0; for (const v of line) { if (v) k++; else if (k) { out.push(k); k = 0; } } if (k) out.push(k); return out.length ? out : [0]; };

/** 솔리테어(클론다이크)·프리셀 공통: 카드 r 0..12(A..K), s 0..3(♠♥♦♣) */
export const isRed = (s: number) => s === 1 || s === 2;
/** 내림차순·색 번갈아 쌓기 가능? */
export const canStack = (top: { r: number; s: number } | undefined, c: { r: number; s: number }) => top ? top.r === c.r + 1 && isRed(top.s) !== isRed(c.s) : c.r === 12;
/** 짝맞춤 자리(A부터 같은 무늬 오름차순) 가능? */
export const canFound = (top: { r: number; s: number } | undefined, c: { r: number; s: number }) => top ? top.s === c.s && c.r === top.r + 1 : c.r === 0;

/**
 * 화질 자동 조절. 0단계가 가장 좋고, 프레임이 밀리면 한 단계씩 낮춘다. 낮춰도 빨라지지 않으면(절전 모드 30fps 등) 되돌리고 멈춘다.
 * 화질이 오르락내리락하지 않도록 다시 올리지는 않는다.
 */
export function qualityGovernor(last: number) {
  let level = 0, prev = 0, n = 0, sum = 0, fixed = false;
  return {
    get level() { return level; },
    /** 프레임 간격(ms)을 넣는다. 단계가 바뀌면 true */
    push(ms: number): boolean {
      if (fixed || ms > 250) return false; // 탭 전환 같은 긴 멈춤은 세지 않음
      sum += ms; if (++n < 45) return false;
      const avg = sum / n; n = sum = 0;
      if (prev && avg > prev * 0.92) { fixed = true; level--; return true; }
      prev = 0; if (avg < 21) return false;
      if (level >= last) { fixed = true; return false; }
      prev = avg; level++; return true;
    },
  };
}
