/** 윷놀이 규칙(화면 없음). 말판: 바깥 0~19(0이 출발·도착 모서리, 5·10·15가 모서리), 지름길 20·21→가운데 22→23·24→15, 25·26→22→27·28→도착.
 *  모서리 5에 멈췄다 떠나면 20쪽, 10에서 떠나면 25쪽, 가운데 22에서 떠나면 27쪽으로 간다. 도착점을 지나면 난다(집 규칙: 0에 닿아도 남). 빽도는 없다 */
export const HOME = -1, DONE = 100;
export type Throw = 1 | 2 | 3 | 4 | 5; // 도 개 걸 윷 모
export const THROW_NAME = ['', '도', '개', '걸', '윷', '모'] as const;
/** 앞면(평평한 면) 개수로: 0개=모, 1=도, 2=개, 3=걸, 4=윷 */
export const throwOf = (flats: number): Throw => (flats === 0 ? 5 : flats) as Throw;
export const again = (t: Throw) => t >= 4;

/** 지금 자리에서 앞으로 갈 칸들(마지막은 DONE) */
export function pathFrom(pos: number): number[] {
  const outer = (from: number) => [...Array.from({ length: 19 - from }, (_, i) => from + 1 + i), DONE];
  if (pos === HOME) return outer(0);
  if (pos === 5) return [20, 21, 22, 23, 24, 15, ...outer(15)];
  if (pos === 10) return [25, 26, 22, 27, 28, DONE];
  if (pos === 22) return [27, 28, DONE];
  if (pos === 20) return [21, 22, 23, 24, 15, ...outer(15)];
  if (pos === 21) return [22, 23, 24, 15, ...outer(15)];
  if (pos === 23) return [24, 15, ...outer(15)];
  if (pos === 24) return [15, ...outer(15)];
  if (pos === 25) return [26, 22, 27, 28, DONE];
  if (pos === 26) return [22, 27, 28, DONE];
  if (pos === 27) return [28, DONE];
  if (pos === 28) return [DONE];
  return outer(pos);
}
export const landAt = (pos: number, t: Throw) => { const p = pathFrom(pos); return p[Math.min(t, p.length) - 1]!; };

export interface State { pieces: [number[], number[]] }
export const newGame = (n = 4): State => ({ pieces: [Array<number>(n).fill(HOME), Array<number>(n).fill(HOME)] });
/** 말 하나(같은 칸에 업힌 말까지)를 옮긴다. 잡으면 caught=true(한 번 더 던짐) */
export function move(s: State, who: 0 | 1, i: number, t: Throw): { s: State; caught: boolean } {
  const mine = [...s.pieces[who]], from = mine[i]!; if (from === DONE) throw new Error('done');
  const to = landAt(from, t), group = from === HOME ? [i] : mine.flatMap((p, k) => (p === from ? [k] : []));
  for (const k of group) mine[k] = to;
  const theirs = s.pieces[who === 0 ? 1 : 0], caught = to !== DONE && theirs.includes(to), left = caught ? theirs.map((p) => (p === to ? HOME : p)) : [...theirs];
  return { s: { pieces: (who === 0 ? [mine, left] : [left, mine]) as State['pieces'] }, caught };
}
export const won = (s: State, who: 0 | 1) => s.pieces[who].every((p) => p === DONE);
/** 옮길 수 있는 말: 같은 칸(집 포함)의 말은 하나로 친다 */
export const choices = (s: State, who: 0 | 1) => { const seen = new Set<number>(); return s.pieces[who].flatMap((p, i) => (p === DONE || seen.has(p) ? [] : (seen.add(p), [i]))); };
/** 컴퓨터: 잡기 > 나기 > 지름길 모서리 > 앞선 말 */
export function pick(s: State, who: 0 | 1, t: Throw): number {
  const theirs = s.pieces[who === 0 ? 1 : 0];
  const score = (i: number) => { const from = s.pieces[who][i]!, to = landAt(from, t); return (to !== DONE && theirs.includes(to) ? 1000 : 0) + (to === DONE ? 500 : 0) + ([5, 10, 22].includes(to) ? 200 : 0) + (from === HOME ? 0 : 50 + (to === DONE ? 0 : to)); };
  return choices(s, who).sort((a, b) => score(b) - score(a))[0]!;
}
