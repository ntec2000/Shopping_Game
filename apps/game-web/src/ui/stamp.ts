import { icGift } from './icons.ts';
// Lucian UX/UI Prompt #353 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#353
// 출석 도장판: 7칸, 까까바 로고 도장. 고무도장이 내려와 꾹 눌렀다 들리고, 7칸이 차면 판이 뒤집히며 완성 보너스가 보인다.
import { fmtNum, h, prefersReducedMotion, svg, tr } from './dom.ts';

const logo = (cls: string) => h('img', { class: cls, src: './kkakkaba-symbol.svg', alt: '', draggable: 'false' });

export interface StampBoard { el: HTMLElement; stamp: (n: number) => Promise<void> }

/** @param filled 이미 찍힌 칸 수(0~7) @param onStamp 서버에 출석 요청, 성공하면 새 칸 수 */
const WD = '일월화수목금토';
/** 칸마다 실제 날짜·요일: 오늘이 몇 번째 칸인지로 거꾸로 계산 (KST) */
export function stampDates(todayIdx: number, now = Date.now()): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now + 9 * 3600e3 + (i - todayIdx) * 86400e3);
    return i === todayIdx ? '오늘' : `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`;
  });
}

export function stampBoard(opts: { filled: number; todayDone: boolean; perDay: number; bonus: number; dates?: string[]; onStamp: () => Promise<number | null> }): StampBoard {
  const slots = Array.from({ length: 7 }, (_, i) => {
    const ink = h('span', { class: 'u353-ink' }, logo('u353-logo'), h('b', { class: 'num' }, `${i + 1}일`));
    ink.style.setProperty('--r', `${((i * 37) % 30) - 15}deg`);
    if (i < opts.filled) ink.classList.add('is-on');
    const dt = opts.dates?.[i];
    return h('div', { class: `u353-sl${i === 6 ? ' is-big' : ''}${dt === '오늘' ? ' is-today' : ''}`, 'aria-label': `${dt ?? ''} ${i + 1}일차${i < opts.filled ? ' 출석함' : ''}` }, h('i', { 'aria-hidden': 'true' }, i === 6 ? icGift() : 'P'), ink,
      dt ? h('small', { class: 'u353-dt num' }, dt) : null);
  });
  let n = opts.filled;
  const bar = h('i', {});
  const num = h('span', { class: 'u353-n num', 'aria-live': 'polite' });
  const go = h('button', { type: 'button', class: 'u353-go' });
  const tool = svg('svg', { class: 'u353-stp', viewBox: '0 0 54 70', 'aria-hidden': 'true' },
    svg('rect', { x: 19, y: 0, width: 16, height: 30, rx: 7, fill: '#101010' }), svg('rect', { x: 10, y: 28, width: 34, height: 14, rx: 4, fill: '#2b2b2e' }), svg('rect', { x: 6, y: 40, width: 42, height: 12, rx: 3, fill: '#30D1B4' }));
  const root = h('div', { class: `u353${n >= 7 ? ' is-done' : ''}` },
    h('div', { class: 'u353-cd' }, h('div', { class: 'u353-in' },
      h('div', { class: 'u353-fr' },
        h('div', { class: 'u353-tt' }, h('b', {}, '7일 출석 도장'), h('span', {}, `오늘 ${fmtNum(opts.perDay)}P · 7일 완성하면 ${fmtNum(opts.bonus)}P 더`)),
        h('div', { class: 'u353-gd' }, ...slots)),
      h('div', { class: 'u353-bk', 'aria-live': 'polite' }, logo('u353-biglogo'), h('b', { class: 'num' }, `+${fmtNum(opts.bonus)}P`), h('span', {}, '7일 출석 완성! 내일부터 새 도장판이 시작돼요')))),
    tool,
    h('div', { class: 'u353-ft' }, num, h('span', { class: 'u353-bar' }, bar), go));
  const info = (today: boolean) => {
    num.textContent = tr(`${Math.min(n, 7)}/7일`); bar.style.width = `${(Math.min(n, 7) / 7) * 100}%`;
    go.textContent = tr(today ? '오늘 출석 완료' : '출석 도장 찍기'); go.disabled = today;
  };
  info(opts.todayDone);

  async function stamp(to: number) {
    const k = Math.max(0, Math.min(6, to - 1));
    const sl = slots[k]!, ink = sl.querySelector('.u353-ink')!;
    if (to <= 1) slots.forEach((s) => s.querySelector('.u353-ink')!.classList.remove('is-on')); // 새 도장판
    const land = () => { ink.classList.add('is-on'); n = to; info(true); if (n >= 7) setTimeout(() => root.classList.add('is-done'), prefersReducedMotion() ? 0 : 450); };
    if (prefersReducedMotion() || !tool.animate) { land(); return; }
    const r = sl.getBoundingClientRect(), rb = root.getBoundingClientRect();
    const x = r.left - rb.left + r.width / 2 - 27, y = r.top - rb.top + r.height / 2 - 64;
    (tool as unknown as HTMLElement).style.opacity = '1';
    const a = tool.animate([
      { transform: `translate(${x + 20}px,${y - 60}px) scale(1.25) rotate(8deg)`, opacity: 0 },
      { transform: `translate(${x}px,${y - 10}px) scale(1.1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${x}px,${y + 2}px) scale(1.04,.92)`, offset: 0.55 },
      { transform: `translate(${x}px,${y - 50}px) scale(1.15)`, opacity: 1, offset: 0.85 },
      { transform: `translate(${x - 10}px,${y - 70}px) scale(1.2)`, opacity: 0 },
    ], { duration: 560, easing: 'ease-in-out' });
    setTimeout(land, 300);
    await a.finished.catch(() => {});
    (tool as unknown as HTMLElement).style.opacity = '0';
  }
  go.addEventListener('click', async () => {
    go.disabled = true;
    const to = await opts.onStamp();
    if (to === null) { go.disabled = false; return; }
    await stamp(to);
  });
  return { el: root, stamp };
}
