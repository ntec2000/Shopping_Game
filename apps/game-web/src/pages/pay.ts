/** 결제 (#/pay): 월정액, 결제 내역, 취소. 결제 회사와 계약하기 전에는 서버가 꺼 두어 메뉴에도 보이지 않는다 */
import '../club.css';
import '../shops.css';
import { api } from '../api/index.ts';
import { fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { canPay, GATES, leftOf, offRate, PAY_KIND, PAY_STATE, settled, type PayInfo, type PayKind, type PayOrder } from '../pay/pay.ts';
import { KitError } from '../talk/kit/errors.ts';
import { action } from './club.ts';

export const payInfo = () => api.raw<PayInfo>('GET', '/v1/pay/info');
const at = (id: string, act = '') => `/v1/pay/orders/${encodeURIComponent(id)}${act && `/${act}`}`;
export const whenPaid = (n: number) => new Date(n).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const tell = (o: PayOrder) => { if (o.state === 'paid') toast('결제했어요.'); else if (o.state === 'checking') toast('결제 회사의 답을 기다리고 있어요. 결제 내역에서 다시 확인해 주세요.'); else throw new KitError('invalid', '결제하지 못했어요. 돈이 빠져나갔다면 저절로 취소돼요.'); };
/** 결제창을 열고 서버에 승인을 부탁한다. 승인 답이 끊겨도 돈이 나갔을 수 있어 새로 결제하지 않고 상태를 다시 읽는다 */
async function open(o: PayOrder, info: PayInfo): Promise<PayOrder | null> {
  const token = await GATES[info.provider]!(o); if (!token) return null;
  try { return await api.raw<PayOrder>('POST', at(o.id, 'confirm'), { token }); } catch (e) { const now = await api.raw<PayOrder>('GET', at(o.id)).catch(() => null); if (now && now.state !== 'ready') return now; throw e; }
}
/** 어디서나 부르는 결제. 금액과 이름은 서버가 정한 것을 보여 준다. 결제를 마치면 done */
export async function payFor(kind: PayKind, ref = '', amount?: number, done: () => void = () => {}) {
  const info = await payInfo(); if (!canPay(info)) throw new KitError('invalid', '앱 결제는 업데이트 중이에요. 곧 쓸 수 있어요.');
  const o = await api.raw<PayOrder>('POST', '/v1/pay/orders', { kind, ref, ...(amount !== undefined && { amount }) }), ok = h('input', { type: 'checkbox' });
  const m = openModal(h('div', { class: 'club' }, h('h2', {}, '결제하기'), h('dl', { class: 'sh-dl' }, ...([['종류', PAY_KIND[o.kind]], ['내용', raw(o.title)], ['결제할 돈', h('b', {}, fmtWon(o.amount))]] as const).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('p', { class: 'muted' }, kind === 'membership' ? '한 달 동안 쓰고 저절로 다시 결제되지 않아요. 충전 포인트를 쓰지 않은 만큼 돌려받을 수 있어요.' : kind === 'adcharge' ? '가게 광고에만 쓰는 돈이에요. 쓰지 않은 만큼 돌려받을 수 있어요.' : '이용하기 전에 취소하면 모두 돌려받아요. 물건을 파는 사람은 가게예요.'),
    h('label', {}, ok, ' ', '내용과 금액을 확인했고 결제에 동의해요'),
    action('결제하기', async () => { if (!ok.checked) throw new KitError('required', '내용을 확인하고 동의에 표시해 주세요.'); const r = await open(o, info); if (!r) return; m.close(); tell(r); done(); }, 'btn--primary'),
    action('그만두기', async () => m.close())), { label: '결제하기', onClose: () => {} });
}

export function payPage(back = '', token = ''): Page {
  const top = h('div', {}), list = h('ul', { class: 'sh-deals' }), more = h('div', {}), el = h('div', { class: 'club sh' }, top, h('h2', {}, '결제 내역'), list, more); let last = 0;
  const row = (o: PayOrder) => {
    const li = h('li', { class: 'sh-deal', 'data-pay': o.id }), put = (n: PayOrder) => li.replaceWith(row(n));
    set(li, h('div', { class: 'sh-deal__h' }, h('b', {}, PAY_KIND[o.kind] ?? raw(o.kind)), h('span', {}, PAY_STATE[o.state] ?? raw(o.state))), h('b', {}, raw(o.title)), h('p', {}, h('b', {}, fmtWon(o.amount)), ' · ', raw(whenPaid(o.paidAt ?? o.at))), o.refunded ? h('p', {}, '돌려받은 돈 ', fmtWon(o.refunded)) : null,
      h('div', { class: 'sh-faq' }, settled(o.state) ? null : action('상태 다시 확인', async () => put(await api.raw<PayOrder>('GET', at(o.id))), 'btn--ghost btn--sm'),
        o.canCancel ? action('결제 취소', async () => { const why = prompt(tr(leftOf(o) ? `${fmtWon(leftOf(o))}까지 돌려받을 수 있어요. 취소하는 까닭을 적어 주세요.` : '취소하는 까닭을 적어 주세요.'))?.trim(); if (why === undefined) return; if (!why) throw new KitError('required', '까닭을 적어 주세요.'); const n = await api.raw<PayOrder>('POST', at(o.id, 'cancel'), { reason: why.slice(0, 200) }); put(n); toast(n.refunded ? '취소했어요. 카드사에 따라 며칠 걸릴 수 있어요.' : '취소했어요.'); }, 'btn--ghost btn--sm') : null));
    return li;
  };
  const page = async (first = false) => {
    const { orders } = await api.raw<{ orders: PayOrder[] }>('GET', `/v1/pay/orders${first ? '' : `?before=${last}`}`); if (first) list.replaceChildren();
    list.append(...orders.map(row)); last = orders.at(-1)?.at ?? last; set(more, list.children.length ? orders.length === 30 ? action('더 보기', () => page()) : null : h('p', { class: 'empty' }, '아직 결제한 것이 없어요.'));
  };
  const load = async () => {
    const i = await payInfo(), m = i.membership;
    set(top, h('section', { class: 'sh-deal' }, h('div', { class: 'sh-deal__h' }, h('h2', {}, '월정액 회원'), h('b', {}, `${fmtWon(m.price)} (부가세 포함)`)),
      h('ul', {}, h('li', {}, `${m.points.toLocaleString()}P를 충전해 드려요. 쇼핑에서만 쓰고, 경매나 게임에는 쓸 수 없어요.`), h('li', {}, `낙찰한 상품을 정가에서 ${offRate(m.payPermille.member)}% 깎아 드려요. 월정액이 아니면 ${offRate(m.payPermille.normal)}%예요.`)),
      m.active && m.until ? h('p', {}, `${new Date(m.until).toLocaleDateString(locale())}까지 이용할 수 있어요.`) : canPay(i) ? action('월정액 시작하기', () => payFor('membership', '', undefined, () => void load().catch(() => {})), 'btn--primary') : h('p', { class: 'muted' }, '앱 결제는 업데이트 중이에요. 곧 쓸 수 있어요.'),
      i.charged ? h('p', {}, '남은 충전 포인트 ', h('b', {}, `${i.charged.toLocaleString()}P`)) : null));
    await page(true);
  };
  void (async () => {
    // 결제 회사 화면에서 돌아왔다. 승인값이 주소에 남지 않게 먼저 지운다
    if (/^[\w-]{1,64}$/.test(back) && token) { history.replaceState(history.state, '', '#/pay'); await api.raw<PayOrder>('POST', at(back, 'confirm'), { token }).then(tell).catch((e: Error) => toast(e.message, 'err')); }
    await load();
  })().catch(() => set(top, h('p', { class: 'empty' }, '불러오지 못했어요. 잠시 후 다시 열어 주세요.')));
  return { el, title: '결제' };
}
