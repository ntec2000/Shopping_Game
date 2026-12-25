/**
 * 입찰·가격 그래프 (SVG 선 그래프). 실시간 경매·단독 입찰·흥정 경매가 같이 쓴다.
 * pts: [시각(ms), 가격]. band: 내 범위(아래·위). marks: 점 표시(입찰자 등).
 */
import { svg, tr } from './dom.ts';

export interface ChartOpts { band?: [number, number] | null; floor?: number | null; marks?: { t: number; v: number; me?: boolean }[]; label: string; color?: string }

export function priceChart(pts: [number, number][], o: ChartOpts): SVGElement {
  const W = 320, H = 150, P = { l: 44, r: 10, t: 12, b: 20 };
  const vs = [...pts.map((p) => p[1]), ...(o.band ?? []), ...(o.floor != null ? [o.floor] : []), ...(o.marks ?? []).map((m) => m.v)];
  const ts = [...pts.map((p) => p[0]), ...(o.marks ?? []).map((m) => m.t)];
  let lo = Math.min(...vs), hi = Math.max(...vs); if (!(hi > lo)) { hi = (hi || 1) * 1.05; lo = lo * 0.95; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const t0 = Math.min(...ts), t1 = Math.max(...ts, t0 + 1);
  const x = (t: number) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r), y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const kids: SVGElement[] = [];
  for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3, yy = y(v).toFixed(1);
    kids.push(svg('line', { x1: P.l, x2: W - P.r, y1: yy, y2: yy, stroke: 'currentColor', 'stroke-opacity': 0.12 }));
    const t = svg('text', { x: P.l - 6, y: Number(yy) + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.65 }); t.textContent = tr(v >= 10000 ? `${(v / 10000).toFixed(1)}만` : Math.round(v).toLocaleString('ko-KR')); kids.push(t); }
  if (o.band) kids.push(svg('rect', { x: P.l, width: W - P.l - P.r, y: y(o.band[1]).toFixed(1), height: Math.max(2, y(o.band[0]) - y(o.band[1])).toFixed(1), fill: '#d8f34e', 'fill-opacity': 0.45, rx: 3 }));
  if (o.floor != null) kids.push(svg('line', { x1: P.l, x2: W - P.r, y1: y(o.floor).toFixed(1), y2: y(o.floor).toFixed(1), stroke: 'var(--ink-3)', 'stroke-dasharray': '4 4', 'stroke-width': 1.5 }));
  if (pts.length) {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' ');
    kids.push(svg('path', { d: `${d} L${x(pts.at(-1)![0]).toFixed(1)} ${H - P.b} L${x(pts[0]![0]).toFixed(1)} ${H - P.b} Z`, fill: o.color ?? '#101010', 'fill-opacity': 0.1 }));
    kids.push(svg('path', { d, fill: 'none', stroke: o.color ?? '#101010', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    const last = pts.at(-1)!; kids.push(svg('circle', { cx: x(last[0]).toFixed(1), cy: y(last[1]).toFixed(1), r: 5, fill: o.color ?? '#101010', stroke: '#fff', 'stroke-width': 2 }));
  }
  for (const m of o.marks ?? []) kids.push(svg('circle', { cx: x(m.t).toFixed(1), cy: y(m.v).toFixed(1), r: m.me ? 5 : 3.5, fill: m.me ? '#d8f34e' : '#9c9ca3', stroke: '#1b1b1e', 'stroke-width': 1 }));
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pchart', role: 'img', 'aria-label': o.label }, ...kids);
  return el;
}
