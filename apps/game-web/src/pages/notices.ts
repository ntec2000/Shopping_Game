/** 공지사항: 총괄 관리자가 올린 글(talk/desk.ts). 판매자에게만 알리는 글은 판매자센터에서 보인다 */
import '../guard.css';
import { h, locale, raw, set } from '../ui/dom.ts';
import { talkPage } from '../talk/session.ts';
import { deskInfo, type Desk, type Notice } from '../talk/desk.ts';

export const noticeList = (list: readonly Notice[], open = 0) => h('div', { class: 'nt-list' }, ...list.map((n, i) => h('details', { open: i < open }, h('summary', {}, h('b', {}, raw(n.title)), h('small', {}, raw(new Date(n.at).toLocaleDateString(locale(), { dateStyle: 'medium' })))), h('p', {}, raw(n.body)))));
export function noticesPage() {
  const box = h('div', { class: 'gd-page' }, h('p', { role: 'status', class: 'muted' }, '불러오는 중')); let asked = false;
  const draw = (d: Desk) => { const l = d.notices.filter((n) => n.to === 'all'); set(box, l.length ? noticeList(l, 1) : h('p', { class: 'empty' }, '아직 공지가 없어요.')); };
  return talkPage('공지사항', () => { if (!asked) { asked = true; void deskInfo(true).then(draw); } return [box]; });
}
