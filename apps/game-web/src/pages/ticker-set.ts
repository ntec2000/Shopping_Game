/** 흐르는 소식에서 보고 싶은 것만 고르기 */
import '../donate.css';
import { h } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { KINDS, setTick, tickOff, type TickKind } from '../ui/live-items.ts';
export function tickerSetPage(): Page {
  const off = tickOff(), row = (k: TickKind) => { const box = h('input', { type: 'checkbox', checked: !off.includes(k) }); box.addEventListener('change', () => setTick(k, box.checked)); return h('li', {}, h('label', {}, h('span', {}, KINDS[k]), box)); };
  return { title: '흐르는 소식 고르기', el: h('section', { class: 'sheet' }, h('p', {}, '톡, 쇼핑, 게임 맨 위에 흐르는 소식이에요. 보고 싶은 것만 켜 두세요. 운영자 공지는 늘 보여요.'), h('ul', { class: 'tk' }, ...(Object.keys(KINDS) as TickKind[]).map(row)),
    h('p', { class: 'muted' }, '뉴스는 제목과 원문 링크만 보여요. 주식 시세는 전날 종가라서 지금 가격과 달라요.')) };
}
