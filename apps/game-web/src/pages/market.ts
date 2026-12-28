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
import { matchStore } from '../market/area.ts';
import type { Favorites, MyPrize } from '../market/types.ts';

export function page(title: string, draw: (el: HTMLElement, reload: () => void, pg: Page) => Promise<void>): Page {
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

/** 동네 매장: 위치 권한 없이 고른 지역으로 보기. 톡 가게와 등록 매장을 함께 */
export const nearbyPage = () => page('동네 매장', async (el) => {
  const [{ stores }, pl, dt, rs, cats, ss, hr] = await Promise.all([loadStores(), import('./places.ts'), import('../ui/deal-tile.ts'), import('../ui/region-sheet.ts'), import('../menu/biz-cats.ts'), import('../talk/session.ts'), import('../ui/here.ts')]);
  const search = h('input', { class: 'inp', type: 'search', placeholder: '매장명, 업종 또는 주소 검색', 'aria-label': '매장 검색' }), title = h('div', { class: 'ly-h' }), list = h('ul', { class: 'ly-shops' }), count = h('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' }), kinds = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '업종', hidden: true });
  let talk: Awaited<ReturnType<typeof pl.seenShops>> = [], biz = '', here: Awaited<ReturnType<typeof hr.hereNow>> | null = null, limit = 0; const { shopCard } = await import('./shops.ts');
  const way = h('div', { class: 'ly-two' }), dist = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '거리' });
  /** 거리를 고르면 현재 위치를 먼저 묻는다. '전체'는 가까운 순서만 남긴다 */
  const find = async (m: number, stay = false) => { if (!stay) here = await hr.hereNow(); limit = m; draw(); };
  function draw() {
    const c = ss.client, home = dt.town(), q = search.value, b = cats.bizCat(biz), wide = dt.townIn().split(' ')[0] ?? '';
    const far = (text: string) => here && hr.howFar(here.list, here.at, text), fits = (text: string) => { const f = far(text); return !limit || (!!f && (f.same || f.m <= limit)); }, away = (text: string) => { const f = far(text); return f ? f.same ? '같은 동네' : tr('약 {0}').replace('{0}', hr.farText(f.m)) : '거리 모름'; };
    const sorted = <T,>(l: T[], at: (x: T) => string) => { if (!here) return l; const m = (x: T) => { const f = far(at(x)); return f ? f.same ? 0 : f.m : Infinity; }; return l.map((x) => [m(x), x] as const).sort((a, b) => a[0] === b[0] ? 0 : a[0] - b[0]).map((x) => x[1]); };
    const near = sorted(talk.filter((v) => (here ? fits(v.shop.area) : !home || dt.inTown(v.shop.area)) && (!b || cats.inBiz(b, v.shop)) && (!q.trim() || `${v.name} ${v.shop.about} ${v.shop.area}`.toLowerCase().includes(q.trim().toLowerCase()))), (v) => v.shop.area);
    const rows = b ? [] : sorted(stores.filter((s) => matchStore(s, '', q) && (here ? fits(s.address ?? '') : !home || !s.address || dt.inTown(s.address) || (!!wide && s.address.startsWith(wide)))), (s) => s.address ?? '');
    set(way, h('button', { type: 'button', class: here ? 'btn btn--line' : 'btn', 'aria-pressed': String(!here), onclick: () => rs.openRegion(() => { here = null; limit = 0; draw(); }) }, '📍 ', h('span', {}, '선택한 지역')), h('button', { type: 'button', class: here ? 'btn' : 'btn btn--line', 'aria-pressed': String(!!here), onclick: rs.tap(() => find(0)) }, '🎯 ', h('span', {}, '내 현재 위치')));
    set(dist, ...([[500, '500m'], [1000, '1km'], [3000, '3km'], [0, '전체']] as const).map(([m, t]) => h('button', { type: 'button', 'aria-pressed': String(limit === m), onclick: rs.tap(() => find(m, !m)) }, t)));
    set(title, h('h2', {}, here ? tr('{0} 가까운 매장').replace('{0}', here.spot.name) : home ? tr('{0} 매장').replace('{0}', home) : '전체 지역 매장'), h('span', {}, h('button', { type: 'button', class: 'ly-fold', 'aria-expanded': String(!kinds.hidden), onclick: () => { kinds.hidden = !kinds.hidden; draw(); } }, '업종'), h('button', { type: 'button', class: 'ly-all', onclick: () => rs.openRegion(() => { here = null; limit = 0; draw(); }) }, '지역 변경')));
    set(kinds, ...['', ...cats.BIZ_CATS.map((x) => x.id)].map((k) => h('button', { type: 'button', 'aria-pressed': String(biz === k), onclick: () => { biz = k; draw(); } }, cats.bizCat(k)?.name ?? '전체')));
    count.textContent = tr(`매장 ${near.length + rows.length}곳`);
    set(list, ...(c ? near.map((v) => shopCard(c, v, false, here ? [' · ', away(v.shop.area)] : [])) : []), ...rows.map((s) => h('li', { class: 'ly-shop' }, h('a', { href: `#/store/${encodeURIComponent(s.id)}` }, h('span', { class: 'ly-place__i', 'aria-hidden': 'true' }, icStore()), h('span', {}, h('b', {}, s.name), h('small', {}, [s.type, s.address, here ? tr(away(s.address ?? '')) : ''].filter(Boolean).join(' · '))), h('i', { class: 'go', 'aria-hidden': 'true' })))), near.length + rows.length ? null : h('li', { class: 'muted', role: 'status' }, '조건에 맞는 매장이 없어요.'));
  }
  search.addEventListener('input', draw); draw();
  set(el, h('div', { class: 'ly' }, way, title, dist, kinds, search, count, list,
    h('div', { class: 'ly-two' }, h('a', { class: 'btn btn--line', href: '#/places?k=market' }, '🏪 ', h('span', {}, '전국 전통시장')), h('a', { class: 'btn btn--line', href: '#/places?k=vet' }, '🐾 ', h('span', {}, '전국 동물병원'))), h('p', { class: 'muted small' }, '현재 위치는 누를 때만 이 기기에서 확인하고, 저장하거나 보내지 않아요. 거리는 가게가 적은 동네의 가운데까지 잰 어림값이에요.'), h('p', { class: 'muted small' }, hr.CREDIT)));
  void pl.seenShops().then((l) => { talk = l; draw(); }, () => {});
});

