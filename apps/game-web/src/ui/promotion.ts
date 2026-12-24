/** 진급: 새 계급에 닿으면 축하 포인트를 받고 알려 준다. 계급과 포인트는 서버가 정한다. 내 계급 카드와 계급표도 여기 */
import { api } from '../api/index.ts';
import { fmtNum, h, tr } from './dom.ts';
import { modalOpen, openModal } from './modal.ts';
import { insignia, RANKS } from './rank.ts';
import './promotion.css';

export interface RankView { rank: number; earned: number; at: number[]; bonus: number[]; due: number[] }
let busy = false, last = 0, off = false;
/** 포인트가 바뀐 뒤 부른다. 1분에 한 번까지. 서버에 계급 기능이 없으면 이번에는 다시 묻지 않는다 */
export async function checkPromotion(): Promise<void> {
  if (busy || off || Date.now() - last < 60_000 || modalOpen()) return; busy = true; last = Date.now();
  try {
    const v = await api.raw<RankView>('GET', '/v1/ranks'); if (!v.due?.length) return;
    const r = await api.raw<{ rank: number; got: number; ranks: number[] }>('POST', '/v1/ranks/claim', {}); if (!r.got) return;
    const name = RANKS[r.rank]?.[0] ?? '', m = openModal(h('section', { class: 'sheet pm' }, h('div', { class: 'pm-mark' }, insignia(r.rank)), h('h2', {}, tr('{0} 진급을 축하해요').replace('{0}', tr(name))),
      h('p', { class: 'pm-got num' }, `+${fmtNum(r.got)}P`), h('p', { class: 'muted' }, r.ranks.length > 1 ? tr('{0}단계 진급 축하 포인트를 한 번에 받았어요.').replace('{0}', String(r.ranks.length)) : '진급 축하 포인트를 받았어요.'),
      h('p', { class: 'muted' }, '포인트를 할인권으로 바꿔도 계급은 그대로예요.'), h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '확인')), { label: '진급 축하' });
    void import('./shell.ts').then((x) => x.refreshPoints());
  } catch (e) { if ((e as { status?: number }).status === 404) off = true; } finally { busy = false; }
}
/** 내 계급, 다음 계급까지, 계급표 */
export function rankCard(): HTMLElement {
  const box = h('section', { class: 'sheet rkc', hidden: true });
  void api.raw<RankView>('GET', '/v1/ranks').then((v) => {
    const next = v.at[v.rank + 1], from = v.at[v.rank]!, pct = next === undefined ? 100 : Math.max(0, Math.min(100, Math.round((v.earned - from) / (next - from) * 100)));
    box.replaceChildren(h('div', { class: 'rk' }, insignia(v.rank), h('span', {}, h('small', {}, '까까바톡 활동 계급'), h('b', {}, RANKS[v.rank]![0]))),
      h('progress', { max: 100, value: pct, 'aria-label': '다음 계급까지' }),
      h('p', { class: 'num' }, next === undefined ? '가장 높은 계급이에요' : tr('{0}까지 {1}P 남았어요').replace('{0}', tr(RANKS[v.rank + 1]![0])).replace('{1}', fmtNum(Math.max(0, next - v.earned)))),
      h('p', { class: 'muted' }, '계급은 활동으로 모은 포인트로 올라가요. 포인트를 할인권으로 바꾸거나 써도 내려가지 않아요.'),
      h('details', {}, h('summary', {}, '계급표 보기'), h('table', { class: 'rkt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '계급'), h('th', { scope: 'col' }, '모은 포인트'), h('th', { scope: 'col' }, '축하 포인트'))),
        h('tbody', {}, ...RANKS.map(([n], i) => h('tr', { 'aria-current': i === v.rank ? 'true' : undefined }, h('th', { scope: 'row' }, insignia(i, true), h('span', {}, n)), h('td', { class: 'num' }, `${fmtNum(v.at[i] ?? 0)}P`), h('td', { class: 'num' }, v.bonus[i] ? `${fmtNum(v.bonus[i]!)}P` : '-')))))));
    box.hidden = false;
  }, () => {});
  return box;
}
