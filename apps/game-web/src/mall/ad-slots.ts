/** 광고 자리 예약판(스위치 adslots): 가게는 날을 골라 맨 위 띠 광고를 신청하고, 관리자가 승인하면 그날 보인다. 하루 3자리, 돈·포인트는 받지 않는다 */
import { api } from '../api/index.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { inp } from './editor.ts';
import { btn } from './ui.ts';
import { risky } from './ad-words.ts';

interface Slot { id: string; day: string; title: string; body: string; state: string }
const STATE: Record<string, string> = { pending: '승인 기다림', approved: '승인됨', rejected: '거절됨', canceled: '취소함' };
const kstDay = (plus: number) => new Date(Date.now() + 9 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);

/** 판매자: 날 고르기, 남은 자리, 내 신청 */
export function slotBoard(): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h3', {}, '광고 자리 예약'), h('p', { class: 'muted' }, '불러오는 중'));
  const day = h('input', { class: 'inp', type: 'date', min: kstDay(1), max: kstDay(60), value: kstDay(1), 'aria-label': '광고할 날' }) as HTMLInputElement;
  const title = inp('띠 광고 제목', '', { maxlength: 40, placeholder: '예: 골목 빵집 갓 구운 소금빵' }), body = inp('한 줄 설명 (선택)', '', { maxlength: 80 });
  const left = h('p', { class: 'muted', 'aria-live': 'polite' }), mine = h('div', {});
  const load = async () => {
    const r = await api.raw<{ perDay: number; taken: Record<string, number>; mine: Slot[] }>('GET', `/v1/mall/ads/slots?month=${day.value.slice(0, 7)}`);
    left.textContent = tr('이 날 남은 자리 {0}개 (하루 {1}자리)').replace('{0}', String(r.perDay - (r.taken[day.value] ?? 0))).replace('{1}', String(r.perDay));
    set(mine, r.mine.length ? h('ul', { class: 'ml-lines' }, ...r.mine.map((s) => h('li', {}, h('div', {}, h('b', {}, raw(`${s.day} · ${s.title}`)), h('small', {}, tr(STATE[s.state] ?? s.state))),
      ['pending', 'approved'].includes(s.state) && s.day > kstDay(0) ? btn('취소', 'btn--ghost btn--sm', async () => { await api.raw('POST', `/v1/mall/ads/slots/${s.id}/cancel`, {}); toast('취소했어요.'); await load(); }) : null))) : h('p', { class: 'muted' }, '이 달에 신청한 자리가 없어요.'));
  };
  day.onchange = () => void load().catch(() => {});
  const send = btn('이 날 신청하기', 'btn--block', async () => {
    const t = title.value.trim(); if (!t) throw new Error('광고 제목을 적어 주세요.');
    if (risky(`${t}${body.value}`)) throw new Error('광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
    await api.raw('POST', '/v1/mall/ads/slots', { day: day.value, title: t, body: body.value }); title.value = body.value = ''; toast('신청했어요. 관리자가 승인하면 그날 맨 위에 보여요.'); await load();
  });
  void load().then(() => set(box, h('h3', {}, '광고 자리 예약'), h('p', { class: 'muted' }, '날을 골라 신청하면 관리자가 확인한 뒤 그날 앱 맨 위 띠에 가게 광고가 보여요. 하루 3자리, 한 달 4번까지예요.'), day, left, title, body, send, mine), () => box.remove());
  return box;
}
