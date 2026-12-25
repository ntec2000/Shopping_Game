/** 마니또 화면 조각: 쪽지와 '서로 뽑히지 않게' 고르기. 대화방과 한 휴대폰 화면이 함께 쓴다 */
import { h, raw, set, toast } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { actBtn } from '../talk/session.ts';

export const openNote = (name: string, mission: string, wish = '') => h('div', { class: 'mn-note', role: 'status' }, h('span', {}, '내가 몰래 챙길 사람'), h('strong', {}, raw(name)), wish ? h('span', {}, raw(`“${wish}”`)) : null, h('span', {}, h('b', {}, '오늘의 미션 '), mission));
export const shutNote = (top: string, foot: string, open: () => void) => h('button', { class: 'mn-note is-shut', type: 'button', onclick: open }, lucide('venetian-mask'), h('strong', {}, raw(top)), h('span', {}, foot));

/** 서로 뽑히면 안 되는 두 사람. people은 [값, 보일 이름] */
export function banPick(people: () => readonly (readonly [string, string])[], ban: [string, string][], changed = () => {}) {
  const el = h('div', { class: 'lf-sheet' }), name = (id: string) => people().find((x) => x[0] === id)?.[1] ?? id;
  const draw = () => {
    const one = (label: string) => h('select', { class: 'inp', 'aria-label': label }, ...people().map(([v, t]) => h('option', { value: v }, raw(t)))), a = one('첫째 사람'), b = one('둘째 사람'); b.selectedIndex = Math.min(1, b.options.length - 1);
    set(el, h('div', { class: 'mn-pair' }, a, b, actBtn('추가', 'btn--ghost btn--sm', async () => {
      if (a.value === b.value) { toast('서로 다른 두 사람을 골라 주세요.', 'err'); return; }
      if (!ban.some((x) => x.includes(a.value) && x.includes(b.value))) ban.push([a.value, b.value]); draw(); changed();
    })), ban.length ? h('ul', { class: 'mn-names' }, ...ban.map((x, i) => h('li', {}, h('span', {}, raw(`${name(x[0])}, ${name(x[1])}`)), h('button', { type: 'button', 'aria-label': '빼기', onclick: () => { ban.splice(i, 1); draw(); changed(); } }, raw('×'))))) : null);
  };
  draw(); return { el, draw };
}
