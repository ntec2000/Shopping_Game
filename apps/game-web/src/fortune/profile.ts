/** 생년월일 입력 (양력/음력·윤달·태어난 시). 이 기기 localStorage에만 저장하고 서버로 보내지 않는다. */
import { h, tr } from '../ui/dom.ts';
import { HOURS } from './saju.ts';
import { kstYmd } from './calc.ts';

export interface Profile { y: number; m: number; d: number; cal?: 'solar' | 'lunar'; ly?: number; lm?: number; ld?: number; leap?: boolean; hour?: number }
export const KEY = 'kkb-fortune-me', KEY2 = 'kkb-fortune-partner';
export function readProfile(key = KEY): Profile | null {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return v && v.y && v.m && v.d ? v : null; } catch { return null; }
}
export function saveProfile(p: Profile | null, key = KEY) { try { if (p) localStorage.setItem(key, JSON.stringify(p)); else localStorage.removeItem(key); } catch { /* 저장 못 해도 화면은 보여 준다 */ } }

type Cal = { setLunarDate(y: number, m: number, d: number, leap: boolean): boolean; setSolarDate(y: number, m: number, d: number): boolean;
  getSolarCalendar(): { year: number; month: number; day: number }; getLunarCalendar(): { year: number; month: number; day: number; intercalation?: boolean } };
async function cal(): Promise<Cal> { const m = await import('korean-lunar-calendar'); return new (m.default as unknown as new () => Cal)(); }
export async function toLunar(p: Profile) {
  if (p.cal === 'lunar' && p.ly) return { y: p.ly, m: p.lm!, d: p.ld!, leap: !!p.leap };
  const c = await cal();
  if (!c.setSolarDate(p.y, p.m, p.d)) return { y: p.y, m: p.m, d: p.d, leap: false };
  const l = c.getLunarCalendar(); return { y: l.year, m: l.month, d: l.day, leap: !!l.intercalation };
}

export function birthText(p: Profile) {
  const lunar = p.cal === 'lunar' ? ` (음력 ${p.ly}.${p.lm}.${p.ld}${p.leap ? ' 윤달' : ''})` : '';
  return `${p.y}년 ${p.m}월 ${p.d}일${lunar}${p.hour !== undefined && p.hour >= 0 ? ' · ' + HOURS[p.hour]!.split(' ')[0] : ''}`;
}

const opts = (from: number, to: number, unit: string, sel?: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from > to ? from - i : from + i).map((v) => h('option', { value: v, selected: v === sel }, `${v}${unit}`));

/** 년·월·일을 고르는 입력 (날짜 칸보다 휴대폰에서 고르기 쉽다) */
export function birthForm(o: { id: string; title: string; button: string; initial?: Profile | null; onSave: (p: Profile) => void }) {
  const [ty] = kstYmd(new Date());
  const init = o.initial;
  let mode: 'solar' | 'lunar' = init?.cal ?? 'solar';
  const y = h('select', { class: 'select', id: `${o.id}-y`, 'aria-label': '태어난 해' }, h('option', { value: '' }, '년'), ...opts(ty, 1930, '년', init?.cal === 'lunar' ? init.ly : init?.y));
  const m = h('select', { class: 'select', 'aria-label': '태어난 달' }, h('option', { value: '' }, '월'), ...opts(1, 12, '월', init?.cal === 'lunar' ? init.lm : init?.m));
  const d = h('select', { class: 'select', 'aria-label': '태어난 날' }, h('option', { value: '' }, '일'), ...opts(1, 31, '일', init?.cal === 'lunar' ? init.ld : init?.d));
  const leap = h('input', { type: 'checkbox', checked: !!init?.leap });
  const leapRow = h('label', { class: 'bf-leap' }, leap, ' 윤달이에요');
  const hour = h('select', { class: 'select', 'aria-label': '태어난 시' }, h('option', { value: '-1' }, '태어난 시 모름'), ...HOURS.map((t, i) => h('option', { value: i, selected: init?.hour === i }, t)));
  const segS = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true' }, '양력');
  const segL = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, '음력');
  const sync = () => { segS.setAttribute('aria-pressed', String(mode === 'solar')); segL.setAttribute('aria-pressed', String(mode === 'lunar')); leapRow.hidden = mode !== 'lunar'; };
  segS.addEventListener('click', () => { mode = 'solar'; sync(); });
  segL.addEventListener('click', () => { mode = 'lunar'; sync(); });
  const err = h('p', { class: 'err', 'aria-live': 'polite' });
  const f = h('form', { class: 'sheet bf', 'aria-labelledby': `${o.id}-t` },
    h('div', { class: 'sheet__head' }, h('h2', { id: `${o.id}-t` }, o.title)),
    h('div', { class: 'bf-seg', role: 'group', 'aria-label': '달력' }, segS, segL),
    h('div', { class: 'bf-ymd' }, y, m, d), leapRow, hour, err,
    h('button', { class: 'btn btn--block', type: 'submit' }, o.button));
  sync();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const yy = +y.value, mm = +m.value, dd = +d.value;
    if (!yy || !mm || !dd) { err.textContent = tr('태어난 해·달·날을 모두 골라 주세요'); return; }
    const hr = +hour.value;
    if (mode === 'solar') {
      const t = new Date(Date.UTC(yy, mm - 1, dd));
      if (t.getUTCDate() !== dd) { err.textContent = tr(`${mm}월에는 ${dd}일이 없어요`); return; }
      o.onSave({ y: yy, m: mm, d: dd, cal: 'solar', hour: hr }); return;
    }
    try {
      const c = await cal();
      if (!c.setLunarDate(yy, mm, dd, leap.checked)) { err.textContent = tr(leap.checked ? '그해 그달에는 윤달이 없어요' : '음력에 없는 날짜예요'); return; }
      const s = c.getSolarCalendar();
      o.onSave({ y: s.year, m: s.month, d: s.day, cal: 'lunar', ly: yy, lm: mm, ld: dd, leap: leap.checked, hour: hr });
    } catch { err.textContent = tr('음력 바꾸기를 불러오지 못했어요. 다시 눌러 주세요'); }
  });
  return f;
}
