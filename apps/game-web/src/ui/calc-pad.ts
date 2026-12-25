/** 계산기 판: 계산기 화면(#/calc)과 톡의 # 창이 함께 쓴다. 식은 직접 풀고(eval 없음) 지난 셈은 이 기기에만 남긴다 */
import './calc-pad.css';
import { h, raw, set, toast, tr } from './dom.ts';
import { lucide, type LucideName } from './lucide.ts';
import { calc, nextParen, showNum } from '../talk/app/hash.ts';

const KEY = 'kkb-calc', KEEP = 30;
export const pastCalcs = (): [string, number][] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is [string, number] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number').slice(0, KEEP) : []; } catch { return []; } };
const keep = (l: [string, number][]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, KEEP))); } catch { /* 이번만 */ } };

export function calcPad(): { el: HTMLElement; text: () => string } {
  let src = '', v: number | null = null, done = false;
  const line = h('small'), big = h('b'), out = h('div', { class: 'cpd-out', role: 'status' }, line, big), fn = h('div', { class: 'cpd-fn', hidden: true }), past = h('ul', { class: 'cpd-past', hidden: true });
  const draw = () => { v = calc(src); line.textContent = done ? '' : src.replace(/([÷×+\-])/g, ' $1 '); big.textContent = v === null ? src ? '…' : '0' : showNum(v); big.classList.toggle('is-long', big.textContent.length > 11); };
  const put = (k: string) => {
    if (k === 'C') src = ''; else if (k === 'del') src = src.replace(/(?:sin|cos|tan|ln|log|√)\($|.$/, '');
    else if (k === '=') { if (v === null) return; if (src !== String(v)) keep([[src, v], ...pastCalcs().filter(([s]) => s !== src)]); src = String(v); done = true; draw(); return; }
    else { if (done && /^[\d.(a-z√π]/.test(k)) src = ''; const t = k === '()' ? nextParen(src) : /^[a-z√]/.test(k) ? `${k}(` : k; if (src.length + t.length <= 120) src += t; }
    done = false; draw();
  };
  const key = (k: string, cls = '', say?: string) => h('button', { type: 'button', class: cls, 'aria-label': say, onclick: () => put(k) }, raw(k));
  const tool = (ic: LucideName, say: string, run: (b: HTMLButtonElement) => void) => { const b = h('button', { type: 'button', class: 'icon-btn', 'aria-label': say, onclick: () => run(b) }, lucide(ic)); return b; };
  const showPast = () => { const l = pastCalcs(); set(past, ...(l.length ? [...l.map(([s, r]) => h('li', {}, h('button', { type: 'button', onclick: () => { src = String(r); done = true; draw(); past.hidden = true; } }, h('small', {}, raw(s)), h('b', {}, raw(showNum(r)))))), h('li', {}, h('button', { type: 'button', class: 'cpd-wipe', onclick: () => { keep([]); showPast(); toast('지난 셈을 지웠어요.'); } }, '지난 셈 모두 지우기'))] : [h('li', { class: 'muted' }, '아직 지난 셈이 없어요.')])); };
  set(fn, ...['sin', 'cos', 'tan', 'ln', 'log', '√', 'π', '^'].map((k) => key(k)));
  const el = h('div', { class: 'cpd' }, out, h('div', { class: 'cpd-bar' }, tool('history', '지난 셈', (b) => { past.hidden = !past.hidden; b.setAttribute('aria-expanded', String(!past.hidden)); if (!past.hidden) showPast(); }), h('button', { type: 'button', class: 'cpd-more', 'aria-expanded': 'false', onclick: (e: Event) => { fn.hidden = !fn.hidden; (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!fn.hidden)); } }, '공학용'), tool('delete', '한 글자 지우기', () => put('del'))), past, fn,
    h('div', { class: 'cpd-keys' }, key('C', 'is-fn', tr('모두 지우기')), key('()', 'is-fn', tr('괄호')), key('%', 'is-fn'), key('÷', 'is-op'), ...['7', '8', '9'].map((k) => key(k)), key('×', 'is-op'), ...['4', '5', '6'].map((k) => key(k)), key('-', 'is-op'), ...['1', '2', '3'].map((k) => key(k)), key('+', 'is-op'), key('0'), key('00'), key('.'), key('=', 'is-eq')));
  /** 자판으로도 셈한다. 글을 쓰는 칸에 있을 때는 가로채지 않는다 */
  const on = (e: KeyboardEvent) => { if (!el.isConnected) { if (seen) removeEventListener('keydown', on); return; } seen = true; if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return; const k = ({ '*': '×', '/': '÷', Enter: '=', Backspace: 'del', Escape: '' } as Record<string, string>)[e.key] ?? e.key; if (e.key === 'Enter' && (e.target as HTMLElement).closest?.('button')) return; if (/^(?:[\d.+\-×÷%=()^]|del)$/.test(k)) { e.preventDefault(); put(k); } };
  let seen = false; addEventListener('keydown', on);
  draw(); return { el, text: () => { const p = pastCalcs()[0]; return done && p ? `${p[0]} = ${showNum(p[1])}` : v === null || !src ? '' : `${src} = ${showNum(v)}`; } };
}
