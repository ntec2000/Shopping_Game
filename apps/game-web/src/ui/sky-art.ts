/** 날씨 그림: 직접 그린 SVG. 빛이 드는 쪽은 밝고 아래는 그늘진 구름, 둥근 해와 달. 색은 sky.css 변수라 테마와 밤 모드를 따른다 */
import '../sky.css';
import { svg } from './dom.ts';
import type { Sky } from './city-weather.ts';

const CLOUD = 'M18 46h28a11 11 0 0 0 1.6-21.9A16 16 0 0 0 16.7 27 9.6 9.6 0 0 0 18 46z', MOON = 'M41 12a21 21 0 1 0 12 29A17.5 17.5 0 0 1 41 12z';
/** 구름 덩어리마다 위쪽에 드는 빛: x, y, 반지름 */
const PUFFS = [[19, 34, 9], [27, 26, 11], [36, 22, 12], [46, 32, 10], [31, 37, 9]] as const;
const line = (d: string, more = {}) => svg('path', { d, class: 'sky-l', ...more }), stop = (offset: number, c: string) => svg('stop', { offset, class: c });
let made = 0;

/** text는 기상청 말(구름 많음, 흐림…). 흐린 날에는 해를 그리지 않는다 */
export function skyArt(sky: Sky, size: number, night = false, text = ''): SVGElement {
  const id = `sky${++made}`, wet = sky === 'rain' || sky === 'snow', dull = wet || text.startsWith('흐'), url = (k: string) => `url(#${id}${k})`;
  const orb = (x: number, y: number, r: number) => svg('circle', { cx: x, cy: y, r, fill: url('o') }), moon = (more = {}) => svg('path', { d: MOON, fill: url('o'), ...more });
  const defs = svg('defs', {}, svg('radialGradient', { id: `${id}o`, cx: .36, cy: .3, r: .75 }, stop(0, 'sky-o1'), stop(.55, 'sky-o2'), stop(1, 'sky-o3')), svg('linearGradient', { id: `${id}c`, x1: 0, y1: 0, x2: 0, y2: 1 }, stop(0, dull ? 'sky-c2' : 'sky-c1'), stop(.55, 'sky-c2'), stop(1, 'sky-c3')),
    svg('radialGradient', { id: `${id}p` }, stop(0, 'sky-p1'), stop(1, 'sky-p0')),
    // 큰 그림만 구름 가장자리를 솜처럼 흩트린다
    ...(size >= 60 ? [svg('filter', { id: `${id}f`, x: '-15%', y: '-15%', width: '130%', height: '130%' }, svg('feTurbulence', { type: 'fractalNoise', baseFrequency: .11, numOctaves: 4, seed: 4 }), svg('feDisplacementMap', { in: 'SourceGraphic', scale: 7, xChannelSelector: 'R', yChannelSelector: 'G' }))] : []));
  const cloud = () => svg('g', { transform: wet ? 'translate(0 -8)' : 'translate(0 3)', ...(size >= 60 && { filter: url('f') }) }, svg('path', { d: CLOUD, fill: url('c'), class: 'sky-e' }), ...PUFFS.map(([cx, cy, r]) => svg('circle', { cx, cy, r, fill: url('p'), opacity: dull ? .55 : 1 })));
  const parts = sky === 'sun' ? [night ? moon() : orb(32, 32, 19)]
    : [dull ? null : night ? moon({ transform: 'translate(25 -1) scale(.56)' }) : orb(45, 20, 13), cloud(),
      sky === 'rain' ? line('M22 45l-3 9M33 45l-3 9M44 45l-3 9') : null, sky === 'snow' ? size < 40 ? line('M21 49v.1M32 55v.1M43 49v.1', { 'stroke-width': 6 }) : line('M20 45v9M16.1 47.2l7.8 4.6M23.9 47.2l-7.8 4.6M43 45v9M39.1 47.2l7.8 4.6M46.9 47.2l-7.8 4.6M31.5 51v9M27.6 53.2l7.8 4.6M35.4 53.2l-7.8 4.6') : null];
  // 작게 그릴 때도 선 굵기가 비슷하게
  return svg('svg', { viewBox: '0 0 64 64', width: size, height: size, class: 'sky', 'aria-hidden': 'true', 'stroke-width': size < 40 ? 3.6 : size < 70 ? 2.8 : 2 }, defs, ...parts.filter((x) => x !== null));
}
/** 최고(위)·최저(아래) 화살표 */
export const arrow = (up: boolean) => svg('svg', { viewBox: '0 0 12 16', width: 10, height: 14, class: 'sky', 'aria-hidden': 'true', 'stroke-width': 2 }, line(up ? 'M6 15V2M1.5 6.5L6 2l4.5 4.5' : 'M6 1v13M1.5 9.5L6 14l4.5-4.5'));
