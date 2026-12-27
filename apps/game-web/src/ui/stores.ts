/** 매장 목록 캐시와 상품 그림. 첫 화면(홈·매장 광고)이 게임 화면 전체를 끌어오지 않게 여기 따로 둔다 */
import { api, type CardItem, type StoreCatalog, type StoreItem } from '../api/index.ts';
import { h } from './dom.ts';

let cache: Promise<StoreCatalog> | null = null;
export const loadStores = () => (cache ??= api.stores().catch((e) => { cache = null; throw e; }));
export const resetStores = () => { cache = null; };

/** 상품 그림: AI 생성 사진이 있으면 사진, 없으면 매장 색으로 만든 일러스트 카드 */
export function productArt(item: StoreItem | CardItem, hue: number, cls = 'art') {
  if (item.img) return h('img', { class: cls, src: item.img.startsWith('data:image/') ? item.img : `./${item.img}`, alt: item.name, loading: 'lazy', decoding: 'async', draggable: 'false' });
  const el = h('div', { class: `${cls} art--drawn`, role: 'img', 'aria-label': item.name }, item.emoji ? h('i', { 'aria-hidden': 'true' }, item.emoji) : null, h('span', {}, item.name));
  el.style.setProperty('--hue', String(hue));
  return el;
}
