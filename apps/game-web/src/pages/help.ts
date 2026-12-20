/** 운영자에게 도움 요청: 주문·환불 문제, 이용 정지 이의 신청. 답은 이 화면에서 본다 */
import '../club.css';
import '../shops.css';
import '../guard.css';
import { fmtWon, h, locale, raw, set, toast } from '../ui/dom.ts';
import { actBtn, talkPage } from '../talk/session.ts';
import { care, helpFor, KINDS, sawHelp, sentHelp, type CareOrder, type Help, type Mine } from '../talk/care.ts';
import type { MatrixClient } from '../talk/matrix.ts';

export const helpOrder = (o: CareOrder) => h('dl', { class: 'sh-dl' }, ...([['가게', raw(o.shop)], ['주문', raw(o.title)], ['금액', fmtWon(o.price)], ['상태', o.state]] as const).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
export const helpWhen = (s: number) => raw(new Date(s * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }));
export function helpPage() {
  let box: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    let order = helpFor.v; helpFor.v = null;
    const kind = h('select', { class: 'inp' }, ...Object.entries(KINDS).map(([k, t]) => h('option', { value: k }, t))), text = h('textarea', { class: 'inp', rows: 5, maxlength: 500 }), picked = h('div', {}), list = h('div', { role: 'status' }, h('p', { class: 'muted' }, '불러오는 중'));
    const drawOrder = () => set(picked, order ? helpOrder(order) : null, order ? actBtn('주문 정보 빼기', 'btn--ghost btn--sm', async () => { order = null; drawOrder(); }) : null); drawOrder();
    const row = (x: Help) => h('li', { class: 'adm-row' }, h('b', {}, KINDS[x.kind] ?? KINDS.other), h('small', {}, helpWhen(x.at)), h('p', {}, raw(x.text)), x.order ? helpOrder(x.order) : null, h('span', { class: 'adm-tag', 'data-s': x.state === 'open' ? 'wait' : 'ok' }, x.state === 'open' ? '답을 기다려요' : '답이 왔어요'), x.say ? h('p', { class: 'sh-say' }, raw(x.say)) : null);
    const load = async () => { try { const { helps } = await care<Mine>(c, { do: 'mine' }); sawHelp(helps); set(list, helps.length ? h('ul', { class: 'gd-devices' }, ...helps.map(row)) : h('p', { class: 'muted' }, '아직 보낸 요청이 없어요.')); } catch (e) { set(list, h('p', { role: 'alert' }, (e as Error).message)); } };
    void load();
    return h('div', { class: 'gd-page club adm' }, h('section', { class: 'sheet' }, h('h2', {}, '운영자에게 도움 요청'), h('p', { class: 'muted' }, '가게와 이야기해도 풀리지 않을 때 보내 주세요. 운영자는 대화를 볼 수 없으니 무슨 일이 있었는지 적어 주세요. 주소, 전화번호, 계좌번호는 적지 마세요.'),
      h('label', { class: 'field' }, '어떤 일인가요?', kind), picked, h('label', { class: 'field' }, '내용', text), actBtn('보내기', 'btn--block', async () => {
        if ([...text.value.trim()].length < 5) throw new Error('무슨 일인지 다섯 글자 넘게 적어 주세요.');
        await care(c, { do: 'help', kind: kind.value, text: text.value.trim(), ...(order && { order }) }); sentHelp(); text.value = ''; order = null; drawOrder(); toast('운영자에게 보냈어요.'); await load();
      }), h('p', { class: 'muted' }, '보낸 요청은 180일 뒤에 지워져요. 환불은 가게가 직접 해요.')), h('section', { class: 'sheet' }, h('h2', {}, '내가 보낸 요청'), list));
  };
  return talkPage('도움 요청', (c) => [box ??= build(c)]);
}
