/** 옆 메뉴(드로어): 오른쪽 위 ☰를 누르면 오른쪽에서 나온다. 큰 갈래는 접는 메뉴. 닫기는 X, 바깥, Esc, 뒤로 가기, 오른쪽으로 밀기 */
import { MENU, type MenuItem } from '../menu/catalog.ts';
import { avatar, client, shortId } from '../talk/session.ts';
import { h, raw, toast } from './dom.ts';
import { routeOn } from './features.ts';
import { fold } from './fold.ts';
import { icBell, icGear, icSearch, icUser } from './icons.ts';
import { itemIcon, menuIcon } from './menu-icon.ts';
import { appRow } from './kkakkaba-app.ts';
import { openModal } from './modal.ts';

export function openDrawer(from: HTMLElement) {
  const here = location.hash.split('?')[0] || '#/', on = (i: MenuItem) => routeOn(i.href.split('?')[0]!), c = client;
  const groups = MENU.map((g) => ({ ...g, subs: g.subs.map((s) => ({ ...s, items: s.items.filter(on) })).filter((s) => s.items.length) })).filter((g) => g.subs.length);
  const link = (href: string, ic: Node, name: string) => h('a', { class: 'drw__q', href }, ic, h('span', {}, name));
  const now = groups.find((g) => g.subs.some((s) => s.items.some((i) => i.href === here)))?.id;
  const list = groups.map((g) => fold(g.name, null, g.subs.map((s) => h('section', {}, h('h3', {}, s.name), h('ul', {}, ...s.items.map((i) => h('li', {},
    h('a', { href: i.href, 'aria-current': i.href === here ? 'page' : undefined }, itemIcon(i.href, i.em, 20), h('span', {}, i.name))))))), { id: `drw:${g.id}`, only: 'drw', icon: menuIcon(g.em, 22), open: false }));
  if (now) list.forEach((d, i) => { d.open = groups[i]!.id === now; }); // 지금 화면이 든 갈래를 펴서 어디에 있는지 보인다
  const friends = here === '#/friends' ? h('button', { class: 'drw__q', type: 'button', onclick: () => { m.close(); void import('../pages/talk.ts').then((x) => x.openMySettings()).catch(() => toast('설정을 열지 못했어요. 다시 눌러 주세요.', 'err')); } }, icUser(), h('span', {}, '친구 메뉴')) : null;
  const body = h('div', { class: 'drw__in' },
    c ? h('a', { class: 'drw__me', href: '#/me' }, avatar(c.me.name, c.me.avatar, c.session.userId), h('span', {}, h('b', {}, raw(c.me.name)), h('small', {}, raw(shortId(c.session.userId, c.session.userId))))) : h('p', { class: 'drw__me' }, h('b', {}, '전체 메뉴')),
    h('a', { class: 'drw__find', href: '#/menu' }, icSearch(), h('span', {}, '앱 전체에서 찾기')),
    h('div', { class: 'drw__qs' }, link('#/settings', icGear(), '앱 설정'), friends ?? link('#/me', icUser(), '마이페이지'), routeOn('#/inbox') ? link('#/inbox', icBell(), '알림함') : null),
    h('nav', { 'aria-label': '전체 메뉴' }, ...list), appRow(), h('a', { class: 'drw__all', href: '#/menu' }, '전체 메뉴 보기'));
  // 지금 화면으로 가는 줄은 주소가 바뀌지 않으니 여기서 닫는다
  body.addEventListener('click', (e) => { const a = (e.target as Element).closest('a'); if (a && a.getAttribute('href') === (location.hash || '#/')) { e.preventDefault(); m.close(); } });
  const app = document.getElementById('app')!; app.inert = true; from.setAttribute('aria-expanded', 'true');
  const m = openModal(body, { label: '전체 메뉴', onClose: () => { app.inert = false; from.setAttribute('aria-expanded', 'false'); } }), box = m.box; box.parentElement!.classList.add('drw');
  body.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  // 나온 쪽으로 밀어 닫기. 위아래로 넘기는 손짓과 헷갈리지 않게 옆으로 먼저 움직였을 때만
  const out = document.documentElement.dir === 'rtl' ? -1 : 1; let x0 = 0, y0 = 0, t0 = 0, x = 0, way = '';
  box.addEventListener('touchstart', (e) => { const t = e.touches[0]!; if (e.touches.length > 1) return; x0 = t.clientX; y0 = t.clientY; t0 = e.timeStamp; x = 0; way = ''; }, { passive: true });
  box.addEventListener('touchmove', (e) => { if (e.touches.length > 1) return; const t = e.touches[0]!, dx = (t.clientX - x0) * out, dy = Math.abs(t.clientY - y0); if (!way && Math.max(Math.abs(dx), dy) > 10) way = dx > dy ? 'x' : 'y'; if (way !== 'x') return;
    x = Math.max(0, dx); box.style.transition = 'none'; box.style.transform = `translateX(${x * out}px)`; }, { passive: true });
  const end = (e: TouchEvent) => { if (way !== 'x') return; way = ''; box.style.transition = ''; box.style.transform = ''; if (e.type === 'touchend' && (x > box.offsetWidth / 3 || x > 24 && x / (e.timeStamp - t0) > .4)) m.close(); };
  box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
}
