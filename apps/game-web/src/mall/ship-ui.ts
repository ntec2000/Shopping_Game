/** 배송 주문 한 건의 상태와 버튼: 손님의 내 주문과 가게 화면이 함께 쓴다 */
import { h, fmtWon, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { mall, type MallOrder } from './api.ts';
import { COURIERS, LABEL, needs, parcelBody, REASONS, shipActions, track } from './ship.ts';
import { btn } from './ui.ts';

const pick = (label: string, list: [string, string][]) => h('select', { class: 'inp', 'aria-label': label }, ...list.map(([v, t]) => h('option', { value: v }, t)));
function ask(action: string, send: (body: object) => Promise<void>) {
  const by = pick('택배사', Object.entries(COURIERS).map(([k, v]) => [k, v[0]])), no = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 20, 'aria-label': '송장번호', placeholder: tr('송장번호') });
  const why = action === 'deny' ? h('textarea', { class: 'inp', rows: 3, maxlength: 150, 'aria-label': '이유', placeholder: tr('손님에게 보일 이유') }) : pick('이유', Object.entries(REASONS));
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, LABEL[action]!), ...(needs(action) === 'parcel' ? [by, no] : [why]), btn('확인', 'btn--block', async () => {
    if (needs(action) === 'reason' && !why.value.trim()) throw new Error('이유를 적어 주세요.');
    await send(needs(action) === 'parcel' ? parcelBody(by.value, no.value) : { reason: action === 'deny' ? why.value.trim() : REASONS[why.value as keyof typeof REASONS] }); m.close();
  })), { label: LABEL[action]! });
}
/** 자세한 주소는 쇼핑 서버에 남기지 않는다. 대화방에 적어 두고 보내기는 손님이 누른다 */
function sendAddress(o: MallOrder) {
  const t = h('textarea', { class: 'inp', rows: 4, maxlength: 300, 'aria-label': '받는 사람, 전화번호, 주소', placeholder: tr('받는 사람, 전화번호, 주소') });
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '주소 보내기'), h('p', { class: 'muted' }, '가게와의 1:1 대화에 적어 둘게요. 확인하고 보내기를 눌러 주세요.'), t, btn('대화 열기', 'btn--block', async () => {
    if (!t.value.trim()) throw new Error('받는 사람, 전화번호, 주소를 적어 주세요.');
    const id = await talkTo(o.talk!, `${o.storeName} · ${o.lines[0]?.name ?? ''}\n(${o.shipping!.zip}) ${t.value.trim()}`); m.close(); location.hash = id;
  })), { label: '주소 보내기' });
}
async function talkTo(peer: string, draft = ''): Promise<string> {
  const [{ client, draftKeyOf, roomHref }, { dmRoom }] = await Promise.all([import('../talk/session.ts'), import('../pages/market-talk.ts')]);
  if (!client) throw new Error('톡에 먼저 로그인해 주세요.');
  const r = await dmRoom(client, peer);
  if (draft) sessionStorage.setItem(draftKeyOf(client.session.userId, r.id), draft);
  return roomHref(r.id);
}
export function shipView(by: 'shop' | 'user', o: MallOrder, again: () => void) {
  const s = o.shipping!, t = track(s.parcel), send = (a: string) => async (body: object = {}) => { await mall.move(o.id, a, body); toast('주문 상태를 바꿨어요.'); again(); };
  return h('div', {}, h('p', {}, '택배로 보내요 · 우편번호 ', raw(s.zip)), h('p', { class: 'num' }, `배송비 ${fmtWon(s.total)}`),
    t ? h('p', {}, raw(`${t.name} ${s.parcel!.no} `), h('a', { class: 'link', href: t.url, target: '_blank', rel: 'noopener noreferrer' }, '배송 조회')) : null,
    s.reason && ['returning', 'exchanging', 'delivered'].includes(o.status) ? h('p', { class: 'ml-say' }, raw(tr(s.reason))) : null,
    h('div', { class: 'ml-qty' }, by === 'user' && o.talk && ['placed', 'accepted'].includes(o.status) ? btn('주소 보내기', '', () => sendAddress(o)) : null,
      o.talk ? btn(by === 'user' ? '가게와 대화' : '손님과 대화', 'btn--ghost', async () => { location.hash = await talkTo(o.talk!); }) : null,
      ...shipActions(by, o, Date.now()).map((a) => btn(LABEL[a]!, a === 'accept' || a === 'ship' || a === 'receive' ? '' : 'btn--ghost', async () => {
        if (needs(a)) { ask(a, send(a)); return; }
        if (a !== 'accept' && !confirm(`${tr(LABEL[a]!)}. ${tr('되돌릴 수 없어요.')}`)) return;
        await send(a)();
      }))));
}
