/** 넓은 화면(PC)의 톡: 왼쪽 목록은 그대로 두고 오른쪽 대화방만 바꾼다. 휴대폰 폭에서는 쓰지 않는다(main.ts) */
import './duo.css';
import { talkListPage } from '../pages/talk.ts';
import { roomPage } from '../pages/talk-room.ts';
import { noteRecent } from '../menu/recent.ts';
import { blank } from '../ui/blank.ts';
import { h } from '../ui/dom.ts';
import { icChat } from '../ui/icons.ts';
import type { Page } from '../ui/shell.ts';
import { twins } from './matrix.ts';
import { shutAll } from './own-data.ts';
import { client, onTalk, roomHref } from './session.ts';

/** 주소에서 방 번호. 목록만이면 '', 톡 화면이 아니면 null */
export function duoRoom(hash: string): string | null {
  if (hash === '#/talk') return '';
  const m = /^#\/talk\/r\/([\w%.~!'()*-]+)$/.exec(hash);
  try { return m && decodeURIComponent(m[1]!); } catch { return null; }
}

export function duoPage(first: string): Page {
  const list = talkListPage(), side = h('section', { class: 'duo__room', 'aria-label': '대화방' });
  let id = '', room: Page | null = null;
  // 열어 둔 방의 줄에 표시. 같은 친구와의 방이 둘이면 목록에는 첫 번째 방만 있다
  const mark = () => {
    const r = client?.rooms.get(id), href = id ? roomHref(client && r ? twins(client.rooms, r, client.session.userId)[0]?.id ?? id : id) : '';
    for (const a of list.el.querySelectorAll('.talk-rooms a.talk-row')) if (a.getAttribute('href') === href) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  };
  const open = (next: string) => {
    shutAll(); // 다른 방으로 옮기면 잠근 방은 다시 잠긴다
    room?.dispose?.(); id = next; room = id ? roomPage(id) : null;
    side.replaceChildren(room?.el ?? blank(icChat, '대화를 골라 주세요', '왼쪽 목록에서 대화방을 누르면 여기에 열려요.'));
    mark();
  };
  open(first);
  const off = onTalk(mark); // 목록이 다시 그려진 다음에 불린다(목록이 먼저 등록함)
  return {
    ...list, el: h('div', { class: 'duo' }, h('section', { class: 'duo__list', 'aria-label': '대화 목록' }, list.el), side),
    swap: (hash) => {
      const next = duoRoom(hash); if (next === null) return false;
      if (next !== id) { open(next); noteRecent(hash); side.querySelector<HTMLElement>('.talk-send textarea')?.focus(); }
      return true;
    },
    dispose: () => { off(); room?.dispose?.(); list.dispose?.(); },
  };
}
