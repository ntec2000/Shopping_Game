// Lucian UX/UI Prompt #298 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#298
// 뜯어서 받는 할인권: 오른쪽 받기 부분을 누르면 점선을 따라 떨어지고, 코드와 복사 버튼이 드러난다.
import { fmtNum, h, svg, toast, tr } from './dom.ts';

const icCopy = () => svg('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' },
  svg('rect', { x: 3.5, y: 3.5, width: 6.5, height: 6.5, rx: 1.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
  svg('path', { d: 'M2 8V2.8C2 2.4 2.4 2 2.8 2H8', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
const icCheck = () => svg('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' }, svg('path', { d: 'M2.5 6.5l2.3 2.3L9.5 3.8', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
const icDown = () => svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d: 'M10 3v10M5.5 9l4.5 4.5L14.5 9M4 16.5h12', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

export interface TearOpts {
  faceValueWon: number; sub: string; note: string;
  /** 이미 받은 코드 (보관함). 없으면 받기를 누를 때 onGet으로 받아 온다 */
  code?: string; getLabel?: string; disabled?: boolean; disabledLabel?: string;
  onGet?: () => Promise<string | null>;
}

export function tearCoupon(o: TearOpts) {
  const code = h('code', {}, o.code ?? '');
  const cpLabel = h('span', {}, '복사');
  const cp = h('button', { type: 'button', class: 'u298-cp', 'aria-label': '할인권 코드 복사', tabindex: '-1' }, icCopy(), cpLabel);
  const cd = h('div', { class: 'u298-cd', 'aria-hidden': 'true' }, h('small', {}, '할인권 코드'), h('div', { class: 'u298-cr' }, code, cp));
  const gt = h('button', { type: 'button', class: 'u298-gt', 'aria-label': o.getLabel ?? '할인권 받기', disabled: !!o.disabled }, icDown(), o.disabled ? (o.disabledLabel ?? '부족') : '받기');
  const root = h('div', { class: `u298${o.code ? ' is-got' : ''}` },
    h('div', { class: 'u298-tk' },
      h('div', { class: 'u298-mn' }, h('small', {}, '까까바 할인권'), h('b', { class: 'num' }, fmtNum(o.faceValueWon), h('em', {}, '원')), h('p', {}, o.sub), cd),
      h('div', { class: 'u298-st' }, gt)),
    h('p', { class: 'u298-note' }, o.note));
  const reveal = () => { root.classList.add('is-got'); cd.setAttribute('aria-hidden', 'false'); cp.tabIndex = 0; gt.tabIndex = -1; };
  if (o.code) reveal();
  gt.addEventListener('click', async () => {
    if (!o.onGet) return;
    gt.disabled = true;
    const c = await o.onGet();
    if (!c) { gt.disabled = false; return; }
    code.textContent = c; reveal();
    setTimeout(() => cp.focus({ preventScroll: true }), 500);
  });
  cp.addEventListener('click', () => {
    void navigator.clipboard?.writeText(code.textContent ?? '').catch(() => {});
    cpLabel.textContent = tr('복사됨'); cp.firstElementChild!.replaceWith(icCheck());
    toast('할인권 코드를 복사했어요');
  });
  return root;
}
