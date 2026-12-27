/** 까까바톡 소식: 총괄 관리자가 올린 업데이트, 공지, 광고(talk/desk.ts)를 채널처럼 모아 보여 준다. 판매자에게만 알리는 글은 판매자센터에서 보인다 */
import { blank } from '../ui/blank.ts';
import { icBell } from '../ui/icons.ts';
import '../guard.css';
import './notices.css';
import { h, locale, raw, set, toast } from '../ui/dom.ts';
import { CONSENT } from '../ui/access-gate.ts';
import { actBtn, dataUrl, talkPage } from '../talk/session.ts';
import { NEWS, readNews } from '../talk/app/news.ts';
import { CO } from '../company.ts';
import type { Notice } from '../talk/desk.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { loadNews, myNews } from '../talk/news-row.ts';

export const KIND = { news: '업데이트', notice: '공지', ad: '광고' } as const;
const day = (at: number) => new Date(at).toLocaleDateString(locale(), { dateStyle: 'medium' });
export const noticeList = (list: readonly Notice[], open = 0) => h('div', { class: 'nt-list' }, ...list.map((n, i) => h('details', { open: i < open }, h('summary', {}, h('b', {}, raw(n.title)), h('small', {}, raw(day(n.at)))), h('p', {}, raw(n.body)))));

const pics = new Map<string, Promise<string>>();
export function newsCard(c: MatrixClient, n: Notice, stopAds?: () => Promise<unknown>): HTMLElement {
  const img = n.img ? h('img', { alt: '', class: 'nw-pic' }) : null;
  if (img) { let p = pics.get(n.img!); if (!p) { p = c.image(n.img!).then(dataUrl); pics.set(n.img!, p); } p.then((u) => { img.src = u; }, () => { pics.delete(n.img!); img.remove(); }); }
  return h('article', { class: 'nw-card' }, img, h('div', {}, h('small', {}, h('span', {}, KIND[n.kind]), raw(' '), raw(day(n.at))), h('h3', {}, raw(n.title)), h('p', {}, raw(n.body)),
    n.link ? n.link.startsWith('#') ? h('a', { class: 'btn btn--block', href: n.link }, '바로 가기') : h('a', { class: 'btn btn--block', href: n.link, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, '자세히 보기') : null,
    n.kind === 'ad' ? h('footer', {}, h('span', {}, '보낸 곳', raw(` ${CO.name}`)), h('a', { href: '#/help' }, '문의하기'), stopAds ? actBtn('광고 그만 받기', 'btn--ghost btn--sm', stopAds) : null) : null));
}
export function noticesPage() {
  const box = h('div', { class: 'gd-page nw' }, h('p', { role: 'status', class: 'muted' }, '불러오는 중')); let asked = false, ok = false, kind: Notice['kind'] | '' = '', sig = '';
  const save = (c: MatrixClient, v: object) => c.setAccount(NEWS, { ...readNews(c.account.get(NEWS)), ...v });
  const draw = (c: MatrixClient) => {
    const all = myNews(c), mark = readNews(c.account.get(NEWS)), now = JSON.stringify([ok, kind, mark.mute, all.map((n) => n.id)]); if (now === sig) return; sig = now;
    if (!ok) { set(box, blank(icBell, '소식을 불러오지 못했어요.', '', actBtn('다시 시도', '', async () => { ok = await loadNews(true); draw(c); }))); return; }
    const kinds = (Object.keys(KIND) as Notice['kind'][]).filter((k) => all.some((n) => n.kind === k)); if (kind && !kinds.includes(kind)) kind = '';
    const pick = (k: typeof kind, name: string) => h('button', { type: 'button', 'aria-pressed': String(kind === k), onclick: () => { kind = k; draw(c); } }, name), l = all.filter((n) => !kind || n.kind === kind);
    set(box, h('div', { class: 'nw-top' }, h('p', {}, '새 기능과 회사 공지를 알려 드려요.'), actBtn(mark.mute ? '소식 알림 켜기' : '소식 알림 끄기', 'btn--ghost btn--sm', async () => { await save(c, { mute: !mark.mute }); toast(mark.mute ? '소식 알림을 켰어요.' : '소식 알림을 껐어요. 소식은 여기에서 계속 볼 수 있어요.'); })),
      kinds.length > 1 ? h('div', { class: 'pc-pills', role: 'group', 'aria-label': '소식 종류' }, pick('', '전체'), ...kinds.map((k) => pick(k, KIND[k]))) : null,
      ...(l.length ? l.map((n) => newsCard(c, n, async () => { await c.setAccount(CONSENT, { ...c.account.get(CONSENT), ads: 0, night: 0 }); toast('광고 받기를 껐어요. 설정에서 다시 켤 수 있어요.'); })) : [blank(icBell, '아직 소식이 없어요.')]));
    if (all[0] && all[0].id > (mark.seen ?? 0)) void save(c, { seen: all[0].id }).catch(() => {}); // 못 적으면 다음에 다시 읽음으로 적는다
  };
  return talkPage('소식', (c) => { if (!asked) { asked = true; void loadNews(true).then((y) => { ok = y; sig = ''; draw(c); }); } else if (sig) draw(c); return [box]; });
}
