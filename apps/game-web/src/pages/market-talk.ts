import '../club.css';
import { h, raw } from '../ui/dom.ts';
import { talkPage, txnId, roomHref } from '../talk/session.ts';
import { kindOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { PROFILE2 } from '../talk/kit/profile2.ts';
import { KitError } from '../talk/kit/errors.ts';
import { ageOn, ageBand, allowed, maskPii } from '../talk/app/safety.ts';
import { CATEGORIES, newListing, priceLabel, setStatus, offerContent, offerReply, OFFER, SAFE_TIPS, type Listing, type Category } from '../talk/app/market.ts';
import { openReport } from '../talk/room-tools.ts';
import { record, str, strings, link, panel, field, action, dialog, confirmAction, events, safeText, photoInput, uploadPhotos, photos, inviteButton, clubGate } from './club.ts';

const LISTING = 'com.kkakkabatalk.listing', STATUS = 'com.kkakkabatalk.listing_status';
const labels = ['디지털', '가전', '가구', '유아용품', '옷', '미용', '운동', '취미', '책', '밀봉 식품', '식물', '기타'];
function direct(r: Room, me: string, peer: string) {
  const ids = Object.keys(r.members).filter((u) => /^(join|invite)$/.test(r.members[u]!.membership));
  return !r.encrypted && !r.invite && ids.length === 2 && ids.includes(me) && ids.includes(peer);
}
function adult(c: MatrixClient) {
  const birth = record(c.account.get(PROFILE2)?.birthday), y = Number(birth.y), m = Number(birth.m), d = Number(birth.d);
  if (![y, m, d].every(Number.isInteger) || y < 1900 || y > new Date().getFullYear()) return false;
  const date = new Date(y, m - 1, d); if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return false;
  return allowed(ageBand(ageOn({ y, m, d }, new Date())), 'marketPost');
}
function requireAdult(c: MatrixClient) { if (!adult(c)) throw new KitError('ownerOnly', '나이를 알 수 없거나 19세 미만이면 판매·가격 제안을 할 수 없어요.'); }
function listings(r: Room) {
  const out: { listing: Listing; event: string }[] = [], evs = events(r);
  for (const e of evs) {
    if (e.redacted || e.type !== 'm.room.message') continue;
    const x = record(e.content[LISTING]);
    if (x.seller !== e.sender || typeof x.id !== 'string' || x.id.length > 100 || typeof x.title !== 'string' || typeof x.body !== 'string' || x.title.length > 40 || x.body.length > 2000 || typeof x.price !== 'number' || typeof x.createdAt !== 'number' || !Number.isFinite(x.createdAt) || x.createdAt < 0 || x.createdAt > Date.now() + 60000) continue;
    try {
      let listing = newListing({ id: x.id, seller: e.sender, title: x.title, body: x.body, price: x.price, category: x.category as Category, photos: strings(x.photos, 10), dong: str(x.dong, 40) }, x.createdAt);
      for (const change of evs.filter((s) => !s.redacted && s.type === STATUS && s.sender === listing.seller && s.content.event === e.event_id).sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
        if (['selling', 'reserved', 'sold'].includes(String(change.content.status))) { try { listing = setStatus(listing, change.content.status as Listing['status'], change.sender); } catch { /* 잘못된 상태 변경은 반영하지 않는다. */ } }
      }
      out.push({ listing, event: e.event_id });
    } catch { /* 금지 품목이나 깨진 글은 거래 화면에 올리지 않는다. */ }
  }
  return out;
}
export function marketTalkPage(id: string) {
  return talkPage('동네 장터', (c) => {
    const root = h('div', { class: 'club' }, link('커뮤니티', '#/club'), h('h2', {}, '동네 장터'), h('p', {}, '앱에는 결제·송금 기능이 없어요. 직접 만나 물건을 확인해 주세요.'), ...SAFE_TIPS.map((s) => h('p', {}, s)));
    const r = c.rooms.get(id); if (!r || r.encrypted || kindOf(r) !== 'market') { root.append(h('p', {}, '열 수 없는 장터예요.')); return [root]; }
    const gate = clubGate(c, r); if (gate) { root.append(gate); return [root]; }
    if (r.invite) { root.append(inviteButton(c, r)); return [root]; }
    const me = c.session.userId;
    if (!adult(c)) root.append(h('p', {}, '나이를 알 수 없거나 19세 미만이면 판매·가격 제안을 할 수 없어요. 프로필 생년월일 기준이며 본인 인증은 아니에요.'));
    else root.append(action('판매 글 쓰기', async () => {
      const title = field('물건 이름', 40), body = field('물건 설명', 2000, true), price = field('가격 (나눔은 0)', 9), dong = field('거래할 동네', 40), file = photoInput();
      price.setAttribute('inputmode', 'numeric');
      const category = h('select', { 'aria-label': '품목' }, ...CATEGORIES.map((x, i) => h('option', { value: x }, labels[i]!)));
      dialog('판매 글 쓰기', [title, body, price, dong, category, file], async () => {
        requireAdult(c); if (!/^\d{1,9}$/.test(price.value)) throw new KitError('invalid', '가격은 숫자로 넣어 주세요.');
        const input = { id: txnId(), seller: me, title: safeText(r, me, title.value), body: safeText(r, me, body.value), price: Number(price.value), category: category.value as Category, dong: maskPii(dong.value).text };
        newListing({ ...input, photos: ['mxc://validation/photo'] }, Date.now());
        const urls = await uploadPhotos(c, r, file), listing = newListing({ ...input, photos: urls }, Date.now());
        await c.event(id, 'm.room.message', { msgtype: 'm.text', body: `${listing.title}\n${listing.body}`, [LISTING]: listing }, txnId());
      });
    }));
    const all = listings(r);
    for (const { listing: l, event } of all.reverse()) {
      const card = panel(h('h3', {}, raw(l.title)), h('p', {}, `${priceLabel(l.price)} · ${{ selling: '판매중', reserved: '예약중', sold: '거래완료' }[l.status]}`), h('p', { class: 'club-body' }, raw(l.body)), h('p', {}, raw(l.dong)), photos(c, l.photos));
      const msg = r.msgs.find((m) => m.id === event)!;
      card.append(action('신고', async () => { openReport(c, r, msg); }));
      if (l.seller === me) {
        for (const status of (l.status === 'selling' ? ['reserved', 'sold'] : l.status === 'reserved' ? ['selling', 'sold'] : []) as Listing['status'][]) card.append(action({ selling: '다시 판매', reserved: '예약중으로', sold: '거래완료로' }[status], async () => {
          confirmAction('거래 상태를 바꿀까요? 거래완료는 되돌릴 수 없어요.', async () => { const current = listings(r).find((x) => x.event === event); if (!current) throw new KitError('invalid', '물건을 찾을 수 없어요.'); const next = setStatus(current.listing, status, me); await c.event(id, STATUS, { event, status: next.status }, txnId()); });
        }));
        card.append(action('판매 글 삭제', async () => { confirmAction('판매 글을 삭제할까요? 되돌릴 수 없어요.', async () => { await c.remove(id, event, txnId()); }); }));
      } else if (adult(c) && l.status === 'selling' && l.price > 0) card.append(action('1:1로 가격 제안', async () => {
        const price = field('제안 가격', 9); price.setAttribute('inputmode', 'numeric');
        dialog('판매자에게만 보내요', [price], async () => {
          requireAdult(c); const current = listings(r).find((x) => x.event === event); if (!current) throw new KitError('invalid', '물건을 찾을 수 없어요.');
          const dm = await c.openDm(l.seller);
          for (let i = 0; i < 40 && !c.rooms.has(dm); i++) await new Promise((resolve) => setTimeout(resolve, 100));
          const room = c.rooms.get(dm);
          if (!room || !direct(room, me, l.seller)) throw new KitError('wait', '판매자와의 1:1 대화방이 준비된 뒤 다시 시도해 주세요.');
          // 예전 제안이 더 있으면 먼저 읽어 하루 제한을 확인한다.
          while (room.prev && (!room.msgs.length || room.msgs[0]!.ts > Date.now() - 86400000)) await c.older(room);
          const count = events(room).filter((e) => e.sender === me && !e.redacted && e.origin_server_ts >= Date.now() - 86400000 && record(e.content[OFFER]).listingId === l.id && record(e.content[OFFER]).action === 'offer').length;
          if (!/^\d{1,9}$/.test(price.value)) throw new KitError('invalid', '가격은 숫자로 넣어 주세요.');
          await c.event(dm, 'm.room.message', offerContent(current.listing, Number(price.value), count), txnId()); location.hash = roomHref(dm);
        });
      }));
      if (l.seller === me && adult(c)) for (const dm of c.rooms.values()) {
        if (dm.encrypted || dm.invite || Object.keys(dm.members).filter((u) => dm.members[u]?.membership === 'join').length !== 2) continue;
        for (const e of events(dm)) {
          const offer = record(e.content[OFFER]);
          if (e.redacted || e.sender === me || !direct(dm, me, e.sender) || offer.action !== 'offer' || offer.listingId !== l.id || typeof offer.price !== 'number' || !Number.isInteger(offer.price) || offer.price <= 0 || offer.price > l.price) continue;
          if (events(dm).some((x) => x.sender === me && !x.redacted && record(x.content[OFFER]).replyTo === e.event_id)) continue;
          card.append(h('p', {}, `${str(dm.members[e.sender]?.name, 80) || e.sender}: ${priceLabel(offer.price)} 제안`));
          for (const accept of [true, false]) card.append(action(accept ? '제안 수락' : '제안 거절', async () => { confirmAction('이 가격 제안에 답할까요? 결제나 거래완료 처리는 하지 않아요.', async () => { requireAdult(c); if (!direct(dm, me, e.sender)) throw new KitError('invalid', '상대와의 1:1 대화방에서만 답할 수 있어요.'); if (accept && listings(r).find((x) => x.event === event)?.listing.status !== 'selling') throw new KitError('expired', '판매중인 물건만 제안을 수락할 수 있어요.'); await c.event(dm.id, 'm.room.message', { ...offerReply(l.id, offer.price as number, accept), [OFFER]: { ...offerReply(l.id, offer.price as number, accept)[OFFER], replyTo: e.event_id } }, txnId()); }); }));
        }
      }
      root.append(card);
    }
    if (!all.length) root.append(h('p', {}, '아직 판매 글이 없어요.'));
    if (r.prev) root.append(action('더 보기', async () => { await c.older(r); }));
    return [root];
  });
}
