import { play } from './sfx.ts';
// Lucian UX/UI Prompt #331 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#331
// 룰렛: 칸이 보이는 원판이 돌다가 서버가 정한 칸에서 천천히 멈춘다. 위쪽 바늘이 멈춘 칸을 가리킨다.
import { h, prefersReducedMotion, svg } from './dom.ts';

const FILLS = ['#7950EA', '#30D1B4', '#1D1838', '#A58BF2', '#22B99D', '#4A2BB0'];
const INK = ['#fff', '#1D1838', '#fff', '#1D1838', '#1D1838', '#fff'];

/** @param names 칸마다 매장 이름(있으면 위에 크게, 포인트는 아래 작게) */
export function rouletteWheel(segments: number[], names: string[] = []) {
  const n = segments.length, R = 100, step = 360 / n;
  const pt = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(R + r * Math.cos(a)).toFixed(2)} ${(R + r * Math.sin(a)).toFixed(2)}`; };
  const disc = svg('g', {}, ...segments.flatMap((v, i) => {
    const a0 = i * step, a1 = a0 + step;
    const path = svg('path', { d: `M${R} ${R} L${pt(a0, 96)} A96 96 0 0 1 ${pt(a1, 96)} Z`, fill: FILLS[i % FILLS.length]!, stroke: '#fff', 'stroke-width': 2 });
    const mid = a0 + step / 2;
    const nm = names[i];
    const label = svg('text', { x: R, y: nm ? 30 : 34, 'text-anchor': 'middle', 'font-size': nm ? 11 : 15, 'font-weight': 800, fill: INK[i % INK.length]!, transform: `rotate(${mid} ${R} ${R})` });
    label.textContent = nm ? (nm.length > 6 ? nm.slice(0, 6) : nm) : `${v}P`;
    if (!nm) return [path, label];
    const sub = svg('text', { x: R, y: 46, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 900, fill: INK[i % INK.length]!, transform: `rotate(${mid} ${R} ${R})` });
    sub.textContent = `${v}P`;
    return [path, label, sub];
  }), svg('circle', { cx: R, cy: R, r: 18, fill: '#fff' }), svg('circle', { cx: R, cy: R, r: 9, fill: '#7950EA' }));
  const wheel = svg('svg', { viewBox: '0 0 200 200', class: 'u331-disc', 'aria-hidden': 'true' }, svg('circle', { cx: R, cy: R, r: 99, fill: '#fff' }), disc);
  const el = h('div', { class: 'u331' }, wheel, h('span', { class: 'u331-pin', 'aria-hidden': 'true' }));
  let angle = 0;
  /** slot 칸이 바늘(위쪽) 아래에 오도록 돈다 */
  function spin(slot: number): Promise<void> {
    const target = 360 - (slot * step + step / 2) + (Math.random() - 0.5) * step * 0.6;
    const end = angle - (angle % 360) + 360 * 6 + target;
    const from = angle; angle = end;
    if (prefersReducedMotion()) { (disc as unknown as SVGGElement).style.transform = `rotate(${end}deg)`; return Promise.resolve(); }
    const anim = (disc as unknown as Element).animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${end}deg)` }],
      { duration: 4200, easing: 'cubic-bezier(.12,.62,.12,1)', fill: 'forwards' });
    // 칸 경계를 지날 때마다 '틱' 소리 (실제 돌아간 각도를 읽어서)
    let lastSeg = Math.floor(from / step), on = true;
    const watch = () => {
      if (!on) return;
      const m = new DOMMatrixReadOnly(getComputedStyle(disc as unknown as Element).transform);
      const a = (Math.atan2(m.b, m.a) * 180) / Math.PI, seg = Math.floor((a + 360) / step);
      if (seg !== lastSeg) { lastSeg = seg; play('spin'); }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    return anim.finished.then(() => { on = false; });
  }
  function show(slot: number) { angle = 360 - (slot * step + step / 2); (disc as unknown as SVGGElement).style.transform = `rotate(${angle}deg)`; }
  return { el, spin, show };
}
