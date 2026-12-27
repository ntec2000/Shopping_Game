/** 커뮤니티 순위: 게시판·모임·스토리에 쓴 글과 댓글의 점수(서버가 셈). 상금이나 포인트는 없다 */
import '../ui/promotion.css';
import { api, type BoardRankView } from '../api/index.ts';
import { fmtNum, h, raw, set, tr } from '../ui/dom.ts';
import { avatar, myNick } from '../ui/nick.ts';
import { rankCard } from '../ui/promotion.ts';
import { insignia, RANKS } from '../ui/rank.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

type Period = BoardRankView['period'];
const PERIOD: Record<Period, string> = { day: '오늘', week: '이번 주', month: '이번 달' };
let period: Period = 'week';

export function boardRankPage(): Page {
  const el = h('div', {}), body = h('div', {}); let asked = 0;
  const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '순위 기간' }, ...(Object.keys(PERIOD) as Period[]).map((p) => h('button', { type: 'button', role: 'tab', class: 'seg__b', 'data-p': p, onclick: () => { period = p; void load(); } }, PERIOD[p])));
  const mark = (level: number) => h('span', { class: 'nmk nmk-r', role: 'img', 'aria-label': tr(RANKS[level]?.[0] ?? RANKS[0]![0]) }, insignia(RANKS[level] ? level : 0, true));
  async function load() {
    const mine = ++asked;
    for (const b of tabs.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.p === period));
    set(body, loading(2));
    try {
      const v = await api.raw<BoardRankView>('GET', `/v1/ranking/board?period=${period}`); if (mine !== asked) return; // 늦게 온 다른 기간의 답은 버린다
      set(body, h('section', { class: 'sheet', 'aria-labelledby': 'br-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'br-h' }, `${PERIOD[v.period]} TOP 10`), h('span', { class: 'muted num' }, `${v.since}부터`)),
        v.top.length ? h('ol', { class: 'rk-list' }, ...v.top.map((x) => { const name = x.me ? myNick() ?? x.name : x.name; return h('li', { class: x.me ? 'is-me' : undefined },
          h('span', { class: 'rk-n num' }, String(x.rank)), h('span', { class: 'rk-who' }, avatar(name, 28), h('span', {}, raw(name)), mark(x.level), x.me ? h('small', {}, '나') : null), h('b', { class: 'num' }, `활동 ${fmtNum(x.score)}점`)); }))
          : h('p', { class: 'muted' }, '아직 기록이 없어요. 게시판에 첫 글을 남겨 보세요.'),
        h('p', { class: 'rk-me' }, v.me.rank ? `내 순위 ${fmtNum(v.me.rank)}위 · ${fmtNum(v.me.score)}점` : '글이나 댓글을 쓰면 내 순위가 나와요.'),
        h('p', { class: 'muted' }, tr('긴 글 {0}점, 사진·영상 글 {1}점, 짧은 글 {2}점, 댓글 {3}점').replace('{0}', String(v.score.blog)).replace('{1}', String(v.score.media)).replace('{2}', String(v.score.post)).replace('{3}', String(v.score.comment)))),
        h('p', { class: 'notice' }, '게시판, 모임, 스토리에 쓴 글과 댓글을 하루 인정 횟수까지 세요. 순위는 몇 분마다 바뀌고 상금은 없어요. 이름 옆 표시에서 내 계급을 숨기면 순위에도 나오지 않아요.'));
    } catch { if (mine === asked) set(body, retryView(load)); }
  }
  set(el, tabs, body, rankCard(), h('a', { class: 'btn btn--ghost btn--block', href: '#/badges' }, '내 배지 보기'));
  void load();
  return { el, title: '커뮤니티 순위' };
}
