/** 까까바톡 활동 계급: 이등병~대장 19단계. 기준은 서버(Config rank)가 정하고 관리자가 바꿀 수 있다. 아래 숫자는 처음 값.
 *  계급장은 직접 그린다: 까까바 쇼핑백 모양 메달 위에 줄(병), 꺾쇠(부사관), 깎은 보석(준사관·위관), 여덟 잎 꽃(영관), 깎은 별(장군). 묶음마다 백 색이 다르다 */
import { svg } from './dom.ts';

export const RANKS: readonly [name: string, from: number, bonus: number][] = [
  ['이등병', 0, 0], ['일등병', 10_000, 10], ['상등병', 20_000, 20], ['병장', 30_000, 30], ['하사', 50_000, 200], ['중사', 60_000, 300], ['상사', 70_000, 500], ['원사', 80_000, 600], ['준위', 100_000, 700],
  ['소위', 120_000, 200], ['중위', 130_000, 200], ['대위', 150_000, 300], ['소령', 170_000, 300], ['중령', 180_000, 400], ['대령', 200_000, 500], ['준장', 230_000, 700], ['소장', 250_000, 800], ['중장', 280_000, 1_000], ['대장', 300_000, 1_500],
];

type Tone = readonly [bag: string, side: string, light: string, mid: string, dark: string];
const GOLD = ['rgb(255 236 170)', 'rgb(250 200 82)', 'rgb(214 148 34)'] as const, SILVER = ['rgb(255 255 255)', 'rgb(214 222 226)', 'rgb(158 172 180)'] as const;
const TONES: readonly Tone[] = [
  ['rgb(92 107 58)', 'rgb(70 83 42)', 'rgb(250 246 226)', 'rgb(236 229 196)', 'rgb(206 197 154)'], // 병: 올리브
  ['rgb(122 66 28)', 'rgb(94 48 18)', ...GOLD], // 부사관·준사관: 밤색에 금
  ['rgb(20 104 96)', 'rgb(12 78 72)', ...SILVER], // 위관: 청록에 은
  ['rgb(104 60 160)', 'rgb(80 42 128)', ...SILVER], // 영관: 보라에 은
  ['rgb(34 34 38)', 'rgb(14 14 16)', ...GOLD], // 장군: 검정에 금
];
const p = (d: string, fill: string) => svg('path', { d, fill }), f = (n: number) => n.toFixed(2);
/** 가운데에서 위 꼭짓점으로 갈라 밝은 면과 어두운 면을 번갈아: 깎은 별 */
const star = (x: number, y: number, r: number, [, , a, b, c]: Tone) => {
  const at = (k: number) => { const q = k % 2 ? r * .46 : r, t = Math.PI / 5 * k - Math.PI / 2; return `${f(x + q * Math.cos(t))} ${f(y + q * Math.sin(t))}`; };
  return Array.from({ length: 10 }, (_, k) => p(`M${f(x)} ${f(y)}L${at(k)}L${at(k + 1)}Z`, k === 9 ? a : k % 2 ? b : k === 4 ? b : c));
};
const gem = (x: number, y: number, w: number, hh: number, [, , a, b, c]: Tone) => [p(`M${x} ${y - hh}L${x} ${y}L${x - w} ${y}Z`, a), p(`M${x} ${y - hh}L${x} ${y}L${x + w} ${y}Z`, b), p(`M${x} ${y + hh}L${x} ${y}L${x - w} ${y}Z`, b), p(`M${x} ${y + hh}L${x} ${y}L${x + w} ${y}Z`, c)];
const flower = (x: number, y: number, r: number, [bag, , a, b, c]: Tone) => [...Array.from({ length: 8 }, (_, k) => svg('ellipse', { cx: x, cy: f(y - r * .6), rx: f(r * .23), ry: f(r * .42), fill: k % 2 ? b : a, transform: `rotate(${k * 45} ${x} ${y})` })), svg('circle', { cx: x, cy: y, r: f(r * .24), fill: c }), svg('circle', { cx: x, cy: y, r: f(r * .1), fill: bag })];
/** 하나는 가운데, 둘은 나란히, 셋은 위 하나 아래 둘, 넷은 두 줄 */
const spots = (n: number): readonly [number, number][] => n === 1 ? [[24, 28]] : n === 2 ? [[15.200, 28], [32.800, 28]] : n === 3 ? [[24, 20.500], [15.200, 35], [32.800, 35]] : [[15, 20], [33, 20], [15, 36], [33, 36]];

/** small: 이름 옆 작은 그림(손잡이 없이 백만). 아니면 진급 축하와 계급 카드의 큰 그림 */
export function insignia(i: number, small = false): SVGElement {
  const g = i < 4 ? 0 : i < 9 ? 1 : i < 12 ? 2 : i < 15 ? 3 : 4, t = TONES[g]!, [bag, side, a, b, c] = t, art: SVGElement[] = [];
  if (i < 4) for (let k = 0; k <= i; k++) { const y = 28 - (i * 7.2) / 2 + k * 7.2; art.push(svg('rect', { x: 11, y: f(y - 2.4), width: 26, height: 4.8, rx: 1.4, fill: a }), svg('rect', { x: 11, y: f(y + .6), width: 26, height: 1.8, rx: .9, fill: c })); }
  else if (i < 8) {
    const n = Math.min(3, i - 3), top = i === 7 ? 24.5 : 28 - (n - 1) * 3.8 - 3.5;
    for (let k = 0; k < n; k++) { const y = top + k * (i === 7 ? 6.6 : 7.6); art.push(p(`M10 ${f(y - 2.5)}L24 ${f(y + 5)}L24 ${f(y + 10)}L10 ${f(y + 2.5)}Z`, a), p(`M38 ${f(y - 2.5)}L24 ${f(y + 5)}L24 ${f(y + 10)}L38 ${f(y + 2.5)}Z`, b)); }
    if (i === 7) { const all = art.splice(0); all.push(...star(24, 19, 6.8, t)); art.push(svg('g', { transform: 'translate(3.600 2.600) scale(.85)' }, ...all)); }
  }
  else if (i < 12) { const n = i === 8 ? 1 : i - 8, w = [0, 9, 7.200, 5.300][n]!; for (let k = 0; k < n; k++) art.push(...gem(24 + (k - (n - 1) / 2) * (w * 2 + .8), 28, w, [0, 15, 14, 13.500][n]!, t)); }
  else if (i < 15) { const n = i - 11; for (const [x, y] of spots(n)) art.push(...flower(x, y, [0, 15, 9, 8][n]!, t)); }
  else { const n = i - 14; for (const [x, y] of spots(n)) art.push(...star(x, n === 1 ? 29 : y + .8, [0, 15, 9.400, 8.600, 8.600][n]!, t)); }
  return svg('svg', { viewBox: small ? '4 10 40 37' : '0 0 48 48', class: small ? 'nmk-rank' : 'rk-mark', 'aria-hidden': 'true' },
    ...(small ? [] : [svg('path', { d: 'M16 13V9.500a8 8 0 0 1 16 0V13', fill: 'none', stroke: side, 'stroke-width': 3, 'stroke-linecap': 'round' })]),
    svg('rect', { x: 4, y: 11, width: 40, height: 36, rx: 9, fill: side }), svg('rect', { x: 4, y: 10, width: 40, height: 35, rx: 9, fill: bag }), ...(g === 4 ? [svg('rect', { x: 5, y: 11, width: 38, height: 33, rx: 8, fill: 'none', stroke: c, 'stroke-width': 1.6 })] : []), ...art);
}
