/** 내 가게: 가게 정보, 상품, 블록으로 쌓는 상세 페이지, 주문, 문의 */
import { insight } from './insight.ts';
import '../mall.css';
import { findAddress } from '../ui/address.ts';
import { api, ApiFailure } from '../api/index.ts';
import { acts, fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { ORDER_STATUS, pickupText } from './orders.ts';
import { mall, type Alerts, type Mine } from '../mall/api.ts';
import { SELLER } from '../mall/alert.ts';
import { alertBox, itemTools, orderTools, partialButton, salesTab } from './mall-tools.ts';
import { area, choosePhotos, inp, pageEditor, pickOne, uploading } from '../mall/editor.ts';
import { cleanBlock, PAGE_MAX } from '../mall/blocks.ts';
import { bizNoOk, CATEGORIES, GOODS, GOODS_KINDS, checkProduct, cleanProduct, splitFacts, stockOf, UNITS, variantKeys, type Coupon, type Product, type Shop, type Tree } from '../mall/product.ts';
import { shipView } from '../mall/ship-ui.ts';
import { btn } from '../mall/ui.ts';
import { richField, said } from '../mall/rich-field.ts';
import { keywordAds } from '../mall/keyword-ads.ts';
import { photoSrc } from '../mall/view.ts';
import { lucide } from '../ui/lucide.ts';
import { featureOn } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { queueDesk } from '../mall/queue-ui.ts';
import { staffLog } from '../mall/staff-ui.ts';
import { adSummary, agencyBox, slotBoard } from '../mall/ad-slots.ts';
import { SKINS, skinClass, skinLayout, skinName, skinOf, type SkinId } from '../mall/skins.ts';
import { sure } from '../ui/sure.ts';

/** 스킨 견본에 쓰는 예시 상품: 앱에 든 공개 사진(public/stores/credits.json에 출처) */
const SAMPLE: Record<SkinId, [string, string, number][]> = {
  basic: [['s15-2', '만년필', 32000], ['s15-3', '색연필 24색', 12000], ['s15-4', '스케치북', 6500], ['s15-1', '줄 노트', 4000]],
  food: [['s19-1', '짜장면', 7000], ['s19-2', '짬뽕', 8500], ['s19-3', '탕수육 (소)', 16000], ['s19-4', '군만두', 6000]],
  cafe: [['s14-1', '딸기 생크림 케이크', 6500], ['s14-3', '티라미수', 6000], ['s20-1', '인절미', 4500], ['s20-4', '약식', 3500]],
  fashion: [['s09-3', '수제 로퍼', 89000], ['s09-2', '러닝화', 119000], ['s16-3', '라탄 바구니', 24000], ['s16-2', '유리 캔들', 18000]],
  beauty: [['s10-2', '립 틴트', 14000], ['s08-1', '장미 꽃다발', 39000], ['s08-2', '튤립 한 단', 22000], ['s08-4', '해바라기 꽃다발', 29000]],
  market: [['s11-1', '딸기 500g', 9900], ['s11-2', '귤 3kg', 15000], ['s11-3', '사과 5개', 12000], ['s11-4', '샤인머스캣 1송이', 13000]],
};
/** 가게 화면 견본: 고른 스킨으로 실제 손님 화면과 같은 이름(class)을 써서 그린다 */
function skinPreview(id: SkinId, v: Shop): HTMLElement {
  const items = SAMPLE[id], cover = v.cover ? photoSrc(v.cover) : `./stores/${items[0]![0]}.webp`;
  return h('div', { class: `ml${skinClass(id)}`, 'aria-hidden': 'true' },
    h('section', { class: 'ml-shop' }, h('img', { class: 'ml-cover', src: cover, alt: '' }), h('div', { class: 'ml-who' }, v.logo ? h('img', { src: photoSrc(v.logo), alt: '' }) : null, h('div', {}, h('h2', {}, raw(v.name || tr('우리 가게'))), h('p', {}, raw(v.intro || tr('한 줄 소개가 여기에 보여요')))))),
    h('ul', { class: `ml-grid${skinLayout(id) === 'grid' ? '' : ` ml-lay-${skinLayout(id)}`}` }, ...items.map(([pic, name, won]) => h('li', {}, h('a', {}, h('span', { class: 'ml-pic' }, h('img', { src: `./stores/${pic}.webp`, alt: '', loading: 'lazy' })), h('span', { class: 'ml-name' }, name), h('div', { class: 'ml-price' }, h('b', { class: 'num' }, fmtWon(won))), h('small', {}, raw(v.name || tr('우리 가게'))))))));
}
/** 판매자: 견본을 보고 스킨을 고른다. 고른 값은 '저장'을 눌러야 손님 화면에 반영된다 */
function pickSkin(v: Shop, now: SkinId, done: (id: SkinId) => void) {
  let at = now; const phone = h('div', { class: 'sk-phone' }), note = h('p', { class: 'muted', 'aria-live': 'polite' });
  const tabs = h('div', { class: 'ml-chips', role: 'group', 'aria-label': '스킨' }), draw = () => { set(phone, skinPreview(at, v)); note.textContent = tr(SKINS.find(([k]) => k === at)![3]); for (const b of tabs.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.k === at)); };
  for (const [k, name] of SKINS) tabs.append(h('button', { type: 'button', 'data-k': k, onclick: () => { at = k; draw(); } }, name));
  const m = openModal(h('div', { class: 'sheet sk-pick' }, h('h2', {}, '매장 스킨 고르기'), tabs, note, phone, h('p', { class: 'muted' }, '예시 상품으로 보여 드려요. 내 가게 이름·로고·대표 사진은 그대로 써요.'),
    btn('이 스킨 쓰기', 'btn--block', () => { done(at); m.close(); toast('골랐어요. 아래 저장을 누르면 손님 화면에 바뀌어요.'); }),
    btn('기본으로 되돌리기', 'btn--ghost btn--block', () => { done('basic'); m.close(); toast('기본으로 되돌렸어요. 저장을 누르면 반영돼요.'); }),
    btn('취소', 'btn--ghost btn--block', () => m.close())), { label: '매장 스킨 고르기' });
  draw();
}

/** 테이블마다 QR 한 장: 찍으면 이 가게 쇼핑몰이 테이블 번호와 함께 열린다. 인쇄해서 테이블에 붙인다 */
function tableQrs(s: Shop) {
  const base = `${location.origin}${location.pathname}#/mall?shop=${encodeURIComponent(s.id)}&table=`, keys = s.tableKeys ?? [];
  if (keys.length < (s.tables ?? 0)) { toast('가게 정보를 한 번 저장하면 테이블 QR이 만들어져요.'); return; }
  const m = openModal(h('div', { class: 'sheet tq' }, h('h2', {}, '테이블 QR'), h('p', { class: 'muted' }, '인쇄해서 테이블마다 붙여 주세요. 손님은 찍고 주문하고, 결제는 매장에서 해요.'),
    h('div', { class: 'tq-grid' }, ...Array.from({ length: s.tables ?? 0 }, (_, i) => h('figure', {}, qrImg(`${base}${i + 1}&k=${keys[i]}`, tr('테이블 {0}번').replace('{0}', String(i + 1)), 140), h('figcaption', {}, raw(s.name), h('b', {}, tr('테이블 {0}번').replace('{0}', String(i + 1))))))),
    btn('인쇄', 'btn--block', () => { print(); }),
    // 번호만 바꿔 매장 밖에서 주문하는 일이 생기면 새로 만든다: 예전 QR은 바로 못 쓴다
    btn('QR 새로 만들기', 'btn--ghost btn--block', async () => { if (!await sure(tr('새로 만들면 붙여 둔 QR은 모두 못 써요. 새로 인쇄해서 바꿔 붙여 주세요. 만들까요?'))) return; const n = await mall.saveShop({ ...s, newTableKeys: true } as Shop); m.close(); tableQrs(n); })), { label: '테이블 QR' });
}

const HOUR = 3_600_000;
const field = (label: string, el: HTMLElement) => h('label', { class: 'field' }, label, el);
const num = (e: HTMLInputElement) => { const n = Number(e.value); return Number.isFinite(n) ? Math.round(n) : 0; };
// 자정(1440분)은 시각 칸에 00:00으로 보이고, 닫는 시각 00:00은 자정으로 읽는다 (24시간 가게도 저장되게)
const time = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, mins = (s: string) => { const [a = 0, b = 0] = s.split(':').map(Number); return a * 60 + b; }, closeMins = (s: string) => mins(s) || 1440;

function editProduct(host: HTMLElement, old: Product | null, shop: Shop, back: () => void) {
  let p = old ?? cleanProduct({ shopId: shop.id, category: CATEGORIES[0], stock: 10 });
  const money = { type: 'number', min: 0, step: 10, inputmode: 'numeric' };
  const name = inp('상품 이름', p.name, { maxlength: 120 }), cat = pickOne('분류', CATEGORIES.filter((c) => c !== GOODS || featureOn('goodsshop') || p.category === GOODS).map((c) => [c, c] as const), p.category), price = inp('정상가(원)', p.price || '', money), sale = inp('할인가(원, 선택)', p.sale || '', money), stock = inp('재고', p.stock, { type: 'number', min: 0, inputmode: 'numeric' });
  const words = inp('찾는 말 (쉼표로 20개까지)', p.keywords.join(', ')), prep = inp('준비하는 데 걸리는 시간(분)', p.prep, { type: 'number', min: 10, inputmode: 'numeric' }), amount = inp('들어 있는 양', p.unit?.amount ?? '', { type: 'number', min: 0, inputmode: 'decimal' }), unit = pickOne('단위', UNITS.map((u) => [u, u] as const), p.unit?.unit ?? 'g');
  const spots = [0, 1, 2].map((i) => [inp(`${i + 1}번째 장소 이름`, p.places?.[i]?.name ?? '', { maxlength: 20, placeholder: i ? '예: 창고' : '예: 매장' }), inp(`${i + 1}번째 장소 수량`, p.places?.[i]?.qty ?? '', { type: 'number', min: 0, inputmode: 'numeric' })] as const), hold = inp('묶어 둘 수 (진열·예약분, 팔지 않아요)', p.hold || '', { type: 'number', min: 0, inputmode: 'numeric' });
  const placesOf = () => spots.map(([n, q]) => ({ name: n.value.trim(), qty: num(q) })).filter((x) => x.name && x.qty >= 0 && Number.isInteger(x.qty));
  const bulkFrom = inp('몇 개부터', p.bulk?.[0]?.from ?? '', { type: 'number', min: 2, max: 99 }), bulkOff = inp('한 개에 덜 받을 값(원)', p.bulk?.[0]?.off ?? '', money);
  const hours = p.deal ? Math.round((p.deal.until - p.deal.from) / HOUR) : 0, dealPrice = inp('타임딜 값(원)', p.deal?.price ?? '', money), dealHours = inp('몇 시간 동안 (168까지)', hours || '', { type: 'number', min: 1, max: 168 });
  const gOk = [0, 1, 2].map(() => h('input', { type: 'checkbox', checked: p.goods?.ok === true })), gUsed = pickOne('상태', [['new', '새것'], ['used', '중고']], p.goods?.used ? 'used' : 'new'), gProof = inp('정품이라고 설명한 근거 (선택)', p.goods?.proof ?? '', { maxlength: 200, placeholder: '예: 공식 판매처 영수증이 있어요' });
  const gift = h('input', { type: 'checkbox', checked: p.gift === true });
  const goodsBox = h('section', { class: 'sheet' }, h('h3', {}, '굿즈 확인'), field('상태', gUsed), h('label', { class: 'ml-check' }, gOk[0]!, '가짜나 불법 복제품이 아니에요'), h('label', { class: 'ml-check' }, gOk[1]!, '사진은 내가 직접 찍었어요. 공식 사진이나 남의 사진이 아니에요'), h('label', { class: 'ml-check' }, gOk[2]!, '새것인지 중고인지와 상태를 사실대로 적었어요'), field('정품이라고 설명한 근거 (선택)', gProof), h('p', { class: 'muted' }, '공연 표, 응모권, 당첨권, 랜덤 박스는 올릴 수 없어요. 서로 다른 회원 3명이 신고하면 먼저 숨기고 관리자가 확인해요.'));
  let path = (p.categoryPath ?? []).slice(1), tree: Tree = {}; const subs = h('div', { class: 'ml-two' });
  const drawSubs = () => { goodsBox.hidden = cat.value !== GOODS; if (cat.value === GOODS && !tree[GOODS]) tree[GOODS] = Object.fromEntries(GOODS_KINDS.map((x) => [x, []])); drawSteps(); }, drawSteps = () => set(subs, ...[Object.keys(tree[cat.value] ?? {}), path[0] ? tree[cat.value]?.[path[0]] ?? [] : []].map((list, i) => { if (!list.length) return null; const s = pickOne(i ? '소분류' : '중분류', [['', '고르지 않음'], ...list.map((x) => [x, x] as const)], path[i] ?? ''); s.onchange = () => { path = [...path.slice(0, i), s.value].filter(Boolean); drawSubs(); }; return field(i ? '소분류' : '중분류', s); }));
  cat.onchange = () => { path = []; drawSubs(); }; void mall.categories().then((r) => { tree = r.tree; drawSubs(); }, () => { /* 옛 서버에는 없다 */ });
  const photos = h('div', { class: 'pe-thumbs' }), opts = h('div', {}), errors = h('div', { role: 'alert' });
  const deal = () => !num(dealPrice) || !num(dealHours) ? null : p.deal && p.deal.price === num(dealPrice) && hours === num(dealHours) ? p.deal : { price: num(dealPrice), from: Date.now(), until: Date.now() + num(dealHours) * HOUR };
  const read = (): Product => p = cleanProduct({ ...p, name: name.value, category: cat.value, categoryPath: [cat.value, ...path], price: num(price), sale: num(sale), stock: num(stock), ...(featureOn('giftshop') ? { gift: gift.checked } : {}), keywords: words.value.split(','), prep: num(prep), unit: Number(amount.value) > 0 ? { amount: Number(amount.value), unit: unit.value } : null, deal: deal(), ...(cat.value === GOODS ? { goods: { ok: gOk.every((x) => x.checked), used: gUsed.value === 'used', proof: gProof.value } } : { goods: undefined }), ...(featureOn('placestock') ? { hold: num(hold) || 0, places: p.options.length ? [] : placesOf(), ...(placesOf().length && !p.options.length ? { stock: placesOf().reduce((n, x) => n + x.qty, 0) } : {}) } : {}), ...(featureOn('bulkprice') ? { bulk: num(bulkFrom) >= 2 && num(bulkOff) >= 10 ? [{ from: num(bulkFrom), off: num(bulkOff) }] : [] } : {}) });
  const drawPhotos = () => set(photos, ...p.photos.map((s, i) => h('button', { type: 'button', 'aria-label': i ? `${i + 1}번째 사진을 대표로` : '대표 사진 빼기', onclick: () => { p.photos = i ? [s, ...p.photos.filter((_, k) => k !== i)] : p.photos.slice(1); drawPhotos(); } }, h('img', { src: photoSrc(s), alt: '' }), raw(i ? '★' : '✕'))),
    p.photos.length < 10 ? btn('사진 더하기', 'btn--ghost', () => choosePhotos(true, (s) => { p.photos = [...p.photos, ...s].slice(0, 10); drawPhotos(); }, () => toast('짧은 쪽이 1000px보다 작은 사진은 흐리게 보일 수 있어요.'))) : null);
  const drawOpts = () => set(opts, ...p.options.map((o, i) => {
    const a = inp('옵션 이름 (예: 크기)', o.name, { maxlength: 20 }), v = inp('값 (쉼표로, 예: S, M, L)', o.values.join(', '));
    a.onchange = v.onchange = () => { const list = [...p.options]; list[i] = { name: a.value, values: v.value.split(',') }; p = cleanProduct({ ...read(), options: list }); drawOpts(); };
    return h('div', { class: 'ml-two' }, a, v);
  }), p.options.length < 2 ? btn('옵션 더하기', 'btn--ghost btn--sm', () => { p.options = [...p.options, { name: ['크기', '색'][p.options.length]!, values: [] }]; drawOpts(); }) : null,
  variantKeys(p.options).length ? h('table', { class: 'pe-vars' }, h('thead', {}, h('tr', {}, h('th', {}, '조합'), h('th', {}, '더하는 값'), h('th', {}, '재고'))), h('tbody', {}, ...p.variants.map((x) => {
    const add = inp(`${x.key} 더하는 값`, x.add, { type: 'number', step: 10 }), st = inp(`${x.key} 재고`, x.stock, { type: 'number', min: 0 }); add.oninput = () => { x.add = num(add); }; st.oninput = () => { x.stock = Math.max(0, num(st)); };
    return h('tr', {}, h('th', { scope: 'row' }, raw(x.key)), h('td', {}, add), h('td', {}, st));
  }))) : null);
  const facts = area('상품 정보 (한 줄에 하나, 예: 원산지: 국산)', p.facts.map(([a, b]) => `${a}: ${b}`).join('\n'), 2000, 4);
  const editor = h('div', {}), drawPage = () => set(editor, pageEditor(p.page, (x) => { p.page = x; }, read, p.id));
  facts.onchange = () => {
    const { facts: list, rest } = splitFacts(facts.value); p.facts = list; if (!rest) return;
    if (p.page.length >= PAGE_MAX) { toast('블록은 60개까지예요.', 'err'); return; }
    p.page = [...p.page, cleanBlock({ t: 'text', text: rest })!]; facts.value = list.map(([a, b]) => `${a}: ${b}`).join('\n'); drawPage(); toast('설명 글은 상세 페이지의 맨 아래로 옮겼어요.');
  };
  const save = async (status: Product['status']) => {
    if (uploading) throw new Error('사진을 다 올린 뒤에 다시 눌러 주세요.');
    read(); const bad = status === 'open' ? checkProduct(p) : []; set(errors, bad.length ? h('ul', { class: 'pe-bad' }, ...bad.map((x) => h('li', {}, x))) : null);
    if (bad.length) { errors.scrollIntoView({ block: 'center' }); return; }
    p = await mall.saveItem({ ...p, status }); toast(status === 'open' ? '상품을 올렸어요.' : '임시로 저장했어요.'); back();
  };
  drawPhotos(); drawOpts(); drawPage(); const first = JSON.stringify(read()), leave = async () => { if ((uploading || JSON.stringify(read()) !== first) && !await sure(tr('저장하지 않은 내용이 있어요. 그래도 나갈까요?'))) return; back(); };
  set(host, h('div', { class: 'ml-h' }, h('h2', {}, old?.id ? '상품 고치기' : '상품 올리기'), btn('돌아가기', 'btn--ghost btn--sm', leave)),
    h('section', { class: 'sheet' }, h('h3', {}, '사진'), photos, h('h3', {}, '기본 정보'), field('상품 이름', name), field('분류', cat), subs, h('div', { class: 'ml-two' }, field('정상가', price), field('할인가', sale)), field('재고 (옵션이 있으면 조합마다 적어요)', stock), field('찾는 말', words), h('div', { class: 'ml-two' }, field('양 (단위 가격 계산)', amount), field('단위', unit)), field('준비 시간(분)', prep), featureOn('giftshop') ? h('label', { class: 'ml-check' }, gift, '회원끼리 선물할 수 있어요 (택배를 켠 가게만, 이용권과 서비스는 빼고)') : null), goodsBox,
    h('section', { class: 'sheet' }, h('h3', {}, '옵션'), opts), h('section', { class: 'sheet' }, h('h3', {}, '타임딜 (선택)'), h('div', { class: 'ml-two' }, dealPrice, dealHours)), featureOn('placestock') ? h('section', { class: 'sheet' }, h('h3', {}, '장소별 재고 (선택)'), h('p', { class: 'muted' }, '옵션이 없는 상품만 쓸 수 있어요. 적으면 재고는 장소 수량의 합이 되고, 주문은 위 장소부터 빼요. 취소·반품은 첫 장소로 돌아와요.'), ...spots.map(([n, q]) => h('div', { class: 'ml-two' }, n, q)), hold) : null, featureOn('bulkprice') ? h('section', { class: 'sheet' }, h('h3', {}, '많이 살 때 할인 (선택)'), h('p', { class: 'muted' }, '정한 개수 이상 담으면 한 개 값에서 빼 줘요. 예: 10개부터 한 개에 300원'), h('div', { class: 'ml-two' }, bulkFrom, bulkOff)) : null,
    h('section', { class: 'sheet' }, h('h3', {}, '상세 페이지'), editor), h('section', { class: 'sheet' }, h('h3', {}, '상품 정보'), facts), errors,
    acts(btn('판매 시작', 'btn--block btn--lg', () => save('open')), btn('임시 저장', 'btn--ghost btn--block', () => save('draft')), old?.id ? btn('상품 지우기', 'btn--ghost btn--block', async () => { if (!await sure(tr('이 상품을 지울까요? 되돌릴 수 없어요.'))) return; await mall.removeItem(p.id); back(); }) : null));
  scrollTo(0, 0);
}

function shopForm(s: Shop | null, can: readonly string[], done: () => void, seed: Partial<Shop> = {}, shops: readonly Shop[] = []) {
  /** 제휴 가게 고르기: 상대도 나를 골라야 제휴 할인권이 쓰인다 */
  const picked = new Set(s?.partners ?? []), others = s && featureOn('partnercoupon') ? shops.filter((o) => o.id !== s.id) : [];
  const mateBox = others.length ? h('div', { class: 'ml-chips', role: 'group', 'aria-label': '제휴 가게' }, ...others.slice(0, 60).map((o) => { const b = h('button', { type: 'button', 'aria-pressed': String(picked.has(o.id)) }, raw(o.name), (o.partners ?? []).includes(s!.id) ? ' ✓' : ''); b.onclick = () => { if (!picked.delete(o.id)) { if (picked.size >= 10) { toast('제휴 가게는 10곳까지예요.', 'err'); return; } picked.add(o.id); } b.setAttribute('aria-pressed', String(picked.has(o.id))); }; return b; })) : null;
  const v: Shop = s ?? { id: '', name: '', intro: '', logo: '', cover: '', address: '', phone: '', owner: '', bizNo: '', mailOrderNo: '', open: 600, close: 1260, offDays: [], status: 'PENDING', coupons: [], notice: '', ...seed };
  const name = inp('가게 이름', v.name, { maxlength: 40 }), intro = inp('한 줄 소개', v.intro, { maxlength: 100 }), notice = richField(area('알림 글 (선택)', v.notice, 200, 2), '알림 글', v.rich), owner = inp('대표자 이름', v.owner, { maxlength: 30 }), biz = inp('사업자등록번호', v.bizNo, { maxlength: 12, inputmode: 'numeric' }), mail = inp('통신판매업 신고번호 (있으면)', v.mailOrderNo, { maxlength: 30 });
  const addr = inp('주소', v.address, { maxlength: 100 }), phone = inp('가게 전화', v.phone, { maxlength: 20, type: 'tel' }), open = inp('여는 시각', time(v.open), { type: 'time' }), close = inp('닫는 시각', time(v.close), { type: 'time' }), days = new Set(v.offDays);
  const type = pickOne('판매자 유형', [['business', '사업자'], ['personal', '개인']], v.sellerType ?? 'business'), personal = () => type.value === 'personal', bizRow = field('사업자등록번호', biz), mailRow = field('통신판매업 신고', mail), note = h('p', { class: 'muted' });
  const drawType = () => { bizRow.hidden = mailRow.hidden = personal(); note.textContent = tr(personal() ? '이름, 주소, 전화는 관리자만 확인하고 손님에게는 개인 판매자라고만 보여요. 계속 팔아 돈을 벌면 사업자 등록이 필요해요.' : '사업자 정보는 손님에게 보여요.') + (s && (s.sellerType ?? 'business') !== type.value ? ` ${tr('유형을 바꾸면 관리자가 다시 확인할 때까지 가게가 닫혀요.')}` : ''); }; type.onchange = drawType; drawType();
  const staffIds = inp('직원 톡 아이디', (v.staff ?? []).join(', '), { maxlength: 2600, placeholder: '@아이디:kkakkabatalk.com' });
  const BIZ: [string, string, NonNullable<Shop['layout']>][] = [['', '고르지 않음', 'grid'], ['food', '식당', 'menu'], ['cafe', '카페·빵집', 'menu'], ['fashion', '옷·잡화', 'gallery'], ['beauty', '꾸밈·미용', 'gallery'], ['goods', '생활·식품', 'list'], ['etc', '그 밖', 'grid']];
  const LAY: [NonNullable<Shop['layout']>, string][] = [['grid', '바둑판 (사진 두 줄)'], ['menu', '메뉴판 (이름과 값 한 줄씩)'], ['gallery', '큰 사진 (한 줄에 하나)'], ['list', '목록 (작은 사진과 설명)']];
  const bizKind = pickOne('업종', BIZ.map(([k, n]) => [k, n] as const), v.biz ?? ''), lay = pickOne('가게 첫 화면 모양', LAY, v.layout ?? 'grid');
  bizKind.addEventListener('change', () => { const b = BIZ.find((x) => x[0] === bizKind.value); if (b) lay.value = b[2]; });
  let skin = skinOf(v); const skinLabel = h('b', {}, skinName(skin));
  const skinRow = h('div', { class: 'field' }, '매장 스킨', h('div', { class: 'ml-two' }, skinLabel, btn('견본 보고 고르기', 'btn--ghost btn--sm', () => pickSkin({ ...v, name: name.value.trim(), intro: intro.value.trim() }, skin, (k) => { skin = k; skinLabel.textContent = tr(skinName(k)); lay.value = skinLayout(k); }))));
  const lineUp = h('input', { type: 'checkbox', checked: !!v.queue }) as HTMLInputElement, talkAsk = h('input', { type: 'checkbox', checked: !!v.talkAsk }) as HTMLInputElement;
  const tables = inp('테이블 수', v.tables ?? 0, { type: 'number', min: 0, max: 100, inputmode: 'numeric' });
  const won = { type: 'number', min: 0, step: 100, inputmode: 'numeric' }, sh = v.shipping, ships = h('input', { type: 'checkbox', checked: !!sh }), base = inp('기본 배송비(원)', sh?.base ?? 3000, won), free = inp('얼마부터 무료 (0이면 없음)', sh?.freeFrom ?? 0, won), jeju = inp('제주에 더하는 값(원)', sh?.jeju ?? 0, won), island = inp('섬에 더하는 값(원)', sh?.island ?? 0, won), zips = area('섬 지역 우편번호 (쉼표로)', sh?.islandZips.join(', ') ?? '', 4000, 2);
  const shipBox = h('div', {}, h('div', { class: 'ml-two' }, field('기본 배송비(원)', base), field('얼마부터 무료 (0이면 없음)', free)), h('div', { class: 'ml-two' }, field('제주에 더하는 값(원)', jeju), field('섬에 더하는 값(원)', island)), field('섬 지역 우편번호 (쉼표로)', zips)), drawShip = () => { shipBox.hidden = !ships.checked; }; ships.onchange = drawShip; drawShip();
  const readShip = () => {
    if (!ships.checked) return null;
    const list = zips.value.split(/[\s,]+/).filter(Boolean), n = [base, free, jeju, island].map(num);
    if (n.some((x) => x < 0)) throw new Error('배송비를 다시 확인해 주세요.');
    if (list.some((z) => !/^\d{5}$/.test(z)) || list.length > 500) throw new Error('섬 지역 우편번호는 다섯 자리로 500개까지 적어 주세요.');
    return { base: n[0]!, freeFrom: n[1]!, jeju: n[2]!, island: n[3]!, islandZips: [...new Set(list)] };
  };
  const pic = (key: 'logo' | 'cover', label: string) => { const box = h('div', { class: 'pe-photo' }), draw = () => set(box, v[key] ? h('img', { src: photoSrc(v[key]), alt: label }) : null, btn(label, 'btn--ghost', () => choosePhotos(false, ([x]) => { v[key] = x!; draw(); }))); draw(); return box; };
  const off = h('div', { class: 'ml-chips', role: 'group', 'aria-label': '쉬는 요일' }, ...[...'일월화수목금토'].map((d, i) => { const b = h('button', { type: 'button', 'aria-pressed': String(days.has(i)) }, d); b.onclick = () => { if (!days.delete(i)) days.add(i); b.setAttribute('aria-pressed', String(days.has(i))); }; return b; }));
  return h('section', { class: 'sheet' }, h('h2', {}, s ? '가게 정보' : '가게 만들기'), s ? null : h('p', { class: 'muted' }, '관리자가 확인하면 가게가 열려요.'), pic('logo', '로고 고르기'), pic('cover', '대표 사진 고르기'),
    field('가게 이름', name), field('한 줄 소개', intro), field('알림 글', notice.el), can.includes('personal') ? field('판매자 유형', type) : null, note, field('대표자', owner), bizRow, mailRow, field('주소', addr), findAddress((a) => { addr.value = `${a.road}${a.extra} `; addr.focus(); }), field('전화', phone), h('div', { class: 'ml-two' }, field('여는 시각', open), field('닫는 시각', close)), h('p', { class: 'muted' }, '쉬는 요일'), off, ...(can.includes('shipping') ? [h('label', { class: 'ml-check' }, ships, '택배로도 보내요'), shipBox] : []), ...(featureOn('shoplayout') ? [field('업종', bizKind), field('가게 첫 화면 모양 (업종을 고르면 알맞은 모양으로 바뀌어요)', lay), skinRow] : []), ...(s && featureOn('mallstaff') ? [field('직원 톡 아이디 (쉼표로, 10명까지. 주문 받기·준비·건넴만 할 수 있어요)', staffIds), staffLog()] : []), ...(s && featureOn('mallqueue') ? [h('label', { class: 'ml-check' }, lineUp, '줄서기 받기 (손님이 앱으로 줄을 서요)')] : []), ...(s && featureOn('shoptalk') ? [h('label', { class: 'ml-check' }, talkAsk, '톡 문의 받기 (상품 페이지에 톡 문의 단추가 보여요)'), h('p', { class: 'muted' }, '켜면 손님이 내 톡 아이디를 알 수도 있어요. 답은 가게 이름과 사진으로 보여요.')] : []), ...(mateBox ? [h('p', { class: 'muted' }, '제휴 가게 (✓는 상대도 나를 고른 곳. 서로 골라야 제휴 할인권을 쓸 수 있어요)'), mateBox] : []), ...(featureOn('tableorder') ? [field('테이블 수 (가게 안 QR 주문, 0이면 끔)', tables), s && (s.tables ?? 0) > 0 ? btn('테이블 QR 인쇄', 'btn--ghost', () => tableQrs(s)) : null] : []),
    btn(s ? '저장' : '가게 열기 신청', 'btn--block', async () => {
      if (name.value.trim().length < 2) throw new Error('가게 이름을 두 글자 이상 적어 주세요.');
      if (!owner.value.trim() || !addr.value.trim() || !phone.value.trim()) throw new Error('대표자, 주소, 전화를 모두 적어 주세요.');
      if (!personal() && !bizNoOk(biz.value)) throw new Error('사업자등록번호를 다시 확인해 주세요.');
      if (closeMins(close.value) <= mins(open.value)) throw new Error('닫는 시각을 여는 시각보다 뒤로 정해 주세요.');
      const r = await mall.saveShop({ ...v, name: name.value.trim(), intro: intro.value.trim(), notice: notice.body().text, rich: notice.body().rich, owner: owner.value.trim(), bizNo: personal() ? '' : biz.value.trim(), mailOrderNo: personal() ? '' : mail.value.trim(), ...(can.includes('personal') ? { sellerType: type.value as 'personal' | 'business' } : {}), ...(can.includes('shipping') ? { shipping: readShip() } : {}), address: addr.value.trim(), phone: phone.value.trim(), open: mins(open.value), close: closeMins(close.value), offDays: [...days], ...(mateBox ? { partners: [...picked] } : {}), ...(featureOn('shoplayout') ? { biz: bizKind.value, layout: lay.value as NonNullable<Shop['layout']>, skin } : {}), ...(s && featureOn('mallstaff') ? { staff: [...new Set(staffIds.value.split(/[\s,]+/).filter(Boolean))].slice(0, 10) } : {}), ...(s && featureOn('mallqueue') ? { queue: lineUp.checked } : {}), ...(s && featureOn('shoptalk') ? { talkAsk: talkAsk.checked } : {}), ...(featureOn('tableorder') ? { tables: Math.max(0, Math.min(100, Math.trunc(Number(tables.value)) || 0)) } : {}) });
      toast(r.status === 'APPROVED' ? '가게를 저장했어요.' : '신청했어요. 관리자가 확인하면 열려요.'); done();
    }));
}
/** 할인 규칙 한곳 보기: 지금 걸린 할인권·할인 값·타임딜·많이 살 때 할인을 한 표로. 고치기는 각 자리에서 */
function discountRules(s: Shop, items: readonly Product[]): HTMLElement | null {
  const now = Date.now(), day = (ms: number) => new Date(ms).toLocaleDateString(), rows: [string, string, string][] = [
    ...s.coupons.filter((c) => c.until > now).map((c) => [tr('할인권'), c.title, `${c.pct ? `${c.pct}%` : fmtWon(c.off)}${c.min ? ` · ${fmtWon(c.min)}${tr('부터')}` : ''} · ~${day(c.until)}`] as [string, string, string]),
    ...items.filter((p) => p.sale && p.sale < p.price).map((p) => [tr('할인 값'), p.name, `${fmtWon(p.price)} → ${fmtWon(p.sale)}`] as [string, string, string]),
    ...items.filter((p) => p.deal && p.deal.until > now).map((p) => [tr('타임딜'), p.name, `${fmtWon(p.deal!.price)} · ~${new Date(p.deal!.until).toLocaleString()}`] as [string, string, string]),
    ...items.flatMap((p) => (p.bulk ?? []).map((b) => [tr('많이 살 때'), p.name, tr('{0}개부터 한 개에 {1} 덜').replace('{0}', String(b.from)).replace('{1}', fmtWon(b.off))] as [string, string, string]))];
  if (!rows.length) return null;
  return h('section', { class: 'sheet' }, h('h3', {}, '지금 걸린 할인'), h('p', { class: 'muted' }, '할인이 겹치면 할인 값·타임딜·많이 살 때 할인이 먼저 붙고, 할인권은 주문 금액에서 한 장만 빼요.'),
    h('table', { class: 'ka-rep' }, h('thead', {}, h('tr', {}, h('th', {}, '종류'), h('th', {}, '이름'), h('th', {}, '내용'))), h('tbody', {}, ...rows.map(([k, n, v]) => h('tr', {}, h('td', {}, k), h('td', {}, raw(n)), h('td', {}, raw(v)))))));
}
function couponForm(s: Shop, kinds: boolean, done: () => void, shops: readonly Shop[] = []) {
  const mates = featureOn('partnercoupon') ? shops.filter((o) => (s.partners ?? []).includes(o.id) && (o.partners ?? []).includes(s.id)) : [], partner = h('select', { class: 'inp' }, ...mates.map((o) => h('option', { value: o.id }, raw(o.name)))) as HTMLSelectElement, partnerRow = field('어느 제휴 가게 손님에게', partner);
  const title = inp('이름 (예: 첫 주문 할인)', '', { maxlength: 30 }), kind = pickOne('할인 방법', [['off', '원 할인'], ['pct', '% 할인']], 'off'), amount = inp('얼마나', '', { type: 'number', min: 1 }), min = inp('얼마부터 (원)', '', { type: 'number', min: 0 }), max = inp('최대 할인 (원)', '', { type: 'number', min: 0 }), days = inp('며칠 동안', 30, { type: 'number', min: 1, max: 365 });
  const type = pickOne('할인권 종류', [['regular', '누구나'], ['first', '이 가게 첫 주문'], ['shipping', '배송비 무료'], ['tier', '많이 산 손님'], ...(mates.length ? [['partner', '제휴 가게 손님'] as [string, string]] : []), ...(featureOn('regulars') ? [['again', '여러 번 온 단골'], ['birthday', '생일이 든 달의 단골']] as [string, string][] : []), ...(featureOn('membership') ? [['member', '월정액 회원'] as [string, string]] : [])], 'regular'), visits = inp('90일 동안 몇 번 온 손님', 3, { type: 'number', min: 2, max: 50, inputmode: 'numeric' }), visitsRow = field('90일 동안 몇 번 온 손님', visits), autoSay = h('p', { class: 'muted' }, '조건에 맞는 손님에게 저절로 들어가요. 누가 받았는지는 보이지 않아요.'), spend = inp('이 가게에서 얼마 넘게 산 손님 (원)', '', { type: 'number', min: 1, inputmode: 'numeric' }), spendRow = field('이 가게에서 얼마 넘게 산 손님 (원)', spend), how = h('div', { class: 'ml-two' }, kind, amount), maxRow = field('최대 할인 (원)', max);
  const shape = () => { how.hidden = maxRow.hidden = type.value === 'shipping'; spendRow.hidden = type.value !== 'tier'; partnerRow.hidden = type.value !== 'partner'; visitsRow.hidden = type.value !== 'again'; autoSay.hidden = !['again', 'birthday', 'member'].includes(type.value); }; type.onchange = shape; shape();
  return h('section', { class: 'sheet' }, h('h3', {}, '할인권'), h('ul', { class: 'ml-coupons' }, ...s.coupons.map((c) => h('li', {}, h('span', {}, h('b', {}, raw(c.title)), h('small', {}, c.kind === 'shipping' ? '배송비 무료' : c.pct ? `${c.pct}% 할인` : `${fmtWon(c.off)} 할인`, c.kind === 'first' ? h('span', {}, raw(' · '), '이 가게 첫 주문') : c.kind === 'tier' ? h('span', {}, raw(' · '), `${fmtWon(c.spendFrom ?? 0)} 넘게 산 손님`) : c.kind === 'partner' ? h('span', {}, raw(' · '), tr('{0} 손님').replace('{0}', shops.find((o) => o.id === c.partner)?.name ?? tr('제휴 가게'))) : c.kind === 'again' ? h('span', {}, raw(' · '), `90일에 ${c.visits ?? 2}번 넘게 온 손님`) : c.kind === 'birthday' ? h('span', {}, raw(' · '), '생일이 든 달') : c.kind === 'member' ? h('span', {}, raw(' · '), '월정액 회원') : null)), btn('없애기', 'btn--ghost btn--sm', async () => { await mall.saveShop({ ...s, coupons: s.coupons.filter((x) => x !== c) }); done(); })))),
    title, kinds ? field('할인권 종류', type) : null, spendRow, partnerRow, visitsRow, autoSay, how, h('div', { class: 'ml-two' }, field('얼마부터 (원)', min), maxRow), field('며칠 동안', days), btn('할인권 만들기', 'btn--ghost btn--block', async () => {
      const ship = type.value === 'shipping', n = ship ? 0 : num(amount), pct = !ship && kind.value === 'pct', from = num(spend);
      if (ship && !title.value.trim()) throw new Error('할인권 이름을 적어 주세요.');
      if (ship && !s.shipping) throw new Error('먼저 가게 정보에서 택배를 켜 주세요.');
      if (type.value === 'tier' && from < 1) throw new Error('얼마 넘게 산 손님에게 줄지 적어 주세요.');
      if (type.value === 'again' && (num(visits) < 2 || num(visits) > 50)) throw new Error('몇 번 온 손님에게 줄지 2부터 50까지 적어 주세요.');
      if (!ship && (!title.value.trim() || n < 1 || (pct && n > 90) || (!pct && n < 100))) throw new Error('할인권 이름과 할인 값을 확인해 주세요. %는 90까지, 원은 100원부터예요.');
      if (s.coupons.length >= 10) throw new Error('할인권은 10개까지예요.');
      const c: Coupon = { id: crypto.randomUUID(), title: title.value.trim(), off: pct ? 0 : n, pct: pct ? n : 0, max: ship ? 0 : num(max), min: num(min), until: Date.now() + Math.min(365, Math.max(1, num(days))) * 24 * HOUR, ...(kinds ? { kind: type.value as Coupon['kind'] } : {}), ...(type.value === 'tier' ? { spendFrom: from } : {}), ...(type.value === 'partner' ? { partner: partner.value } : {}), ...(type.value === 'again' ? { visits: num(visits) } : {}) };
      await mall.saveShop({ ...s, coupons: [...s.coupons, c] }); done();
    }));
}
/** 처음 가게를 열 때: 업종을 고르면 소개·영업시간을 채워 주고, 이름을 정한 뒤 나머지 칸으로 간다 */
const KINDS: [string, string, Partial<Shop>][] = [
  ['☕', '카페', { intro: '직접 내린 커피와 차를 파는 동네 카페예요.', open: 480, close: 1320 }],
  ['🥐', '빵집·디저트', { intro: '매일 아침 굽는 빵과 디저트를 팔아요.', open: 420, close: 1260 }],
  ['🍲', '식당', { intro: '집밥처럼 든든한 한 끼를 차려요.', open: 660, close: 1260 }],
  ['🥬', '마트·식품', { intro: '신선한 채소와 생활 식품을 팔아요.', open: 540, close: 1320 }],
  ['💐', '꽃·선물', { intro: '꽃다발과 작은 선물을 준비해 드려요.', open: 600, close: 1200 }],
  ['🛍️', '그 밖', {}],
];
function startShop(can: readonly string[], done: () => void): HTMLElement {
  const box = h('div', {});
  const one = () => set(box, h('section', { class: 'sheet' }, h('h2', {}, '어떤 가게인가요?'), h('p', { class: 'muted' }, '고르면 소개와 영업시간을 채워 드려요. 나중에 바꿀 수 있어요.'),
    h('div', { class: 'ml-kinds', role: 'group', 'aria-label': '업종' }, ...KINDS.map(([icon, kind, seed]) => h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => two(seed) }, `${icon} ${tr(kind)}`)))));
  const two = (seed: Partial<Shop>) => { const name = inp('가게 이름', '', { maxlength: 40, placeholder: '예: 골목 빵집' }); set(box, h('section', { class: 'sheet' }, h('h2', {}, '가게 이름을 정해 주세요'), field('가게 이름', name),
    acts(btn('다음', 'btn--block', () => { if (name.value.trim().length < 2) throw new Error('가게 이름을 두 글자 이상 적어 주세요.'); set(box, shopForm(null, can, done, { ...seed, name: name.value.trim() })); scrollTo(0, 0); }), btn('업종 다시 고르기', 'btn--ghost btn--block', one)))); name.focus(); };
  one(); return box;
}

const NEXT: Record<string, [string, string][]> = { placed: [['accept', '주문 받기'], ['cancel', '거절']], accepted: [['ready', '준비 끝'], ['cancel', '취소']], ready: [['picked', '손님이 받아 감'], ['noshow', '오지 않음']] };

/** 값을 누르면 그 자리가 입력칸이 된다. 그사이 팔린 재고를 덮지 않게 저장 직전의 상품에서 값만 바꾼다 */
function priceEdit(p: Product, done: () => void): HTMLElement {
  if (p.held || p.status !== 'open' && p.status !== 'hidden') return h('b', { class: 'num' }, fmtWon(p.sale || p.price));
  const key = p.sale ? 'sale' : 'price', name = tr(p.sale ? '할인가' : '가격'), box = h('span', { class: 'ml-now' });
  const show = (back = false) => { const b = h('button', { type: 'button', class: 'ml-now__b num', 'aria-label': `${p.name} ${name} ${fmtWon(p[key])} ${tr('고치기')}`, onclick: edit }, fmtWon(p[key]), lucide('pencil')); set(box, b); if (back) b.focus(); };
  const edit = () => {
    const e = inp(name, p[key], { type: 'number', inputmode: 'numeric', step: 10, min: 0 }), go = btn('저장', 'btn--sm', async () => {
      if (num(e) === p[key]) { show(true); return; }
      const now = (await mall.mine()).products.find((x) => x.id === p.id); if (!now) { done(); return; }
      const next = { ...now, [key]: num(e) }, bad = key === 'sale' && num(e) < 100 ? ['가격은 100원부터, 10원 단위로 적어 주세요.'] : checkProduct(next); if (bad[0]) throw new Error(bad[0]);
      await mall.saveItem(next); done();
    });
    e.onkeydown = (k) => { if (k.isComposing) return; if (k.key === 'Enter') go.click(); else if (k.key === 'Escape') show(true); };
    set(box, e, go, btn('취소', 'btn--ghost btn--sm', () => show(true))); e.focus(); e.select();
  };
  show(); return box;
}

export function mallSellerPage(): Page {
  const el = h('div', { class: 'ml' }), page: Page = { el, title: '내 가게' }; let tab = 'items', shops: Shop[] = [];
  async function load() {
    set(el, loading(4)); let d: Mine;
    shops = featureOn('partnercoupon') ? (await mall.front().catch(() => null))?.shops ?? [] : [];
    try { d = await mall.mine(); } catch (e) { set(el, e instanceof ApiFailure && [403, 404].includes(e.status) ? h('div', { class: 'empty' }, h('h2', {}, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.')) : retryView(() => void load())); return; }
    const again = () => void load(), s = d.shop, can = d.can ?? []; if (!s) { set(el, featureOn('mallstaff') ? h('a', { class: 'btn btn--ghost btn--block', href: '#/mall/staff' }, '직원으로 일하는 가게') : null, startShop(can, again)); return; }
    const alerts: Alerts | null = await mall.alerts().catch(() => null); // 0040 서버부터. 없으면 매출, 표, 할인권 종류를 숨긴다
    try { if (alerts) localStorage.setItem(SELLER, ['-', ...alerts.orders.slice(-100)].join(',')); } catch { /* 알림만 못 한다 */ }
    const waiting = d.orders.filter((o) => o.shipping ? ['placed', 'accepted', 'returning', 'exchanging'].includes(o.status) : NEXT[o.status]).length, tabs: [string, string][] = [['items', `상품 ${d.products.length}`], ['orders', `주문 ${waiting}`], ['asks', `문의 ${d.asks.filter((a) => !a.answer).length}`], ...(alerts ? [['sales', '매출'] as [string, string]] : []), ...(s.status === 'APPROVED' ? [['ads', '광고'] as [string, string]] : []), ...(featureOn('stats') ? [['stats', '통계'] as [string, string]] : []), ['shop', '가게']];
    const state: Record<Product['status'], string> = { open: '파는 중', hidden: '숨김', review: '확인 중', draft: '임시 저장' };
    const items = () => [btn('상품 올리기', 'btn--block', () => editProduct(el, null, s, again)), alerts ? itemTools(d, again) : null, d.products.length ? h('ul', { class: 'ml-lines' }, ...d.products.map((p) => h('li', {}, p.photos[0] ? h('img', { src: photoSrc(p.photos[0]), alt: '' }) : null, h('div', {}, h('b', {}, p.name ? raw(p.name) : '이름 없음'), h('small', {}, p.held ? '신고 확인 중' : state[p.status], ` · 재고 ${stockOf(p)}`), priceEdit(p, again),
      h('span', { class: 'ml-qty' }, btn('고치기', 'btn--ghost btn--sm', () => editProduct(el, p, s, again)), !p.held && (p.status === 'open' || p.status === 'hidden') ? btn(p.status === 'open' ? '숨기기' : '다시 팔기', 'btn--ghost btn--sm', async () => { await mall.saveItem({ ...p, status: p.status === 'open' ? 'hidden' : 'open' }); again(); }) : null,
        btn('똑같이 하나 더', 'btn--ghost btn--sm', () => editProduct(el, { ...cleanProduct(p), id: '', status: 'draft', sold: 0, reviews: 0, stars: 0, at: 0 }, s, again))))))) : h('p', { class: 'muted' }, '아직 올린 상품이 없어요.')];
    const orders = () => [featureOn('mallqueue') && s.queue ? queueDesk() : null, h('p', { class: 'ml-say' }, `받아 간 주문 합계 ${fmtWon(d.orders.filter((o) => o.status === 'picked' || o.status === 'delivered').reduce((n, o) => n + o.total, 0))}`), alerts && d.orders.length ? orderTools(d, again, !!s.shipping || d.orders.some((o) => o.shipping)) : null, ...d.orders.map((o) => h('section', { class: 'sheet' }, h('div', { class: 'ml-h' }, o.shipping ? h('h3', {}, '택배 주문') : o.table ? h('h3', {}, tr('테이블 {0}번').replace('{0}', String(o.table))) : h('h3', { class: 'num' }, raw(o.pickupCode ?? ''), o.place ? h('small', {}, raw(` · ${o.place}`)) : null), h('span', { class: 'tag' }, ORDER_STATUS[o.status] ?? o.status)), o.shipping ? null : o.table ? h('p', {}, '매장 안 주문 · 결제는 매장에서') : h('p', {}, pickupText(o.pickupAt)),
      h('ul', { class: 'od-lines' }, ...o.lines.map((l) => h('li', {}, h('span', {}, raw(`${l.name} × ${l.qty}`)), h('b', { class: 'num' }, fmtWon(l.sum))))), o.memo ? h('p', { class: 'ml-say' }, raw(o.memo)) : null, h('b', { class: 'num' }, `받을 돈 ${fmtWon(o.total)}`),
      o.shipping ? shipView('shop', o, again) : h('div', { class: 'ml-qty' }, ...(NEXT[o.status] ?? []).map(([a, label], i) => btn(label, i ? 'btn--ghost' : '', async () => { if (i && !await sure(`${tr(label)}. ${tr('되돌릴 수 없어요.')}`)) return; await mall.move(o.id, a); again(); }))), alerts ? partialButton(o, s, again) : null)), d.orders.length ? null : h('p', { class: 'muted' }, '아직 주문이 없어요.')];
    const asks = () => [...d.asks.map((a) => { const f = richField(area('답 쓰기', a.answer, 500, 2), '답 쓰기', a.answerRich); return h('section', { class: 'sheet' }, h('b', {}, raw(d.products.find((p) => p.id === a.productId)?.name ?? '')), said(a.text, a.rich), f.el, btn('답 올리기', 'btn--ghost', async () => { if (f.empty()) throw new Error('답을 적어 주세요.'); await mall.answer(a.id, f.body()); again(); })); }), d.asks.length ? null : h('p', { class: 'muted' }, '들어온 문의가 없어요.')];
    const body = tab === 'items' ? items() : tab === 'orders' ? orders() : tab === 'asks' ? asks() : tab === 'sales' && alerts ? [salesTab()] : tab === 'stats' ? [insight('shop')] : tab === 'ads' ? [featureOn('stats') ? adSummary() : null, keywordAds(), featureOn('adslots') ? slotBoard() : null, featureOn('adagency') ? agencyBox() : null] : [discountRules(s, d.products), couponForm(s, !!alerts, again, shops), shopForm(s, can, again, {}, shops)];
    set(el, api.mode === 'mock' ? h('p', { class: 'notice' }, '미리보기예요. 이 기기에만 저장돼요.') : null, s.status === 'APPROVED' ? null : h('p', { class: 'notice' }, s.status === 'PENDING' ? '관리자가 가게를 확인하고 있어요. 상품은 미리 만들어 둘 수 있어요.' : '가게를 열지 못했어요. 관리자에게 물어보세요.', s.note ? raw(` ${s.note}`) : null),
      h('div', { class: 'ml-h' }, h('h2', {}, raw(s.name)), h('a', { class: 'btn btn--ghost btn--sm', href: `#/mall?shop=${encodeURIComponent(s.id)}` }, '손님 화면')), alerts ? alertBox(alerts, d, (t) => { tab = t; again(); }) : null, h('div', { class: 'clk-tabs', role: 'tablist' }, ...tabs.map(([k, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; again(); } }, label))), ...body);
  }
  void load(); return page;
}
