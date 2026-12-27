/** 선물 가게: 회원 가게의 상품을 골라 다른 회원에게 택배로 선물한다. 돈은 보낸 사람이 가게와 직접 셈한다 */
import '../mall.css';
import '../gift.css';
import { ApiFailure, api } from '../api/index.ts';
import { fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { featureOn } from '../ui/features.ts';
import { mall, type Front } from '../mall/api.ts';
import { GIFT_STEP, giftable, giftTotal, inPrice, PRICES, type GiftBox, type MallGift } from '../mall/gift.ts';
import { findProducts, priceOf, type Product, type Shop } from '../mall/product.ts';
import { isZip } from '../mall/ship.ts';
import { talkTo } from '../mall/ship-ui.ts';
import { btn } from '../mall/ui.ts';
import { photoSrc } from '../mall/view.ts';
import { findAddress } from '../ui/address.ts';
import { friendsOf, savedName } from '../talk/friends.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { bannedWord } from '../talk/app/safety.ts';
import * as session from '../talk/session.ts';
import { loading, retryView } from './common.ts';
import { card } from './mall.ts';
import { sure } from '../ui/sure.ts';

const call = <T>(method: 'GET' | 'POST', path = '', body?: object) => api.raw<T>(method, `/v1/mall/gifts${path}`, body);
const names = () => { const m = new Map<string, string>(); for (const r of session.client?.rooms.values() ?? []) for (const [id, p] of Object.entries(r.members)) m.set(id, p.name); return m; };

/** 상품 화면에서 여는 선물 창 */
export function sendGift(p: Product, shop: Shop, key: string, qty: number) {
  const c = session.client; if (!c) throw new Error('톡에 로그인한 뒤 다시 눌러 주세요.');
  const all = friendList(friendsOf(c), names(), []); if (!all.length) throw new Error('선물할 친구가 없어요. 친구를 먼저 추가해 주세요.');
  const now = Date.now(), total = giftTotal(priceOf(p, now, key, qty) * qty, shop);
  const to = h('select', { class: 'inp' }, h('option', { value: '' }, '친구 고르기'), ...all.map((f) => h('option', { value: f.id }, raw(f.name)))), say = h('textarea', { class: 'inp', rows: 3, maxlength: 80, placeholder: tr('카드에 적을 말 (선택)'), 'aria-label': '카드에 적을 말 (선택)' });
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '친구에게 선물하기'), h('p', {}, raw(`${p.name}${key ? ` (${key})` : ''} × ${qty}`)), h('label', { class: 'field' }, '받는 친구', to), say,
    h('p', {}, tr('가게에 낼 돈 {0} (배송비 포함)').replace('{0}', fmtWon(total))), h('p', { class: 'muted' }, '지금은 돈이 나가지 않아요. 친구가 받으면 가게와 톡으로 셈해 주세요. 친구에게는 값이 보이지 않아요. 14일 안에 받지 않으면 저절로 취소돼요.'),
    btn('선물 보내기', 'btn--block btn--lg', async () => {
      if (!to.value) throw new Error('받는 친구를 골라 주세요.'); if (bannedWord(say.value)) throw new Error('내용을 확인해 주세요.');
      const user = to.value; await call('POST', '', { to: user, itemId: p.id, key, qty, card: say.value.trim(), expectTotal: total }); m.close();
      // 선물은 이미 보내졌다. 알림 톡이 안 가도 선물함에는 보인다
      try { await c.send(await c.openDm(user), `🎁 ${tr('선물을 보냈어요. 눌러서 받아 주세요.')}\n${location.origin}${location.pathname}#/gift-shop?t=got`, session.txnId()); toast('선물을 보내고 톡으로 알렸어요.'); } catch { toast('선물을 보냈어요. 알림 톡은 가지 않았으니 친구에게 직접 알려 주세요.'); }
      location.hash = '#/gift-shop?t=sent';
    })), { label: '친구에게 선물하기' });
}

type Tab = 'pick' | 'got' | 'sent';
export function giftShopPage(first = ''): Page {
  let tab: Tab = first === 'got' || first === 'sent' ? first : 'pick';
  const body = h('div', {}), tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '선물 가게' }), el = h('div', { class: 'ml' }, tabs, body);
  const day = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' });
  const bar = () => set(tabs, ...([['pick', '고르기'], ['got', '받은 선물'], ['sent', '보낸 선물']] as const).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === tab), onclick: () => { tab = k; bar(); void load(); } }, l)));
  const load = async () => {
    const mine = tab; set(body, loading(3));
    try { const view = mine === 'pick' ? shelf(await mall.front()) : box(await call<GiftBox>('GET'), mine); if (mine === tab) set(body, ...view); } catch (e) {
      if (mine === tab) set(body, e instanceof ApiFailure && (e.status === 403 || e.status === 404) ? h('div', { class: 'empty' }, h('h2', {}, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.')) : e instanceof ApiFailure && e.code === 'MATRIX_LINK_REQUIRED' ? h('div', { class: 'empty' }, h('h2', {}, '톡에 로그인해 주세요'), h('a', { class: 'btn', href: '#/talk' }, '로그인')) : retryView(() => void load()));
    }
  };
  function shelf(f: Front) {
    const shops = new Map(f.shops.map((s) => [s.id, s])), now = f.now, all = findProducts(giftable(f.products, shops, featureOn('goodsshop')), { q: '', category: '', sub: [], min: 0, max: 0, stock: true, off: false, sort: 'sold' }, shops, now); let range = '';
    if (!all.length) return [h('div', { class: 'empty' }, h('h2', {}, '아직 선물할 상품이 없어요'), h('p', {}, '가게 주인이 선물할 수 있다고 정한 상품이 여기에 모여요.'), h('a', { class: 'btn', href: '#/mall/my' }, '내 상품 올리기'))];
    const list = h('ul', { class: 'ml-grid gf-list' }), chips = h('div', { class: 'ml-chips', role: 'group', 'aria-label': '값' }), draw = () => {
      const rows = all.filter((p) => inPrice(priceOf(p, now), range));
      set(chips, ...PRICES.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === range), onclick: () => { range = k; draw(); } }, l)));
      set(list, ...rows.slice(0, 200).map((p) => card(p, shops.get(p.shopId)?.name ?? '', now)), rows.length ? null : h('li', { class: 'ml-none' }, '이 값에 맞는 선물이 없어요.'));
    };
    draw(); return [h('p', { class: 'muted' }, '상품을 열고 "친구에게 선물하기"를 누르면 택배로 보내요. 하루 5번까지 보낼 수 있어요.'), chips, list];
  }
  function box(b: GiftBox, side: 'got' | 'sent') {
    const who = names(), rows = b[side], act = (g: MallGift, way: string, done: string, data: object = {}) => async () => { await call('POST', `/${g.id}/${way}`, data); toast(done); void load(); };
    const row = (g: MallGift) => { const wait = g.state === 'waiting', mx = (side === 'got' ? g.from : g.to) ?? '', name = (session.client && savedName(session.client, mx)) || who.get(mx) || tr('탈퇴한 회원');
      return h('li', {}, g.photo ? h('img', { src: photoSrc(g.photo), alt: '', loading: 'lazy' }) : null, h('div', {}, h('b', {}, raw(`${g.name}${g.qty > 1 ? ` × ${g.qty}` : ''}`)), h('small', {}, raw(tr(side === 'got' ? '{0} 님이 보냈어요' : '{0} 님에게 보냈어요').replace('{0}', name))), h('small', {}, GIFT_STEP[g.state] ?? g.state, wait ? raw(` · ${tr('{0}까지').replace('{0}', day.format(g.until))}`) : null),
        g.card ? h('p', { class: 'ml-say' }, raw(g.card)) : null, side === 'sent' ? h('small', { class: 'num' }, fmtWon(g.total ?? 0)) : null,
        h('span', { class: 'ml-qty' }, ...(wait && side === 'got' ? [btn('받기', 'btn--sm', () => take(g)), btn('거절하기', 'btn--ghost btn--sm', async () => { if (await sure(tr('이 선물을 거절할까요? 되돌릴 수 없어요.'))) await act(g, 'decline', '선물을 거절했어요.')(); })]
          : wait ? [btn('보내기 취소', 'btn--ghost btn--sm', act(g, 'cancel', '선물을 취소했어요.'))] : side === 'got' && g.orderId ? [h('a', { class: 'btn btn--ghost btn--sm', href: '#/orders' }, '배송 보기')] : g.shopTalk ? [btn('가게와 셈하기', 'btn--ghost btn--sm', async () => { location.hash = await talkTo(g.shopTalk!, `${tr('선물 값을 보내려고 해요.')} ${g.name} × ${g.qty}, ${fmtWon(g.total ?? 0)}`); })] : [])))); };
    const off = h('input', { type: 'checkbox', checked: b.off }); off.onchange = () => { void call('POST', '/receiving', { off: off.checked }).then(() => toast(off.checked ? '이제 선물을 받지 않아요.' : '이제 선물을 받아요.'), () => { off.checked = !off.checked; toast('바꾸지 못했어요. 다시 눌러 주세요.', 'err'); }); };
    return [rows.length ? h('ul', { class: 'ml-lines' }, ...rows.map(row)) : h('div', { class: 'empty' }, h('h2', {}, side === 'got' ? '아직 받은 선물이 없어요' : '아직 보낸 선물이 없어요')), side === 'got' ? h('label', { class: 'ml-check' }, off, '선물 받지 않기') : h('p', { class: 'muted' }, tr('오늘 {0}번 더 보낼 수 있어요.').replace('{0}', String(b.left)))];
  }
  function take(g: MallGift) {
    const zip = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 5, 'aria-label': '우편번호', placeholder: tr('우편번호') });
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '선물 받기'), h('p', { class: 'muted' }, '여기에는 우편번호만 적어요. 자세한 주소는 다음 화면에서 가게에 톡으로 보내고, 선물한 사람에게는 보이지 않아요.'), h('div', { class: 'ml-two' }, zip, findAddress((a) => { zip.value = a.zip; })),
      btn('받기', 'btn--block btn--lg', async () => { if (!isZip(zip.value.trim())) throw new Error('우편번호 다섯 자리를 적어 주세요.'); await call('POST', `/${g.id}/accept`, { zip: zip.value.trim() }); m.close(); toast('선물을 받았어요. 가게에 주소를 보내 주세요.'); location.hash = '#/orders'; })), { label: '선물 받기' });
  }
  bar(); void load(); return { el, title: '선물 가게' };
}
