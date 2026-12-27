/** 펫 그림. 직접 그린 도형이고 색은 life.css의 변수(--pt-*)만 쓴다. 칸 크기 200 x 200 */
import { svg, tr } from '../ui/dom.ts';
import { CARES, PETS, STAGES, needOf, stageOf, typeOf, type Care, type Need, type Pet, type PetKind } from './pet.ts';

const c = (n: string) => `var(--pt-${n})`;
const el = (tag: string, a: Record<string, string | number>, ...k: SVGElement[]) => svg(tag, a, ...k);
const path = (d: string, fill: string, more: Record<string, string | number> = {}) => el('path', { d, fill, ...more });
const oval = (cx: number, cy: number, rx: number, ry: number, fill: string) => el('ellipse', { cx, cy, rx, ry, fill });
const ink = (d: string, w = 3.4) => path(d, 'none', { stroke: c('line'), 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

export type Look = Need | 'happy' | 'eat';
/** 표정: 눈과 입. 눈은 깜빡이도록 묶어 둔다 */
function face(look: Look, beak: boolean): SVGElement[] {
  const shut = look === 'asleep' || look === 'happy' || look === 'eat', low = look === 'sick' || look === 'energy', sad = look === 'food' || look === 'mood' || look === 'clean' || look === 'sick';
  const eyes = shut ? [ink(look === 'asleep' ? 'M72 88Q79 94 86 88' : 'M72 91Q79 83 86 91'), ink(look === 'asleep' ? 'M114 88Q121 94 128 88' : 'M114 91Q121 83 128 91')]
    : [79, 121].flatMap((x) => [oval(x, 89, 6.4, low ? 4.6 : 7.6, c('line')), oval(x + 2.2, low ? 87.5 : 86, 2.2, 2.2, c('shine')), ...(low ? [ink(`M${x - 8} 84H${x + 8}`, 3)] : [])]);
  const mouth = look === 'eat' ? [oval(100, 106, 7, 8, c('mouth'))] : look === 'happy' ? [path('M90 101Q100 118 110 101Z', c('mouth'))] : sad ? [ink('M93 109Q100 103 107 109')] : [ink('M92 103Q96 109 100 103Q104 109 108 103')];
  return [el('g', { class: shut ? '' : 'pt-blink' }, ...eyes), oval(66, 102, 7.5, 4.6, c('blush')), oval(134, 102, 7.5, 4.6, c('blush')), ...(beak ? [look === 'eat' || look === 'happy' ? path('M90 97H110L100 113Z', c('mouth')) : path('M91 98Q100 92 109 98L100 107Z', c('beak')), ...(look === 'eat' || look === 'happy' ? [path('M89 98Q100 90 111 98Z', c('beak'))] : [])] : [path('M96 97H104L100 101.500Z', c('nose')), ...mouth])];
}
function body(kind: PetKind, look: Look): SVGElement[] {
  const f = c(kind), d = c(`${kind}2`), belly = c('belly');
  if (kind === 'bird') return [path('M100 42Q96 28 106 24Q104 32 112 32Q106 36 104 44Z', d), oval(88, 176, 11, 5, c('beak')), oval(114, 176, 11, 5, c('beak')), path('M100 40C142 40 154 78 156 112C158 150 134 174 100 174C66 174 42 150 44 112C46 78 58 40 100 40Z', f), oval(100, 140, 34, 28, belly), el('g', { class: 'pt-wing' }, path('M48 112Q32 128 42 148Q58 144 58 122Z', d)), path('M152 112Q168 128 158 148Q142 144 142 122Z', d), ...face(look, true)];
  const ears = kind === 'cat' ? [path('M56 62L52 26Q53 22 58 25L86 46Z', f), path('M144 62L148 26Q147 22 142 25L114 46Z', f), path('M62 52L60 35L74 46Z', c('ear')), path('M138 52L140 35L126 46Z', c('ear'))] : [];
  const flop = kind === 'dog' ? [el('g', { class: 'pt-ear' }, path('M58 50C36 48 30 72 34 98C36 110 52 108 56 96Z', d)), path('M142 50C164 48 170 72 166 98C164 110 148 108 144 96Z', d)] : [];
  const tail = kind === 'cat' ? path('M136 160Q170 158 164 128Q162 118 170 114', 'none', { stroke: f, 'stroke-width': 13, 'stroke-linecap': 'round' }) : path('M138 152Q160 146 158 126', 'none', { stroke: d, 'stroke-width': 14, 'stroke-linecap': 'round' });
  const marks = kind === 'cat' ? [ink('M100 44V56', 5), ink('M88 46V55', 5), ink('M112 46V55', 5)].map((x) => { x.setAttribute('stroke', d); return x; }) : [path('M108 60C130 54 144 76 138 98C132 112 110 104 106 92C102 80 100 64 108 60Z', c('patch'))];
  return [el('g', { class: 'pt-tail' }, tail), ...ears, path('M100 108C132 108 144 132 144 156C144 172 130 176 100 176C70 176 56 172 56 156C56 132 68 108 100 108Z', f), oval(100, 152, 25, 21, belly), oval(80, 173, 13, 7, f), oval(120, 173, 13, 7, f), path('M100 40C138 40 156 62 156 88C156 114 134 128 100 128C66 128 44 114 44 88C44 62 62 40 100 40Z', f), ...marks, ...flop, ...(kind === 'dog' ? [oval(100, 106, 20, 14, belly)] : []), ...face(look, false), ...(kind === 'cat' ? [ink('M50 94L34 91', 2), ink('M50 101L35 104', 2), ink('M150 94L166 91', 2), ink('M150 101L165 104', 2)] : [])];
}
/** 어른이 되면 성격에 맞는 것을 하나 걸친다 */
const WEAR: Record<Care, () => SVGElement[]> = {
  food: () => [path('M64 126Q100 146 136 126L130 138Q100 156 70 138Z', c('cloth')), path('M92 140L108 140L100 160Z', c('cloth'))],
  play: () => [path('M56 58Q100 22 144 58L144 66Q100 44 56 66Z', c('cloth')), path('M140 56L166 60Q168 66 144 66Z', c('cloth'))],
  wash: () => [path('M100 132L82 122V144Z', c('cloth')), path('M100 132L118 122V144Z', c('cloth')), oval(100, 133, 5.5, 6, c('line'))],
  love: () => [path('M136 44C130 34 116 40 122 52L136 64L150 52C156 40 142 34 136 44Z', c('mouth'))],
};
export function petArt(p: Pick<Pet, 'kind'> & { stage: number; look: Look; wear?: Care; label: string }): SVGElement {
  const egg = p.stage === 0, size = [1, .62, .76, .88, 1][p.stage] ?? 1;
  const inner = egg ? [oval(100, 176, 40, 6, c('shade')), el('g', { class: 'pt-egg' }, path('M100 56C132 56 146 104 146 130C146 158 126 176 100 176C74 176 54 158 54 130C54 104 68 56 100 56Z', c('egg')), oval(82, 108, 9, 11, c(p.kind)), oval(120, 128, 12, 10, c(p.kind)), oval(88, 148, 7, 6, c(p.kind)))]
    : [oval(100, 178, 46 * size, 6, c('shade')), el('g', { transform: `translate(${100 - 100 * size} ${178 - 178 * size}) scale(${size})` }, el('g', { class: `pt-body is-${p.look}` }, ...body(p.kind, p.look), ...(p.wear && p.stage === 4 ? WEAR[p.wear]() : [])))];
  return svg('svg', { viewBox: '0 0 200 200', class: 'pt-art', role: 'img', 'aria-label': p.label }, ...inner);
}
const FEEL: Record<Look, string> = { egg: '알이에요', sick: '아파요', asleep: '자고 있어요', food: '배고파요', clean: '씻고 싶어요', energy: '졸려요', mood: '심심해요', fine: '기분이 좋아요', happy: '신났어요', eat: '먹고 있어요' };
export const petPic = (p: Pet, look?: Look) => { const l = look ?? needOf(p), s = stageOf(p); return petArt({ kind: p.kind, stage: s, look: l, wear: s === 4 ? typeOf(p) : undefined, label: `${p.name}, ${tr(STAGES[s]!)} ${tr(PETS[p.kind])}, ${tr(FEEL[l])}` }); };
export const feel = (n: Need) => FEEL[n];
export const typeName = (t: Care) => CARES[t];
