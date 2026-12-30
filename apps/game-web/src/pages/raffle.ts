import { api, type RaffleView } from '../api/index.ts';
import { fmtNum, h, toast, withBusy } from '../ui/dom.ts';
import { play } from '../ui/sfx-game.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

/** 매일 포인트: 하루 한 번 누르면 누구나 같은 포인트. 추첨이나 등수는 없다 */
export function rafflePage(): Page {
  const el = h('div', {});
  async function load() {
    el.replaceChildren(loading(2));
    try { render(await api.raffle()); } catch { el.replaceChildren(retryView(load)); }
  }
  function render(r: RaffleView) {
    const claim = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled: r.claimedToday }, r.claimedToday ? '오늘은 받았어요' : `오늘 ${fmtNum(r.dayPoints)}P 받기`);
    claim.addEventListener('click', () => void withBusy(claim, async () => {
      try { const v = await api.raffleClaim(); play('coin'); toast(`${fmtNum(v.credited ?? v.dayPoints)}P를 받았어요`); render(v); void refreshPoints(); } catch (e) { showError(e); }
    }));
    el.replaceChildren(h('section', { class: 'sheet', 'aria-labelledby': 'rf-h' },
      h('h2', { id: 'rf-h' }, '매일 포인트'),
      h('p', {}, `하루 한 번 누르면 누구나 ${fmtNum(r.dayPoints)}P를 받아요.`),
      h('div', { class: 'rf-tickets', role: 'img', 'aria-label': `이번 주에 ${r.tickets}번 받았어요` }, ...Array.from({ length: r.cap }, (_, i) => h('span', { class: `rf-t${i < r.tickets ? ' is-on' : ''}` }))),
      h('p', { class: 'muted num' }, `이번 주에 ${r.tickets}번 받았어요`), claim),
      h('p', { class: 'notice' }, '추첨이나 등수는 없어요. 돈이나 포인트를 걸지 않고, 받은 포인트는 현금으로 바꿀 수 없어요.'));
  }
  void load();
  return { title: '매일 포인트', el };
}
