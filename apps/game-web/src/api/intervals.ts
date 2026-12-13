/** 구간을 병합 저장하고 새로 인정된 길이(ms)를 돌려준다. 이미 인정된 구간은 다시 세지 않는다. */
export function addInterval(list: [number, number][], start: number, end: number): number {
  if (end <= start) return 0;
  const before = covered(list);
  list.push([start, end]);
  list.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of list) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  list.splice(0, list.length, ...merged);
  return covered(list) - before;
}
export const covered = (list: [number, number][]) => list.reduce((a, [s, e]) => a + (e - s), 0);
