/** 내 활동 포인트 그래프: 이번 달 합계와 지난달 비교, 일·주·월 막대, 고른 칸의 활동별 고리. 본인 기록만(서버가 로그인한 사람 것만 준다) */
import './stats.css';
import { api } from '../api/index.ts';
import { fmtNum, h, raw, set, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';
import { change } from './calc.ts';
import { buckets, compare, GROUPS, type Earned, type Group, type Unit } from './earned.ts';
import { axis, chart, PATTERN, tip } from './echart.ts';
import { rise } from './rise.ts';
import { dayName, pills, say, short } from './view.ts';

const NAME: Record<Group, string> = { talk: '톡과 친구', post: '글과 반응', game: '게임', video: '영상과 광고', daily: '출석과 미션', etc: '그 밖' };
const UNITS = [['day', '일'], ['week', '주'], ['month', '월']] satisfies [Unit, string][];

/** given을 주면(관리자 회원 상세) 그 회원의 것을 그린다 */
export function earnedBox(onMonths?: (m: Earned['months']) => void, given?: Earned): HTMLElement {
  const title = given ? '활동 포인트' : '내 활동 포인트';
  const el = h('section', { class: 'sheet eb', 'aria-labelledby': 'eb-h', hidden: true });
  let unit: Unit = 'day';
  const draw = (e: Earned) => {
    const list = buckets(e, unit), c = compare(e), d = change(c.now, c.same), names = list.map((b) => unit === 'month' ? say('{0}월', Number(b.from.slice(5, 7))) : dayName(b.from));
    const span = (i: number) => { const b = list[i]!; return unit === 'month' ? names[i]! : b.from === b.to ? dayName(b.from) : `${dayName(b.from)} ~ ${dayName(b.to)}`; };
    let at = list.length - 1; const part = h('div', { class: 'eb-pick', 'aria-live': 'polite' });
    const pick = (i: number) => {
      at = i; const b = list[at]!;
      const ring = chart('st-chart--ring', say('{0} 활동별 포인트', span(at)), 1, (l) => ({ series: [{ type: 'pie', radius: ['58%', '96%'], silent: true, label: { show: false }, itemStyle: { borderColor: l.paper, borderWidth: 2, borderRadius: 4 }, data: GROUPS.map((g, k) => ({ name: tr(NAME[g]), value: b.by[k], itemStyle: { color: l.colors[k], decal: PATTERN[k] } })).filter((x) => x.value) }] }));
      set(part, h('h3', {}, raw(span(at)), ' ', h('span', { class: 'num' }, raw(`${fmtNum(b.total)}P`))), b.total ? h('div', { class: 'eb-part' }, ring.el,
        h('ul', { class: 'eb-key' }, ...GROUPS.flatMap((g, k) => { const n = b.by[k]!; if (!n) return []; const mark = h('i', { class: `p${k + 1}`, 'aria-hidden': 'true' }); mark.style.setProperty('--c', `var(--chart-${k + 1})`); return [h('li', {}, mark, h('span', {}, NAME[g]), h('b', { class: 'num' }, raw(`${fmtNum(n)}P `), h('small', {}, raw(`${Math.round(n / b.total * 100)}%`))))]; })))
        : h('p', { class: 'muted' }, '이때 받은 활동 포인트가 없어요.'));
    };
    const bars = chart('st-chart--stack', `${tr(title)}. ${say('{0} 활동별 포인트', `${names[0]} ~ ${names.at(-1)}`)}`, list.length, (l) => ({
      grid: { left: 4, right: 4, top: 12, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
      tooltip: { trigger: 'axis', ...tip(l), axisPointer: { type: 'shadow' }, formatter: (p: unknown) => { const i = (p as { dataIndex: number }[])[0]!.dataIndex; return `${span(i)}  ${fmtNum(list[i]!.total)}P`; } },
      xAxis: { type: 'category', data: names, ...axis(l), splitLine: { show: false } },
      yAxis: { type: 'value', position: 'right', minInterval: 1, splitNumber: 3, ...axis(l), axisLabel: { color: l.soft, fontFamily: APP_FONT, fontSize: 11, formatter: short } },
      series: GROUPS.map((g, k) => ({ type: 'bar', stack: 'a', name: tr(NAME[g]), barMaxWidth: 28, data: list.map((b) => ({ value: b.by[k], itemStyle: { borderRadius: b.by.slice(k + 1).every((n) => !n) ? [4, 4, 0, 0] : 0 } })), itemStyle: { color: l.colors[k], borderColor: l.paper, borderWidth: 1, decal: PATTERN[k] } })),
    }), pick);
    set(el, h('div', { class: 'eb-head' }, h('h2', { id: 'eb-h' }, title)),
      h('div', { class: 'eb-now' }, h('span', { class: 'st-name' }, '이번 달에 받은 포인트'), rise(h('b', { class: 'st-big num' }, raw(`${fmtNum(c.now)}P`)), 'earned', c.now, (n) => `${fmtNum(n)}P`),
        h('small', { class: `st-delta${d ? ` is-${d.dir}` : ''}` }, raw(!d ? tr('지난달 같은 때에는 받은 포인트가 없어요') : d.dir === 'same' ? tr('지난달 같은 때와 같아요') : say(d.dir === 'up' ? '▲ 지난달 같은 때보다 {0}% 많아요' : '▼ 지난달 같은 때보다 {0}% 적어요', d.pct)))),
      h('dl', { class: 'eb-vs' }, h('div', {}, h('dt', {}, '지난달 같은 날까지'), h('dd', { class: 'num' }, raw(`${fmtNum(c.same)}P`))), h('div', {}, h('dt', {}, '지난달 모두'), h('dd', { class: 'num' }, raw(`${fmtNum(c.last)}P`)))),
      pills('기간', UNITS, unit, (k) => { unit = k as Unit; draw(e); }), bars.el, part,
      h('details', { class: 'st-table' }, h('summary', {}, '표로 보기'), h('div', {}, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '기간'), h('th', {}, '합계'), ...GROUPS.map((g) => h('th', {}, NAME[g])))),
        h('tbody', {}, ...list.map((b, i) => h('tr', {}, h('th', { class: 'num' }, raw(span(i))), h('td', { class: 'num' }, raw(fmtNum(b.total))), ...b.by.map((n) => h('td', { class: 'num' }, raw(fmtNum(n)))))).reverse())))),
      h('p', { class: 'muted' }, '막대를 누르면 그때의 활동별 포인트를 보여요. 선물로 받은 포인트는 빼고 세요.'));
    pick(at);
  };
  if (given) { el.hidden = false; draw(given); return el; }
  // 새 서버가 아니면(주소 없음) 이 칸만 숨기고 내역은 그대로 보인다
  void api.raw<Earned>('GET', '/v1/rewards/earned').then((e) => { el.hidden = false; draw(e); onMonths?.(e.months); }).catch(() => el.remove());
  return el;
}
