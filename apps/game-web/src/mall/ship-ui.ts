/** 배송 주문 한 건의 상태와 버튼: 손님의 내 주문과 가게 화면이 함께 쓴다 */
import { h, fmtWon, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { mall, type MallOrder } from './api.ts';
import { answerBy, BACK_MS, COURIERS, KINDS, LABEL, needs, parcelBody, shipActions, track, WANTS, type Claim } from './ship.ts';
import { btn } from './ui.ts';

const pick = (label: string, list: [string, string][]) => h('select', { class: 'inp', 'aria-label': label }, ...list.map(([v, t]) => h('option', { value: v }, t)));
const LAW = '받은 날부터 7일 안에는 반품할 수 있어요. 물건이 설명과 다르거나 고장 났다면 받은 날부터 3개월 안(안 날부터 30일 안)까지 돼요. 가게는 돌려받은 날부터 3영업일 안에 환불해야 해요. 자세한 기준은 국가법령정보센터의 전자상거래법을 확인해 주세요.';
function ask(action: string, send: (body: object) => Promise<void>, received = 0) {
  if (action === 'return' || action === 'exchange') { claimForm(action, send, received); return; }
  const by = pick('택배사', Object.entries(COURIERS).map(([k, v]) => [k, v[0]])), no = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 20, 'aria-label': '송장번호', placeholder: tr('송장번호') });
  const why = h('textarea', { class: 'inp', rows: 3, maxlength: 150, 'aria-label': '이유', placeholder: tr('손님에게 보일 이유') });
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, LABEL[action]!), ...(needs(action) === 'parcel' ? [by, no] : [why]), btn('확인', 'btn--block', async () => {
    if (needs(action) === 'reason' && !why.value.trim()) throw new Error('이유를 적어 주세요.');
    await send(needs(action) === 'parcel' ? parcelBody(by.value, no.value) : { reason: why.value.trim() }); m.close();
  })), { label: LABEL[action]! });
}
/** '물건에 문제가 있어요': 종류 → 사진 → 원하는 처리. 돈은 가게가 돌려주고 앱은 기록만 남긴다 */
function claimForm(action: 'return' | 'exchange', send: (body: object) => Promise<void>, received: number) {
  const late = Date.now() - received > BACK_MS; // 7일이 지나면 변심은 고를 수 없다
  const kind = pick('문제 종류', KINDS.filter(([k]) => !late || k !== 'mind')) as HTMLSelectElement, want = pick('원하는 처리', WANTS[action]!) as HTMLSelectElement;
  const detail = h('textarea', { class: 'inp', rows: 3, maxlength: 300, 'aria-label': '자세한 내용', placeholder: tr('어디가 어떻게 문제인지 적어 주세요') }) as HTMLTextAreaElement;
  const file = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true }) as HTMLInputElement;
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '물건에 문제가 있어요'), h('label', { class: 'field' }, '문제 종류', kind), h('label', { class: 'field' }, '원하는 처리', want), detail,
    h('label', { class: 'field' }, '사진·영상 (5개까지)', file), h('p', { class: 'fr-help' }, LAW), btn(LABEL[action]!, 'btn--block', async () => {
      const files = [...(file.files ?? [])].slice(0, 5), photos: string[] = [];
      if (files.length) {
        const { client } = await import('../talk/session.ts'); if (!client) throw new Error('사진을 올리려면 톡에 먼저 로그인해 주세요.');
        for (const f of files) { if (f.size > 50_000_000) throw new Error('파일 하나는 50MB까지예요.'); photos.push(await client.upload(f, f.name || 'claim')); }
      }
      const label = KINDS.find(([k]) => k === kind.value)?.[1] ?? '';
      const reason = [label, detail.value.trim()].filter(Boolean).join(' · ').slice(0, 150);
      // 옛 쇼핑 서버는 reason만 받는다(UNKNOWN_FIELD): 그때는 사유만 보내 접수는 되게 한다
      try { await send({ reason, kind: kind.value, want: want.value, detail: detail.value.trim(), photos }); } catch (e) { if ((e as { code?: string }).code !== 'UNKNOWN_FIELD') throw e; await send({ reason }); }
      m.close();
    })), { label: '물건에 문제가 있어요' });
}
/** 신청 뒤 진행: 신청함 → 가게 답(영업일 2일 안) → 처리 끝. 늦으면 운영자에게, 사기 같으면 사기 신고로 */
function claimView(by: 'shop' | 'user', o: MallOrder, c: Claim) {
  const open = o.status === 'returning' || o.status === 'exchanging', due = answerBy(c.at), late = open && !c.answeredAt && Date.now() > due;
  const when = (t: number) => new Date(t).toLocaleString(undefined, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const step = (on: boolean, t: string) => h('li', { 'data-on': on ? '1' : '0' }, t);
  return h('div', { class: 'cl' }, h('ol', { class: 'cl-steps' }, step(true, tr('신청함')), step(!!c.answeredAt, tr('가게 답')), step(!open, tr('처리 끝'))),
    h('p', {}, raw(`${tr(KINDS.find(([k]) => k === c.kind)?.[1] ?? '')} · ${tr(Object.values(WANTS).flat().find(([k]) => k === c.want)?.[1] ?? '')}`)), c.detail ? h('p', { class: 'muted' }, raw(c.detail)) : null,
    c.photos.length ? h('small', {}, `${tr('사진·영상')} ${c.photos.length}`) : null,
    open && !c.answeredAt ? h('p', { class: late ? 'cl-late' : 'muted' }, late ? tr('가게가 답할 기한이 지났어요.') : `${tr('가게 답 기한')} ${when(due)}`) : null,
    c.want === 'partial' ? h('p', { class: 'muted' }, '부분 환불은 가게와 금액을 맞춘 뒤 가게가 직접 돌려줘요.') : null,
    by === 'user' && late ? btn('운영자에게 알리기', 'btn--ghost', async () => {
      const { helpFor } = await import('../talk/care.ts'); helpFor.v = { shop: o.storeName, title: o.lines[0]?.name ?? '', price: o.total, state: o.status }; location.hash = '#/help';
    }) : null,
    by === 'user' && o.talk ? btn('사기 같아요', 'btn--ghost', async () => {
      const [{ client }, { openFraud }] = await Promise.all([import('../talk/session.ts'), import('../talk/fraud.ts')]); if (!client) throw new Error('톡에 먼저 로그인해 주세요.');
      openFraud(client, { kind: 'shop', user: o.talk!, title: `${o.storeName} · ${o.lines[0]?.name ?? ''}` });
    }) : null);
}
/** 자세한 주소는 쇼핑 서버에 남기지 않는다. 대화방에 적어 두고 보내기는 손님이 누른다 */
function sendAddress(o: MallOrder) {
  const t = h('textarea', { class: 'inp', rows: 4, maxlength: 300, 'aria-label': '받는 사람, 전화번호, 주소', placeholder: tr('받는 사람, 전화번호, 주소') });
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '주소 보내기'), h('p', { class: 'muted' }, '가게와의 1:1 대화에 적어 둘게요. 확인하고 보내기를 눌러 주세요.'), t, btn('대화 열기', 'btn--block', async () => {
    if (!t.value.trim()) throw new Error('받는 사람, 전화번호, 주소를 적어 주세요.');
    const id = await talkTo(o.talk!, `${o.storeName} · ${o.lines[0]?.name ?? ''}\n(${o.shipping!.zip}) ${t.value.trim()}`); m.close(); location.hash = id;
  })), { label: '주소 보내기' });
}
export async function talkTo(peer: string, draft = ''): Promise<string> {
  const [{ client, draftKeyOf, roomHref }, { dmRoom }] = await Promise.all([import('../talk/session.ts'), import('../pages/market-talk.ts')]);
  if (!client) throw new Error('톡에 먼저 로그인해 주세요.');
  const r = await dmRoom(client, peer);
  if (draft) sessionStorage.setItem(draftKeyOf(client.session.userId, r.id), draft);
  return roomHref(r.id);
}
export function shipView(by: 'shop' | 'user', o: MallOrder, again: () => void) {
  const s = o.shipping!, t = track(s.parcel), send = (a: string) => async (body: object = {}) => { await mall.move(o.id, a, body); toast('주문 상태를 바꿨어요.'); again(); };
  return h('div', {}, h('p', {}, '택배로 보내요 · 우편번호 ', raw(s.zip)), o.gift ? h('p', {}, by === 'user' ? '선물로 받은 상품이에요.' : '선물 주문이에요. 값은 선물한 사람에게 받아요.') : null, o.gift && by === 'user' ? null : h('p', { class: 'num' }, `배송비 ${fmtWon(s.total)}`),
    t ? h('p', {}, raw(`${t.name} ${s.parcel!.no} `), h('a', { class: 'link', href: t.url, target: '_blank', rel: 'noopener noreferrer' }, '배송 조회')) : null,
    by === 'user' && o.status === 'shipped' && s.autoAt ? h('p', { class: 'muted' }, `${tr('이날까지 누르지 않으면 받은 것으로 해요')}: ${new Date(s.autoAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`) : null,
    s.reason && ['returning', 'exchanging', 'delivered'].includes(o.status) ? h('p', { class: 'ml-say' }, raw(tr(s.reason))) : null,
    s.claim && ['returning', 'exchanging', 'delivered', 'returned', 'shipped'].includes(o.status) ? claimView(by, o, s.claim) : null,
    h('div', { class: 'ml-qty' }, by === 'user' && o.talk && ['placed', 'accepted'].includes(o.status) ? btn('주소 보내기', '', () => sendAddress(o)) : null,
      o.talk ? btn(by === 'user' ? '가게와 대화' : '손님과 대화', 'btn--ghost', async () => { location.hash = await talkTo(o.talk!); }) : null,
      by === 'shop' && o.payer ? btn('선물한 사람과 대화', 'btn--ghost', async () => { location.hash = await talkTo(o.payer!); }) : null,
      ...shipActions(by, o, Date.now()).map((a) => btn(LABEL[a]!, a === 'accept' || a === 'ship' || a === 'receive' ? '' : 'btn--ghost', async () => {
        if (needs(a)) { ask(a, send(a), s.receivedAt ?? 0); return; }
        if (a === 'wait') { await mall.move(o.id, a); toast('기한을 14일 뒤로 미뤘어요. 가게와 대화로 배송을 확인해 보세요.'); again(); return; }
        if (a !== 'accept' && !confirm(`${tr(LABEL[a]!)}. ${tr('되돌릴 수 없어요.')}`)) return;
        await send(a)();
      }))));
}
