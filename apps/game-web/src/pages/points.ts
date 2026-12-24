/** 포인트 현황: 날짜별 모은 포인트·잔액 그래프와 요약 (#/points). 포인트만 보여 주고 현금 표시는 하지 않는다. */
import { api, type PointStats } from '../api/index.ts';
import { fmtNum, fmtPoint, h, tr } from '../ui/dom.ts';
import { plot } from '../stats/view.ts';
import { dayName } from '../stats/view.ts';
import { earnedBox } from '../stats/earned-box.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { featureOn } from '../ui/features.ts';
import { insignia, rankOf } from '../ui/rank.ts';

/** 까까바톡 활동 계급(스위치 ranks가 켜졌을 때만) */
function rankRow(earned: number) {
  const r = rankOf(earned);
  return h('div', { class: 'rk' }, insignia(r.i), h('span', {}, h('small', {}, '까까바톡 활동 계급'), h('b', {}, r.name), h('small', { class: 'num' }, r.left ? `다음 계급까지 ${fmtNum(r.left)}P` : '가장 높은 계급이에요')));
}

type Mode = 'earned' | 'spent' | 'balance';
const MODE_LABEL: Record<Mode, string> = { earned: '모은 포인트', spent: '쓴 포인트', balance: '보유 포인트' };
const RANGES = [7, 30, 90] as const;
const dot = (d: string) => `${d.slice(0, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}.`;

export function pointsPage(): Page {
  let days: number = 7, mode: Mode = 'earned', data: PointStats | null = null;
  const body = h('div', {}), mine = earnedBox();
  const tabs = h('nav', { class: 'lx-tabs', 'aria-label': '기간' }, ...RANGES.map((d) =>
    h('button', { type: 'button', 'aria-selected': String(d === days), onclick: () => { days = d; sync(); void load(); } }, `${d}일`)));
  const el = h('div', { class: 'points' }, mine, tabs, body);

  function sync() { [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(RANGES[i] === days))); }

  async function load() {
    body.replaceChildren(loading(2));
    try { data = await api.pointStats(days); render(); } catch { body.replaceChildren(retryView(load)); }
  }

  function render() {
    if (!data) return;
    const s = data;
    const series = s.days.map((d) => ({ date: d.date, value: d[mode] }));
    const modeBar = h('div', { class: 'seg', role: 'tablist', 'aria-label': '그래프 종류' },
      ...(['earned', 'spent', 'balance'] as Mode[]).map((m) => h('button', { type: 'button', class: 'seg__b', role: 'tab', 'aria-selected': String(m === mode), onclick: () => { mode = m; render(); } },
        MODE_LABEL[m])));
    const table = h('table', { class: 'sr-only' }, h('caption', {}, '날짜별 포인트'),
      h('tr', {}, h('th', {}, '날짜'), h('th', {}, '모음'), h('th', {}, '사용'), h('th', {}, '보유')),
      ...s.days.map((d) => h('tr', {}, h('td', {}, dot(d.date)), h('td', {}, fmtPoint(d.earned)), h('td', {}, fmtPoint(d.spent)), h('td', {}, fmtPoint(d.balance)))));
    body.replaceChildren(
      h('section', { class: 'sheet', 'aria-labelledby': 'pt-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'pt-h' }, '포인트 현황'), h('a', { class: 'link', href: '#/history' }, '내역 보기')),
        h('p', { class: 'muted points__range' }, `${dot(s.range.from)}~${dot(s.range.to)}`),
        modeBar,
        plot('line', series.map((d) => d.value), series.map((d) => dayName(d.date)), tr(MODE_LABEL[mode])),
        table),
      h('section', { class: 'sheet points__sum', 'aria-label': '포인트 요약' },
        row('보유 포인트', fmtPoint(s.balance), true),
        row('오늘 모은 포인트', fmtPoint(s.todayEarned)),
        row(`${s.range.days}일 동안 모은 포인트`, fmtPoint(s.periodEarned)),
        row('하루 평균', fmtPoint(s.avgEarned)),
        row('가장 많이 모은 날', s.best ? `${dot(s.best.date)} ${fmtNum(s.best.earned)}P` : '아직 없어요'),
        row('지금까지 모은 포인트', fmtPoint(s.lifetimeEarned)), featureOn('ranks') ? rankRow(s.lifetimeEarned) : null),
      h('section', { class: 'sheet points__sum', 'aria-labelledby': 'pt-use' },
        h('h3', { id: 'pt-use', class: 'points__sub' }, `${s.range.days}일 동안 쓴 포인트`),
        row('쓴 포인트 합계', `-${fmtPoint(s.periodSpent)}`, true),
        row('할인권 교환', `-${fmtPoint(s.spentBy.coupon)}`),
        row('아이템 구매', `-${fmtPoint(s.spentBy.item)}`),
        ...(s.spentBy.other ? [row('그 밖', `-${fmtPoint(s.spentBy.other)}`)] : []),
        h('a', { class: 'link points__go', href: '#/exchange' }, '포인트 쓰러 가기')));
  }

  function row(k: string, v: string, big = false) {
    return h('div', { class: big ? 'points__row is-big' : 'points__row' }, h('span', {}, k), h('b', { class: 'num' }, v));
  }

  void load();
  return { el, title: '포인트 현황' };
}
