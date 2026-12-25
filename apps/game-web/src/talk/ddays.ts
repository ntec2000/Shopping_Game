/**
 * D-Day 여러 개(최대 10개). 생일·결혼기념일은 매년 반복, 직접 정하기는 한 날짜.
 * 원본(나만 보기 포함, 태어난 해 포함)은 내 계정 자료에만 두고, 공개 프로필에는 남에게 보일 것만 싣는다.
 * 매년 반복은 공개할 때 해를 지우고(--MM-DD), 옛 앱이 읽는 day 하나는 다음 기념일 날짜로 실어 해가 드러나지 않게 한다.
 */
import { acts, h, raw, toast, tr, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from './matrix.ts';
import { undo } from '../ui/alive.ts';

export type DayKind = 'birth' | 'wed' | 'own';
export interface DDay { k: DayKind; t: string; /** YYYY-MM-DD, 공개본의 매년 반복은 --MM-DD */ on: string; r: boolean; me?: boolean; top?: boolean }
export const DAY_MAX = 10;
export const DDAY_KEY = 'kkb.ddays';
const FULL = /^\d{4}-\d\d-\d\d$/, MD = /^--\d\d-\d\d$/;
const KIND_TITLE: Record<DayKind, string> = { birth: '생일', wed: '결혼기념일', own: '' };

const today = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10); // 한국 날짜
const dayNum = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) / 86_400_000;
const okDate = (v: string) => { if (!FULL.test(v)) return false; const t = Date.parse(`${v}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; };

/** 남이 쓴 값일 수 있으니 모양을 모두 확인한다 */
export function readDays(input: unknown): DDay[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((x): DDay[] => {
    const v = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, k: DayKind = v.k === 'birth' || v.k === 'wed' ? v.k : 'own';
    const t = typeof v.t === 'string' ? v.t.trim().slice(0, 20) : '', on = typeof v.on === 'string' ? v.on : '', r = v.r === true;
    if (!t || !(okDate(on) || (r && MD.test(on) && okDate(`2000${on.slice(1)}`)))) return [];
    return [{ k, t, on, r, ...(v.me === true && { me: true }), ...(v.top === true && { top: true }) }];
  }).slice(0, DAY_MAX);
}
/** 오늘부터 며칠. 매년 반복은 다음 기념일까지(오늘이면 0), 한 날짜는 남으면 양수, 지났으면 음수 */
export function daysTo(d: DDay, now = Date.now()): number {
  const t = today(now);
  if (!d.r) return dayNum(d.on) - dayNum(t);
  const md = d.on.slice(-5), y = Number(t.slice(0, 4));
  const at = (yy: number) => { const s = `${yy}-${md}`; return okDate(s) ? s : `${yy}-02-28`; }; // 2월 29일은 평년에 28일로
  const n = dayNum(at(y)) - dayNum(t);
  return n >= 0 ? n : dayNum(at(y + 1)) - dayNum(t);
}
/** D-7, D-Day, D+7 (지난 날은 첫날을 1일로 센다) */
export function ddayText(d: DDay, now = Date.now()): string { const n = daysTo(d, now); return n > 0 ? `D-${n}` : n ? `D+${1 - n}` : 'D-Day'; }
/** 대표로 고른 것 먼저, 그다음 가까운 날부터 */
export const sortDays = (list: readonly DDay[], now = Date.now()) => [...list].sort((a, b) => Number(!!b.top) - Number(!!a.top) || Math.abs(daysTo(a, now)) - Math.abs(daysTo(b, now)));
/** 공개 프로필에 실을 것: 나만 보기는 빼고, 매년 반복은 해를 지운다 */
export const publicDays = (list: readonly DDay[]): DDay[] => list.filter((d) => !d.me).map((d) => ({ k: d.k, t: d.t, on: d.r ? `--${d.on.slice(-5)}` : d.on, r: d.r, ...(d.top && { top: true }) }));
/** 옛 앱이 읽는 day 하나: 대표(없으면 가장 가까운 것). 매년 반복은 다음 기념일 날짜로 바꿔 태어난 해를 싣지 않는다 */
export function legacyDay(list: readonly DDay[], now = Date.now()): { t: string; on: string } | undefined {
  const d = sortDays(publicDays(list), now)[0]; if (!d) return undefined;
  if (!d.r) return { t: d.t, on: d.on };
  return { t: d.t, on: new Date((dayNum(today(now)) + daysTo(d, now)) * 86_400_000).toISOString().slice(0, 10) };
}
/** 내 원본. 없으면 예전 하나짜리 디데이를 첫 번째로 옮긴다 */
export function mineFrom(account: unknown, oldDay?: { t: string; on: string }): DDay[] {
  const saved = (account as { days?: unknown } | undefined)?.days;
  if (Array.isArray(saved)) return readDays(saved);
  return oldDay ? readDays([{ k: 'own', t: oldDay.t, on: oldDay.on, r: false }]) : [];
}

/** 프로필에 보일 줄: 대표 1~2개, 누르면 나머지를 펼친다 */
export function daysView(list: readonly DDay[], now = Date.now()): HTMLElement | null {
  const all = sortDays(list, now); if (!all.length) return null;
  const line = (d: DDay) => h('p', { class: 'ph-day' }, h('span', {}, raw(d.t)), h('b', {}, ddayText(d, now)));
  const tops = all.filter((d) => d.top).slice(0, 2), lead = tops.length ? tops : all.slice(0, 1), rest = all.filter((d) => !lead.includes(d));
  return h('div', { class: 'ph-days' }, ...lead.map(line), rest.length ? h('details', { class: 'ph-days__more' }, h('summary', {}, tr('D-Day {0}개 더 보기').replace('{0}', String(rest.length))), ...rest.map(line)) : null);
}

/** 목록 창: 추가·고치기·지우기. 저장하면 내 원본(계정 자료)과 공개본(save)을 함께 바꾼다 */
export function openDays(c: MatrixClient, save: (mine: DDay[]) => Promise<void>, oldDay?: { t: string; on: string }) {
  let list = mineFrom(c.account.get(DDAY_KEY), oldDay);
  const body = h('div', { class: 'dd-list' });
  openModal(h('div', { class: 'sheet' }, h('h2', {}, 'D-Day'), h('p', { class: 'muted' }, '생일과 결혼기념일은 해마다 돌아오는 날까지 세요. 태어난 해는 다른 사람에게 보이지 않아요.'), body), { label: 'D-Day' });
  const keep = async (next: DDay[]) => { await c.setAccount(DDAY_KEY, { days: next }); await save(next); list = next; draw(); };
  const draw = () => body.replaceChildren(
    ...sortDays(list).map((d) => h('div', { class: 'dd-row' }, h('span', {}, raw(d.t), d.top ? h('small', {}, ' · ', tr('대표')) : null, d.me ? h('small', {}, ' · ', tr('나만 보기')) : null), h('b', {}, ddayText(d)),
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => edit(d) }, '고치기'))),
    list.length < DAY_MAX ? h('button', { type: 'button', class: 'btn btn--block', onclick: () => edit() }, '+ 추가') : h('p', { class: 'muted' }, tr('D-Day는 {0}개까지 넣을 수 있어요.').replace('{0}', String(DAY_MAX))));
  const edit = (d?: DDay) => {
    let kind: DayKind = d?.k ?? 'own';
    const t = h('input', { class: 'inp', maxlength: 20, value: d?.t ?? '', placeholder: '예: 우리 만난 날' }) as HTMLInputElement;
    const on = h('input', { class: 'inp', type: 'date', value: d && FULL.test(d.on) ? d.on : '' }) as HTMLInputElement;
    const rep = h('input', { type: 'checkbox', checked: d ? d.r : false }) as HTMLInputElement, me = h('input', { type: 'checkbox', checked: !!d?.me }) as HTMLInputElement, top = h('input', { type: 'checkbox', checked: !!d?.top }) as HTMLInputElement;
    const kinds = h('div', { class: 'set-skin', role: 'group', 'aria-label': '종류' }, ...(['birth', 'wed', 'own'] as DayKind[]).map((k) => h('button', { type: 'button', class: 'btn btn--sm btn--ghost', 'aria-pressed': String(k === kind), onclick: (ev: Event) => {
      kind = k; for (const b of kinds.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget));
      if (k !== 'own') { t.value = tr(KIND_TITLE[k]); rep.checked = true; } else if ([tr('생일'), tr('결혼기념일')].includes(t.value)) { t.value = ''; rep.checked = false; }
    } }, { birth: '생일', wed: '결혼기념일', own: '직접 정하기' }[k])));
    const e = openModal(h('div', { class: 'sheet' }, h('h2', {}, d ? 'D-Day 고치기' : 'D-Day 추가'), kinds,
      h('label', { class: 'field' }, '제목', t), h('label', { class: 'field' }, '날짜', on),
      h('label', { class: 'talk-keep' }, rep, '매년 반복'), h('label', { class: 'talk-keep' }, top, '프로필 대표로 보이기 (2개까지)'), h('label', { class: 'talk-keep' }, me, '나만 보기'),
      acts(h('button', { type: 'button', class: 'btn btn--block', onclick: async () => {
        const v = readDays([{ k: kind, t: t.value, on: on.value, r: rep.checked, me: me.checked, top: top.checked }])[0];
        if (!v) { toast('제목과 날짜를 적어 주세요.', 'err'); return; }
        let next = d ? list.map((x) => (x === d ? v : x)) : [...list, v];
        const tops = next.filter((x) => x.top);
        if (v.top && tops.length > 2) { const drop = tops.find((x) => x !== v); next = next.map((x) => (x === drop ? { ...x, top: undefined } : x)); } // 대표는 둘까지: 먼저 고른 것을 내린다
        try { await keep(next); e.close(); } catch { toast('저장하지 못했어요. 잠시 뒤에 다시 해 주세요.', 'err'); }
      } }, '저장'),
      d ? h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: (ev: Event) => void withBusy(ev.currentTarget as HTMLButtonElement, async () => { const was = list; try { await keep(list.filter((x) => x !== d)); e.close(); undo('D-Day를 지웠어요.', () => keep(was)); } catch { toast('지우지 못했어요.', 'err'); } }) }, '지우기') : null)), { label: 'D-Day' });
  };
  draw();
}
