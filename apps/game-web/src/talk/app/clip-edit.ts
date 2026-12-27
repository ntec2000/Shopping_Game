/** 짧은 영상 편집의 계산: 쓸 구간, 자막, 줄 나누기. 그리고 녹화하는 일은 pages/video-edit.ts */
export const CAP_MAX = 12, CAP_LEN = 60, CLIP_MIN = 1;
export interface Cap { from: number; to: number; text: string }
export type CapSpot = 'top' | 'mid' | 'low';
const cut = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), r1 = (v: number) => Math.round(v * 10) / 10;
/** 시작과 끝 가운데 하나를 옮긴다. 1초보다 짧거나 max초보다 길면 다른 쪽이 따라온다 */
export function span(dur: number, max: number, from: number, to: number, moved: 'from' | 'to'): [number, number] {
  let a = cut(r1(from), 0, Math.max(0, dur - CLIP_MIN)), b = cut(r1(to), Math.min(dur, CLIP_MIN), dur);
  if (moved === 'from') b = cut(b, Math.min(dur, a + CLIP_MIN), Math.min(dur, a + max)); else a = cut(a, Math.max(0, b - max), Math.max(0, b - CLIP_MIN));
  return [r1(a), Math.min(dur, r1(b))];
}
export const capAt = (caps: readonly Cap[], t: number) => caps.filter((c) => t >= c.from && t < c.to && c.text.trim());
/** 새 자막은 지금 장면부터 3초, 다음 자막이 있으면 그 앞까지 */
export function newCap(caps: readonly Cap[], t: number, end: number, text = ''): Cap {
  const next = caps.filter((c) => c.from > t + .1).sort((a, b) => a.from - b.from)[0], from = r1(Math.min(t, Math.max(0, end - .5)));
  return { from, to: r1(Math.max(from + .5, Math.min(end, from + 3, next?.from ?? end))), text };
}
/** 폭에 맞게 줄을 나눈다. 띄어쓰기에서 먼저 나누고, 긴 낱말은 글자에서. 세 줄까지 */
export function wrap(text: string, width: (s: string) => number, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const word of text.trim().split(/\s+/)) {
    if (line && width(`${line} ${word}`) <= max) { line += ` ${word}`; continue; }
    if (line) out.push(line); line = '';
    for (const ch of word) { if (line && width(line + ch) > max) { out.push(line); line = ch; } else line += ch; }
  }
  if (line) out.push(line); return out.slice(0, 3);
}
/** 배경음악 크기: 끝 1초는 서서히 작게 */
export const fade = (t: number, len: number) => cut(len - t, 0, 1);
