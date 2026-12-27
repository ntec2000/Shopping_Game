/**
 * 경품 돌림판 (칸 크기가 서로 다름). 상품 칸에는 사진과 이름이 들어간다.
 * - 평소에는 천천히 돈다. spinTo(i): 서버가 정한 칸이 위쪽 바늘(또는 화살이 꽂히는 곳)에 오도록 감속해 멈춘다.
 * - onFlick(run): 손으로 옆으로 밀거나 돌려도 시작한다. 얼마나 세게 돌리든 멈출 칸은 서버가 정한다.
 * - shoot(i): 아래에서 화살이 날아가 위쪽 칸에 꽂힌다 (활쏘기 연출). 결과는 이미 정해져 있다.
 */
import { h, prefersReducedMotion, svg, tr } from './dom.ts';
import type { PrizeSlice } from '../api/prize-mock.ts';

const FILL: Record<PrizeSlice['kind'], [string, string]> = {
  miss: ['#ececea', '#5f5f66'], taste: ['#d8f34e', '#101010'], item: ['#2b2b2e', '#ffffff'], voucher: ['#ffffff', '#101010'], discount: ['#a8c43a', '#101010'],
};

export function prizeWheel(slices: PrizeSlice[]) {
  const R = 150, total = slices.reduce((a, x) => a + x.weight, 0);
  const pt = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [R + r * Math.cos(a), R + r * Math.sin(a)] as const; };
  const starts: number[] = []; let acc = 0;
  const defs = svg('defs', {});
  const parts = slices.flatMap((s, i) => {
    const a0 = (acc / total) * 360, a1 = ((acc += s.weight) / total) * 360, mid = (a0 + a1) / 2, [x0, y0] = pt(a0, 146), [x1, y1] = pt(a1, 146);
    starts.push(a0);
    const [bg, ink] = FILL[s.kind];
    const d = `M${R} ${R} L${x0.toFixed(1)} ${y0.toFixed(1)} A146 146 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
    const out: SVGElement[] = [svg('path', { d, fill: bg, stroke: '#fff', 'stroke-width': 3 })];
    const g = svg('g', { transform: `rotate(${mid} ${R} ${R})` });
    const wide = a1 - a0 >= 28;
    if (s.img && wide) {
      const id = `pw${i}`; defs.append(svg('clipPath', { id }, svg('circle', { cx: R, cy: 40, r: 19 })));
      g.append(svg('circle', { cx: R, cy: 40, r: 21, fill: '#fff' }), svg('image', { href: s.img.startsWith('data:') ? s.img : `./${s.img}`, x: R - 19, y: 21, width: 38, height: 38, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${id})` }));
    }
    const label = s.kind === 'miss' ? tr(s.label) : s.label, words = label.length > 7 ? [label.slice(0, 7), label.slice(7, 14)] : [label];
    words.forEach((w, k) => { const t = svg('text', { x: R, y: (s.img && wide ? 76 : 46) + k * 13, 'text-anchor': 'middle', 'font-size': s.kind === 'miss' ? 20 : 11, 'font-weight': 900, fill: ink }); t.textContent = w; g.append(t); });
    out.push(g);
    return out;
  });
  const disc = svg('g', {}, ...parts);
  const board = svg('svg', { viewBox: '0 0 300 300', class: 'pw__svg', role: 'img', 'aria-label': `경품 돌림판: ${slices.map((s) => s.label).join(', ')}` },
    defs, svg('circle', { cx: R, cy: R, r: 149, fill: '#1b1b1e' }), disc,
    svg('circle', { cx: R, cy: R, r: 26, fill: '#fff', stroke: '#1b1b1e', 'stroke-width': 4 }), svg('circle', { cx: R, cy: R, r: 9, fill: '#101010' }));
  const arrow = h('span', { class: 'pw__arrow', 'aria-hidden': 'true' });
  const el = h('div', { class: 'pw' }, h('span', { class: 'pw__pin', 'aria-hidden': 'true' }), board, arrow);
  let angle = 0, speed = 0.12, raf = 0, last = 0, stopped = false;
  const apply = () => disc.setAttribute('transform', `rotate(${angle % 360} ${R} ${R})`);
  let seen = false;
  const idle = (t: number) => { if (stopped || (seen && !el.isConnected)) return; seen ||= el.isConnected; // 화면을 나가면 멈춘다
    if (last) angle += speed * (t - last); last = t; apply(); raf = requestAnimationFrame(idle); };
  const rest = () => { stopped = false; last = 0; if (!prefersReducedMotion()) raf = requestAnimationFrame(idle); };
  rest();
  function onFlick(run: () => void) {
    let at: number | null = null, moved = 0, spinning = false;
    const deg = (e: PointerEvent) => { const b = board.getBoundingClientRect(); return (Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180) / Math.PI; };
    const end = (go: boolean) => { if (at === null) return; at = null; if (go && Math.abs(moved) > 12) { spinning = true; run(); } else rest(); };
    el.classList.add('pw--flick');
    el.addEventListener('pointerdown', (e) => { if (spinning || !e.isPrimary || el.classList.contains('is-off')) return; at = deg(e); moved = 0; stopped = true; cancelAnimationFrame(raf); el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (at === null) return; const now = deg(e), d = ((now - at + 540) % 360) - 180; at = now; moved += d; angle += d; apply(); });
    el.addEventListener('pointerup', () => end(true)); el.addEventListener('pointercancel', () => end(false));
    /** 요청이 실패했을 때 다시 돌릴 수 있게 */
    return () => { spinning = false; rest(); };
  }
  /** i번 칸 가운데쯤이 위쪽(0도)에 오는 각도 */
  const targetFor = (i: number) => { const s = slices[i]!, a0 = starts[i]!, w = (s.weight / total) * 360; return 360 - (a0 + w * (0.25 + Math.random() * 0.5)); };
  function spinTo(i: number, ms = 3600): Promise<void> {
    stopped = true; cancelAnimationFrame(raf);
    const from = angle, base = Math.ceil(from / 360) * 360, to = base + 360 * 5 + targetFor(i);
    if (prefersReducedMotion()) { angle = to; apply(); return Promise.resolve(); }
    return new Promise((done) => { const t0 = performance.now();
      const step = (t: number) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 4); angle = from + (to - from) * e; apply(); if (k < 1) requestAnimationFrame(step); else done(); };
      requestAnimationFrame(step); });
  }
  /** 활쏘기: 판이 멈추는 순간 화살이 위쪽 칸에 꽂힌다 */
  async function shoot(i: number): Promise<void> {
    el.classList.remove('is-hit'); arrow.classList.remove('is-fly');
    const spin = spinTo(i, 2600);
    setTimeout(() => arrow.classList.add('is-fly'), 2050);
    await spin; el.classList.add('is-hit');
  }
  const dispose = () => { stopped = true; cancelAnimationFrame(raf); };
  return { el, spinTo, shoot, dispose, onFlick };
}
