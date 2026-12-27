/** 톡 목록 맨 위의 '까까바톡 소식' 줄 */
import { h, raw, tr } from '../ui/dom.ts';
import { CONSENT, opted } from '../ui/access-gate.ts';
import { newsFor, NEWS, readNews, unreadNews } from './app/news.ts';
import { deskInfo, type Notice } from './desk.ts';
import type { MatrixClient } from './matrix.ts';

let list: readonly Notice[] | null = null;
export const loadNews = (fresh = false) => deskInfo(fresh).then((d) => { if (d.at) list = d.notices; return !!d.at; });
export const myNews = (c: MatrixClient) => newsFor(list ?? [], opted(c.account.get(CONSENT), 'ads'));
export function newsRow(c: MatrixClient, find: string, unreadOnly: boolean, time: (at: number) => string): HTMLElement | null {
  const l = myNews(c), top = l[0]; if (!top) return null; const n = unreadNews(l, readNews(c.account.get(NEWS)).seen);
  if (unreadOnly && !n || find && !`${tr('까까바톡 소식')} ${top.title}`.toLowerCase().includes(find)) return null;
  return h('li', { class: `talk-list-entry${n ? ' is-new' : ''}` }, h('a', { class: 'talk-row', href: '#/notices' }, h('span', { class: 'talk-whole' }, h('img', { class: 'talk-av nw-face', src: './icon-192.png', alt: '' })),
    h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, '까까바톡 소식'), h('span', { class: 'talk-kind', 'data-k': 'shop' }, '공식')), h('small', {}, raw(top.title))),
    h('span', { class: 'talk-row__m num' }, time(top.at), n ? h('i', { class: 'k-n num', 'aria-label': `안 읽은 메시지 ${n}개` }, String(n)) : null)));
}
