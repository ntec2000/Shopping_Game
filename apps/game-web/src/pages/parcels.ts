/** 택배 보관함: 송장번호를 모아 두고 택배사 조회 화면을 연다. 내 계정에만 저장한다 */
import { lead } from './tops-talk.ts';
import '../club.css';
import '../shops.css';
import { COURIERS, PARCELS, addParcel, readParcels, REASONS, trackUrl, type Parcel, type Reason } from '../talk/app/parcel.ts';
import { kitError } from '../talk/kit/errors.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { talkPage, txnId } from '../talk/session.ts';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { action, dialog } from './club.ts';
import { undo } from '../ui/alive.ts';

const row = (k: string, el: HTMLElement) => h('label', { class: 'field sh-field' }, k, el);
const pick = (list: [string, string][]) => h('select', { class: 'inp' }, ...list.map(([v, t]) => h('option', { value: v }, t)));
export function parcelsPage() {
  const box = h('div', { class: 'club sh' }), day = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' }); let sig = '';
  const all = (c: MatrixClient) => readParcels(c.account.get(PARCELS)), save = (c: MatrixClient, items: Parcel[]) => c.setAccount(PARCELS, { items });
  const change = (c: MatrixClient, id: string, v: Partial<Parcel>) => save(c, all(c).map((p) => p.id === id ? { ...p, ...v } : p));
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast('복사했어요'); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } };
  const add = (c: MatrixClient) => {
    const by = pick(Object.entries(COURIERS).map(([k, v]) => [k, v[0]])), no = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 20 }), name = h('input', { class: 'inp', maxlength: 40 });
    dialog('송장 넣기', [row('택배사', by), row('송장번호', no), row('상품 이름 (선택)', name)], async () => { await save(c, addParcel(all(c), { id: txnId(), courier: by.value, no: no.value, name: name.value }, Date.now())); toast('송장을 넣었어요.'); });
  };
  const back = (c: MatrixClient, p: Parcel) => {
    const why = pick([['', '고르기'], ...Object.entries(REASONS)]);
    dialog('반품·교환 메모', [h('p', {}, raw(p.name || p.no)), row('이유', why), h('p', { class: 'muted' }, '판매자에게 보낼 글을 복사해 드려요. 신청은 산 곳에서 해 주세요.')], async () => {
      if (!Object.hasOwn(REASONS, why.value)) throw kitError('required', '이유를 골라 주세요.');
      const r = why.value as Reason; await change(c, p.id, { back: r }); await copy(`${tr('반품·교환 요청')}: ${p.name}\n${COURIERS[p.courier][0]} ${p.no}\n${tr(REASONS[r])}`);
    });
  };
  const card = (c: MatrixClient, p: Parcel) => h('li', { class: 'sh-deal' }, h('div', { class: 'sh-deal__h' }, h('b', {}, COURIERS[p.courier][0]), h('span', {}, raw(day.format(p.at)))), h('b', {}, p.name ? raw(p.name) : '이름 없는 택배'), h('span', { class: 'num' }, raw(p.no)),
    p.got || p.back ? h('small', {}, p.got ? '받았어요' : '', p.back ? ` ${REASONS[p.back]}` : '') : null,
    h('a', { class: 'btn', href: trackUrl(p.courier, p.no), target: '_blank', rel: 'noopener noreferrer' }, '배송 조회'),
    h('div', { class: 'sh-faq' }, action('번호 복사', () => copy(p.no), 'btn--ghost btn--sm'), action(p.got ? '안 받음으로 바꾸기' : '받았어요', async () => change(c, p.id, { got: !p.got }), 'btn--ghost btn--sm'), action('반품·교환', async () => back(c, p), 'btn--ghost btn--sm'), action('지우기', async () => { await save(c, all(c).filter((x) => x.id !== p.id)); undo('송장을 지웠어요.', () => save(c, [...all(c), p])); }, 'btn--ghost btn--sm')));
  return talkPage('택배 보관함', (c) => {
    const list = all(c), s = JSON.stringify(list); if (s !== sig || !box.firstChild) { sig = s;
      const on = list.filter((p) => !p.got), off = list.filter((p) => p.got);
      set(box, lead('택배 보관함 · 아직 받지 않은 택배를 모아 봐요.'), action('송장 넣기', async () => add(c), ''), h('p', { class: 'muted' }, '배송 위치는 택배사 화면에서 보여요. 송장번호는 내 계정에만 저장돼요.'), on.length ? h('h2', {}, `오는 택배 ${on.length}개`) : null, on.length ? h('ul', { class: 'sh-deals' }, ...on.map((p) => card(c, p))) : null,
        off.length ? h('h2', {}, '받은 택배') : null, off.length ? h('ul', { class: 'sh-deals' }, ...off.map((p) => card(c, p))) : null, list.length ? null : h('p', { class: 'empty' }, '넣은 송장이 없어요. 택배를 주문했다면 송장번호를 넣어 보세요.')); }
    return [box];
  });
}
