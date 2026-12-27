/** 화분 그림. 모두 직접 그린 도형이고 색은 life.css의 변수(--lf-*)만 쓴다. 칸 크기 100 x 120, 흙은 y 86 */
import { svg } from '../ui/dom.ts';
import { PLANTS, STEP_NAMES, type PlantKind } from './habits.ts';
import { tr } from '../ui/dom.ts';

const c = (name: string) => `var(--lf-${name})`;
const path = (d: string, fill: string, more: Record<string, string | number> = {}) => svg('path', { d, fill, ...more });
const oval = (cx: number, cy: number, rx: number, ry: number, fill: string, turn = 0) => svg('ellipse', { cx, cy, rx, ry, fill, ...(turn && { transform: `rotate(${turn} ${cx} ${cy})` }) });
const line = (d: string, w = 3, color = 'stem') => svg('path', { d, fill: 'none', stroke: c(color), 'stroke-width': w, 'stroke-linecap': 'round' });
/** (x, y)에서 자라 turn도로 기운 잎 한 장 */
const leaf = (x: number, y: number, len: number, wide: number, turn: number, color = 'leaf') => svg('g', { transform: `translate(${x} ${y}) rotate(${turn})` },
  path(`M0 0C${wide} ${-len * .25} ${wide} ${-len * .75} 0 ${-len}C${-wide} ${-len * .75} ${-wide} ${-len * .25} 0 0Z`, c(color)), svg('path', { d: `M0 -2V${-len * .8}`, stroke: c('vein'), 'stroke-width': 1, fill: 'none' }));
const petals = (cx: number, cy: number, n: number, far: number, rx: number, ry: number, color: string) => Array.from({ length: n }, (_, i) => oval(cx, cy - far, rx, ry, c(color), 0)).map((el, i) => { el.setAttribute('transform', `rotate(${i * 360 / n} ${cx} ${cy})`); return el; });

type Draw = (stage: 2 | 3 | 4, many: number) => SVGElement[];
/** 몬스테라 잎: 가장자리가 갈라진 하트 */
const split = (x: number, y: number, s: number, turn: number, color = 'leaf') => svg('g', { transform: `translate(${x} ${y}) rotate(${turn}) scale(${s})` },
  path('M0 0C-6 5 -17 3 -19 -7L-11 -8L-20 -12C-20 -17 -18 -21 -15 -24L-8 -18L-12 -27C-9 -31 -4 -34 0 -37C4 -34 9 -31 12 -27L8 -18L15 -24C18 -21 20 -17 20 -12L11 -8L19 -7C17 3 6 5 0 0Z', c(color)), svg('path', { d: 'M0 -1V-32', stroke: c('vein'), 'stroke-width': 1.4, fill: 'none' }));
const DRAW: Record<PlantKind, Draw> = {
  sunflower: (s, many) => { const top = s === 2 ? 48 : 34, head = (x: number, y: number, k: number) => svg('g', { transform: `translate(${x} ${y}) scale(${k})` }, ...petals(0, 0, 14, 13, 3.6, 8, 'sun'), oval(0, 0, 9.5, 9.5, c('seed')), oval(0, 0, 5, 5, c('soil')));
    return [line(`M50 86V${top}`, 4), leaf(50, 74, 24, 11, -64), leaf(50, 66, 24, 11, 62), leaf(50, 56, 17, 8, -58), ...(s === 2 ? [leaf(50, 50, 16, 7, 0, 'leaf2')] : s === 3 ? [oval(50, 30, 9, 10, c('leaf')), oval(50, 26, 5, 5, c('sun'))] : [...(many > 1 ? [line('M50 62Q64 58 70 48', 3), head(71, 46, .55)] : []), ...(many > 2 ? [line('M50 68Q36 62 30 54', 3), head(29, 52, .5)] : []), head(50, 30, 1)])]; },
  tulip: (s, many) => { const cup = (x: number, y: number, k: number, color: string) => svg('g', { transform: `translate(${x} ${y}) scale(${k})` }, path('M-11 -20L-5 -13L0 -22L5 -13L11 -20C14 -8 9 0 0 0C-9 0 -14 -8 -11 -20Z', c(color)), path('M0 -22L5 -13C7 -6 4 -1 0 0C-4 -1 -7 -6 -5 -13Z', c(`${color}2`)));
    return [...(s === 2 ? [] : [line('M50 86V46', 4)]), path('M48 87C26 78 24 58 30 40C40 52 50 68 50 87Z', c('leaf')), path('M52 87C74 78 77 62 72 46C61 56 51 70 51 87Z', c('leaf2')), ...(s === 2 ? [path('M50 87C44 70 46 56 50 46C54 56 56 70 50 87Z', c('leaf'))] : s === 3 ? [oval(50, 40, 6, 9, c('leaf')), oval(50, 36, 4, 6, c('rose'))] : [...(many > 1 ? [line('M52 86Q66 66 68 56', 3), cup(68, 57, .75, 'sun')] : []), ...(many > 2 ? [line('M48 86Q34 66 32 58', 3), cup(32, 59, .75, 'rose')] : []), cup(50, 47, 1.1, 'rose')])]; },
  cactus: (s, many) => { const h = s === 2 ? 34 : 46, y = 88 - h, body = (x: number, y0: number, w: number, hh: number) => svg('rect', { x: x - w / 2, y: y0, width: w, height: hh, rx: w / 2, fill: c('cactus') }), bloom = (x: number, y0: number, k = 1) => svg('g', { transform: `translate(${x} ${y0}) scale(${k})` }, ...petals(0, 0, 7, 5, 2.8, 5, 'rose'), oval(0, 0, 3, 3, c('sun')));
    return [...(s > 2 ? [path('M61 70H70Q74 70 74 64V56', 'none', { stroke: c('cactus'), 'stroke-width': 9, 'stroke-linecap': 'round' }), path('M39 74H32Q28 74 28 68V63', 'none', { stroke: c('cactus'), 'stroke-width': 8, 'stroke-linecap': 'round' })] : []), body(50, y, 26, h + 6),
      ...[43, 50, 57].map((x) => svg('path', { d: `M${x} ${y + 10}V84`, stroke: c('vein'), 'stroke-width': 1.6, 'stroke-dasharray': '1 6', 'stroke-linecap': 'round', fill: 'none' })), ...(s === 3 ? [oval(50, y, 4, 5, c('rose'))] : s === 4 ? [bloom(50, y - 1, 1.1), ...(many > 1 ? [bloom(74, 51, .8)] : []), ...(many > 2 ? [bloom(28, 58, .7)] : [])] : [])]; },
  monstera: (s, many) => [line('M50 87Q48 70 34 62', 3), line('M50 87Q54 66 68 56', 3), ...(s > 2 ? [line('M50 87Q50 60 47 44', 3)] : []), split(33, 64, .72, -46), split(68, 58, .8, 40, 'leaf2'), ...(s > 2 ? [split(47, 47, .92, -6)] : []), ...(s === 4 ? [line('M50 87Q66 84 78 76', 3), split(78, 77, .55, 74), ...(many > 1 ? [split(30, 86, .5, -84, 'leaf2')] : [])] : [])],
  lavender: (s, many) => { const stems = s === 2 ? [[-14, 58], [0, 52], [14, 58]] : [[-22, 48], [-11, 38], [0, 32], [11, 38], [22, 48], ...(s === 4 && many > 1 ? [[-31, 60], [31, 60]] : [])];
    return [leaf(50, 87, 26, 4, -50), leaf(50, 87, 26, 4, 50, 'leaf2'), ...stems.flatMap(([dx, y]) => [line(`M50 87Q${50 + dx! * .4} 70 ${50 + dx!} ${y}`, 2.4), ...(s === 2 ? [leaf(50 + dx!, y! + 6, 12, 3, dx! * 1.6)] : Array.from({ length: s === 3 ? 3 : 5 }, (_, i) => svg('g', {}, oval(50 + dx! - 2.6, y! + 10 - i * 5, 3, 2.7, c(s === 3 ? 'leaf' : 'violet')), oval(50 + dx! + 2.6, y! + 8 - i * 5, 3, 2.7, c(s === 3 ? 'violet' : 'violet2')))))])]; },
  tomato: (s, many) => { const top = s === 2 ? 48 : 30, bush = (x: number, y: number, k: number) => svg('g', { transform: `translate(${x} ${y}) scale(${k})` }, leaf(0, 0, 17, 7, -60), leaf(0, 0, 17, 7, 60, 'leaf2'), leaf(0, 0, 19, 8, 0)), fruit = (x: number, y: number, color: string) => svg('g', {}, oval(x, y, 6, 6, c(color)), path(`M${x - 4} ${y - 5}L${x} ${y - 3}L${x + 4} ${y - 5}L${x} ${y - 8}Z`, c('stem')), oval(x - 2, y - 1.5, 1.4, 1.4, c('cream')));
    return [svg('path', { d: 'M56 88V22', stroke: c('wood'), 'stroke-width': 3, 'stroke-linecap': 'round' }), line(`M50 87Q46 66 52 ${top}`, 3.4), bush(38, 74, .9), bush(66, 66, .9), bush(52, top + 6, .95), ...(s > 2 ? [bush(37, 52, .8)] : []), ...(s === 3 ? [...petals(68, 72, 5, 3.4, 2, 3.4, 'sun'), ...petals(36, 60, 5, 3.4, 2, 3.4, 'sun')] : s === 4 ? [fruit(66, 74, 'tomato'), fruit(36, 62, 'tomato'), fruit(58, 50, many > 1 ? 'tomato' : 'sun'), ...(many > 2 ? [fruit(44, 78, 'tomato')] : [])] : [])]; },
};
const POTS: Record<PlantKind, string> = { sunflower: 'pot1', tulip: 'pot2', cactus: 'pot3', monstera: 'pot2', lavender: 'pot1', tomato: 'pot3' };

/** stage 0~4. many: 꽃이나 열매가 얼마나 달렸는지(1~3). dry면 고개를 숙인다(색과 기울기는 css) */
export function plantArt(kind: PlantKind, stage: number, o: { many?: number; dry?: boolean } = {}): SVGElement {
  const s = Math.min(4, Math.max(0, stage)), pot = POTS[kind];
  const grown = s === 0 ? [path('M42 87Q50 79 58 87Z', c('soil2')), oval(50, 82, 3, 4, c('seed'), 20)] : s === 1 ? [line('M50 87V74', 3), leaf(50, 76, 15, 6, -52), leaf(50, 76, 15, 6, 52, 'leaf2')] : DRAW[kind](s as 2 | 3 | 4, o.many ?? 1);
  return svg('svg', { viewBox: '0 0 100 120', class: `lf-plant${o.dry ? ' is-dry' : ''}`, role: 'img', 'aria-label': `${tr(PLANTS[kind])} ${tr(STEP_NAMES[s]!)}${o.dry ? `, ${tr('물이 필요해요')}` : ''}` },
    path('M31 88H69L65 116Q64.5 118 62 118H38Q35.5 118 35 116Z', c(pot)), oval(50, 88, 18, 3.5, c('soil')), svg('g', { class: 'lf-grown' }, ...grown), path('M29 85H71V92Q71 94 69 94H31Q29 94 29 92Z', c(`${pot}r`)));
}
