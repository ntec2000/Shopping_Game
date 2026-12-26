/** 톡에서 보일 이름을 본명으로 할지 닉네임으로 할지 고르기. 고른 것을 따로 저장하지 않는다: 내 정보의 실명과 같으면 본명이다 */
import { h, set } from '../ui/dom.ts';
import type { MatrixClient } from './matrix.ts';
import { INFO, readInfo } from './terms.ts';

export function nameKind(c: MatrixClient, name: HTMLInputElement): HTMLElement {
  const real = readInfo(c.account.get(INFO)).name; let mine = !name.value || name.value === real, nick = mine ? '' : name.value;
  const say = h('p', { class: 'muted', role: 'status' }), box = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '톡에서 보일 이름' });
  const pick = (r: boolean) => { if (r === mine) return; if (mine) { mine = false; name.value = nick; } else { nick = name.value; mine = true; name.value = real; } draw(); if (!name.value) name.focus(); };
  const draw = () => {
    set(box, ...([[true, '본명 사용'], [false, '닉네임 사용']] as const).map(([r, t]) => h('button', { type: 'button', 'aria-pressed': String(r === mine), onclick: () => pick(r) }, t)));
    name.setAttribute('autocomplete', mine ? 'name' : 'nickname');
    set(say, mine ? '닉네임이 아닌 실제 이름을 적어 주세요. 친구가 바로 알아봐요. 다른 사람의 이름은 쓰지 마세요.' : '적은 닉네임이 다른 회원에게 보여요. 내 정보에 적은 실제 이름은 보이지 않아요.');
  };
  draw(); return h('div', { class: 'field' }, box, say);
}
