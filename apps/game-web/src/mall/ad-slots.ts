/** 광고 자리 예약판(스위치 adslots): 가게는 날을 골라 맨 위 띠 광고를 신청하고, 관리자가 승인하면 그날 보인다. 하루 3자리, 돈·포인트는 받지 않는다 */
import { brow } from '../ui/board-row.ts';
import { api, ApiFailure } from '../api/index.ts';
import { acts, fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { inp } from './editor.ts';
import { btn } from './ui.ts';
import { risky } from './ad-words.ts';
import { featureOn } from '../ui/features.ts';
import { rate, type Stat } from '../stats/calc.ts';
import { adHref } from '../stats/shop-extra.ts';
import { dayOnly, slotPhase, spanDays, sumAds } from './ad-days.ts';

interface Target { sex?: 'f' | 'm'; ages?: string[]; regions?: string[]; interests?: string[]; cap?: number }
interface Slot { id: string; day: string; title: string; body: string; state: string; target?: Target | null; shown?: number | null }
/** 서버 Stats::REGIONS와 같은 순서. 10대는 고를 수 없다(만 19세 미만 제외) */
/** 서버 Stats::INTERESTS와 같은 순서 */
export const INTERESTS: [string, string][] = [['food', '음식·맛집'], ['style', '패션·뷰티'], ['sports', '운동·아웃도어'], ['travel', '여행·여가'], ['tech', 'IT·가전'], ['home', '생활·인테리어'], ['pets', '반려동물'], ['money', '절약·재테크']];
const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주', '해외'], AGES: [string, string][] = [['20', '20대'], ['30', '30대'], ['40', '40대'], ['50', '50대'], ['60+', '60대 이상']];
const checks = (label: string, list: [string, string][]) => { const boxes = list.map(([v, t]) => [v, h('input', { type: 'checkbox', value: v }) as HTMLInputElement] as const);
  return { el: h('fieldset', { class: 'ml-check-row' }, h('legend', {}, label), ...boxes.map(([, b], i) => h('label', { class: 'ml-check' }, b, list[i]![1]))), picked: () => boxes.filter(([, b]) => b.checked).map(([v]) => v) }; };
/** 대상 고르기(스위치 adtarget): 성별·나이대·지역·보여 줄 사람 수. 동의한 성인 회원에게만, 가게에는 어림수만 보인다 */
function targetPicker() {
  const sex = h('select', { class: 'inp', 'aria-label': '성별' }, h('option', { value: '' }, '모두'), h('option', { value: 'f' }, '여성'), h('option', { value: 'm' }, '남성')) as HTMLSelectElement;
  const ages = checks('나이대 (고르지 않으면 모두)', AGES), regions = checks('지역 (고르지 않으면 모두)', REGIONS.map((r) => [r, r])), likes = checks('관심사 (고르려면 두 개 이상)', INTERESTS);
  const cap = h('input', { class: 'inp', type: 'number', min: 50, step: 50, inputmode: 'numeric', placeholder: '비우면 제한 없음', 'aria-label': '보여 줄 사람 수' }) as HTMLInputElement, about = h('p', { class: 'muted', 'aria-live': 'polite' });
  const value = (): Target | null => { const t: Target = {}; if (sex.value) t.sex = sex.value as 'f' | 'm'; if (ages.picked().length) t.ages = ages.picked(); if (regions.picked().length) t.regions = regions.picked();
    const l = likes.picked(); if (l.length === 1) throw new Error('관심사는 두 개 이상 골라 주세요.'); if (l.length) t.interests = l;
    if (cap.value) { const n = Math.floor(Number(cap.value)); if (!(n >= 50)) throw new Error('보여 줄 사람 수는 50명 이상이에요.'); t.cap = n; } return Object.keys(t).length ? t : null; };
  const check = btn('대상 어림 인원 보기', 'btn--ghost btn--sm', async () => {
    const t = value() ?? {}, q = new URLSearchParams({ sex: t.sex ?? '', ages: (t.ages ?? []).join(','), regions: (t.regions ?? []).join(','), interests: (t.interests ?? []).join(',') });
    const r = await api.raw<{ about: number | null; few: boolean }>('GET', `/v1/mall/ads/reach?${q}`);
    about.textContent = r.few ? tr('50명보다 적어요. 범위를 넓혀 주세요.') : tr('약 {0}명').replace('{0}', (r.about ?? 0).toLocaleString());
  });
  return { el: h('details', { class: 'ml-target' }, h('summary', {}, '보여 줄 사람 고르기 (선택)'), h('p', { class: 'muted' }, '정보를 넣고 동의한 성인 회원에게만 보여요. 가게에는 어림 인원만 보이고, 누가 봤는지는 알 수 없어요. 50명보다 적으면 신청할 수 없어요.'),
    h('label', { class: 'field' }, '성별', sex), ages.el, regions.el, likes.el, h('label', { class: 'field' }, '보여 줄 사람 수 (선택, 50명 이상)', cap), check, about), value, clear: () => { sex.value = ''; cap.value = ''; about.textContent = ''; } };
}
const STATE: Record<string, string> = { pending: '승인 기다림', approved: '승인됨', targeted: '승인됨', rejected: '거절됨', canceled: '취소함', running: '오늘 나가는 중', ended: '끝남' };
const kstDay = (plus: number) => new Date(Date.now() + 9 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);

/** 판매자: 날 고르기, 남은 자리, 내 신청 */
export function slotBoard(): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h3', {}, '광고 자리 예약'), h('p', { class: 'muted' }, '불러오는 중'));
  const day = h('input', { class: 'inp', type: 'date', min: kstDay(1), max: kstDay(60), value: kstDay(1), 'aria-label': '광고할 날' }) as HTMLInputElement;
  const title = inp('띠 광고 제목', '', { maxlength: 40, placeholder: '예: 골목 빵집 갓 구운 소금빵' }), body = inp('한 줄 설명 (선택)', '', { maxlength: 80 });
  const span = h('select', { class: 'inp' }, ...[1, 2, 3, 4].map((n) => h('option', { value: n }, raw(tr('{0}일').replace('{0}', String(n)))))) as HTMLSelectElement, missed = h('p', { role: 'status' });
  const left = h('p', { class: 'muted', 'aria-live': 'polite' }), mine = h('div', {}), pick = featureOn('adtarget') ? targetPicker() : null;
  const load = async () => {
    const r = await api.raw<{ perDay: number; taken: Record<string, number>; mine: Slot[] }>('GET', `/v1/mall/ads/slots?month=${day.value.slice(0, 7)}`);
    left.textContent = tr('이 날 남은 자리 {0}개 (하루 {1}자리)').replace('{0}', String(r.perDay - (r.taken[day.value] ?? 0))).replace('{1}', String(r.perDay));
    set(mine, r.mine.length ? h('ul', { class: 'ml-lines' }, ...r.mine.map((s) => h('li', {}, h('div', {}, h('b', {}, raw(`${s.day} · ${s.title}`)), h('small', {}, tr(STATE[slotPhase(s.state, s.day, kstDay(0))] ?? s.state), s.target ? raw(` · ${tr('대상 광고')}${s.shown ? tr(' · 약 {0}명에게 보임').replace('{0}', s.shown.toLocaleString()) : ''}`) : null)),
      ['pending', 'approved', 'targeted'].includes(s.state) && s.day > kstDay(0) ? btn('취소', 'btn--ghost btn--sm', async () => { await api.raw('POST', `/v1/mall/ads/slots/${s.id}/cancel`, {}); toast('취소했어요.'); await load(); }) : null, featureOn('stats') && !s.target && ['running', 'ended'].includes(slotPhase(s.state, s.day, kstDay(0))) ? h('a', { class: 'btn btn--ghost btn--sm', href: adHref(`slot-${s.id}`) }, '통계') : null))) : h('p', { class: 'muted' }, '이 달에 신청한 자리가 없어요.'));
  };
  day.onchange = () => void load().catch(() => {});
  const send = btn('신청하기', 'btn--block', async () => {
    const t = title.value.trim(); if (!t) throw new Error('광고 제목을 적어 주세요.');
    if (risky(`${t}${body.value}`)) throw new Error('광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
    const target = pick?.value() ?? null, days = spanDays(day.value, Number(span.value)), no: string[] = []; missed.textContent = '';
    // 서버는 하루씩 받는다. 자리가 찬 날은 건너뛰고 나머지 날을 신청한다
    for (const d of days) try { await api.raw('POST', '/v1/mall/ads/slots', { day: d, title: t, body: body.value, ...(target && { target }) }); }
      catch (e) { if (days.length === 1 || !(e instanceof ApiFailure) || !dayOnly(e.code)) { await load().catch(() => {}); throw e; } no.push(`${d.slice(5)} ${tr(e.message)}`); }
    if (no.length) missed.textContent = `${tr('신청하지 못한 날이 있어요.')} ${no.join(' / ')}`;
    if (no.length < days.length) { title.value = body.value = ''; pick?.clear(); toast('신청했어요. 관리자가 승인하면 그날 맨 위에 보여요.'); } await load();
  });
  void load().then(() => set(box, h('h3', {}, '광고 자리 예약'), h('p', { class: 'muted' }, '날을 골라 신청하면 관리자가 확인한 뒤 그날 앱 맨 위 띠에 가게 광고가 보여요. 하루 3자리, 한 달 4번까지예요. 한 사람에게는 하루 5번까지만 보여요.'), h('div', { class: 'ad-when' }, h('label', { class: 'field' }, '시작하는 날', day), h('label', { class: 'field' }, '며칠 동안', span)), left, title, body, pick?.el ?? null, send, missed, mine), () => box.remove());
  return box;
}

/** 판매자: 광고 메뉴 맨 위 요약. 최근 28일 노출·누름(하루에 한 사람 한 번). 광고가 없거나 통계가 꺼져 있으면 보이지 않는다 */
export function adSummary(): HTMLElement {
  const box = h('section', { class: 'sheet', hidden: true });
  void api.raw<Stat>('GET', '/v1/stats?kind=shop&days=28').then((s) => {
    const a = sumAds(s.ads ?? []); if (!a.ads) { box.remove(); return; }
    const p = rate(a.click, a.show), tile = (name: string, v: string) => h('div', {}, h('span', {}, name), h('b', { class: 'num' }, raw(v)));
    set(box, h('h3', {}, '내 광고 요약'), h('p', { class: 'muted' }, '최근 28일이에요. 오늘 본 수는 내일부터 보여요.'),
      h('div', { class: 'st-tiles is-flat ad-sum' }, tile('노출', fmtNum(a.show)), tile('누름', fmtNum(a.click)), tile('누른 비율', p === null ? '-' : `${p}%`)),
      p === null ? h('p', { class: 'muted' }, '노출이 30번을 넘으면 누른 비율을 알려 드려요.') : null,
      a.targeted ? h('p', { class: 'muted' }, '대상 광고는 어림수로만 보여서 이 합계에 넣지 않았어요.') : null,
      h('a', { class: 'btn btn--ghost btn--block', href: '#/insight?k=shop&t=ads' }, '광고마다 자세히 보기')); box.hidden = false;
  }).catch(() => box.remove());
  return box;
}

interface Agency { id: string; goal: string; memo: string; state: string; note: string; at: string }
const GOAL: Record<string, string> = { visit: '가게에 오는 손님 늘리기', order: '앱 주문 늘리기', new: '새로 연 가게 알리기', event: '행사 알리기' };
const AG: Record<string, string> = { received: '접수됨', reviewing: '확인 중', working: '진행 중', done: '끝남', rejected: '거절됨', canceled: '취소함' };
/** 판매자: 광고 대행 신청과 진행 상태. 돈은 받지 않는다 */
export function agencyBox(): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h3', {}, '광고 대행 신청'), h('p', { class: 'muted' }, '불러오는 중'));
  const goal = h('select', { class: 'inp', 'aria-label': '바라는 것' }, ...Object.entries(GOAL).map(([k, v]) => h('option', { value: k }, v))) as HTMLSelectElement;
  const memo = h('textarea', { class: 'inp', rows: 3, maxlength: 500, 'aria-label': '바라는 점', placeholder: '예: 평일 점심 손님을 늘리고 싶어요' }) as HTMLTextAreaElement;
  const load = async () => {
    const { requests } = await api.raw<{ requests: Agency[] }>('GET', '/v1/mall/ads/agency'), open = requests.find((r) => ['received', 'reviewing', 'working'].includes(r.state));
    set(box, h('h3', {}, '광고 대행 신청'), h('p', { class: 'muted' }, '광고를 어떻게 할지 관리자와 함께 정해요. 신청하면 관리자가 확인하고 진행 상태를 알려 드려요. 돈은 받지 않아요.'),
      open ? null : h('label', { class: 'field' }, '바라는 것', goal), open ? null : h('label', { class: 'field' }, '바라는 점 (선택)', memo),
      open ? null : btn('신청하기', 'btn--block', async () => { if (risky(memo.value)) throw new Error('광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.'); await api.raw('POST', '/v1/mall/ads/agency', { goal: goal.value, memo: memo.value }); memo.value = ''; toast('신청했어요. 관리자가 확인하면 상태가 바뀌어요.'); await load(); }),
      requests.length ? h('ul', { class: 'ml-lines' }, ...requests.map((r) => h('li', {}, h('div', {}, h('b', {}, tr(GOAL[r.goal] ?? r.goal)), h('small', {}, tr(AG[r.state] ?? r.state), raw(` · ${new Date(r.at.replace(' ', 'T') + 'Z').toLocaleDateString()}`), r.note ? raw(` · ${r.note}`) : null)),
        ['received', 'reviewing'].includes(r.state) ? btn('취소', 'btn--ghost btn--sm', async () => { await api.raw('POST', `/v1/mall/ads/agency/${r.id}/cancel`, {}); toast('취소했어요.'); await load(); }) : null))) : null);
  };
  void load().catch(() => box.remove()); return box;
}
/** 관리자: 광고 대행 신청 확인 */
export function agencyReview(): HTMLElement {
  const box = h('div', {}); const NEXT: Record<string, [string, string][]> = { received: [['reviewing', '확인 시작']], reviewing: [['working', '진행 시작']], working: [['done', '끝냄']] };
  const load = async () => { const { requests } = await api.raw<{ requests: (Agency & { shopName: string })[] }>('GET', '/v1/mall/review/ad-agency');
    set(box, requests.length ? h('ul', { class: 'gd-devices' }, ...requests.map((r) => { const note = h('input', { class: 'inp', maxlength: 200, 'aria-label': '알릴 말', placeholder: '가게에 알릴 말 (거절할 때는 까닭)' }) as HTMLInputElement;
      return brow(h('b', {}, raw(`${r.shopName} · `), tr(GOAL[r.goal] ?? r.goal)), h('small', {}, tr(AG[r.state] ?? r.state), raw(r.memo ? ` · ${r.memo}` : '')), note,
        acts(...(NEXT[r.state] ?? []).map(([to, label]) => btn(label, 'btn--sm', async () => { await api.raw('POST', `/v1/mall/review/ad-agency/${r.id}`, { state: to, note: note.value }); toast('바꿨어요.'); await load(); })),
        btn('거절', 'btn--ghost btn--sm', async () => { if (!note.value.trim()) throw new Error('거절하는 까닭을 적어 주세요.'); await api.raw('POST', `/v1/mall/review/ad-agency/${r.id}`, { state: 'rejected', note: note.value }); toast('거절했어요.'); await load(); }))); })) : h('p', { class: 'muted' }, '확인할 광고 대행 신청이 없어요.')); };
  void load().catch((e: Error) => set(box, h('p', { class: 'muted' }, raw(e.message)))); return box;
}
