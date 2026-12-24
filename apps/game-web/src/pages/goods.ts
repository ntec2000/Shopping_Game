/** 굿즈 샵: 회원 가게가 올린 연예인 굿즈만 모아 보는 입구. 상품 화면·장바구니·주문은 쇼핑몰 것을 그대로 쓴다 */
import '../mall.css';
import { ApiFailure } from '../api/index.ts';
import { h, set, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { mall, readCart, type Front } from '../mall/api.ts';
import { findProducts, GOODS, GOODS_KINDS, type Query } from '../mall/product.ts';
import { loading, retryView } from './common.ts';
import { card } from './mall.ts';

export function goodsPage(): Page {
  const el = h('div', { class: 'ml' }), page: Page = { el, title: '굿즈 샵' };
  async function load() {
    set(el, loading(4)); let f: Front;
    try { f = await mall.front(); } catch (e) { set(el, e instanceof ApiFailure && (e.status === 403 || e.status === 404) ? h('div', { class: 'empty' }, h('h2', {}, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.')) : retryView(() => void load())); return; }
    const shops = new Map(f.shops.map((s) => [s.id, s])), skew = f.now - Date.now(), all = f.products.filter((p) => p.category === GOODS);
    const q: Query = { q: '', category: GOODS, sub: [], min: 0, max: 0, stock: false, off: false, sort: 'new' }; let state = '';
    const list = h('ul', { class: 'ml-grid' }), count = h('p', { class: 'muted', role: 'status' });
    const draw = () => {
      const now = Date.now() + skew, rows = findProducts(all, q, shops, now).filter((p) => !state || (p.goods?.used ? 'used' : 'new') === state);
      count.textContent = tr(`상품 ${rows.length}개`);
      set(list, ...rows.slice(0, 200).map((p) => card(p, shops.get(p.shopId)?.name ?? '', now)));
      if (!rows.length) list.append(h('li', { class: 'ml-none' }, all.length ? '찾는 굿즈가 없어요. 다른 말이나 종류로 찾아보세요.' : '아직 올라온 굿즈가 없어요. 첫 굿즈를 올려 보세요.'));
    };
    const search = h('input', { class: 'inp', type: 'search', maxlength: 40, placeholder: '그룹, 가수, 상품 이름', 'aria-label': '굿즈 찾기' }); search.oninput = () => { q.q = search.value.slice(0, 40); draw(); };
    const pick = (label: string, items: readonly (readonly [string, string])[], done: (v: string) => void) => {
      const box = h('div', { class: 'ml-chips', role: 'group', 'aria-label': label }, ...items.map(([v, name], i) => {
        const x = h('button', { type: 'button', 'aria-pressed': String(!i) }, name); x.onclick = () => { for (const y of box.children) y.setAttribute('aria-pressed', String(y === x)); done(v); draw(); }; return x;
      }));
      return box;
    };
    const kinds = pick('굿즈 종류', [['', '전체'], ...GOODS_KINDS.map((k) => [k, k] as const)], (v) => { q.sub = v ? [v] : []; });
    const states = pick('상태', [['', '새것과 중고'], ['new', '새것'], ['used', '중고']], (v) => { state = v; });
    const sort = h('select', { class: 'inp', 'aria-label': '순서' }, h('option', { value: 'new' }, '새로 나온 순'), h('option', { value: 'sold' }, '많이 팔린 순')); sort.onchange = () => { q.sort = sort.value as Query['sort']; draw(); };
    draw();
    set(el, h('div', { class: 'ml-top' }, search, h('a', { class: 'btn btn--ghost', href: '#/mall/cart' }, `담은 것 ${readCart().length}`)), kinds, states, h('div', { class: 'ml-bar' }, count, sort), list,
      h('a', { class: 'ml-open', href: '#/mall/my' }, h('b', {}, '내 굿즈 팔기'), h('small', {}, '가게를 열고 확인을 받으면 올릴 수 있어요')),
      h('p', { class: 'muted' }, '회원 가게가 올린 상품이에요. 까까바톡이나 소속사의 공식 상품이 아니에요.'));
  }
  void load(); return page;
}
