/** 계급과 포인트 (#/my-rank): 내 계급, 진급하면 받는 것, 활동마다 받는 포인트, 이용 안내. 값은 모두 서버가 준다 */
import { api } from '../api/index.ts';
import { fmtNum, h, tr } from '../ui/dom.ts';
import { blank } from '../ui/blank.ts';
import { icSlip } from '../ui/icons.ts';
import { loadFeatures, routeOn } from '../ui/features.ts';
import { rankNow, type RankView } from '../ui/promotion.ts';
import { insignia, RANKS } from '../ui/rank.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { GROUPS, rowOf } from './rank-guide-data.ts';

export interface GuideView { rows: { id: string; min: number; max: number; times: number; cap: number | null }[]; total: number; activity: number }
const TABS = [['rank', '내 계급'], ['acts', '활동별 포인트'], ['how', '이용 안내']] as const;
type Tab = typeof TABS[number][0];
const fill = (s: string, ...v: (string | number)[]) => v.reduce<string>((a, x, i) => a.replace(`{${i}}`, String(x)), tr(s));
const sheet = (title: string, ...body: (Node | string | null)[]) => h('section', { class: 'sheet rg' }, h('h2', {}, title), ...body);
const name = (i: number) => tr(RANKS[i]![0]);

function rankTab(v: RankView): Node[] {
  const next = v.rank + 1, more = v.extra, top = v.at[next] === undefined;
  const gain = (k: string, val: string, note: string) => h('li', {}, h('span', {}, h('b', {}, k), h('small', {}, note)), h('strong', { class: 'num' }, val));
  const line = (i: number) => h('tr', { 'aria-current': i === v.rank ? 'true' : undefined }, h('th', { scope: 'row' }, insignia(i, true), h('span', {}, RANKS[i]![0])),
    h('td', { class: 'num' }, fmtNum(v.at[i] ?? 0)), h('td', { class: 'num' }, v.bonus[i] ? fmtNum(v.bonus[i]!) : '-'), more ? h('td', { class: 'num' }, more[i] ? `+${more[i]}%` : '-') : null);
  const body = h('tbody', {}), from = Math.max(0, Math.min(v.rank - 1, RANKS.length - 5)), near = RANKS.map((_, i) => i).slice(from, from + 5);
  const all = h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { body.replaceChildren(...RANKS.map((_, i) => line(i))); all.remove(); } }, '19단계 모두 보기');
  body.replaceChildren(...near.map(line));
  return [h('section', { class: 'sheet rkc' }, ...rankNow(v)),
    top ? '' : sheet(fill('{0} 진급하면', name(next)), h('ul', { class: 'rg-gain' },
      gain('축하 포인트', `${fmtNum(v.bonus[next] ?? 0)}P`, '진급할 때 한 번'),
      more ? gain('하루 보너스', `+${more[next]}%`, more[v.rank] ? fill('지금은 +{0}%', more[v.rank]!) : '지금은 없어요') : null,
      h('li', {}, h('span', {}, h('b', {}, '새 계급장'), h('small', {}, '톡과 게시판의 내 이름 옆')), insignia(next, true)))),
    more ? sheet('계급별 하루 보너스', h('p', {}, '활동으로 포인트를 모으면 계급에 정해진 만큼 더 받아요. 계급이 높을수록 많아요.'),
      h('p', { class: 'rg-ex num' }, fill('하루에 활동으로 200P를 모으면 {0} +{1}P, {2} +{3}P', name(v.rank), 2 * more[v.rank]!, name(RANKS.length - 1), 2 * more[RANKS.length - 1]!)),
      h('p', { class: 'muted num' }, fill('오늘 받은 보너스 {0}P, 하루에 {1}P까지', fmtNum(v.extraToday ?? 0), fmtNum(v.extraDay ?? 0)))) : null,
    sheet('계급표', h('table', { class: 'rkt rg-t' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '계급'), h('th', { scope: 'col' }, '모은 포인트'), h('th', { scope: 'col' }, '축하'), more ? h('th', { scope: 'col' }, '하루') : null)), body), all),
  ].filter((x): x is HTMLElement => !!x);
}

function actsTab(g: GuideView): Node[] {
  const by = new Map(g.rows.map((r) => [r.id, r]));
  const groups = GROUPS.map(([title, ids]) => [title, ids.flatMap((id) => { const r = by.get(id), t = rowOf(id); return r && t && routeOn(t[1]) ? [[r, t] as const] : []; })] as const).filter(([, l]) => l.length);
  if (!groups.length) return [blank(icSlip, '지금 포인트를 주는 활동이 없어요', '활동이 열리면 여기에 보여요.')];
  return [h('p', { class: 'rg-lead' }, '오늘 값이에요. 많은 항목이 밤 12시에 새 값으로 바뀌어요.'),
    ...groups.map(([title, list]) => sheet(title, h('ul', { class: 'rg-acts' }, ...list.map(([r, [n, href, note]]) => h('li', {}, h('a', { href },
      h('span', {}, h('b', {}, n), h('small', {}, [note ? tr(note) : '', r.times ? fill('하루 {0}번', fmtNum(r.times)) : '', r.cap !== null && (!r.times || r.times * r.max > r.cap) ? fill('하루 {0}P까지', fmtNum(r.cap)) : ''].filter(Boolean).join(', '))),
      h('strong', { class: 'num' }, r.min === r.max ? `${fmtNum(r.max)}P` : `${fmtNum(r.min)}~${fmtNum(r.max)}P`))))))) ];
}

function howTab(v: RankView, g: GuideView | null): Node[] {
  const ask = (q: string, ...a: string[]) => h('div', {}, h('dt', {}, q), ...a.map((x) => h('dd', {}, x)));
  return [sheet('처음이라면', h('ol', { class: 'rg-steps' }, ...[
      ['출석하고 오늘의 미션 하기', '리워드 화면에서 하루 한 번 받아요.'],
      ['톡, 글, 게임 즐기기', '끝까지 한 활동은 포인트가 저절로 쌓여요.'],
      ['진급하고 축하 포인트 받기', '진급 기준에 닿으면 축하 창이 뜨고 포인트가 들어와요.'],
      ['모은 포인트 쓰기', '이모티콘, 꾸미기, 게임 도움에 쓸 수 있어요.'],
    ].map(([a, b]) => h('li', {}, h('b', {}, a), h('small', {}, b)))), h('a', { class: 'btn btn--block', href: '#/perks' }, '오늘 할 일 보기')),
    sheet('자주 묻는 것', h('dl', { class: 'rg-faq' },
      ask('계급은 어떻게 올라가나요?', '활동으로 모은 포인트가 진급 기준에 닿으면 올라가요. 포인트를 써도 계급은 내려가지 않아요.'),
      ask('계급에 세지 않는 포인트는요?', !v.extra ? '선물로 받은 것과 진급 축하 포인트는 세지 않아요.' : '선물로 받은 것, 7일 출석 보너스, 진급 축하 포인트, 계급 보너스는 세지 않아요. 그래서 높은 계급이라고 더 빨리 진급하지 않아요.'),
      v.extra ? ask('하루 보너스가 없는 활동도 있나요?', '친구 초대, 도장, 쿠폰, 대화 속 광고, 매장 적립에는 보너스가 붙지 않아요.') : '',
      ask('포인트가 안 들어왔어요', '같은 활동은 하루 횟수가 있고, 너무 빨리 되풀이하면 세지 않아요. 포인트 내역에서 확인하고, 그래도 없으면 도움 요청으로 알려 주세요.'),
      ask('하루에 얼마까지 모을 수 있나요?', g ? fill('톡과 활동은 {0}P, 나머지는 모두 합쳐 {1}P까지예요. 출석과 초대는 따로 세요.', fmtNum(g.activity), fmtNum(g.total)) : '활동마다 하루 한도가 있어요.'),
      ask('포인트를 돈으로 바꿀 수 있나요?', !v.extra ? '아니요. 포인트는 현금으로 바꿀 수 없어요.' : '아니요. 포인트는 현금으로 바꿀 수 없어요. 계급 보너스와 축하 포인트는 할인권으로도 바꿀 수 없고 앱 안에서만 써요.'))),
    h('nav', { class: 'rg-more', 'aria-label': '더 보기' }, h('a', { href: '#/history' }, '포인트 내역', h('i', { class: 'go', 'aria-hidden': 'true' })), h('a', { href: '#/guide' }, '다른 화면 이용 가이드', h('i', { class: 'go', 'aria-hidden': 'true' })), h('a', { href: '#/help' }, '도움 요청', h('i', { class: 'go', 'aria-hidden': 'true' })))];
}

/** old: 서버에 활동별 안내가 아직 없다. 다시 눌러도 같으므로 미션 화면으로 잇는다 */
export function rankGuidePage(first = ''): Page {
  let tab: Tab = TABS.find(([k]) => k === first)?.[0] ?? 'rank', v: RankView | null = null, g: GuideView | null = null, old = false;
  const body = h('div', { id: 'rg-body', role: 'tabpanel' }), bar = h('div', { class: 'seg', role: 'tablist', 'aria-label': '계급과 포인트' });
  const draw = () => {
    bar.replaceChildren(...TABS.map(([k, n]) => h('button', { type: 'button', role: 'tab', class: 'seg__b', 'aria-controls': 'rg-body', 'aria-selected': String(k === tab), onclick: () => { tab = k; history.replaceState(null, '', `#/my-rank?tab=${k}`); draw(); } }, n)));
    if (v) body.replaceChildren(...(tab === 'rank' ? rankTab(v) : tab === 'acts' ? g ? actsTab(g) : old ? [blank(icSlip, '활동마다 받는 포인트는 미션 화면에 있어요', '오늘 받은 것과 아직 남은 것도 함께 보여요.', h('a', { class: 'btn', href: '#/missions' }, '미션 보러 가기'))] : [retryView(load)] : howTab(v, g)));
  };
  const load = () => { body.replaceChildren(loading(3)); void Promise.all([api.raw<RankView>('GET', '/v1/ranks'), api.raw<GuideView>('GET', '/v1/points/guide').catch((e: { status?: number }) => { old = e.status === 404; return null; }), loadFeatures()]).then(([a, b]) => { v = a; g = b; draw(); }, () => body.replaceChildren(retryView(load))); };
  draw(); load();
  return { el: h('div', {}, bar, body), title: '계급과 포인트' };
}
