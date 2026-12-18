/**
 * 포인트 현황 선 그래프 (SVG). 날짜별 값, 점마다 숫자(7일일 때), 아래 날짜 눈금.
 * 화면 읽기 프로그램에는 같은 내용을 표(aria)로 따로 준다.
 */
import { svg } from './dom.ts';

export interface PointSeries { date: string; value: number }

const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000) / 10}만` : Math.round(v).toLocaleString('ko-KR'));

/** 보기 좋은 위쪽 눈금 (예: 4,965 → 6,000) */
export function niceMax(v: number): number {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 6 ? 6 : n <= 8 ? 8 : 10;
  return step * p;
}

/** 눈금 칸 수: 칸 값이 깔끔하게 떨어지는 것 (6,000 → 3칸 2,000씩, 10,000 → 4칸 2,500씩) */
export function ticks(max: number): number {
  for (const t of [3, 4, 5, 2]) { const step = max / t; if (Number.isInteger(step) && String(step).replace(/0+$/, '').length <= 2) return t; }
  return 4;
}

export function pointChart(data: PointSeries[], label: string, color = '#7950EA'): SVGElement {
  const W = 340, H = 210, P = { l: 40, r: 14, t: 22, b: data.length > 10 ? 26 : 40 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const n = Math.max(1, data.length - 1);
  const x = (i: number) => P.l + (i / n) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const kids: SVGElement[] = [];
  const nt = ticks(max);
  for (let i = 0; i <= nt; i++) {
    const v = (max * i) / nt, yy = y(v).toFixed(1);
    kids.push(svg('line', { x1: P.l, x2: W - P.r, y1: yy, y2: yy, stroke: 'currentColor', 'stroke-opacity': 0.12 }));
    const t = svg('text', { x: P.l - 6, y: Number(yy) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.6 });
    t.textContent = fmt(v); kids.push(t);
  }
  if (data.length) {
    const pts = data.map((d, i) => [x(i), y(d.value)] as const);
    const line = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join(' ');
    kids.push(svg('path', { d: `${line} L${pts.at(-1)![0].toFixed(1)} ${H - P.b} L${pts[0]![0].toFixed(1)} ${H - P.b} Z`, fill: color, 'fill-opacity': 0.08 }));
    kids.push(svg('path', { d: line, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const every = data.length <= 7 ? 1 : data.length <= 31 ? 5 : 15; // 날짜 눈금 간격
    data.forEach((d, i) => {
      const [cx, cy] = pts[i]!;
      if (data.length <= 14) kids.push(svg('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 4, fill: color, stroke: '#fff', 'stroke-width': 1.5 }));
      if (data.length <= 7) { // 점 위 숫자
        // 내려가는 골짜기 점은 아래에, 나머지는 위에. 흰 테두리로 선과 겹쳐도 읽히게
        const prev = data[i - 1]?.value ?? -1, next = data[i + 1]?.value ?? -1;
        const below = d.value < prev && d.value <= next && cy < H - P.b - 22;
        const t = svg('text', { x: cx.toFixed(1), y: (below ? cy + 18 : cy - 9).toFixed(1), 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: color,
          stroke: '#fff', 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' });
        t.textContent = fmt(d.value); kids.push(t);
      }
      if ((data.length - 1 - i) % every === 0) {
        const t = svg('text', { x: cx.toFixed(1), y: H - P.b + 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.6 });
        t.textContent = `${Number(d.date.slice(5, 7))}.${Number(d.date.slice(8, 10))}`; kids.push(t);
      }
    });
    if (data.length > 7) { // 마지막 점은 크게
      const [cx, cy] = pts.at(-1)!;
      kids.push(svg('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 5, fill: color, stroke: '#fff', 'stroke-width': 2 }));
    }
  }
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ptchart', role: 'img', 'aria-label': label }, ...kids);
}
