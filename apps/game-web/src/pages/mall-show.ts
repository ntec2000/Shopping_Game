/** 총괄 관리자: 쇼핑몰 첫 화면의 배너와 기획전. 저장하면 전체가 한꺼번에 바뀐다 */
import '../mall.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { mall, type Front, type Showcase } from '../mall/api.ts';
import { choosePhotos, inp } from '../mall/editor.ts';
import { matches } from '../mall/product.ts';
import { btn } from '../mall/ui.ts';
import { photoSrc } from '../mall/view.ts';

const MAX = 10, ITEMS = 50;
export async function showcaseBox(): Promise<HTMLElement> {
  const [first, f] = await Promise.all([mall.showcase(true), mall.front()]); let s: Showcase = first;
  const box = h('section', { class: 'sheet' }), byId = new Map(f.products.map((p) => [p.id, p])), name = (id: string) => byId.get(id)?.name ?? '지금은 팔지 않는 상품';
  const live = (x: Showcase): Showcase => ({ banners: x.banners.filter((b) => byId.has(b.itemId)), events: x.events.map((e) => ({ ...e, itemIds: e.itemIds.filter((i) => byId.has(i)) })).filter((e) => e.itemIds.length) }); // 팔지 않게 된 상품이 하나라도 있으면 서버가 저장을 받지 않는다
  const put = async (next: Showcase, said: string) => { s = await mall.saveShowcase(live(next)); toast(said); draw(); };
  const row = (title: string, sub: string, img: string, key: 'banners' | 'events', i: number, edit: () => void) => h('li', {}, img ? h('img', { src: photoSrc(img), alt: '' }) : null, h('div', {}, h('b', {}, raw(title)), h('small', {}, raw(sub)), h('span', { class: 'ml-qty' }, btn('고치기', 'btn--ghost btn--sm', edit),
    i ? btn('위로', 'btn--ghost btn--sm', () => { const l = [...s[key]] as never[]; l.splice(i - 1, 0, ...l.splice(i, 1)); return put({ ...s, [key]: l }, '순서를 바꿨어요.'); }) : null, btn('빼기', 'btn--ghost btn--sm', () => put({ ...s, [key]: (s[key] as unknown[]).filter((_, k) => k !== i) }, '뺐어요.')))));
  const draw = () => set(box, h('h3', {}, '쇼핑몰 배너와 기획전'), f.products.length ? null : h('p', { class: 'muted' }, '파는 상품이 있어야 정할 수 있어요.'),
    s.banners.length ? h('ul', { class: 'ml-lines' }, ...s.banners.map((b, i) => row(b.title, name(b.itemId), b.image, 'banners', i, () => bannerForm(i)))) : null, s.banners.length < MAX && f.products.length ? btn('배너 더하기', 'btn--ghost btn--block', () => bannerForm(-1)) : null,
    s.events.length ? h('ul', { class: 'ml-lines' }, ...s.events.map((e, i) => row(e.title, e.itemIds.map(name).join(', ').slice(0, 80), '', 'events', i, () => eventForm(i)))) : null, s.events.length < MAX && f.products.length ? btn('기획전 더하기', 'btn--ghost btn--block', () => eventForm(-1)) : null);
  const swap = <T>(l: readonly T[], i: number, v: T) => i < 0 ? [...l, v] : l.map((x, k) => k === i ? v : x), need = (v: string) => { const t = v.trim(); if (!t) throw new Error('제목을 적어 주세요.'); return t; };
  function bannerForm(i: number) {
    const old = s.banners[i], title = inp('배너 글', old?.title ?? '', { maxlength: 40 }), pic = h('div', { class: 'pe-photo' }), got = picker(f, old ? [old.itemId] : [], 1); let image = old?.image ?? '';
    const show = () => set(pic, image ? h('img', { src: photoSrc(image), alt: '배너 사진' }) : null, btn('배너 사진 고르기', 'btn--ghost', () => choosePhotos(false, ([x]) => { image = x ?? image; show(); }))); show();
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '배너'), pic, h('p', { class: 'muted' }, '가로가 세로의 두 배인 사진이 잘 맞아요. 저작권이 없는 사진만 써 주세요.'), title, got.el, btn('저장', 'btn--block', async () => {
      const t = need(title.value), [itemId] = got.ids(); if (!image) throw new Error('배너 사진을 골라 주세요.'); if (!itemId) throw new Error('누르면 열 상품을 골라 주세요.');
      await put({ ...s, banners: swap(s.banners, i, { title: t, image, itemId }) }, '배너를 저장했어요.'); m.close();
    })), { label: '배너' });
  }
  function eventForm(i: number) {
    const old = s.events[i], title = inp('기획전 이름', old?.title ?? '', { maxlength: 40 }), got = picker(f, old?.itemIds ?? [], ITEMS);
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '기획전'), title, got.el, btn('저장', 'btn--block', async () => { const t = need(title.value), itemIds = got.ids(); if (!itemIds.length) throw new Error('상품을 골라 주세요.'); await put({ ...s, events: swap(s.events, i, { title: t, itemIds }) }, '기획전을 저장했어요.'); m.close(); })), { label: '기획전' });
  }
  draw(); return box;
}
/** 상품 고르기. max가 1이면 새로 고른 것으로 바뀐다 */
function picker(f: Front, was: readonly string[], max: number) {
  let on = was.filter((id) => f.products.some((p) => p.id === id)); const q = inp('상품 찾기', '', { type: 'search', maxlength: 40 }), list = h('div', { class: 'ml-picks', role: 'group', 'aria-label': '상품' }), shops = new Map(f.shops.map((x) => [x.id, x.name]));
  const draw = () => set(list, ...f.products.filter((p) => on.includes(p.id) || matches(p, q.value, shops.get(p.shopId))).sort((a, b) => Number(on.includes(b.id)) - Number(on.includes(a.id))).slice(0, 60).map((p) => h('button', { type: 'button', 'aria-pressed': String(on.includes(p.id)), onclick: () => {
    if (on.includes(p.id)) on = on.filter((x) => x !== p.id); else if (max === 1) on = [p.id]; else if (on.length < max) on = [...on, p.id]; else toast(`상품은 ${max}개까지예요.`, 'err'); draw();
  } }, raw(p.name), h('small', {}, raw(shops.get(p.shopId) ?? '')))));
  q.oninput = draw; draw(); return { el: h('div', {}, q, list), ids: () => on };
}
