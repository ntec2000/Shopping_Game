/** 약관 창. 로그인 화면, 첫 로그인, '개인정보와 약관'이 함께 쓴다 */
import '../welcome.css';
import { h, raw } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { DOCS, TITLES, type DocKind } from './legal.ts';

export function openDoc(kind: DocKind) {
  const body = h('div', { class: 'wel-doc', lang: 'ko' }); let list: HTMLElement | null = null;
  for (const s of DOCS[kind].split('\n')) {
    if (s.startsWith('- ')) { if (!list) body.append(list = h('ul', {})); list.append(h('li', {}, raw(s.slice(2)))); continue; }
    list = null; body.append(s.startsWith('# ') ? h('h3', {}, raw(s.slice(2))) : h('p', {}, raw(s)));
  }
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, TITLES[kind]), body), { label: TITLES[kind] });
}
