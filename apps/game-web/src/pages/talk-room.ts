import { h, set, toast, withBusy } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { icBack } from '../ui/icons.ts';
import { actBtn, avatar, client, dataUrl, jpegBlob, message, paint, talkPage, txnId } from '../talk/session.ts';
import { fullId, MAX_FILE, others, roomTitle, twins, unreadBy, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';

const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'full' });
const fileSize = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;

export function roomPage(id: string): Page {
  const title = h('h1', {}, '채팅'), log = h('ol', { class: 'talk-log', 'aria-label': '대화 내용' });
  const input = h('textarea', { class: 'inp', rows: 1, maxlength: 4000, 'aria-label': '메시지', placeholder: '메시지 입력' });
  const btn = h('button', { class: 'btn', type: 'submit' }, '보내기');
  const pick = h('input', { type: 'file', hidden: true });
  const clip = h('button', { class: 'btn btn--ghost talk-pic', type: 'button', 'aria-label': '사진·파일 보내기' }, '첨부');
  const form = h('form', { class: 'talk-send' }, clip, pick, input, btn);
  // 임시 글은 이 브라우저 탭에서만 보관한다. 계정과 방을 함께 구분한다.
  let draftKey = '';
  const saveDraft = () => { if (!draftKey) return; try { if (input.value) sessionStorage.setItem(draftKey, input.value); else sessionStorage.removeItem(draftKey); } catch { /* 저장할 수 없으면 입력만 유지 */ } };
  input.addEventListener('input', saveDraft);
  /** 같은 친구와의 방이 둘이면 합쳐 보여 주고, 첫 번째 방으로 보낸다 */
  const parts = (c: MatrixClient): Room[] => { const r = c.rooms.get(id); return r ? twins(c.rooms, r, c.session.userId) : []; };
  const target = (c: MatrixClient) => parts(c)[0]?.id ?? id;

  clip.addEventListener('click', () => pick.click());
  pick.addEventListener('change', () => {
    const c = client, f = pick.files?.[0]; pick.value = '';
    if (!c || !f) return;
    void withBusy(clip, async () => {
      try {
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
          if (f.size > MAX_FILE) { toast('파일은 20MB까지 보낼 수 있어요.', 'err'); return; }
          await c.sendFile(target(c), f, txnId()); return;
        }
        let url: string;
        try { url = await shrinkKeep(f, 1600); } catch { toast('이 사진은 보낼 수 없어요. 15MB 이하인지 확인해 주세요.', 'err'); return; } // 줄이면서 위치 같은 사진 정보도 지워진다
        const img = new Image(); img.src = url; await img.decode();
        await c.sendImage(target(c), jpegBlob(url), img.naturalWidth, img.naturalHeight, txnId());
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
  const fileBox = (c: MatrixClient, m: Msg) => {
    const b = actBtn('', '', async () => {
      const url = URL.createObjectURL(new Blob([await c.media(m.file!.mxc)], { type: 'application/octet-stream' })); // 브라우저가 열지 않고 저장만 하게
      h('a', { href: url, download: m.body }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });
    b.className = 'talk-file'; b.append(h('b', {}, m.body), h('small', {}, m.file!.size ? `${fileSize(m.file!.size)} · 내려받기` : '내려받기'));
    return b;
  };

  let reply: { room: string; msg: Msg } | null = null;
  const replyText = h('span', {}), replyBar = h('div', { class: 'talk-reply', hidden: true }, replyText, h('button', { class: 'icon-btn', type: 'button', 'aria-label': '답장 취소', onclick: () => setReply(null) }, '✕'));
  function setReply(v: typeof reply, who = '') { reply = v; replyBar.hidden = !v; replyText.textContent = v ? `${who}에게 답장 · ${v.msg.body}` : ''; if (v) input.focus(); }

  function openMenu(c: MatrixClient, room: Room, m: Msg, who: string) {
    const mine = m.sender === c.session.userId;
    const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메시지'), h('p', { class: 'talk-quote' }, m.body),
      room.encrypted ? null : actBtn('답장', 'btn--block', async () => { box.close(); setTimeout(() => setReply({ room: room.id, msg: m }, who)); }),
      mine && !room.encrypted && !m.image && !m.file ? actBtn('수정', 'btn--ghost btn--block', async () => {
        box.close();
        const editInput = h('textarea', { class: 'inp', 'aria-label': '수정할 메시지', maxlength: 4000, rows: 4 }); editInput.value = m.body;
        const save = actBtn('수정 내용 보내기', 'btn--block', async () => { const text = editInput.value.trim(); if (!text) { toast('메시지를 입력해 주세요.'); return; } await c.edit(room.id, m, text, txnId()); editor.close(); });
        const editor = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메시지 수정'), editInput, save), { label: '메시지 수정' }); editInput.focus();
      }) : null,
      m.image || m.file ? null : actBtn('복사', 'btn--ghost btn--block', async () => { try { await navigator.clipboard.writeText(m.body); toast('복사했어요'); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } box.close(); }),
      mine ? actBtn('모두에게서 삭제', 'btn--ghost btn--block', async () => { await c.remove(room.id, m.id, txnId()); box.close(); }) : null), { label: '메시지 메뉴' });
  }

  let txn = { body: '', id: '' };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, body = input.value.trim(), to = reply;
    if (!c || !body) return;
    if (txn.body !== body) txn = { body, id: txnId() }; // 실패 뒤 다시 보내도 두 번 저장되지 않게 같은 번호
    void withBusy(btn, async () => {
      try { await c.send(to?.room ?? target(c), body, txn.id, to?.msg.id); txn = { body: '', id: '' }; if (input.value.trim() === body) { input.value = ''; saveDraft(); } if (reply === to) setReply(null); input.focus(); }
      catch (e) { toast(message(e), 'err'); }
    });
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); form.requestSubmit(); } });

  const locked = h('p', { class: 'talk-off' }, '암호화된 방은 아직 지원하지 않아 메시지를 보낼 수 없어요.');
  const back = h('a', { class: 'icon-btn', href: '#/talk', 'aria-label': '채팅 목록으로' }, icBack());
  const info = h('button', { class: 'btn btn--ghost btn--sm talk-out', type: 'button' }, '정보');
  info.addEventListener('click', () => {
    const c = client, r = c?.rooms.get(id); if (!c || !r) return;
    const me = c.session.userId, ids = [me, ...others(r, me)];
    const who = h('input', { class: 'inp', 'aria-label': '초대할 친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' });
    const invite = actBtn('초대', '', async () => { const x = fullId(who.value, me); if (!x || ids.includes(x)) { toast('친구 아이디를 다시 확인해 주세요.', 'err'); return; } await c.invite(r.id, x); m.close(); toast('초대했어요'); });
    const leave = h('div', {}, actBtn('대화방 나가기', 'btn--ghost btn--block', async () => {
      set(leave, h('p', {}, '내 채팅 목록에서 대화가 사라져요. 다시 보려면 초대를 받아야 해요.'), actBtn('나가기', 'btn--block', async () => { for (const x of parts(c)) await c.leave(x.id); m.close(); location.hash = '#/talk'; }));
    }));
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, roomTitle(r, me)), h('p', { class: 'muted' }, `참여 ${ids.length}명`),
      h('ul', { class: 'talk-list talk-people' }, ...ids.map((x) => { const p = r.members[x]; return h('li', { class: 'talk-row' }, avatar(p?.name ?? x, p?.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, `${p?.name ?? x}${x === me ? ' (나)' : ''}`), h('small', {}, p?.membership === 'invite' ? '초대받음' : x))); })),
      r.title ? h('div', { class: 'talk-add' }, who, invite) : null, leave), { label: '대화방 정보' });
  });

  const more = actBtn('이전 대화 보기', 'btn--ghost btn--sm', async () => { const c = client; if (c) await Promise.all(parts(c).map((r) => c.older(r))); });
  let first = '';
  const body = talkPage('채팅', (c) => {
    const r = c.rooms.get(id), me = c.session.userId;
    if (!r || r.invite) return [h('p', { class: 'empty' }, '대화를 불러오고 있어요. 계속 보이지 않으면 목록에서 다시 들어와 주세요.')];
    const key = `kkb-draft:${encodeURIComponent(me)}:${encodeURIComponent(id)}`;
    if (draftKey !== key) { draftKey = key; try { input.value = sessionStorage.getItem(key) ?? ''; } catch { input.value = ''; } }
    title.textContent = roomTitle(r, me);
    const all = parts(c), end = atEnd(), name = (x: string) => r.members[x]?.name ?? x;
    const msgs = all.flatMap((room) => room.msgs.map((m) => ({ m, room }))).sort((a, b) => a.m.ts - b.m.ts), byId = new Map(msgs.map(({ m }) => [m.id, m]));
    const rows: HTMLElement[] = []; let d = '';
    if (all.some((x) => x.prev)) rows.push(h('li', { class: 'talk-day' }, more));
    for (const { m, room } of msgs) {
      const today = day.format(m.ts); if (today !== d) rows.push(h('li', { class: 'talk-day' }, d = today));
      const n = unreadBy(room, m), src = m.replyTo ? byId.get(m.replyTo) : undefined;
      rows.push(h('li', { class: m.sender === me ? 'is-me' : undefined },
        m.sender === me ? null : h('b', {}, name(m.sender)),
        m.replyTo ? h('small', { class: 'talk-quote' }, src ? `${name(src.sender)}: ${src.body}` : '이전 메시지에 답장') : null,
        m.image ? picture(c, m) : m.file ? fileBox(c, m) : h('p', { class: m.deleted ? 'is-gone' : undefined }, m.body),
        h('span', { class: 'talk-meta' }, n ? h('i', { 'aria-label': `${n}명이 아직 안 읽음` }, n) : null, h('time', {}, clock.format(m.ts)),
          m.deleted ? null : h('button', { class: 'talk-dots', type: 'button', 'aria-label': '메시지 메뉴', onclick: () => openMenu(c, room, m, name(m.sender)) }, '⋯'))));
    }
    const tall = log.scrollHeight, top = log.scrollTop, grew = first !== '' && first !== (msgs[0]?.m.id ?? '') && byId.has(first);
    first = msgs[0]?.m.id ?? '';
    set(log, ...rows);
    if (grew) log.scrollTop = top + log.scrollHeight - tall; // 앞에 대화가 붙어도 보던 자리를 지킨다
    else if (end) requestAnimationFrame(toEnd);
    if (!document.hidden) for (const x of all) void c.read(x).catch(() => {});
    return r.encrypted ? [log, locked] : [log, replyBar, form];
  });
  const el = h('div', { class: 'talk-room' }, h('header', {}, back, title, info), body.el);
  document.addEventListener('visibilitychange', paint); // 다른 창을 보다 돌아오면 그때 읽음으로 보낸다
  return { ...body, el, dispose: () => { document.removeEventListener('visibilitychange', paint); body.dispose?.(); } };
}
