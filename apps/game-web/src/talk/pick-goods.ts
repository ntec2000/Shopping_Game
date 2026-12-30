/** 쇼핑몰 홈의 '내 관심사 추천': 관심사 광고 한 장과 맞는 상품. 맞춤 소식에 동의한 회원에게만 상품을 고른다 */
import { h, set } from '../ui/dom.ts';
import type { Product } from '../mall/product.ts';
import { ctxActive } from './app/context-ads.ts';
import { goodsFor } from './app/likes.ts';
import { pickSlot } from './pick-ad.ts';
import { ctxPrefs, likes, onCards } from './room-tools.ts';
import { client } from './session.ts';

export function pickGoods(box: HTMLElement, items: readonly Product[], grid: (items: Product[]) => HTMLElement) {
  if (!client) return;
  const draw = () => {
    const ad = slot(), goods = ctxActive(ctxPrefs()) ? goodsFor(items, likes()) : [];
    set(box, ad || goods.length ? h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, '내 관심사 추천')), ad, goods.length ? grid(goods) : null) : null);
  }, slot = pickSlot(draw);
  draw(); onCards(() => { if (box.isConnected) draw(); });
}
