/**
 * 앱의 통계 그래프는 모두 여기로 그린다. Apache ECharts(Apache-2.0)는 그래프가 보일 때만 따로 내려받는다(첫 화면 용량에 넣지 않는다).
 * 색은 화면의 CSS 변수에서 읽어 테마를 따라가고, 여러 색을 함께 쓸 때는 무늬를 겹쳐 색을 못 가려도 알 수 있게 한다.
 */
import type { EChartsCoreOption, EChartsType } from 'echarts/core';
import { h } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';

export interface Look { ink: string; soft: string; line: string; paper: string; fill: string; colors: string[] }
type Lib = typeof import('./echart-lib.ts');
let lib: Promise<Lib> | null = null;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function look(el: HTMLElement): Look {
  const s = getComputedStyle(el), v = (k: string) => s.getPropertyValue(k).trim();
  return { ink: v('--ink'), soft: v('--ink-3'), line: v('--line'), paper: v('--surface'), fill: v('--lime'), colors: [1, 2, 3, 4, 5, 6].map((i) => v(`--chart-${i}`)) };
}
/** 색마다 다른 무늬. 첫 색은 민무늬 */
export const PATTERN = (() => {
  const c = 'rgba(255,255,255,.4)', turn = Math.PI / 4;
  return [{ symbol: 'none' }, { color: c, dashArrayX: [1, 0], dashArrayY: [2, 5], rotation: -turn }, { color: c, symbol: 'circle', dashArrayX: [[5, 5], [0, 5, 5, 0]], dashArrayY: [5, 0], symbolSize: .7 },
    { color: c, dashArrayX: [1, 0], dashArrayY: [2, 5], rotation: turn }, { color: c, dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: 0 }, { color: c, dashArrayX: [[4, 4], [0, 4, 4, 0]], dashArrayY: [4, 0], symbol: 'rect', symbolSize: 1 }];
})();
export const tip = (l: Look) => ({ renderMode: 'richText' as const, confine: true, backgroundColor: l.ink, borderWidth: 0, padding: [8, 12], textStyle: { color: l.paper, fontFamily: APP_FONT, fontSize: 13, fontWeight: 600 as const } });
export const axis = (l: Look) => ({ axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: l.soft, fontFamily: APP_FONT, fontSize: 11, hideOverlap: true }, splitLine: { lineStyle: { color: l.line } } });

export interface Shown { el: HTMLElement; redraw(): void }
/** 그래프 한 칸. option은 그릴 때마다 부른다. onPick을 주면 누른 칸 번호를 알려 준다. 화살표 키로 값 하나씩 본다 */
export function chart(cls: string, label: string, count: number, option: (l: Look) => EChartsCoreOption, onPick?: (i: number) => void): Shown {
  const el = h('div', { class: `st-chart ${cls}`, role: 'img', tabindex: 0, 'aria-label': label });
  let c: EChartsType | null = null, at = count - 1, dead = false, drawn = false, was = false;
  const draw = () => { if (!c) return; c.setOption({ animationDuration: 420, animationDurationUpdate: 220, animation: !calm(), ...option(look(el)) }, { notMerge: true }); drawn = true; };
  const start = async () => {
    try { const L = await (lib ??= import('./echart-lib.ts')); if (dead || !el.isConnected || c) return; c = L.init(el); if (onPick) c.getZr().on('click', (e) => { const i = c!.convertFromPixel({ seriesIndex: 0 }, [e.offsetX, e.offsetY])?.[0]; if (typeof i === 'number') onPick(Math.max(0, Math.min(count - 1, Math.round(i)))); }); draw(); }
    catch { lib = null; if (!dead) el.replaceChildren(h('p', { class: 'muted' }, '그래프를 불러오지 못했어요. 아래 표로 볼 수 있어요.')); }
  };
  // 크기가 생기면 그리고, 화면에서 빠지면 치운다. 화면에 붙기 전에도 한 번 불리므로(자료가 화면 전환보다 먼저 왔을 때) 그때는 기다린다
  new ResizeObserver((_, o) => { if (!el.isConnected) { if (!was) return; dead = true; o.disconnect(); c?.dispose(); c = null; return; } was = true; if (el.clientWidth) c ? drawn && c.resize() : void start(); }).observe(el);
  el.addEventListener('keydown', (e) => { const d = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key]; if (!d || !c) return; e.preventDefault(); at = Math.max(0, Math.min(count - 1, at + d)); c.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: at }); onPick?.(at); });
  el.addEventListener('blur', () => c?.dispatchAction({ type: 'hideTip' }));
  return { el, redraw: draw };
}
