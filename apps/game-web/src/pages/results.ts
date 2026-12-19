/** 경매 결과·시세 (#/results): 지난 24시간 가격 내림 경매의 낙찰가와 할인율, 상품별 시세. 표시용 금액이며 결제 없음. */
import { api } from '../api/index.ts';
import { offPermille, pct, summarize, type LiveOutcomes } from '../auction/results.ts';
import { fmtNum, fmtWon, h, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { auctionTabs } from './bid.ts';
import { loading, retryView } from './common.ts';

const hm = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' });
const WHO = { ME: ['나', 'good'], USER: ['회원', 'plain'], AI: ['AI 참여자', 'ai'] } as const;

export function resultsPage(): Page {
  const body = h('div', {}, loading(3));
  const el = h('div', { class: 'results' }, auctionTabs('results'), body);

  async function load() {
    try { render(await api.liveResults()); } catch { body.replaceChildren(retryView(load)); }
  }

  function render(d: LiveOutcomes) {
    const s = summarize(d.rounds);
    if (!s.count) { body.replaceChildren(h('section', { class: 'sheet' }, h('p', { class: 'muted' }, '아직 끝난 경매가 없어요. 첫 경매가 끝나면 결과가 쌓여요.'))); return; }
    const bar = (permille: number) => { const b = h('i', { class: 'results__bar' }); b.style.width = `${Math.min(100, permille / 10)}%`; return h('span', { class: 'results__track', 'aria-hidden': 'true' }, b); };
    body.replaceChildren(
      h('section', { class: 'sheet', 'aria-labelledby': 'rs-sum' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rs-sum' }, '지난 24시간 경매 결과'), h('a', { class: 'link', href: '#/live' }, '다음 경매')),
        h('div', { class: 'mybox__stats' },
          stat('경매', `${fmtNum(s.count)}번`), stat('평균 할인', pct(s.avgOff)), stat('내 낙찰', `${fmtNum(s.mine)}번`)),
        s.best ? h('p', { class: 'results__best' }, '가장 싸게 낙찰: ', h('b', {}, `${s.best.item.emoji ?? ''} ${s.best.item.name}`),
          ` ${fmtWon(s.best.winPrice)} (${pct(offPermille(s.best))} 할인)`) : null,
        h('p', { class: 'muted mybox__note' }, `실제 회원 낙찰 ${fmtNum(s.members)}번 · 나머지는 AI 참여자예요. 금액은 상품 정가 기준 표시이며 실제 결제는 없어요.`)),
      h('section', { class: 'sheet', 'aria-labelledby': 'rs-items' },
        h('h2', { id: 'rs-items' }, '상품별 시세'),
        h('ul', { class: 'mybox__list' }, ...s.items.slice(0, 12).map((it) => h('li', { class: 'mybox__row results__item' },
          h('span', { class: 'mybox__emoji', 'aria-hidden': 'true' }, it.emoji ?? '🎁'),
          h('div', { class: 'mybox__main' }, h('b', {}, it.name),
            h('small', { class: 'muted num' }, `${fmtNum(it.count)}번 · 평균 ${fmtWon(it.avgPrice)} · 최저 ${fmtWon(it.minPrice)}`),
            bar(it.avgOff)),
          h('span', { class: 'mybox__tag is-good num' }, `-${pct(it.avgOff)}`))))),
      h('section', { class: 'sheet', 'aria-labelledby': 'rs-log' },
        h('h2', { id: 'rs-log' }, '최근 낙찰'),
        h('ul', { class: 'mybox__log results__log' }, ...d.rounds.slice(0, 20).map((r) => {
          const [who, tone] = WHO[r.winner];
          return h('li', {}, h('span', { class: 'muted num' }, hm.format(new Date(r.startsAt))),
            h('span', {}, `${r.item.emoji ?? ''} ${r.item.name}`, h('small', { class: 'muted num' }, ` ${fmtWon(r.winPrice)} · -${pct(offPermille(r))}`)),
            h('span', { class: `mybox__tag is-${tone}` }, who));
        }))));
  }
  const stat = (k: string, v: string) => h('div', {}, h('small', { class: 'muted' }, k), h('b', { class: 'num' }, v));

  void load();
  return { el, title: '경매 결과·시세' };
}
