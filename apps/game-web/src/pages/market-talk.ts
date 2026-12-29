/** 회원끼리 중고 거래와 나눔. 앱은 돈을 받지 않는다 */
import { blank, clearBtn } from '../ui/blank.ts';
import '../club.css';
import '../market-talk.css';
import '../lay.css';
import { inTown, town } from '../ui/deal-tile.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { openRegion } from '../ui/region-sheet.ts';
import { h, raw, set, toast, tr, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { dataUrl, roomHref, talkPage, txnId } from '../talk/session.ts';
import { kindOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { maskPii, maskRich } from '../talk/app/safety.ts';
import { bumpedAt, lowerPrice, mannerTemp, CATEGORIES, findListings, MANNER_TAGS, newListing, offerContent, offerReply, OFFER, priceLabel, SAFE_TIPS, setStatus, TRADE_REVIEW, tradeReview, tradeScores, type Category, type Listing, type MarketQuery, type Way, WAYS } from '../talk/app/market.ts';
import { openReport } from '../talk/room-tools.ts';
import { fraudHidden, openFraud } from '../talk/fraud.ts';
import { openMeet } from '../talk/meet.ts';
import { readRich, renderRich, RICH, styled } from '../ui/rich.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { writer } from './club.ts';
import { guardLink } from '../talk/guard/link-ui.ts';
import { action, clubGate, confirmAction, dialog, events, field, inviteButton, isAdult, link, photoInput, photos, record, safeText, str, strings, uploadPhotos, userId } from './club.ts';
import { icHeart, icSearch } from '../ui/icons.ts';

const LISTING = 'com.kkakkabatalk.listing', STATUS = 'com.kkakkabatalk.listing_status', PRICE = 'com.kkakkabatalk.listing_price', BUMP = 'com.kkakkabatalk.bump', LIKES = 'com.kkakkabatalk.likes', DAY = 86_400_000;
const labels = ['디지털', '가전', '가구', '유아용품', '옷', '미용', '운동', '취미', '책', '밀봉 식품', '식물', '기타'], STATE = { selling: '판매중', reserved: '예약중', sold: '거래완료' };
interface Item { room: Room; event: string; listing: Listing; buyer: string; at: number }
function direct(r: Room, me: string, peer: string) {
  const ids = Object.keys(r.members).filter((u) => /^(join|invite)$/.test(r.members[u]!.membership));
  return !r.encrypted && !r.invite && ids.length === 2 && ids.includes(me) && ids.includes(peer);
}
/** 상대와의 1:1 대화방. 없으면 만든다. 방이 먼저 보이고 초대한 사람은 조금 뒤에 보이므로 둘 다 나타날 때까지 잠깐 기다린다 */
export async function dmRoom(c: MatrixClient, peer: string): Promise<Room> {
  const dm = await c.openDm(peer);
  for (let i = 0; i < 80; i++) { const r = c.rooms.get(dm); if (r && direct(r, c.session.userId, peer)) return r; await new Promise((resolve) => setTimeout(resolve, 100)); }
  throw new KitError('wait', '판매자와의 1:1 대화방이 준비된 뒤 다시 시도해 주세요.');
}
const needAdult = (c: MatrixClient) => { if (!isAdult(c)) throw new KitError('ownerOnly', '나이를 알 수 없거나 19세 미만이면 판매·가격 제안을 할 수 없어요.'); };
const likesOf = (c: MatrixClient) => strings(c.account.get(LIKES)?.ids, 300), nameOf = (r: Room, u: string) => (r.members[u]?.name || u).slice(0, 50);
/** 받은 글은 모양과 쓴 사람을 다시 확인한다. 상태와 끌어올리기는 판매자가 남긴 것만 센다 */
export function itemsOf(r: Room): Item[] {
  const out: Item[] = [], evs = events(r).filter((e) => !e.redacted);
  for (const e of evs) {
    if (e.type !== 'm.room.message') continue;
    const x = record(e.content[LISTING]);
    if (x.seller !== e.sender || typeof x.id !== 'string' || x.id.length > 100 || typeof x.title !== 'string' || typeof x.body !== 'string' || x.title.length > 40 || x.body.length > 2000 || typeof x.price !== 'number') continue;
    const mine = (type: string) => evs.filter((s) => s.type === type && s.sender === e.sender && s.content.event === e.event_id).sort((a, b) => a.origin_server_ts - b.origin_server_ts);
    try {
      let listing = newListing({ id: x.id, seller: e.sender, title: x.title, body: x.body, price: x.price, category: x.category as Category, photos: strings(x.photos, 10), dong: str(x.dong, 40), kind: x.kind as Listing['kind'], way: x.way as Listing['way'] }, e.origin_server_ts), buyer = '';
      for (const s of mine(STATUS)) if (String(s.content.status) in STATE) { try { listing = setStatus(listing, s.content.status as Listing['status'], s.sender); if (listing.status === 'sold' && userId(str(s.content.buyer, 401)) && s.content.buyer !== e.sender) buyer = s.content.buyer as string; } catch { /* 잘못된 상태 변경은 반영하지 않는다. */ } }
      for (const s of mine(PRICE)) listing = lowerPrice(listing, s.content.price, s.sender);
      out.push({ room: r, event: e.event_id, listing, buyer, at: bumpedAt(e.origin_server_ts, mine(BUMP).map((s) => s.origin_server_ts)) });
    } catch { /* 금지 품목이나 깨진 글은 거래 화면에 올리지 않는다. */ }
  }
  return out;
}
const reviewsOf = (r: Room) => events(r).filter((e) => !e.redacted && e.type === TRADE_REVIEW).map((e) => ({ sender: e.sender, event: e.content.event, tags: e.content.tags }));
const soldOf = (r: Room) => itemsOf(r).filter((x) => x.buyer && x.listing.status === 'sold').map((x) => ({ event: x.event, seller: x.listing.seller, buyer: x.buyer }));
/** 최근 본 물건과 내 동네는 이 기기에만 둔다(서버로 보내지 않는다) */
const SEEN = 'kkb-market-seen', DONG = 'kkb-market-dong';
const seenList = () => { try { return strings(JSON.parse(localStorage.getItem(SEEN) ?? '[]'), 50); } catch { return []; } }, myDong = () => { try { return localStorage.getItem(DONG) ?? ''; } catch { return ''; } };
const keep = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* 저장할 수 없는 기기면 이번만 쓴다 */ } };

const faces = new Map<string, Promise<string>>();
function thumb(c: MatrixClient, url: string) {
  const img = h('img', { class: 'mk-pic', alt: '', loading: 'lazy' }); if (!/^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(url)) return img;
  let f = faces.get(url); if (!f) { f = c.image(url).then(dataUrl); faces.set(url, f); f.catch(() => faces.delete(url)); } void f.then((src) => { img.src = src; }, () => {}); return img;
}
function writeForm(c: MatrixClient, rooms: Room[]) {
  const me = c.session.userId, where = h('select', { class: 'inp', 'aria-label': '올릴 장터' }, ...rooms.map((x, i) => h('option', { value: i }, raw((x.title || '장터').slice(0, 50))))); let r = rooms[0]!;
  where.addEventListener('change', () => { r = rooms[Number(where.value)] ?? r; });
      const title = field('물건 이름', 40), ed = richEditor({ label: '물건 설명', media: { photo: () => file.click() } }), price = field('가격 (나눔은 0)', 9), dong = field('거래할 동네', 40), file = photoInput(); dong.value = myDong();
      price.setAttribute('inputmode', 'numeric');
      const category = h('select', { 'aria-label': '품목' }, ...CATEGORIES.map((x, i) => h('option', { value: x }, labels[i]!)));
      // 30초 등록: 무엇을(팔아요·구해요·나눔) → 사진 → 이름 → 값 → 동네·받는 방법
      const kind = h('div', { class: 'pc-pills', role: 'radiogroup', 'aria-label': '글 종류' }), way = h('select', { class: 'inp', 'aria-label': '거래 방법' }, ...Object.entries(WAYS).map(([v, t]) => h('option', { value: v }, t)));
      let pick: 'sell' | 'want' | 'free' = 'sell'; const drawKind = () => { set(kind, ...([['sell', '팔아요'], ['want', '구해요'], ['free', '무료 나눔']] as const).map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(pick === v), 'aria-pressed': String(pick === v), onclick: () => { pick = v; if (v === 'free') price.value = '0'; price.hidden = v === 'free'; title.placeholder = v === 'want' ? tr('찾는 물건') : tr('물건 이름'); drawKind(); } }, t))); }; drawKind();
      writer('판매 글 쓰기', [...(rooms.length > 1 ? [where] : []), kind, file, title, price, category, dong, way, ed.el], ed.bar, async () => {
        needAdult(c); if (!/^\d{1,9}$/.test(price.value)) throw new KitError('invalid', pick === 'want' ? '생각하는 값을 숫자로 넣어 주세요. 모르면 0' : '가격은 숫자로 넣어 주세요.');
        const input = { id: txnId(), seller: me, title: safeText(r, me, title.value), body: safeText(r, me, ed.text() || title.value), price: pick === 'free' ? 0 : Number(price.value), category: category.value as Category, dong: maskPii(dong.value).text, kind: pick === 'want' ? 'want' as const : 'sell' as const, way: way.value as Way };
        newListing({ ...input, photos: ['mxc://validation/photo'] }, Date.now()); if (input.dong) keep(DONG, input.dong);
        const urls = await uploadPhotos(c, r, file), listing = newListing({ ...input, photos: urls }, Date.now());
        const rich = ed.read(); await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `${listing.title}\n${listing.body}`, [LISTING]: listing, ...(styled(rich) ? { [RICH]: maskRich(rich) } : {}) }, txnId());
      });
}
/** 꾸민 설명이 있으면 그대로(읽을 때 다시 거른다), 없으면 null */
const richOf = (r: Room, id: string) => { const ps = maskRich(readRich(events(r).find((e) => e.event_id === id)?.content[RICH])); return ps.length ? renderRich(ps, guardLink) : null; };
function openItem(c: MatrixClient, item: Item) {
  const { room: r, event, listing: l, buyer } = item, me = c.session.userId, id = r.id, sold = soldOf(r), reviews = reviewsOf(r), score = tradeScores(sold, reviews).get(l.seller), close = () => m.close(), box = h('div', { class: 'club mk-view' });
  const now = () => { const x = itemsOf(r).find((y) => y.event === event); if (!x) throw new KitError('invalid', '물건을 찾을 수 없어요.'); return x; };
  keep(SEEN, JSON.stringify([event, ...seenList().filter((x) => x !== event)].slice(0, 50)));
  box.append(photos(c, l.photos), h('h2', {}, raw(l.title)), h('p', { class: 'mk-price' }, l.was ? h('s', { class: 'muted' }, priceLabel(l.was)) : null, h('b', {}, priceLabel(l.price)), h('em', { 'data-s': l.status }, STATE[l.status])), richOf(r, event) ?? h('p', { class: 'club-body' }, raw(l.body)), h('p', { class: 'muted' }, raw([l.kind === 'want' ? tr('구해요') : '', l.way ? tr(WAYS[l.way]) : '', l.dong, labels[CATEGORIES.indexOf(l.category)]].filter(Boolean).join(' · '))),
    h('p', { class: 'mk-who' }, h('b', {}, raw(nameOf(r, l.seller))), h('b', { class: 'num mk-temp' }, `매너 온도 ${mannerTemp(sold, reviews, l.seller).toFixed(1)}°`), h('small', {}, score ? `거래 후기 좋아요 ${score.good} · 아쉬워요 ${score.bad}` : '아직 거래 후기가 없어요')),
    score ? h('p', { class: 'muted' }, [...score.tags].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `${t} ${n}`).join(', ')) : '', h('details', { class: 'mk-tips' }, h('summary', {}, '안전하게 거래하기'), ...SAFE_TIPS.map((t) => h('p', {}, t))));
  const add = (label: string, fn: () => Promise<unknown>, look?: string) => box.append(action(label, fn, look));
  if (l.seller === me) {
    if (l.status !== 'sold') {
      add(l.status === 'selling' ? '예약중으로 바꾸기' : '다시 판매하기', async () => { await c.event(id, STATUS, { event, status: setStatus(now().listing, l.status === 'selling' ? 'reserved' : 'selling', me).status }, txnId()); close(); });
      if (l.price > 0 && l.kind !== 'want') add('값 내리기', async () => {
        const price = field('새 가격 (지금보다 낮게, 나눔은 0)', 9); price.setAttribute('inputmode', 'numeric');
        dialog('값 내리기', [price], async () => { const v = Number(price.value); if (!/^\d{1,9}$/.test(price.value) || v >= now().listing.price) throw new KitError('invalid', '지금보다 낮은 값을 숫자로 넣어 주세요'); await c.event(id, PRICE, { event, price: v }, txnId()); close(); toast('값을 내렸어요. 목록에 값 내림 표시가 붙어요.'); }, '내리기');
      });
      add('거래완료', async () => {
        const who = h('select', { class: 'inp', 'aria-label': '산 사람' }, h('option', { value: '' }, '고르지 않기'), ...Object.entries(r.members).filter(([u, p]) => u !== me && p.membership === 'join').map(([u]) => h('option', { value: u }, raw(nameOf(r, u)))));
        dialog('거래를 마칠까요?', [h('p', {}, '되돌릴 수 없어요. 산 사람을 고르면 서로 거래 후기를 남길 수 있어요.'), who], async () => { await c.event(id, STATUS, { event, status: setStatus(now().listing, 'sold', me).status, ...(who.value && { buyer: who.value }) }, txnId()); close(); });
      }, '');
      if (Date.now() - item.at >= DAY) add('끌어올리기 (하루 한 번)', async () => { if (Date.now() - now().at < DAY) throw new KitError('wait', '끌어올리기는 하루 한 번이에요.'); await c.event(id, BUMP, { event }, txnId()); close(); toast('목록 위로 올렸어요.'); });
      if (isAdult(c)) box.append(...offersTo(c, item, now));
    }
    add('판매 글 삭제', async () => confirmAction('판매 글을 삭제할까요? 되돌릴 수 없어요.', async () => { await (await import('../talk/unsend.ts')).removePost(c, id, event, item); close(); }));
  } else {
    if (l.status === 'selling') add('판매자와 대화하기', async () => { const dm = await c.openDm(l.seller); close(); location.hash = roomHref(dm); }, '');
    if (isAdult(c) && l.status !== 'sold') add('거래 약속 잡기', async () => { needAdult(c); const room = await dmRoom(c, l.seller); openMeet(c, room, { first: { title: l.title }, trade: true, after: () => { close(); location.hash = roomHref(room.id); } }); });
    if (isAdult(c) && l.status === 'selling' && l.price > 0) add('1:1로 가격 제안', async () => {
        const price = field('제안 가격', 9); price.setAttribute('inputmode', 'numeric');
        dialog('판매자에게만 보내요', [price], async () => {
          needAdult(c); const current = itemsOf(r).find((x) => x.event === event); if (!current) throw new KitError('invalid', '물건을 찾을 수 없어요.');
          const room = await dmRoom(c, l.seller);
          // 예전 제안이 더 있으면 먼저 읽어 하루 제한을 확인한다.
          while (room.prev && (!room.msgs.length || room.msgs[0]!.ts > Date.now() - 86400000)) await c.older(room);
          const count = events(room).filter((e) => e.sender === me && !e.redacted && e.origin_server_ts >= Date.now() - 86400000 && record(e.content[OFFER]).listingId === l.id && record(e.content[OFFER]).action === 'offer').length;
          if (!/^\d{1,9}$/.test(price.value)) throw new KitError('invalid', '가격은 숫자로 넣어 주세요.');
          await c.event(room.id, 'm.room.message', offerContent(current.listing, Number(price.value), count), txnId()); close(); location.hash = roomHref(room.id);
        });
    });
    add('신고', async () => { const msg = r.msgs.find((x) => x.id === event); if (msg) openReport(c, r, msg); });
    add('사기·거짓 판매 신고', async () => { close(); openFraud(c, { kind: 'listing', user: l.seller, room: r.id, event, title: l.title }, r.msgs.filter((x) => x.sender === l.seller)); });
  }
  if (l.status === 'sold' && buyer && (me === buyer || me === l.seller) && !reviewsOf(r).some((x) => x.event === event && x.sender === me)) add('거래 후기 남기기', async () => {
    const checks = MANNER_TAGS.map((t) => h('input', { type: 'checkbox', value: t }));
    dialog('거래는 어땠나요?', [h('p', {}, '3개까지 골라 주세요. 남긴 후기는 장터 회원이 볼 수 있어요.'), ...checks.map((x, i) => h('label', { class: 'mk-tag' }, x, MANNER_TAGS[i]!))], async () => {
      const done = reviewsOf(r).filter((x) => x.event === event).map((x) => x.sender), v = tradeReview(now().listing, me, buyer, checks.filter((x) => x.checked).map((x) => x.value), done); await c.event(id, TRADE_REVIEW, { event, tags: v.tags }, txnId()); close(); toast('후기를 남겼어요.');
    });
  }, '');
  const m = openModal(h('section', { class: 'sheet' }, box), { label: l.title });
}
/** 나에게 온 가격 제안 */
function offersTo(c: MatrixClient, { listing: l }: Item, now: () => Item) {
  const me = c.session.userId, out: HTMLElement[] = [];
  for (const dm of c.rooms.values()) if (!dm.encrypted && !dm.invite) for (const e of events(dm)) {
    const offer = record(e.content[OFFER]), price = offer.price;
    if (e.redacted || e.sender === me || !direct(dm, me, e.sender) || offer.action !== 'offer' || offer.listingId !== l.id || typeof price !== 'number' || !Number.isInteger(price) || price <= 0 || price > l.price) continue;
    if (events(dm).some((x) => x.sender === me && !x.redacted && record(x.content[OFFER]).replyTo === e.event_id)) continue;
    const answer = (ok: boolean) => action(ok ? '제안 수락' : '제안 거절', async () => confirmAction('이 가격 제안에 답할까요? 결제나 거래완료 처리는 하지 않아요.', async () => {
      needAdult(c); if (!direct(dm, me, e.sender)) throw new KitError('invalid', '상대와의 1:1 대화방에서만 답할 수 있어요.'); if (ok && now().listing.status !== 'selling') throw new KitError('expired', '판매중인 물건만 제안을 수락할 수 있어요.');
      const reply = offerReply(l.id, price, ok); await c.event(dm.id, 'm.room.message', { ...reply, [OFFER]: { ...reply[OFFER], replyTo: e.event_id } }, txnId()); row.remove();
    }));
    const row = h('div', { class: 'mk-offer' }, h('p', {}, raw(nameOf(dm, e.sender)), ` ${priceLabel(price)} 제안`), answer(true), answer(false)); out.push(row);
  }
  return out;
}
/** id가 없으면 내가 들어간 모든 장터를 모아 본다 */
export function marketTalkPage(id = '') {
  const find = h('input', { class: 'inp', type: 'search', enterkeyhint: 'search', placeholder: '중고 물건, 나눔, 동네 찾기', 'aria-label': '물건 찾기' }); let cat = '';
  const sort = h('select', { class: 'inp', 'aria-label': '순서' }, h('option', { value: 'new' }, '새로 올린 순'), h('option', { value: 'low' }, '낮은 가격순'), h('option', { value: 'high' }, '높은 가격순')), on = { open: true, near: false, want: false, free: false, sell: false, like: false, seen: false };
  const pills = h('div', { class: 'ly-pick is-row ly-thin', role: 'group', 'aria-label': '보기' }), head = h('div', { class: 'ly-flea' }), modes = h('div', { class: 'ly-modes', role: 'group', 'aria-label': '거래 종류' }), kinds = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '품목' }), note = h('p', { class: 'muted', hidden: true }, '나이를 알 수 없거나 19세 미만이면 판매·가격 제안을 할 수 없어요. 프로필 생년월일 기준이며 본인 인증은 아니에요.'), list = h('ul', { class: 'mk-list' }), more = h('div', {}), root = h('div', { class: 'club mk ly' }, head, h('form', { class: 'ly-find', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); find.blur(); draw(); } }, find, h('button', { class: 'btn ly-dark' }, '검색')), modes, kinds, pills, note, list, more); let cur: MatrixClient | null = null, seen = '', top = '';
  let hidden: ReadonlySet<string> = new Set(), hiddenAsked = false; // 여러 사람이 사기로 신고해 잠시 가린 글
  const setDong = (near = false) => openRegion(() => { keep(DONG, town()); on.near = !!town() && (near || on.near); draw(); }); // 앱 전체에서 고른 내 동네를 같이 쓴다
  const draw = () => {
    const c = cur; if (!c) return; const me = c.session.userId, rooms = (id ? [c.rooms.get(id)] : [...c.rooms.values()]).filter((r): r is Room => !!r && !r.encrypted && !r.invite && kindOf(r) === 'market' && !clubGate(c, r)), adult = isAdult(c);
    const headSig = `${adult}|${town()}|${rooms.map((r) => r.id)}`; if (headSig !== top) { top = headSig; note.hidden = adult;
      set(head, h('button', { type: 'button', class: 'ly-flea__t', onclick: () => setDong() }, emoji3d('📍', 20), h('span', {}, town() ? raw(town()) : '내 동네 정하기'), h('i', { 'aria-hidden': 'true' }, '▾')),
        h('button', { type: 'button', class: 'btn btn--sm', onclick: () => { if (!adult) toast('나이를 알 수 없거나 19세 미만이면 판매·가격 제안을 할 수 없어요.'); else if (!rooms.length) toast('아직 글을 올릴 장터가 없어요. 장터가 있는 모임에 들어가면 올릴 수 있어요.'); else writeForm(c, rooms); } }, '+ 글쓰기')); }
    const kind = on.want ? 'want' : on.free ? 'free' : on.sell ? 'sell' : 'all';
    set(modes, ...([['all', '전체'], ['sell', '판매'], ['free', '무료나눔'], ['want', '구해요']] as const).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(kind === k), onclick: () => { on.want = k === 'want'; on.free = k === 'free'; on.sell = k === 'sell'; draw(); } }, t)));
    set(kinds, ...['', ...CATEGORIES].map((k, i) => h('button', { type: 'button', 'aria-pressed': String(cat === k), onclick: () => { cat = k; const y = kinds.scrollLeft; draw(); kinds.scrollLeft = y; } }, i ? labels[i - 1]! : '전체')));
    set(pills, sort, ...([['open', '거래할 수 있는 것만'], ['near', '내 동네'], ['like', '찜한 물건'], ['seen', '최근 본 물건']] as const).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(on[k]), onclick: () => { if (k === 'near' && !on.near) { if (!town()) return setDong(true); keep(DONG, town()); } on[k] = !on[k]; draw(); } }, k === 'near' && on.near ? raw(myDong()) : t)),
      h('button', { type: 'button', onclick: () => void import('../talk/room-more.ts').then((m) => m.openKeywords(c)) }, '키워드 알림'));
    const seenIds = seenList(), dong = myDong();
    const likes = new Set(likesOf(c)), q: MarketQuery = { text: find.value, category: cat, sort: sort.value as MarketQuery['sort'], open: on.open, want: on.want, free: on.free, liked: on.like ? likes : null }, got = findListings(rooms.flatMap(itemsOf).filter((x) => !hidden.has(x.event) && (!on.seen || seenIds.includes(x.event)) && (!on.near || inTown(x.listing.dong, dong)) && (!on.sell || x.listing.kind !== 'want' && x.listing.price > 0)), q);
    if (on.seen) got.sort((a, b) => seenIds.indexOf(a.event) - seenIds.indexOf(b.event));
    if (!hiddenAsked) { hiddenAsked = true; void fraudHidden(c).then((s) => { if (s.size) { hidden = s; draw(); } }); }
    const sig = JSON.stringify([got.map((x) => [x.event, x.listing.status, x.at, likes.has(x.event)]), !got.length && [find.value, cat, on]]); if (sig !== seen) { seen = sig;
      set(list, ...got.slice(0, 200).map((x) => { const l = x.listing, liked = likes.has(x.event);
        return h('li', {}, h('button', { type: 'button', class: 'mk-row', onclick: () => openItem(c, x) }, thumb(c, l.photos[0]!), h('span', {}, h('b', {}, raw(l.title)), h('small', {}, raw(`${l.dong ? `${l.dong} · ` : ''}${new Date(x.at).toLocaleDateString(locale(), { month: 'long', day: 'numeric' })}`)), h('span', { class: 'mk-price' }, l.kind === 'want' ? h('em', { 'data-s': 'want' }, '구해요') : null, l.status === 'selling' ? null : h('em', { 'data-s': l.status }, STATE[l.status]), l.was && l.status !== 'sold' ? h('em', { 'data-s': 'down' }, '값 내림') : null, h('b', {}, l.kind === 'want' && !l.price ? tr('값 제안') : priceLabel(l.price))))),
          l.seller === me ? null : h('button', { type: 'button', class: 'mk-like', 'aria-pressed': String(liked), 'aria-label': `${l.title} 찜`, onclick: () => { const ids = likesOf(c).filter((v) => v !== x.event); void c.setAccount(LIKES, { ids: liked ? ids : [x.event, ...ids].slice(0, 300) }).then(draw, () => toast('저장하지 못했어요. 다시 눌러 주세요.', 'err')); } }, icHeart())); }), got.length ? null : h('li', { class: 'blank-li' }, blank(icSearch, '조건에 맞는 물건이 없어요.', '', find.value.trim() || cat || on.near || on.want || on.free || on.like || on.seen ? clearBtn(() => { find.value = cat = ''; Object.assign(on, { near: false, want: false, free: false, sell: false, like: false, seen: false }); draw(); }) : null))); }
    const older = rooms.filter((r) => r.prev); set(more, older.length ? action('지난 글 더 보기', async () => { await Promise.all(older.map((r) => c.older(r))); }) : null);
  };
  for (const x of [find, sort]) x.addEventListener('input', draw);
  return talkPage(id ? '벼룩시장' : '동네 장터', (c) => {
    cur = c; const r = id ? c.rooms.get(id) : null, stop = (...x: HTMLElement[]) => [h('div', { class: 'club' }, link('커뮤니티', '#/club'), h('h2', {}, '동네 장터'), ...x)];
    if (id && (!r || r.encrypted || kindOf(r) !== 'market')) return stop(h('p', {}, '열 수 없는 장터예요.'));
    if (r) { const gate = clubGate(c, r); if (gate) return stop(gate); if (r.invite) return stop(inviteButton(c, r)); }
    draw(); return [root];
  });
}
