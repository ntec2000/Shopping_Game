/** v10 화면: 찜·쿠폰 지갑의 매장 경품·동네 매장 */
import { api, ApiFailure } from '../api/index.ts';
import { shopGate } from '../api/talk-shop.ts';
import { h, set, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { blank } from '../ui/blank.ts';
import { icBell, icHeart, icStore } from '../ui/icons.ts';
import { loading, retryView } from './common.ts';
import { loadStores } from './play.ts';
import { AREAS } from '../market/rules.ts';
import { savedArea, matchStore } from '../market/area.ts';
import type { Favorites, MyPrize } from '../market/types.ts';

function page(title: string, draw: (el: HTMLElement, reload: () => void, pg: Page) => Promise<void>): Page {
  const el = h('div', {});
  const pg: Page = { el, title };
  const load = () => { pg.dispose?.(); pg.dispose = undefined; el.replaceChildren(loading(3)); draw(el, load, pg).catch((e) => el.replaceChildren(e instanceof ApiFailure && e.status === 404 && !shopGate.closed ? h('div', { class: 'empty' }, h('h2', {}, e.message), h('a', { class: 'btn', href: '#/' }, '홈으로')) : retryView(load))); };
  load();
  return pg;
}
const sheet = (title: string, side: Node | string | null, ...body: (Node | null)[]) =>
  h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, title), side), ...body);

export const favoritesPage = () => page('찜', async (el) => {
  const [f, stores] = await Promise.all([api.raw<Favorites>('GET', '/v1/favorites'), loadStores().catch(() => ({ stores: [] as { id: string; name: string; type: string }[] }))]);
  const name = (id: string) => stores.stores.find((s) => s.id === id);
  set(el,
    f.alerts.length ? sheet('새 소식', h('span', { class: 'muted num' }, `${f.alerts.length}개`), h('ul', { class: 'ib-list' }, ...f.alerts.map((a) => h('li', {}, h('a', { href: `#/store/${encodeURIComponent(a.ref)}` }, h('span', { 'aria-hidden': 'true' }, icBell()), h('span', {}, a.text), h('i', { class: 'go', 'aria-hidden': 'true' })))))) : null,
    sheet('단골 매장', null, f.stores.length ? h('ul', { class: 'ib-list' }, ...f.stores.map((id) => h('li', {}, h('a', { href: `#/store/${encodeURIComponent(id)}` }, h('span', { 'aria-hidden': 'true' }, icStore()), h('span', {}, name(id)?.name ?? id), h('i', { class: 'go', 'aria-hidden': 'true' })))))
      : blank(icHeart, '매장 화면의 ♡를 누르면 경품·타임세일 소식을 모아 보여 줘요.', '', h('a', { class: 'btn', href: '#/nearby' }, '동네 매장'))));
});

/** 쿠폰 지갑에 붙는 "매장 경품" 목록 */
export function myPrizesSheet(): HTMLElement {
  const el = h('div', {});
  if (featureOn('prizes')) void api.raw<{ prizes: MyPrize[] }>('GET', '/v1/me/prizes').then(({ prizes }) => {
    if (!prizes.length) return;
    el.replaceChildren(sheet('매장 경품', h('span', { class: 'muted num' }, `${prizes.length}개`), h('ul', { class: 'wl-list' }, ...prizes.map((p) => h('li', { class: 'wl-item' },
      h('div', {}, h('b', {}, p.title), h('p', { class: 'num muted' }, p.code ?? (p.status === 'LOST' ? '아쉽게 떨어졌어요' : '추첨 기다리는 중')), h('small', { class: 'muted' }, `${p.storeName ?? ''} · ${p.validUntil}까지`)),
      h('span', { class: p.status === 'READY' ? 'tag' : 'tag tag--pending' }, ({ READY: '매장에서 보여 주기', USED: '사용함', WAITING: '응모함', LOST: '미당첨' } as Record<string, string>)[p.status]))))));
  }, () => {});
  return el;
}

/** 동네 매장: 위치 권한 없이 시·도를 골라 보기 */
export const nearbyPage = () => page('동네 매장', async (el) => {
  const { stores } = await loadStores();
  let area = (() => { try { return savedArea(localStorage.getItem('kkb-area'), AREAS); } catch { return ''; } })();
  const search = h('input', { class: 'inp', type: 'search', placeholder: '매장명, 업종 또는 주소 검색', 'aria-label': '매장 검색' });
  const clearSearch = h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': '매장 검색어 지우기' }, '지우기');
  const list = h('ul', { class: 'ib-list' });
  const count = h('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' });
  const draw = () => {
    const rows = stores.filter((s) => matchStore(s, area, search.value));
    count.textContent = tr(`매장 ${rows.length}곳`);
    list.replaceChildren(...(rows.length ? rows.map((s) => h('li', {}, h('a', { href: `#/store/${encodeURIComponent(s.id)}` }, h('span', { 'aria-hidden': 'true' }, icStore()),
      h('span', {}, h('b', {}, s.name), h('br', {}), h('small', { class: 'muted' }, [s.type, s.address].filter(Boolean).join(' · '))), h('i', { class: 'go', 'aria-hidden': 'true' }))))
      : [h('li', { class: 'muted', role: 'status' }, '조건에 맞는 매장이 없어요.')]));
  };
  const sel = h('select', { class: 'inp', 'aria-label': '지역 고르기' }, h('option', { value: '' }, '전체 지역'), ...AREAS.map((a) => h('option', { value: a, selected: a === area }, a)));
  sel.addEventListener('change', () => { area = sel.value; try { localStorage.setItem('kkb-area', area); } catch { /* 무시 */ } draw(); });
  search.addEventListener('input', draw);
  clearSearch.addEventListener('click', () => { search.value = ''; draw(); search.focus(); });
  draw();
  set(el, sheet('지역', null, sel, h('p', { class: 'muted small' }, '내 위치(GPS)는 쓰지 않아요. 고른 지역은 이 기기에만 저장돼요.')), sheet('매장', null, h('div', { class: 'mk-find' }, search, clearSearch), count, list));
});

