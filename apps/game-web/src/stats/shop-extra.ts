/** 사장님 통계에 붙는 것: 주간 성적표, 다시 온 손님, 광고 목록과 광고 두 개 비교 */
import { api } from '../api/index.ts';
import { fmtNum, h, raw, set, toast, tr, type Child } from '../ui/dom.ts';
import { btn } from '../mall/ui.ts';
import { rate, type AdRow, type Stat } from './calc.ts';
import { bars, delta, note, say } from './view.ts';
import { sure } from '../ui/sure.ts';

export const adHref = (id: string) => `#/insight?k=ad&s=${encodeURIComponent(id)}`;

/* ── 주간 성적표 ── */
export interface Weekly { on: boolean; from: string; to: string; report: Partial<Record<'view' | 'ask' | 'order', { n: number; before: number }>> | null }
const W = { view: '본 사람', ask: '문의', order: '주문과 예약' } as const;
export function weeklyBox(link = false): HTMLElement {
  const box = h('section', { class: 'sheet st-panel', hidden: true });
  const draw = (w: Weekly) => {
    const on = h('input', { type: 'checkbox', role: 'switch', checked: w.on });
    on.onchange = () => { on.disabled = true; void api.raw<Weekly>('POST', '/v1/stats/weekly', { on: on.checked }).then((n) => { draw(n); toast(n.on ? '월요일마다 알림함으로 알려 드려요.' : '성적표를 껐어요.'); }, () => { on.checked = !on.checked; on.disabled = false; toast('바꾸지 못했어요. 잠시 후 다시 시도해 주세요.', 'err'); }); };
    box.hidden = false;
    set(box, h('h3', {}, '지난주 성적표'), h('p', { class: 'muted num' }, raw(`${w.from} ~ ${w.to}`)),
      w.report ? h('div', { class: 'st-tiles is-flat' }, ...(Object.keys(W) as (keyof typeof W)[]).flatMap((k) => { const r = w.report![k]; return r ? [h('div', {}, h('span', {}, W[k]), h('b', { class: 'num' }, raw(fmtNum(r.n))), delta(r.n, r.before))] : []; })) : note(w.on ? '아직 연 가게가 없거나 지난주 자료가 없어요.' : '성적표를 받지 않고 있어요.'),
      h('label', { class: 'st-row' }, h('span', {}, '월요일마다 알림함으로 받기'), on), link ? h('a', { class: 'btn btn--ghost btn--block', href: '#/shop-center' }, '판매자센터 열기') : null);
  };
  void api.raw<Weekly>('GET', '/v1/stats/weekly').then(draw).catch(() => { if (link) { box.hidden = false; set(box, note('성적표를 불러오지 못했어요. 잠시 후 다시 열어 주세요.')); } else box.remove(); });
  return box;
}

/** 다시 온 손님: 합계만 */
export function regularBox(r: NonNullable<Stat['regular']>): HTMLElement {
  const p = rate(r.again, r.all, 10);
  return h('section', { class: 'sheet st-panel' }, h('h3', {}, '다시 온 손님'), p === null ? note('최근 90일에 물건을 받은 손님이 10명을 넘으면 보여 드려요.')
    : h('div', { class: 'st-panel' }, h('p', {}, h('b', { class: 'st-mid num' }, raw(say('{0}명', fmtNum(r.again))))), bars([{ name: say('손님 {0}명 가운데', fmtNum(r.all)), n: p, text: `${p}%` }], false, 100)),
    note('최근 90일에 두 번 넘게 물건을 받은 손님이에요. 누구인지는 보이지 않아요.'));
}

/* ── 광고 ── */
interface Side { title: string; show: number; click: number }
interface Pair { id: string; from: string; days: number; ended: boolean; a: Side; b: Side; verdict: 'early' | 'same' | 'a' | 'b' }
interface Pairs { ads: { id: string; title: string; state: string; keywords: string[] }[]; pairs: Pair[] }
const STATE: Record<string, string> = { active: '광고 중', paused: '멈춤' };

/** 대상 광고: 문의·주문과 맞춰 보면 손님이 드러나 따로 된 통계가 없다. 끝난 뒤 어림수만 */
function targetedRow(a: AdRow): HTMLElement {
  const n = (x: number | null) => x === null ? tr('적음') : tr('약 {0}').replace('{0}', fmtNum(x));
  return h('li', {}, h('div', {}, h('b', {}, raw(a.title)), h('small', {}, raw(`${a.state} · ${tr('대상 광고')} · ${a.ended ? say('노출 {0}, 누름 {1}', n(a.show), n(a.click)) : tr('끝난 뒤 어림수로 보여요')}`))));
}

export function adsPart(s: Stat): Child[] {
  const list = s.ads ?? [];
  return [h('section', { class: 'sheet st-panel' }, h('h3', {}, '내 광고'), list.length ? h('ul', { class: 'st-ads' }, ...list.map((a) => { if (a.targeted) return targetedRow(a); const p = rate(a.click ?? 0, a.show ?? 0); return h('li', {}, h('a', { href: adHref(a.id) }, h('b', {}, raw(a.title)), h('small', {}, STATE[a.state] ? h('span', {}, STATE[a.state]!) : raw(a.state), raw(` · ${say('노출 {0}, 누름 {1}', fmtNum(a.show ?? 0), fmtNum(a.click ?? 0))}${p === null ? '' : ` · ${p}%`}`))), h('span', { 'aria-hidden': 'true' }, raw('›'))); })) : note('아직 내보낸 광고가 없어요. 광고 메뉴에서 신청하면 결과가 여기에 보여요.')), pairBox()];
}

const same = (a: string[], b: string[]) => a.length === b.length && [...a].map((x) => x.toLowerCase()).sort().join('\n') === [...b].map((x) => x.toLowerCase()).sort().join('\n');
export function pairBox(): HTMLElement {
  const box = h('section', { class: 'sheet st-panel' }, h('h3', {}, '광고 두 개 비교'), note('불러오고 있어요.'));
  const load = async () => {
    const d = await api.raw<Pairs>('GET', '/v1/stats/pairs'), sel = (label: string) => h('select', { class: 'inp', 'aria-label': label }, ...d.ads.map((x) => h('option', { value: x.id }, raw(x.title)))) as HTMLSelectElement;
    const a = sel('첫 번째 광고'), b = sel('두 번째 광고'), ok = d.ads.some((x) => d.ads.some((y) => y !== x && same(x.keywords, y.keywords)));
    const fit = () => { const one = d.ads.find((x) => x.id === a.value); for (const o of b.options) { const y = d.ads.find((x) => x.id === o.value)!; o.hidden = o.disabled = !one || y === one || !same(one.keywords, y.keywords); } b.value = [...b.options].find((o) => !o.disabled)?.value ?? ''; };
    if (ok) { a.value = d.ads.find((x) => d.ads.some((y) => y !== x && same(x.keywords, y.keywords)))!.id; fit(); a.onchange = fit; }
    set(box, h('h3', {}, '광고 두 개 비교'), note('키워드가 같은 광고 두 개를 사람마다 하나씩만 보여 주고, 어느 쪽을 더 누르는지 견줘요. 7일이 지나고 각각 200번 넘게 보여야 결과를 말해요.'),
      ok ? h('div', { class: 'st-panel' }, a, b, btn('비교 시작하기', 'btn--block', async () => { if (!b.value) throw new Error(tr('키워드가 같은 광고를 골라 주세요.')); await api.raw('POST', '/v1/stats/pairs', { a: a.value, b: b.value }); toast('비교를 시작했어요.'); await load(); })) : note('키워드가 똑같은 광고가 두 개 있어야 비교할 수 있어요. 글만 바꿔 하나 더 신청해 보세요.'),
      ...d.pairs.map(card));
  };
  const card = (p: Pair) => {
    const side = (x: Side, best: boolean) => { const r = rate(x.click, x.show); return h('div', { class: best ? 'is-best' : undefined }, h('span', {}, raw(x.title)), h('b', { class: 'num' }, raw(r === null ? '-' : `${r}%`)), h('small', { class: 'num' }, raw(say('노출 {0}, 누름 {1}', fmtNum(x.show), fmtNum(x.click)))), best ? h('small', {}, '더 많이 눌렀어요') : null); };
    const word = p.verdict === 'early' ? (p.ended ? '자료가 적어서 알 수 없었어요.' : '아직 알 수 없어요. 조금 더 모아 볼게요.') : p.verdict === 'same' ? '뚜렷한 차이가 없어요. 마음에 드는 쪽을 쓰면 돼요.' : null;
    return h('div', { class: 'st-pair' }, h('p', { class: 'muted num' }, raw(say('{0}부터 {1}일', p.from, p.days)), p.ended ? ' · 끝남' : null), h('div', { class: 'st-two' }, side(p.a, p.verdict === 'a'), side(p.b, p.verdict === 'b')), word ? h('p', {}, word) : null,
      p.ended ? null : btn('비교 끝내기', 'btn--ghost btn--sm', async () => { if (!await sure(tr('비교를 끝낼까요? 두 광고는 그대로 나가요.'))) return; await api.raw('POST', `/v1/stats/pairs/${p.id}/end`, {}); await load(); }));
  };
  void load().catch(() => box.remove()); return box;
}
