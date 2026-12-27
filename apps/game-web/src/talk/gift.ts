/** 대화방에서 포인트·할인권 선물하기와 포인트 나누기 봉투 */
import '../gift.css';
import { fmtNum, h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import type { WalletCoupon } from '../api/prize-mock.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { refreshPoints } from '../ui/shell.ts';
import { actBtn, txnId } from './session.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { bannedWord } from './app/safety.ts';
import { GIFT, GIFT_RULE, pointsWrong, readGift, shareOf, STATUS, type Envelope, type Gift, type GiftKind, type GiftRef } from './gift-data.ts';

const NAME: Record<GiftKind, string> = { points: '포인트', coupon: '할인권', envelope: '나누기 봉투' }, ART: Record<GiftKind, string> = { points: '🎁', coupon: '🎟️', envelope: '🧧' };
const path = (g: { kind: string; id: string }) => `/v1/${g.kind === 'envelope' ? 'envelopes' : 'talk-gifts'}/${g.id}`;

export async function openGift(c: MatrixClient, room: Room) {
  await loadFeatures(); const direct = featureOn('talkgift'), share = featureOn('envelope');
  const people = Object.entries(room.members).filter(([u, p]) => u !== c.session.userId && p.membership === 'join');
  if (!people.length) throw new Error('선물할 사람이 없어요.');
  const kinds: GiftKind[] = [...(direct ? ['points', 'coupon'] as const : []), ...(share && people.length > 1 ? ['envelope'] as const : [])];
  if (!kinds.length) throw new Error('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.');
  const [sum, wallet] = await Promise.all([api.summary(), direct ? api.raw<{ coupons: WalletCoupon[] }>('GET', '/v1/wallet').catch(() => ({ coupons: [] })) : { coupons: [] }]);
  let kind = kinds[0]!, amount = 500, code = '', made: GiftRef | null = null; const txn = txnId();
  const to = h('select', { class: 'inp', 'aria-label': '받는 사람' }, ...people.map(([u, p]) => h('option', { value: u }, raw(p.name)))), memo = h('input', { class: 'inp', maxlength: 30, 'aria-label': '함께 보낼 말 (선택)', placeholder: '함께 보낼 말 (선택)' });
  const count = h('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: 2, max: 20, value: Math.min(20, Math.max(2, people.length)), 'aria-label': '몇 명이 나눌까요?' }), body = h('div', { class: 'gift-body' }), tabs = h('div', { class: 'pc-pills gift-tabs', role: 'group', 'aria-label': '선물 종류' }), each = h('p', { class: 'muted', role: 'status' });
  const tellEach = () => { const n = shareOf(amount, Number(count.value)); each.textContent = n ? `한 사람에게 ${fmtNum(n)}P씩 똑같이 나눠요.` : '2명부터 20명까지, 한 사람에게 10P 이상이어야 해요.'; };
  count.addEventListener('input', tellEach);
  const pick = (on: boolean, fn: () => void, ...nodes: (Node | string)[]) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => { if (!made) { fn(); draw(); } } }, ...nodes);
  const draw = () => {
    set(tabs, ...kinds.map((k) => pick(k === kind, () => { kind = k; }, NAME[k])));
    const money = h('div', { class: 'gift-money', role: 'group', 'aria-label': '포인트' }, ...[100, 300, 500, 1000].map((n) => pick(n === amount, () => { amount = n; }, `${fmtNum(n)}P`)));
    if (kind !== 'envelope') set(body, people.length > 1 ? to : h('p', {}, raw(`${people[0]![1].name} 님에게`)), kind === 'points' ? money : wallet.coupons.length
      ? h('div', { class: 'gift-coupons' }, ...wallet.coupons.map((x) => pick(x.code === code, () => { code = x.code; }, h('b', {}, raw(x.title)), h('small', {}, raw(`${x.storeName} · ${x.validUntil}`))))) : h('p', { class: 'muted' }, '보낼 수 있는 할인권이 없어요. 매장 이벤트에서 받은 할인권을 선물할 수 있어요.'));
    else { set(body, money, h('label', { class: 'field' }, '나눌 사람 수', count), each); tellEach(); }
  };
  draw();
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '선물 보내기'), tabs, body, memo, h('small', { class: 'muted' }, `내 포인트 ${fmtNum(sum.points)}P. 하루 ${fmtNum(GIFT_RULE.day)}P, 한 달 ${fmtNum(GIFT_RULE.month)}P까지 보낼 수 있어요. 받지 않으면 돌려받아요.`),
    actBtn('보내기', 'btn--block', async () => {
      if (!made) { // 포인트는 한 번만 나간다. 카드가 안 올라갔으면 다시 눌러 카드만 보낸다
        if (bannedWord(memo.value)) throw new Error('내용을 확인해 주세요.');
        if (kind === 'coupon' && !code) throw new Error('보낼 할인권을 골라 주세요.');
        if (kind !== 'coupon') { const bad = pointsWrong(amount, sum.points); if (bad) throw new Error(bad); }
        if (kind === 'envelope' && !shareOf(amount, Number(count.value))) throw new Error('나눌 사람 수를 확인해 주세요.');
        const user = people.length > 1 ? to.value : people[0]![0];
        const made1 = kind === 'envelope' ? await api.raw<{ id: string }>('POST', '/v1/envelopes', { total: amount, count: Number(count.value), memo: memo.value })
          : await api.raw<{ id: string }>('POST', '/v1/talk-gifts', kind === 'points' ? { kind, to: user, amount, memo: memo.value } : { kind, to: user, code, memo: memo.value });
        made = readGift({ id: made1.id, kind, to: kind === 'envelope' ? '' : user, memo: memo.value }); if (!made) throw new Error('선물을 만들지 못했어요.'); void refreshPoints();
      }
      try { await c.event(room.id, 'm.room.message', { msgtype: 'm.text', body: `${ART[made.kind]} ${NAME[made.kind]} 선물${made.memo ? ` · ${made.memo}` : ''}`, [GIFT]: made }, txn); }
      catch { throw new Error('선물은 준비됐는데 대화방에 올리지 못했어요. 보내기를 다시 눌러 주세요. 포인트는 또 나가지 않아요.'); }
      m.close(); toast('선물을 보냈어요.');
    })), { label: '선물 보내기' });
}

/** 선물 열기. 보이는 내용은 모두 서버에서 다시 받는다 */
export async function viewGift(g: { id: string; kind: GiftKind }, after?: () => void) {
  const box = h('div', { class: 'gift-open', 'data-kind': g.kind }), m = openModal(box, { label: '선물' });
  const act = (label: string, way: string, look: string, done: string) => actBtn(label, look, async () => { const x = await api.raw<Gift | Envelope>('POST', `${path(g)}/${way}`, {}); void refreshPoints(); draw(x); toast(done); after?.(); });
  const draw = (x: Gift | Envelope) => {
    const head = (title: string, note: string) => [h('span', { class: 'gift-art', 'aria-hidden': 'true' }, ART[g.kind]), h('h2', {}, raw(title)), x.memo ? h('p', {}, raw(x.memo)) : null, h('small', {}, note)];
    if (!('status' in x)) { const can = !x.sender && !x.mine && !x.expired && x.left > 0;
      set(box, ...head(x.mine ? `${fmtNum(x.received)}P` : `${fmtNum(x.total)}P`, x.mine ? '받았어요' : x.expired ? '기간이 지난 봉투예요' : x.left ? `${x.count}명 가운데 ${x.opened}명이 받았어요` : '모두 나눠 가졌어요'), can ? act('받기', 'open', 'btn--block', '포인트를 받았어요.') : null); return; }
    const wait = x.status === 'waiting';
    set(box, ...head(x.title, STATUS[x.status]), wait && !x.sent ? act('받기', 'accept', 'btn--block', '선물을 받았어요.') : null, wait && !x.sent ? act('거절하기', 'decline', 'btn--ghost btn--block', '선물을 돌려보냈어요.') : null, wait && x.sent ? act('보내기 취소', 'cancel', 'btn--ghost btn--block', '선물을 취소했어요.') : null,
      x.status === 'accepted' && !x.sent ? h('a', { class: 'btn btn--ghost btn--block', href: x.kind === 'coupon' ? '#/wallet' : '#/history', onclick: () => m.close() }, x.kind === 'coupon' ? '할인권 보기' : '포인트 내역 보기') : null);
  };
  try { draw(await api.raw<Gift | Envelope>('GET', path(g))); } catch (e) { m.close(); throw e; }
}
/** 대화방에 그리는 선물 카드 */
export function giftCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const g = m.deleted ? null : readGift(m.content?.[GIFT]); if (!g) return null;
  const me = c.session.userId, name = r.members[g.to]?.name, mine = m.sender === me || g.to === me || g.kind === 'envelope';
  return h('div', { class: 'talk-file gift-card', 'data-kind': g.kind }, h('span', { 'aria-hidden': 'true' }, ART[g.kind]), h('b', {}, `${NAME[g.kind]} 선물`), name ? h('small', {}, raw(`${name} 님에게`)) : null, g.memo ? h('p', {}, raw(g.memo)) : null,
    mine ? actBtn(m.sender === me ? '상태 보기' : '선물 열기', 'btn--sm', () => viewGift(g)) : null);
}
