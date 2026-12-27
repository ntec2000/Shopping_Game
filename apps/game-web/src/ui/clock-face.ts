/** 바늘 시계 그림: 직접 그린 SVG. 색은 clock-face.css의 모양(은색·검정·연두)이 정한다 */
import { svg } from './dom.ts';
import './clock-face.css';

export const FACES = [['steel', '은색'], ['black', '검정'], ['lime', '연두']] as const;
export type Face = typeof FACES[number][0];
/** 눈금 60개를 두 갈래(시, 분)로 한 번에 그린다 */
const ticks = (hour: boolean) => Array.from({ length: 60 }, (_, i) => i).filter((i) => (i % 5 === 0) === hour).map((i) => { const a = i * Math.PI / 30, r = hour ? 37 : 40.5, p = (k: number) => `${(50 + Math.sin(a) * k).toFixed(2)} ${(50 - Math.cos(a) * k).toFixed(2)}`; return `M${p(r)}L${p(43)}`; }).join('');
const HOUR = ticks(true), MIN = ticks(false);

/** 시·분·초를 넣으면 바늘이 돈다. 시각은 옆의 글자로도 보이므로 그림은 읽어 주지 않는다 */
export function clockFace(): { el: SVGElement; turn: (h: number, m: number, s: number) => void } {
  const hand = (cls: string, d: string) => svg('path', { class: cls, d }), hh = hand('cf-h', 'M48 56L50 25L52 56Z'), mm = hand('cf-m', 'M48.4 58L50 13L51.6 58Z'), ss = hand('cf-s', 'M50 61V13'), spin = (e: SVGElement, deg: number) => e.setAttribute('transform', `rotate(${deg.toFixed(2)} 50 50)`);
  const num = (t: string, x: number, y: number) => { const e = svg('text', { x, y, 'text-anchor': 'middle' }); e.textContent = t; return e; };
  const el = svg('svg', { viewBox: '0 0 100 100', class: 'cf', 'aria-hidden': 'true' }, svg('circle', { class: 'cf-rim', cx: 50, cy: 50, r: 48.5 }), svg('circle', { class: 'cf-in', cx: 50, cy: 50, r: 45 }), svg('path', { class: 'cf-t', d: HOUR, 'stroke-width': 1.8 }), svg('path', { class: 'cf-t', d: MIN, 'stroke-width': .7 }), num('12', 50, 24), num('3', 80, 53), num('6', 50, 82.5), num('9', 20, 53), hh, mm, ss, svg('circle', { class: 'cf-dot', cx: 50, cy: 50, r: 2.4 }));
  return { el, turn: (h, m, s) => { spin(hh, h % 12 * 30 + m / 2); spin(mm, m * 6 + s / 10); spin(ss, s * 6); } };
}
