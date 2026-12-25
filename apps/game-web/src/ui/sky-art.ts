/** 날씨 그림: 직접 그린 SVG. 선은 글자색, 채운 면은 대표색(--lime)만 써서 테마와 밤 모드를 그대로 따른다. 밤에는 해 대신 달 */
import '../sky.css';
import { svg } from './dom.ts';
import type { Sky } from './city-weather.ts';

const CLOUD = 'M18 46h28a11 11 0 0 0 1.6-21.9A16 16 0 0 0 16.7 27 9.6 9.6 0 0 0 18 46z';
const rays = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4, p = (r: number) => `${(32 + r * Math.cos(a)).toFixed(1)} ${(32 + r * Math.sin(a)).toFixed(1)}`; return `M${p(21)}L${p(27)}`; }).join('');
const fill = (tag: string, a: Record<string, string | number>) => svg(tag, { class: 'sky-f', ...a }), line = (d: string, more = {}) => svg('path', { d, class: 'sky-l', ...more });
const MOON = 'M41 12a21 21 0 1 0 12 29A17.5 17.5 0 0 1 41 12z';
/** 구름 뒤에 반쯤 보이는 해나 달 */
const behind = (night: boolean) => night ? fill('path', { d: MOON, transform: 'translate(25 -1) scale(.56)' }) : fill('circle', { cx: 45, cy: 20, r: 11 });

/** text는 기상청 말(구름 많음, 흐림…). 흐린 날에는 해를 그리지 않는다 */
export function skyArt(sky: Sky, size: number, night = false, text = ''): SVGElement {
  const wet = sky === 'rain' || sky === 'snow', up = wet ? { transform: 'translate(0 -8)' } : { transform: 'translate(0 3)' };
  const parts = sky === 'sun' ? night ? [fill('path', { d: MOON })] : [fill('circle', { cx: 32, cy: 32, r: 14 }), line(rays)]
    : [wet || text.startsWith('흐') ? null : behind(night), svg('path', { d: CLOUD, class: 'sky-c', ...up }),
      sky === 'rain' ? line('M22 45l-3 9M33 45l-3 9M44 45l-3 9') : null, sky === 'snow' ? size < 40 ? line('M21 49v.1M32 55v.1M43 49v.1', { 'stroke-width': 6 }) : line('M20 45v9M16.1 47.2l7.8 4.6M23.9 47.2l-7.8 4.6M43 45v9M39.1 47.2l7.8 4.6M46.9 47.2l-7.8 4.6M31.5 51v9M27.6 53.2l7.8 4.6M35.4 53.2l-7.8 4.6') : null];
  // 작게 그릴 때도 선 굵기가 비슷하게
  return svg('svg', { viewBox: '0 0 64 64', width: size, height: size, class: 'sky', 'aria-hidden': 'true', 'stroke-width': size < 40 ? 3.6 : size < 70 ? 2.8 : 2 }, ...parts.filter((x) => x !== null));
}
/** 최고(위)·최저(아래) 화살표 */
export const arrow = (up: boolean) => svg('svg', { viewBox: '0 0 12 16', width: 10, height: 14, class: 'sky', 'aria-hidden': 'true', 'stroke-width': 2 }, line(up ? 'M6 15V2M1.5 6.5L6 2l4.5 4.5' : 'M6 1v13M1.5 9.5L6 14l4.5-4.5'));
