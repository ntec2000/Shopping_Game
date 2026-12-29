
import { TALK } from '../talk/flag.ts';
import { shownNum } from '../ui/shown.ts';
import { api } from '../api/index.ts';
import { fmtNum, h, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { earnedBox } from '../stats/earned-box.ts';
import { monthlyTotals } from '../market/rules.ts';

const dt = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function historyPage(): Page {
  // 달 합계는 서버가 센 것이 오면 바꾼다(목록은 최근 500건까지라 많이 모으면 모자란다)
  let months: ReturnType<typeof monthlyTotals> | null = null;
  const mon = h('ul', { class: 'mon' }), body = h('div', {}), box = earnedBox((m) => { months = m; month(); }), el = h('div', {}, ...(TALK ? [body, box] : [box, body]));
  let rows: Awaited<ReturnType<typeof api.ledger>> = [];
  const month = () => mon.replaceChildren(...(months?.slice(0, 3) ?? monthlyTotals(rows)).map((m) => h('li', {}, h('b', {}, `${Number(m.month.slice(5))}월`), h('span', { class: 'num plus' }, `+${fmtNum(m.plus)}P`), h('span', { class: 'num minus' }, `${fmtNum(m.minus)}P`))));
  async function load() {
    body.replaceChildren(loading(5));
    try {
      rows = await api.ledger(); month();
      // 모음·사용 나눠 보기: 받은 내역을 기기 안에서 거른다
      const KINDS = [['all', '전체'], ['plus', '모음'], ['minus', '사용']] as const;
      const list = h('div', {});
      const show = (k: string, upto = 30) => { // 최근 500건을 한꺼번에 그리지 않는다
        const pick = rows.filter((r) => k === 'all' || (k === 'plus' ? r.amount >= 0 : r.amount < 0));
        list.replaceChildren(...(pick.length ? [h('ol', { class: 'log ledger' }, ...pick.slice(0, upto).map((r) => h('li', {},
          h('span', {}, h('b', {}, r.reason), h('br', {}), h('small', { class: 'num' }, dt.format(new Date(r.at)))),
          h('span', { class: `num ${r.amount >= 0 ? 'plus' : 'minus'}` }, `${r.amount >= 0 ? '+' : ''}${fmtNum(r.amount)}P`)))), ...(pick.length > upto ? [h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => show(k, upto + 30) }, '더 보기')] : [])]
          : [h('p', { class: 'muted' }, '이 종류의 내역이 없어요.')]));
      };
      const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '내역 종류' }, ...KINDS.map(([k, label]) => {
        const b = h('button', { type: 'button', role: 'tab', class: 'seg__b', 'aria-selected': String(k === 'all') }, label);
        b.addEventListener('click', () => { for (const x of tabs.children) x.setAttribute('aria-selected', String(x === b)); show(k); });
        return b;
      }));
      show('all');
      body.replaceChildren(
        h('section', { class: 'sheet', 'aria-labelledby': 'ledger' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'ledger' }, '포인트 내역'), h('span', { class: 'muted' }, '최근 90일')),
          rows.length ? mon : null,
          rows.length ? h('div', {}, tabs, list)
            : h('div', { class: 'empty' }, h('h2', {}, '아직 적립 내역이 없어요'), h('p', {}, '오늘의 미션부터 시작해 보세요.'), h('a', { class: 'btn', href: '#/' }, '미션 보러 가기'))),
        h('section', { class: 'sheet', 'aria-labelledby': 'terms' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'terms' }, '이용 조건')),
          h('ul', { class: 'how' },
            h('li', {}, '포인트는 현금으로 바꿀 수 없어요. 출금과 송금도 할 수 없어요.'),
            h('li', {}, '영상은 90% 이상 보면 한 번 적립돼요. 같은 영상은 다시 적립되지 않아요.'),
            h('li', {}, `하루 ${shownNum('daily.total', 50000)}P까지 모을 수 있고(출석 포인트는 별도), 비정상적인 이용이 확인되면 적립이 취소될 수 있어요.`),
            h('li', {}, '문의: 까까바 고객센터'))));
    } catch { body.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, title: '포인트 내역' };
}
