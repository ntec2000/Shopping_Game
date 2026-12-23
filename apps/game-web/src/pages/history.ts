import { api } from '../api/index.ts';
import { fmtNum, h, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { bySource, monthlyTotals } from '../market/rules.ts';

const dt = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function historyPage(): Page {
  const el = h('div', {});
  async function load() {
    el.replaceChildren(loading(5));
    try {
      const rows = await api.ledger();
      // 모음·사용 나눠 보기: 받은 내역을 기기 안에서 거른다
      const KINDS = [['all', '전체'], ['plus', '모음'], ['minus', '사용']] as const;
      const list = h('div', {});
      const show = (k: string) => {
        const pick = rows.filter((r) => k === 'all' || (k === 'plus' ? r.amount >= 0 : r.amount < 0));
        list.replaceChildren(pick.length ? h('ol', { class: 'log ledger' }, ...pick.map((r) => h('li', {},
          h('span', {}, h('b', {}, r.reason), h('br', {}), h('small', { class: 'num' }, dt.format(new Date(r.at)))),
          h('span', { class: `num ${r.amount >= 0 ? 'plus' : 'minus'}` }, `${r.amount >= 0 ? '+' : ''}${fmtNum(r.amount)}P`))))
          : h('p', { class: 'muted' }, '이 종류의 내역이 없어요.'));
      };
      const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '내역 종류' }, ...KINDS.map(([k, label]) => {
        const b = h('button', { type: 'button', role: 'tab', class: 'seg__b', 'aria-selected': String(k === 'all') }, label);
        b.addEventListener('click', () => { for (const x of tabs.children) x.setAttribute('aria-selected', String(x === b)); show(k); });
        return b;
      }));
      show('all');
      el.replaceChildren(
        h('section', { class: 'sheet', 'aria-labelledby': 'ledger' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'ledger' }, '포인트 내역'), h('span', { class: 'muted' }, '최근 90일')),
          rows.length ? h('ul', { class: 'mon' }, ...monthlyTotals(rows).map((m) => h('li', {}, h('b', {}, `${Number(m.month.slice(5))}월`),
            h('span', { class: 'num plus' }, `+${fmtNum(m.plus)}P`), h('span', { class: 'num minus' }, `${fmtNum(m.minus)}P`)))) : null,
          rows.length ? h('div', {}, tabs, list)
            : h('div', { class: 'empty' }, h('h2', {}, '아직 적립 내역이 없어요'), h('p', {}, '오늘의 미션부터 시작해 보세요.'), h('a', { class: 'btn', href: '#/' }, '미션 보러 가기'))),
        (() => { const src = bySource(rows, Date.now()); return src.total ? h('section', { class: 'sheet', 'aria-labelledby': 'src' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'src' }, '모은 곳'), h('span', { class: 'muted' }, '최근 30일')),
          h('ul', { class: 'src-bars' }, ...src.list.map((x) => { const bar = h('i', {}); bar.style.width = `${Math.max(2, x.pct)}%`; return h('li', {}, h('span', {}, h('b', {}, x.name), h('small', { class: 'num' }, `${fmtNum(x.sum)}P · ${x.pct}%`)), h('span', { class: 'src-bar', 'aria-hidden': 'true' }, bar)); }))) : ''; })(),
        h('section', { class: 'sheet', 'aria-labelledby': 'terms' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'terms' }, '이용 조건')),
          h('ul', { class: 'how' },
            h('li', {}, '포인트는 까까바 할인권으로만 교환할 수 있어요. 현금 출금·송금은 할 수 없어요.'),
            h('li', {}, '영상은 90% 이상 보면 한 번 적립돼요. 같은 영상은 다시 적립되지 않아요.'),
            h('li', {}, '하루 50,000P까지 모을 수 있고(출석 포인트는 별도), 비정상적인 이용이 확인되면 적립이 취소될 수 있어요.'),
            h('li', {}, '문의: 까까바 고객센터'))));
    } catch { el.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, title: '포인트 내역' };
}
