import '../talk.css';
import { fmtNum, h, set, toast, withBusy } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { icBack } from '../ui/icons.ts';
import { loading } from './common.ts';
import { fullId, lastTs, MatrixClient, MatrixError, others, roomTitle, safeTransport, twins, unreadBy, type Msg, type Room, type Session } from '../talk/matrix.ts';

// shortcut: 시험 단계라 탭을 닫으면 로그아웃되는 sessionStorage. 정식 로그인 연동(까까바 회원) 때 바꾼다.
const KEY = 'kkb-talk';
let client: MatrixClient | null = null;
const views = new Set<() => void>();
const paint = () => views.forEach((f) => f());

function begin(s: Session) {
  client = new MatrixClient(s);
  client.onChange = paint;
  client.onLogout = () => { end(); toast('로그인이 끝났어요. 다시 로그인해 주세요.', 'err'); };
  void client.start();
}
function end() { client?.stop(); client = null; sessionStorage.removeItem(KEY); paint(); }
function restore() {
  if (client) return;
  try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null; if (s?.token && s.userId) begin(s); } catch { sessionStorage.removeItem(KEY); }
}

const message = (e: unknown) => !(e instanceof MatrixError) ? '톡 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  : e.code === 'M_FORBIDDEN' ? '아이디나 비밀번호를 확인해 주세요.'
  : e.code === 'M_LIMIT_EXCEEDED' ? '너무 자주 시도했어요. 잠시 뒤에 다시 해 주세요.'
  : e.code === 'ENCRYPTED' ? e.message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

function loginForm(): HTMLElement {
  const id = h('input', { class: 'inp', name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
  const pw = h('input', { class: 'inp', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn btn--block', type: 'submit' }, '로그인');
  const form = h('form', { class: 'sheet talk-login' },
    h('div', { class: 'sheet__head' }, h('h2', {}, '까까바톡 로그인')),
    h('p', { class: 'muted' }, '내부 시험용이에요. 받은 시험 계정으로 들어와 주세요.'),
    h('label', { class: 'field' }, '아이디', id), h('label', { class: 'field' }, '비밀번호', pw), btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!safeTransport(location.protocol, location.hostname)) { toast('안전하지 않은 연결이라 로그인할 수 없어요. HTTPS나 Tailscale 주소로 열어 주세요.', 'err'); return; }
    void withBusy(btn, async () => {
      try {
        const s = await MatrixClient.login(id.value.trim(), pw.value);
        sessionStorage.setItem(KEY, JSON.stringify(s));
        begin(s); paint();
      } catch (e) { toast(message(e), 'err'); }
      finally { pw.value = ''; }
    });
  });
  return form;
}

/** 로그인 전·불러오는 중을 공통으로 처리하고, 새 소식이 오면 다시 그린다 */
function talkPage(title: string, draw: (c: MatrixClient) => HTMLElement[]): Page {
  const el = h('div', { class: 'talk' });
  const off = h('p', { class: 'talk-off', role: 'status' }, '연결이 끊겨 다시 연결하고 있어요');
  let form: HTMLElement | null = null;
  // 같은 요소면 다시 붙이지 않는다: 새 소식이 와도 입력 포커스와 스크롤이 그대로 남게
  const show = (...next: HTMLElement[]) => { if (next.length !== el.children.length || next.some((n, i) => el.children[i] !== n)) el.replaceChildren(...next); };
  const render = () => {
    if (!client) { if (!form) set(el, form = loginForm()); return; } // 입력 중인 글자가 지워지지 않게 한 번만
    form = null;
    show(...(client.online ? [] : [off]), ...(client.ready ? draw(client) : [loading(3)]));
  };
  restore(); views.add(render); render();
  return { el, title, dispose: () => { views.delete(render); } };
}

const avatar = (name: string) => h('span', { class: 'talk-av', 'aria-hidden': 'true' }, [...name][0] ?? '?');
const time = (ts: number) => ts ? new Intl.DateTimeFormat('ko-KR', new Date(ts).toDateString() === new Date().toDateString() ? { hour: 'numeric', minute: '2-digit' } : { month: 'numeric', day: 'numeric' }).format(ts) : '';
const txnId = () => `kkb${Date.now()}.${Math.random().toString(36).slice(2)}`;
/** CSP(img-src 'self' data:)에 맞춰 blob: 대신 data:로 */
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b); });
const roomHref = (id: string) => `#/talk/r/${encodeURIComponent(id)}`;

function inviteRow(c: MatrixClient, r: Room) {
  const act = (label: string, cls: string, fn: () => Promise<unknown>) => {
    const b = h('button', { class: `btn btn--sm ${cls}`, type: 'button' }, label);
    b.addEventListener('click', () => void withBusy(b, async () => { try { await fn(); } catch (e) { toast(message(e), 'err'); } }));
    return b;
  };
  const name = roomTitle(r, c.session.userId);
  return h('li', { class: 'talk-row' }, avatar(name), h('span', { class: 'talk-row__t' }, h('b', {}, name), h('small', {}, '대화에 초대했어요')),
    act('수락', '', () => c.join(r.id)), act('거절', 'btn--ghost', () => c.leave(r.id)));
}

export const talkListPage = () => talkPage('채팅', (c) => {
  const me = c.session.userId, all = (r: Room) => twins(c.rooms, r, me), ts = (r: Room) => Math.max(...all(r).map(lastTs));
  const rooms = [...c.rooms.values()].filter((r) => all(r)[0] === r).sort((a, b) => Number(b.invite) - Number(a.invite) || ts(b) - ts(a));
  if (!rooms.length) return [h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 대화가 없어요'), h('p', {}, '친구 화면에서 첫 대화를 시작해 보세요.'), h('a', { class: 'btn', href: '#/friends' }, '친구 찾기'))];
  return [h('ul', { class: 'sheet talk-list' }, ...rooms.map((r) => {
    if (r.invite) return inviteRow(c, r);
    const name = roomTitle(r, me), last = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts).at(-1), unread = all(r).reduce((s, x) => s + x.unread, 0);
    return h('li', {}, h('a', { class: 'talk-row', href: roomHref(r.id) }, avatar(name),
      h('span', { class: 'talk-row__t' }, h('b', {}, name), h('small', {}, last?.body ?? '새 대화')),
      h('span', { class: 'talk-row__m num' }, time(ts(r)), unread ? h('i', { 'aria-label': `안 읽은 메시지 ${unread}개` }, unread > 99 ? '99+' : fmtNum(unread)) : null)));
  }))];
});

export function friendsPage(): Page {
  const open = (c: MatrixClient, id: string) => async () => { try { location.hash = roomHref(await c.openDm(id)); } catch (e) { toast(message(e), 'err'); } };
  const input = h('input', { class: 'inp', 'aria-label': '친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true });
  const btn = h('button', { class: 'btn', type: 'submit' }, '대화하기');
  const form = h('form', { class: 'talk-add' }, input, btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, id = c && fullId(input.value, c.session.userId);
    if (!c || !id || id === c.session.userId) { toast('친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    void withBusy(btn, open(c, id));
  });
  const gName = h('input', { class: 'inp', 'aria-label': '단체방 이름', placeholder: '단체방 이름', maxlength: 40, required: true });
  const gIds = h('input', { class: 'inp', 'aria-label': '초대할 친구 아이디들', placeholder: '친구 아이디 (쉼표로 구분)', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true });
  const gBtn = h('button', { class: 'btn btn--block', type: 'submit' }, '단체방 만들기');
  const group = h('form', { class: 'sheet talk-group' }, h('div', { class: 'sheet__head' }, h('h2', {}, '단체방')), gName, gIds, gBtn);
  group.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, name = gName.value.trim(); if (!c) return;
    const ids = [...new Set(gIds.value.split(/[\s,]+/).filter(Boolean).map((x) => fullId(x, c.session.userId)))];
    if (!name || !ids.length || ids.some((x) => !x || x === c.session.userId)) { toast('방 이름과 친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    void withBusy(gBtn, async () => { try { location.hash = roomHref(await c.openGroup(name, ids as string[])); } catch (e) { toast(message(e), 'err'); } });
  });
  const meBox = h('section', { class: 'sheet' }), list = h('section', { class: 'sheet' });
  const add = h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '새 대화')), form);
  return talkPage('친구', (c) => {
    const me = c.session.userId, names = new Map<string, string>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) names.set(id, r.members[id]!.name);
    const out = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, '로그아웃');
    out.addEventListener('click', () => void withBusy(out, async () => { await c.logout().catch(() => {}); end(); }));
    const mine = me.slice(1).split(':')[0]!;
    set(meBox, h('div', { class: 'talk-row' }, avatar(mine), h('span', { class: 'talk-row__t' }, h('b', {}, mine), h('small', {}, me)), out));
    set(list, h('div', { class: 'sheet__head' }, h('h2', {}, `대화한 친구 ${names.size}`)),
        names.size ? h('ul', { class: 'talk-list' }, ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([id, name]) => {
          const b = h('button', { class: 'talk-row', type: 'button' }, avatar(name), h('span', { class: 'talk-row__t' }, h('b', {}, name), h('small', {}, id)));
          b.addEventListener('click', () => void withBusy(b, open(c, id)));
          return h('li', {}, b);
        })) : h('p', { class: 'muted' }, '대화를 시작하면 여기에 보여요.'));
    return [meBox, add, group, list];
  });
}

export function roomPage(id: string): Page {
  const title = h('h1', {}, '채팅'), log = h('ol', { class: 'talk-log', 'aria-label': '대화 내용' });
  const input = h('textarea', { class: 'inp', rows: 1, maxlength: 4000, 'aria-label': '메시지', placeholder: '메시지 입력' });
  const btn = h('button', { class: 'btn', type: 'submit' }, '보내기');
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const pic = h('button', { class: 'btn btn--ghost talk-pic', type: 'button', 'aria-label': '사진 보내기' }, '사진');
  const form = h('form', { class: 'talk-send' }, pic, file, input, btn);
  const target = (c: MatrixClient) => { const r = c.rooms.get(id); return r ? twins(c.rooms, r, c.session.userId)[0]!.id : id; };
  pic.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const c = client, f = file.files?.[0]; file.value = '';
    if (!c || !f) return;
    void withBusy(pic, async () => {
      let url: string;
      try { url = await shrinkKeep(f, 1600); } catch { toast('JPG·PNG·WEBP 사진만 15MB까지 보낼 수 있어요.', 'err'); return; } // 줄이면서 위치 같은 사진 정보도 지워진다
      try {
        const img = new Image(); img.src = url; await img.decode();
        await c.sendImage(target(c), Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (x) => x.charCodeAt(0)), img.naturalWidth, img.naturalHeight, txnId());
      } catch (e) { toast(message(e), 'err'); }
    });
  });
  // 사진은 한 번만 받고, 새 글이 와도 같은 요소를 다시 쓴다
  const pics = new Map<string, HTMLElement>();
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const toEnd = () => { log.scrollTop = log.scrollHeight; };
  const picture = (c: MatrixClient, m: Msg) => {
    const old = pics.get(m.id); if (old) return old;
    const img = h('img', { alt: '사진', width: m.image!.w, height: m.image!.h });
    const b = h('button', { class: 'talk-img', type: 'button', 'aria-label': '사진 크게 보기' }, img);
    b.addEventListener('click', () => { if (img.src) openModal(h('img', { class: 'talk-full', src: img.src, alt: '사진' }), { label: '사진' }); });
    const load = async () => {
      try { const data = await dataUrl(await c.image(m.image!.mxc)), end = atEnd(); img.src = data; await img.decode(); if (end) toEnd(); }
      catch { b.replaceWith(h('p', {}, '사진을 불러오지 못했어요')); pics.delete(m.id); }
    };
    pics.set(m.id, b); void load();
    return b;
  };
  let txn = { body: '', id: '' };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, body = input.value.trim();
    if (!c || !body) return;
    if (txn.body !== body) txn = { body, id: txnId() }; // 실패 뒤 다시 보내도 두 번 저장되지 않게 같은 번호
    void withBusy(btn, async () => {
      try { await c.send(target(c), body, txn.id); txn = { body: '', id: '' }; if (input.value.trim() === body) input.value = ''; input.focus(); }
      catch (e) { toast(message(e), 'err'); }
    });
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); form.requestSubmit(); } });
  const locked = h('p', { class: 'talk-off' }, '암호화된 방은 아직 지원하지 않아 메시지를 보낼 수 없어요.');
  const back = h('a', { class: 'icon-btn', href: '#/talk', 'aria-label': '채팅 목록으로' }, icBack());
  const out = h('button', { class: 'btn btn--ghost btn--sm talk-out', type: 'button' }, '나가기');
  out.addEventListener('click', () => {
    const c = client, r = c?.rooms.get(id); if (!c || !r) return;
    const yes = h('button', { class: 'btn btn--block', type: 'button' }, '나가기');
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '이 대화방에서 나갈까요?'), h('p', {}, '내 채팅 목록에서 대화가 사라져요. 다시 보려면 초대를 받아야 해요.'), yes), { label: '대화방 나가기' });
    yes.addEventListener('click', () => void withBusy(yes, async () => {
      try { for (const x of twins(c.rooms, r, c.session.userId)) await c.leave(x.id); m.close(); location.hash = '#/talk'; } catch (e) { toast(message(e), 'err'); }
    }));
  });
  const body = talkPage('채팅', (c) => {
    const r = c.rooms.get(id), me = c.session.userId;
    if (!r || r.invite) return [h('p', { class: 'empty' }, '대화를 불러오고 있어요. 계속 보이지 않으면 목록에서 다시 들어와 주세요.')];
    title.textContent = roomTitle(r, me);
    const all = twins(c.rooms, r, me);
    const end = atEnd();
    set(log, ...all.flatMap((x) => x.msgs.map((m) => ({ m, n: unreadBy(x, m) }))).sort((a, b) => a.m.ts - b.m.ts).map(({ m, n }) => h('li', { class: m.sender === me ? 'is-me' : undefined },
      m.sender === me ? null : h('b', {}, r.members[m.sender]?.name ?? m.sender), m.image ? picture(c, m) : h('p', {}, m.body),
      h('span', { class: 'talk-meta' }, n ? h('i', { 'aria-label': `${n}명이 아직 안 읽음` }, n) : null, h('time', {}, time(m.ts))))));
    if (end) requestAnimationFrame(toEnd);
    if (!document.hidden) for (const x of all) void c.read(x).catch(() => {});
    return [log, r.encrypted ? locked : form];
  });
  const el = h('div', { class: 'talk-room' }, h('header', {}, back, title, out), body.el);
  document.addEventListener('visibilitychange', paint); // 다른 창을 보다 돌아오면 그때 읽음으로 보낸다
  return { ...body, el, dispose: () => { document.removeEventListener('visibilitychange', paint); body.dispose?.(); } };
}
