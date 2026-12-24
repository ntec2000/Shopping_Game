/** 총괄 관리자: 월별 셈, 할인권 집계, 적립 차단 기록, 반품 처리, 선물 숨기기 (docs/API-MALL.md의 B). 서버에 없으면 칸마다 숨는다 */
import { brow } from '../ui/board-row.ts';
import { acts, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import { CHANNELS } from '../talk/app/shop-center.ts';
import { readShop, SHOP } from '../talk/app/shop.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { actBtn } from '../talk/session.ts';
import { down } from './mall-tools.ts';
import { featureOn } from '../ui/features.ts';
import { leftOf, PAY_KIND, PAY_STATE, refundOf, type PayOrder } from '../pay/pay.ts';

interface Cut { source: 'mall' | 'talk'; shop: string; shopName?: string | null; channel: string; count: number; total: number; refund: number; rate: number; fee: number }
interface Used { shopName: string | null; couponId: string; title: string | null; issued: number; used: number; discount: number }
interface Block { at: number; reason: string; ipHash: string | null }
const get = <T>(path: string) => api.raw<T>('GET', `/v1/mall/review/${path}`), won = (n: number) => `${n.toLocaleString(locale())}원`, when = (n: number) => new Date(n).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const note = (t: string) => h('p', { class: 'muted' }, t), FROM = { mall: '쇼핑몰', talk: '톡 가게' }, WAY: Record<string, string> = CHANNELS;
/** 서버가 답할 때만 보이는 칸 */
function part(title: string, fill: (box: HTMLElement) => Promise<void>) { const body = h('div', {}), box = h('section', { class: 'sheet', hidden: true }, h('h3', {}, title), body); void fill(body).then(() => { box.hidden = false; }, () => {}); return box; }

const cutBox = () => part('이번 달 셈', async (box) => {
  const names = new Map((await get<{ shops?: { id: string; name: string }[] }>('').catch(() => ({ shops: [] }))).shops?.map((s) => [s.id, s.name])), now = new Date(), at = h('input', { class: 'inp', type: 'month', 'aria-label': '셈할 달', value: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` }), out = h('div', {});
  let asked = 0; const load = async () => {
    const my = ++asked, month = at.value.replace('-', ''); if (!/^\d{6}$/.test(month)) return;
    const { rows } = await get<{ rows: Cut[] }>(`settlement?month=${month}`); if (my !== asked) return;
    const add = (k: 'count' | 'total' | 'refund' | 'fee') => rows.reduce((a, r) => a + r[k], 0), name = (r: Cut) => r.shopName || names.get(r.shop) || r.shop.slice(0, 8);
    set(out, h('div', { class: 'sc-kpis' }, ...([['주문', raw(String(add('count')))], ['매출', won(add('total'))], ['돌려준 돈', won(add('refund'))], ['셈한 수수료', won(add('fee'))]] as const).map(([k, v]) => h('div', { class: 'sc-kpi' }, h('span', {}, k), h('b', {}, v)))),
      rows.length ? h('ul', { class: 'gd-devices' }, ...rows.map((r) => brow(h('b', {}, raw(name(r))), h('small', {}, h('span', {}, FROM[r.source] ?? r.source), raw(' · '), h('span', {}, WAY[r.channel] ?? r.channel), raw(' · '), h('span', {}, `주문 ${r.count}건`)),
        h('small', {}, h('span', {}, won(r.total)), raw(' · '), h('span', {}, '셈한 수수료'), raw(` ${r.rate}% `), h('span', {}, won(r.fee)))))) : note('이 달에 끝난 주문이 없어요.'),
      rows.length ? actBtn('셈 표 받기', 'btn--ghost btn--sm', async () => down(`${tr('셈')}-${month}`, [['어디서 온 주문', '가게', '주문 종류', '주문', '매출', '돌려준 돈', '수수료율 (%)', '셈한 수수료'].map((t) => tr(t)), ...rows.map((r) => [tr(FROM[r.source] ?? r.source), name(r), tr(WAY[r.channel] ?? r.channel), ...[r.count, r.total, r.refund, r.rate, r.fee].map(String)])])) : null);
  };
  at.onchange = () => void load().catch((e: Error) => toast(e.message, 'err')); await load(); set(box, at, out, note('셈만 보여요. 앱은 돈을 보내지 않아요. 수수료율은 정책 화면에서 정해요.'));
});
const couponBox = () => part('할인권 집계', async (box) => {
  const { rows } = await get<{ rows: Used[] }>('coupons');
  set(box, rows.length ? h('ul', { class: 'gd-devices' }, ...rows.map((r) => brow(h('b', {}, r.title ? raw(r.title) : '지난 할인권'), h('small', {}, raw(`${r.shopName ?? '-'} · `), h('span', {}, `받음 ${r.issued}장`), raw(' · '), h('span', {}, `씀 ${r.used}장`), raw(' · '), h('span', {}, `깎아 준 돈 ${won(r.discount)}`))))) : note('아직 받아 간 할인권이 없어요.'));
});
const blockBox = () => part('막은 광고 적립', async (box) => {
  const { rows } = await get<{ rows: Block[] }>('reward-blocks');
  set(box, rows.length ? h('ul', { class: 'gd-devices' }, ...rows.map((r) => brow(h('b', {}, raw(r.reason)), h('small', {}, raw(`${when(r.at)}${r.ipHash ? ` · ${r.ipHash.slice(0, 8)}` : ''}`))))) : note('최근 30일 동안 막은 적립이 없어요.'), note('같은 여덟 글자는 같은 곳에서 온 시도예요. 접속 주소는 남기지 않아요.'));
});
/** 결제와 환불. 돈을 돌려주는 일은 서버가 결제 회사에 부탁한다 */
const payBox = () => part('결제와 환불', async (box) => {
  const pick = h('select', { class: 'inp', 'aria-label': '결제 상태' }, h('option', { value: '' }, '전체'), ...Object.entries(PAY_STATE).map(([k, t]) => h('option', { value: k }, t))), list = h('ul', { class: 'gd-devices' }), more = h('div', {}); let last = 0, asked = 0;
  const row = (o: PayOrder): HTMLElement => { const li = brow(h('b', {}, raw(o.title)), h('small', {}, h('span', {}, PAY_KIND[o.kind] ?? o.kind), raw(' · '), h('span', {}, PAY_STATE[o.state] ?? o.state), raw(` · ${when(o.paidAt ?? o.at)}`)), h('small', {}, h('span', {}, won(o.amount)), o.refunded ? raw(' · ') : null, o.refunded ? h('span', {}, `돌려준 돈 ${won(o.refunded)}`) : null),
    leftOf(o) ? actBtn('환불하기', 'btn--ghost btn--sm', async () => {
      const text = prompt(tr(`돌려줄 돈을 적어 주세요. ${won(leftOf(o))}까지 돼요.`), String(leftOf(o))); if (text === null) return; const amount = refundOf(text, o); if (!amount) throw new Error('돌려줄 돈을 다시 확인해 주세요.');
      const reason = prompt(tr('손님에게 보여 줄 까닭을 적어 주세요.'))?.trim(); if (!reason) throw new Error('까닭을 적어 주세요.'); if (!confirm(tr(`${won(amount)}을 돌려줄까요? 되돌릴 수 없어요.`))) return;
      li.replaceWith(row(await api.raw<PayOrder>('POST', `/v1/mall/review/payments/${encodeURIComponent(o.id)}/refund`, { amount, reason: reason.slice(0, 200) }))); toast('환불했어요.');
    }) : null); return li; };
  const load = async (first: boolean) => { const my = ++asked, { orders } = await get<{ orders: PayOrder[] }>(`payments?state=${pick.value}${first ? '' : `&before=${last}`}`); if (my !== asked) return; if (first) list.replaceChildren(); list.append(...orders.map(row)); last = orders.at(-1)?.at ?? last; set(more, orders.length === 30 ? actBtn('더 보기', 'btn--ghost btn--sm', () => load(false)) : list.children.length ? null : note('이 상태의 결제가 없어요.')); };
  pick.onchange = () => void load(true).catch((e: Error) => toast(e.message, 'err')); await load(true);
  // 총관리자만: 하루 넘게 확인 중인 결제, 돌려주기가 끝나지 않은 결제(서버가 1분마다 다시 부탁한다)
<<<<<<< HEAD
  const warn = h('div', {}); try { const p = await get<{ stuck: PayOrder[]; refunding: PayOrder[] }>('payments/problems');
    const list2 = (t: string, xs: PayOrder[]) => xs.length ? [h('h4', {}, `${tr(t)} ${xs.length}`), h('ul', { class: 'gd-devices' }, ...xs.map((o) => h('li', { class: 'adm-row' }, h('b', {}, raw(o.title)), h('small', {}, raw(`${won(o.amount)} · ${when(o.at)} · ${o.id.slice(0, 8)}`)))))] : [];
    set(warn, ...list2('하루 넘게 확인 중', p.stuck), ...list2('돌려주는 중', p.refunding));
=======
  /** 결제사 답을 못 받은 환불을 총관리자가 직접 닫는다. 결제사 기록과 다르면 서버가 한 번 더 묻게 한다 */
  const ask = (o: PayOrder): HTMLElement => { const at = o.events.filter((e) => e.what === 'refund_ask').at(-1), li = brow(h('b', {}, raw(o.title)), h('small', {}, raw(`${won(at?.amount ?? 0)} · ${when(at?.at ?? o.at)} · ${o.id.slice(0, 8)}`)), actBtn('돌려줬어요', 'btn--sm', () => close('done')()), actBtn('안 돌려줬어요', 'btn--ghost btn--sm', () => close('none')()));
    const close = (result: 'done' | 'none') => async () => { const reason = prompt(tr('결제사 화면에서 확인한 내용을 적어 주세요. 관리 기록에 남아요.'))?.trim(); if (!reason) return;
      const send = (sure: boolean) => api.raw('POST', `/v1/mall/review/payments/${encodeURIComponent(o.id)}/refund-resolve`, { result, reason: reason.slice(0, 150), sure });
      try { await send(false); } catch (e) { const er = e as Error & { code?: string }; if (er.code !== 'PG_NONE' && er.code !== 'PG_UNKNOWN') throw e; if (!confirm(`${tr(er.message)}\n${tr('그래도 돌려준 것으로 닫을까요?')}`)) return; await send(true); }
      li.remove(); toast('닫았어요.'); };
    return li; };
  const warn = h('div', {}); try { const p = await get<{ stuck: PayOrder[]; refunding: PayOrder[]; refundAsking?: PayOrder[] }>('payments/problems');
    const list2 = (t: string, xs: PayOrder[]) => xs.length ? [h('h4', {}, `${tr(t)} ${xs.length}`), h('ul', { class: 'gd-devices' }, ...xs.map((o) => brow(h('b', {}, raw(o.title)), h('small', {}, raw(`${won(o.amount)} · ${when(o.at)} · ${o.id.slice(0, 8)}`)))))] : [];
    set(warn, ...list2('하루 넘게 확인 중', p.stuck), ...(p.stuck.length ? [note('확인이 끝날 때까지 그 회원의 이용권 환불도 미뤄져요. 결제사 화면에서 결제가 됐는지 확인해 주세요.')] : []), ...list2('돌려주는 중', p.refunding), ...(p.refundAsking?.length ? [h('h4', {}, `${tr('확인 필요한 환불')} ${p.refundAsking.length}`), note('결제사 화면에서 실제로 돌려줬는지 보고 닫아 주세요.'), h('ul', { class: 'gd-devices' }, ...p.refundAsking.map(ask))] : []));
>>>>>>> dc7ed994 (Story gallery, analog world clocks and one-line admin boards)
  } catch { /* 총관리자가 아니면 보이지 않는다 */ }
  set(box, warn, pick, list, more);
});
/** 판매자가 신청한 키워드 광고: 승인하면 대화 속 광고와 검색에 나온다 */
interface Campaign { id: string; shop: string; title: string; keywords: string[]; cpc: number; dailyLimit: number; state: string }
const campaignBox = () => part('키워드 광고 승인', async (box) => {
  const draw = async () => { const { campaigns } = await api.raw<{ campaigns: Campaign[] }>('GET', '/v1/mall/review/campaigns');
    set(box, campaigns.length ? h('ul', { class: 'gd-devices' }, ...campaigns.map((c) => brow(h('b', {}, raw(c.title)), h('small', {}, raw(`${c.keywords.join(', ')} · ${c.shop.slice(0, 8)}`)),
      acts(actBtn('승인', 'btn--sm', async () => { await api.raw('POST', `/v1/mall/review/campaigns/${c.id}/approve`); toast('승인했어요. 하루 안에 대화 광고에 나와요.'); await draw(); }),
      actBtn('거절', 'btn--ghost btn--sm', async () => { if (!confirm(tr('이 광고를 거절할까요?'))) return; await api.raw('POST', `/v1/mall/review/campaigns/${c.id}/reject`); toast('거절했어요.'); await draw(); }))))) : note('승인을 기다리는 광고가 없어요.'), note('광고는 가게 화면으로만 가요. 도박, 대출, 성인, 약물 같은 말은 서버가 막아요.')); };
  await draw();
});
/** 광고 정산표: 한 달 동안 가게별 클릭·쓴 광고비·충전. 셈만(청구·지급 없음) */
const adSheetBox = () => part('광고 정산표', async (box) => {
  const month = h('input', { class: 'inp', type: 'month', value: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7), 'aria-label': '달' }) as HTMLInputElement, out = h('div', {});
  const draw = async () => { const r = await api.raw<{ rows: { name: string; clicks: number; cost: number; deposit: number }[]; total: { clicks: number; cost: number }; note: string }>('GET', `/v1/mall/review/ads-sheet?month=${month.value}`);
    set(out, note(r.note), r.rows.length ? h('table', { class: 'ka-rep' }, h('thead', {}, h('tr', {}, h('th', {}, '가게'), h('th', {}, '누른 수'), h('th', {}, '쓴 포인트'), h('th', {}, '충전'))),
      h('tbody', {}, ...r.rows.map((x) => h('tr', {}, h('td', {}, raw(x.name)), h('td', { class: 'num' }, x.clicks.toLocaleString()), h('td', { class: 'num' }, x.cost.toLocaleString()), h('td', { class: 'num' }, x.deposit.toLocaleString()))),
        h('tr', {}, h('th', {}, '합계'), h('th', { class: 'num' }, r.total.clicks.toLocaleString()), h('th', { class: 'num' }, r.total.cost.toLocaleString()), h('th', {})))) : note('이 달에는 광고 클릭이 없어요.')); };
  month.onchange = () => void draw().catch((e: Error) => toast(e.message, 'err')); set(box, month, out); await draw();
});
/** 광고 자리 예약 승인: 하루 3자리 */
const slotBox = () => part('광고 자리 승인', async (box) => {
  const draw = async () => { const { slots } = await api.raw<{ slots: { id: string; day: string; title: string; body: string; shopName: string; taken: number; target?: { sex?: string; ages?: string[]; regions?: string[]; cap?: number } | null }[] }>('GET', '/v1/mall/review/ad-slots');
    set(box, slots.length ? h('ul', { class: 'gd-devices' }, ...slots.map((s) => brow(h('b', {}, raw(`${s.day} · ${s.title}`)), h('small', {}, raw(`${s.shopName} · ${s.body}`), ' · ', tr('승인 {0}/3').replace('{0}', String(s.taken)), s.target ? raw(` · ${tr('대상')}: ${[s.target.sex === 'f' ? tr('여성') : s.target.sex === 'm' ? tr('남성') : '', (s.target.ages ?? []).join('·'), (s.target.regions ?? []).join('·'), s.target.cap ? tr('{0}명까지').replace('{0}', String(s.target.cap)) : ''].filter(Boolean).join(', ')}`) : null),
      acts(actBtn('승인', 'btn--sm', async () => { await api.raw('POST', `/v1/mall/review/ad-slots/${s.id}/approve`, {}); toast('승인했어요.'); await draw(); }),
      actBtn('거절', 'btn--ghost btn--sm', async () => { await api.raw('POST', `/v1/mall/review/ad-slots/${s.id}/reject`, {}); toast('거절했어요.'); await draw(); }))))) : note('승인을 기다리는 자리가 없어요.')); };
  await draw();
});
/** 광고 대행 신청: 확인 → 진행 → 끝, 거절은 까닭과 함께 */
const agencyBoxAdmin = () => part('광고 대행 신청', async (box) => { const { agencyReview } = await import('../mall/ad-slots.ts'); set(box, agencyReview()); });
/** 정산 · 할인권 · 광고 메뉴가 나누어 쓴다 */
/** 숨긴 상품 후기: 다시 보이게 할 수 있다 */
const hiddenReviewBox = () => part('숨긴 후기', async (box) => {
  const load = async () => { const { rows } = await api.raw<{ rows: { item: string; id: string; stars: number; text: string; at: number }[] }>('GET', '/v1/mall/review/reviews');
    set(box, rows.length ? h('ul', { class: 'gd-devices' }, ...rows.map((r) => brow(h('b', {}, raw(`${'★'.repeat(r.stars)} `), raw(r.text.slice(0, 80))), h('small', {}, new Date(r.at).toLocaleDateString(locale())),
      h('button', { type: 'button', class: 'btn btn--sm', onclick: async () => { const reason = (prompt(tr('다시 보이게 하는 까닭을 적어 주세요. 관리 기록에 남아요.')) ?? '').trim(); if (!reason) return; await api.raw('POST', `/v1/mall/review/reviews/${r.item}/${r.id}/show`, { reason }); toast(tr('다시 보이게 했어요.')); await load(); } }, tr('다시 보이기'))))) : h('p', { class: 'muted' }, tr('숨긴 후기가 없어요.'))); };
  await load();
});
export const moneyBoxes = () => [...(featureOn('pay') ? [payBox()] : []), cutBox()], couponBoxes = () => [couponBox()], blockBoxes = () => [campaignBox(), ...(featureOn('adslots') ? [slotBox()] : []), ...(featureOn('adagency') ? [agencyBoxAdmin()] : []), adSheetBox(), blockBox(), hiddenReviewBox()];

/** 처리 중으로 표시한 반품. 옛 서버면 null */
export const returnsSeen = async () => { try { return new Set((await get<{ rows: { source: string; id: string }[] }>('returns')).rows.map((r) => `${r.source}|${r.id}`)); } catch { return null; } };
export async function takeReturn(source: string, id: string): Promise<boolean> {
  const reason = prompt(tr('반품을 살펴보기 시작했다고 적어 둬요. 까닭을 적어 주세요. 돈은 가게가 직접 돌려줘요.'))?.trim(); if (reason === undefined) return false; if (!reason) throw new Error('까닭을 적어 주세요.');
  await api.raw('POST', '/v1/mall/review/returns', { source, id, reason: reason.slice(0, 200) }); toast('처리 중으로 적었어요.'); return true;
}
/** 톡 가게의 선물 상품을 선물 목록에서 뺀다. 받은 주문은 그대로다 */
export async function giftSheet(c: MatrixClient, room: string) {
  const s = readShop(await c.call<unknown>('GET', `/rooms/${encodeURIComponent(room)}/state/${SHOP}/`)), goods = s?.goods.filter((g) => g.gift) ?? []; if (!s?.sid) throw new Error('사장님이 판매자센터를 한 번 열어야 정할 수 있어요.'); if (!goods.length) throw new Error('이 가게에는 선물 상품이 없어요.');
  const shop = s.sid, off = new Set((await api.raw<{ goods: string[] }>('GET', `/v1/shop-orders/hidden-gifts?shop=${shop}`)).goods);
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '선물 상품'), note('끄면 이 상품을 새로 선물할 수 없어요. 이미 받은 주문은 그대로예요.'), ...goods.map((g) => { const el = h('input', { type: 'checkbox', role: 'switch', checked: !off.has(g.name) }); el.onchange = () => { el.disabled = true; void api.raw('POST', '/v1/mall/review/gift-visibility', { shop, goods: g.name, hidden: !el.checked }).then(() => toast(el.checked ? '선물할 수 있게 했어요.' : '선물 목록에서 뺐어요.'), (e: Error) => { el.checked = !el.checked; toast(e.message, 'err'); }).finally(() => { el.disabled = false; }); }; return h('label', { class: 'sc-flip' }, h('span', {}, raw(g.name)), el); }),
    h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '닫기')), { label: '선물 상품' });
}
