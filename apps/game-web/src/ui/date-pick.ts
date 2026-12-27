import { h } from './dom.ts';

/** 실제 있는 날이고 [min, max] 안이면 'YYYY-MM-DD', 아니면 '' */
export function realDate(y: number, m: number, d: number, min = '1900-01-01', max = '9999-12-31'): string {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (!Number.isInteger(y) || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return '';
  const v = t.toISOString().slice(0, 10);
  return v >= min && v <= max ? v : '';
}
/** 19650315, 1965.3.15, 1965-03-15 같은 글을 날짜로 */
export function parseDate(text: string, min?: string, max?: string): string {
  const s = text.trim(), n = /^\d{8}$/.test(s) ? [s.slice(0, 4), s.slice(4, 6), s.slice(6)] : s.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*$/)?.slice(1);
  return n ? realDate(Number(n[0]), Number(n[1]), Number(n[2]), min, max) : '';
}

/** 오래된 날짜(생년월일 등)를 달력 대신 연도·월·일 고르기나 숫자 8자리로. 어르신도 누르기 쉽게 크게 */
export function datePick(label: string, value = '', min = '1900-01-01', max = new Date().toISOString().slice(0, 10)) {
  const opt = (v: number, t: string) => h('option', { value: String(v) }, `${v}${t}`);
  const [y0, y1] = [Number(min.slice(0, 4)), Number(max.slice(0, 4))];
  const sel = (aria: string, list: HTMLOptionElement[]) => h('select', { class: 'select', 'aria-label': `${label} ${aria}` }, h('option', { value: '' }, aria), ...list);
  const y = sel('연도', Array.from({ length: y1 - y0 + 1 }, (_, i) => opt(y1 - i, '년')));
  const m = sel('월', Array.from({ length: 12 }, (_, i) => opt(i + 1, '월')));
  const d = sel('일', Array.from({ length: 31 }, (_, i) => opt(i + 1, '일')));
  const typed = h('input', { class: 'inp', inputmode: 'numeric', autocomplete: 'bday', maxlength: 10, placeholder: '숫자로 적기 (예: 19650315)', 'aria-label': `${label} 숫자 8자리` });
  const fill = (v: string) => { const [a, b, c] = v ? v.split('-').map(Number) : []; y.value = a ? String(a) : ''; m.value = b ? String(b) : ''; d.value = c ? String(c) : ''; };
  const get = () => realDate(Number(y.value), Number(m.value), Number(d.value), min, max);
  typed.addEventListener('input', () => { const v = parseDate(typed.value, min, max); if (v) fill(v); });
  for (const s of [y, m, d]) s.addEventListener('change', () => { typed.value = get().replaceAll('-', ''); });
  fill(value); typed.value = value.replaceAll('-', '');
  return { el: h('div', { class: 'date-pick' }, h('div', { class: 'date-pick__row' }, y, m, d), typed), value: get };
}
