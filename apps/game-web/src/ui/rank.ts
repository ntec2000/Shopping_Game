/** 까까바톡 활동 계급: 지금까지 모은 포인트로 20단계. 스위치 'ranks'(처음엔 꺼짐)가 켜져야 보인다.
 *  계급장은 실제 군 계급장을 본뜨지 않은 단순한 도형(줄·꺾쇠·마름모·동그라미·별)으로 직접 그린다 */
export const RANKS: readonly [name: string, from: number][] = [
  ['이병', 0], ['일병', 100], ['상병', 300], ['병장', 600], ['하사', 1_000], ['중사', 1_500], ['상사', 2_200], ['원사', 3_000], ['준위', 4_000], ['소위', 5_500],
  ['중위', 7_500], ['대위', 10_000], ['소령', 13_000], ['중령', 17_000], ['대령', 22_000], ['준장', 28_000], ['소장', 35_000], ['중장', 45_000], ['대장', 60_000], ['원수', 80_000],
];

/** 몇 번째 계급인지(0부터)와 다음 계급까지 남은 포인트(마지막이면 0) */
export function rankOf(points: number): { i: number; name: string; left: number } {
  let i = 0; while (i + 1 < RANKS.length && points >= RANKS[i + 1]![1]) i++;
  return { i, name: RANKS[i]![0], left: i + 1 < RANKS.length ? RANKS[i + 1]![1] - Math.max(0, points) : 0 };
}

/** 계급 모양: 병(줄 1~4), 부사관(꺾쇠 1~4), 준위(빈 마름모), 위관(마름모 1~3), 영관(동그라미 1~3), 장성(별 1~5) */
export function insignia(i: number): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 40'); svg.setAttribute('class', 'rk-mark'); svg.setAttribute('aria-hidden', 'true');
  const shape = (tag: string, attrs: Record<string, string>) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); svg.append(el); };
  const row = (n: number, draw: (x: number) => void) => { for (let k = 0; k < n; k++) draw(50 + (k - (n - 1) / 2) * 20); };
  const star = (x: number) => shape('polygon', { points: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => { const r = k % 2 ? 4 : 9, a = Math.PI / 5 * k - Math.PI / 2; return `${(x + r * Math.cos(a)).toFixed(1)},${(20 + r * Math.sin(a)).toFixed(1)}`; }).join(' ') });
  if (i < 4) row(i + 1, (x) => shape('rect', { x: String(x - 3), y: '8', width: '6', height: '24', rx: '1' }));
  else if (i < 8) row(i - 3, (x) => shape('polyline', { points: `${x - 7},12 ${x},26 ${x + 7},12`, fill: 'none', 'stroke-width': '4' }));
  else if (i === 8) shape('polygon', { points: '50,9 60,20 50,31 40,20', fill: 'none', 'stroke-width': '3' });
  else if (i < 12) row(i - 8, (x) => shape('polygon', { points: `${x},9 ${x + 9},20 ${x},31 ${x - 9},20` }));
  else if (i < 15) row(i - 11, (x) => shape('circle', { cx: String(x), cy: '20', r: '8' }));
  else row(i - 14, star);
  return svg;
}
