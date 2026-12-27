/** 약관 창. 로그인 화면, 첫 로그인, '개인정보와 약관'이 함께 쓴다 */
import '../welcome.css';
import '../ui/legal-extra.css';
import { h, raw } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { DOCS, DRAFTS, TITLES, type DocKind } from './legal.ts';
import { cookieChoice } from '../ui/cookie-note.ts';
import { featureOn } from '../ui/features.ts';
import type { Feature } from '../api/index.ts';

export function openDoc(kind: DocKind) {
  const body = h('div', { class: 'wel-doc', lang: 'ko' }); let list: HTMLElement | null = null;
  for (const line of DOCS[kind].split('\n')) {
    const f = /^- \[f:(\w+)\] /.exec(line); if (f && !featureOn(f[1] as Feature)) continue; // 켜진 기능에만 해당하는 줄
    const s = f ? '- ' + line.slice(f[0].length) : line;
    if (s.startsWith('- ')) { if (!list) body.append(list = h('ul', {})); list.append(h('li', {}, raw(s.slice(2)))); continue; }
    list = null; body.append(s.startsWith('# ') ? h('h3', {}, raw(s.slice(2))) : h('p', {}, raw(s)));
  }
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, TITLES[kind]), DRAFTS.includes(kind) ? h('p', { class: 'wel-draft' }, '확정 전이에요. 법률 확인을 받은 뒤 바뀔 수 있어요.') : null, kind === 'cookies' ? cookieChoice() : null, body), { label: TITLES[kind] });
}
