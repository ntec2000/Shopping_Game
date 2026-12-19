import { h, set, toast, withBusy, raw, tr, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { icBack } from '../ui/icons.ts';
import { actBtn, avatar, client, dataUrl, jpegBlob, message, paint, talkPage, txnId } from '../talk/session.ts';
import { fullId, MAX_FILE, others, roomTitle, twins, unreadBy, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';
import { cancelReplyKey, messageLengthHint, sendMessageKey } from '../talk/keyboard.ts';
import { mediaRetry } from '../talk/media-retry.ts';
import { canStartMessageSend, messageAttemptKey, shouldClearSentDraft } from '../talk/message-attempt.ts';

import { aggregate, type ReactionSum } from '../talk/kit/reactions.ts';
import { notice, unpin } from '../talk/kit/pins.ts';
import { activePins, isOnce, roles, streak, mayState } from '../talk/world-wire.ts';
import { askAi } from '../talk/ai.ts';
import { guessLang, summaryLines, summaryRequest } from '../talk/kit/together.ts';
import { lang } from '../talk/i18n/index.ts';
import { featureOn } from '../ui/features.ts';
import { ctxCard, membersOf, mentionBar, openCtxSetting, openDrawer, openForward, openPoll, openReport, pollBox, reactionPicker, reactionRow } from '../talk/room-tools.ts';

const clock = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(locale(), { dateStyle: 'full' });
const fileSize = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;

/** AI 번역이 되는 말. 화면 말이 여기 없으면 영어로 옮긴다 */
const toLang = () => { const l = lang().slice(0, 2); return ['ko', 'en', 'ja', 'zh'].includes(l) ? l : 'en'; };

export function roomPage(id: string): Page {
  const title = h('h1', {}, '채팅'), log = h('ol', { class: 'talk-log', 'aria-label': '대화 내용' });
  const input = h('textarea', { class: 'inp', rows: 1, maxlength: 4000, 'aria-label': '메시지', placeholder: '메시지 입력' });
  const btn = h('button', { class: 'btn', type: 'submit' }, '보내기');
  const pick = h('input', { type: 'file', hidden: true });
  const clip = h('button', { class: 'btn btn--ghost talk-pic', type: 'button', 'aria-label': '사진·파일 보내기' }, '첨부');
  const form = h('form', { class: 'talk-send' }, clip, pick, input, btn);
  let plus: Awaited<ReturnType<typeof import('../talk/room-plus.ts').mountRoomPlus>> | undefined, disposed = false;
  const plusBtn = actBtn('＋', 'btn--ghost talk-pic', async () => { if (plus) await plus.open(); });
  plusBtn.disabled = true; plusBtn.setAttribute('aria-label', tr('더하기')); form.insertBefore(plusBtn, input);
  void import('../talk/room-plus.ts').then((m) => m.mountRoomPlus({ get: () => { const c = client, r = c?.rooms.get(target(c!)); return c && r ? { c, r } : null; }, input, attach: () => pick.click() })).then((p) => {
    if (disposed) { p.dispose(); return; } plus = p; plusBtn.disabled = false; clip.hidden = true; paint();
  }).catch(() => { plusBtn.remove(); });
  const names = mentionBar(input, () => { const c = client, r = c?.rooms.get(id); return c && r ? membersOf(r, c.session.userId) : []; });
  const lengthHint = h('p', { class: 'muted', 'aria-live': 'polite' });
  const updateLengthHint = () => { lengthHint.textContent = tr(messageLengthHint(input.value)); lengthHint.hidden = !lengthHint.textContent; };
  updateLengthHint();
  // 임시 글은 이 브라우저 탭에서만 보관한다. 계정과 방을 함께 구분한다.
  let draftKey = '';
  const saveDraft = () => { if (!draftKey) return; try { if (input.value) sessionStorage.setItem(draftKey, input.value); else sessionStorage.removeItem(draftKey); } catch { /* 저장할 수 없으면 입력만 유지 */ } };
  input.addEventListener('input', () => { saveDraft(); updateLengthHint(); });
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
    let ready = false;
    const retry = mediaRetry(async () => { b.textContent = tr('사진 불러오는 중'); const data = await dataUrl(await c.image(m.image!.mxc)), end = atEnd(); img.src = data; await img.decode(); b.replaceChildren(img); b.setAttribute('aria-label', tr('사진 크게 보기')); ready = true; if (end) toEnd(); }, () => { ready = false; b.textContent = tr('사진 다시 불러오기'); b.setAttribute('aria-label', tr('사진 다시 불러오기')); });
    b.addEventListener('click', () => { if (ready) openModal(h('img', { class: 'talk-full', src: img.src, alt: '사진' }), { label: '사진' }); else retry(); });
    pics.set(m.id, b); retry();
    return b;
  };
  const fileBox = (c: MatrixClient, m: Msg) => {
    const b = actBtn('', '', async () => {
      const url = URL.createObjectURL(new Blob([await c.media(m.file!.mxc)], { type: 'application/octet-stream' })); // 브라우저가 열지 않고 저장만 하게
      h('a', { href: url, download: m.body }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });
    b.className = 'talk-file'; b.append(h('b', {}, raw(m.body)), h('small', {}, m.file!.size ? `${fileSize(m.file!.size)} · 내려받기` : '내려받기'));
    return b;
  };

  let reply: { room: string; msg: Msg } | null = null;
  const replyText = h('span', {}), replyBar = h('div', { class: 'talk-reply', hidden: true }, replyText, h('button', { class: 'icon-btn', type: 'button', 'aria-label': '답장 취소', onclick: () => setReply(null) }, '✕'));
  function setReply(v: typeof reply, who = '') { reply = v; replyBar.hidden = !v; replyText.textContent = v ? tr(`${who}에게 답장 · ${v.msg.body}`) : ''; if (v) input.focus(); }

  function openMenu(c: MatrixClient, room: Room, m: Msg, who: string, sums?: readonly ReactionSum[]) {
    const mine = m.sender === c.session.userId;
    const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메시지'), h('p', { class: 'talk-quote' }, raw(m.body)),
      room.encrypted ? null : reactionPicker(c, room, m, sums, () => box.close()),
      room.encrypted ? null : actBtn('답장', 'btn--block', async () => { box.close(); setTimeout(() => setReply({ room: room.id, msg: m }, who)); }),
      room.encrypted || m.deleted || isOnce(m) ? null : actBtn('내 할 일·책갈피', 'btn--ghost btn--block', async () => { box.close(); plus?.messageTools(c, room, m); }),
      mine && !room.encrypted && !m.image && !m.file && !m.poll && !isOnce(m) ? actBtn('수정', 'btn--ghost btn--block', async () => {
        box.close();
        const editInput = h('textarea', { class: 'inp', 'aria-label': '수정할 메시지', maxlength: 4000, rows: 4 }); editInput.value = m.body;
        const save = actBtn('수정 내용 보내기', 'btn--block', async () => { const text = editInput.value.trim(); if (!text) { toast('메시지를 입력해 주세요.'); return; } await c.edit(room.id, m, text, txnId()); editor.close(); });
        editInput.addEventListener('keydown', (event) => { if (sendMessageKey(event, false)) { event.preventDefault(); save.click(); } });
        const editor = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메시지 수정'), editInput, save), { label: '메시지 수정' }); editInput.focus();
      }) : null,
      room.encrypted || m.poll || isOnce(m) ? null : actBtn('전달', 'btn--ghost btn--block', async () => { box.close(); openForward(c, m); }),
      room.encrypted || isOnce(m) || !mayState(room, c.session.userId, 'm.room.pinned_events') ? null : actBtn(room.pinned.includes(m.id) ? '공지 내리기' : '공지로 올리기', 'btn--ghost btn--block', async () => { box.close(); if (room.pinned.includes(m.id)) await c.setPinned(room.id, unpin(room.pinned, m.id)); else plus?.pinDialog(c, room, m); }),
      room.encrypted || m.image || m.file || m.poll || m.body.length > 2000 || guessLang(m.body) === toLang() || !featureOn('translate') ? null : actBtn('번역', 'btn--ghost btn--block', async () => {
        const { text } = await askAi<{ text: string }>(c, { kind: 'translate', text: m.body, to: toLang() });
        box.close(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '번역'), h('p', { class: 'talk-quote' }, raw(m.body)), h('p', { class: 'talk-ai' }, raw(text)), h('p', { class: 'muted' }, 'AI 번역이라 틀릴 수 있어요.')), { label: '번역' });
      }),
      m.image || m.file || m.poll || isOnce(m) ? null : actBtn('복사', 'btn--ghost btn--block', async () => { try { await navigator.clipboard.writeText(m.body); toast('복사했어요'); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } box.close(); }),
      mine ? actBtn('모두에게서 삭제', 'btn--ghost btn--block', async () => { await c.remove(room.id, m.id, txnId()); box.close(); }) : actBtn('신고하기', 'btn--ghost btn--block', async () => { box.close(); openReport(c, room, m); })), { label: '메시지 메뉴' });
  }

  let txn = { key: '', id: '' };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, submitted = input.value, body = submitted.trim(), to = reply;
    if (!c || !canStartMessageSend(btn.disabled, body)) return;
    const room = to?.room ?? target(c), key = messageAttemptKey(room, body, to?.msg.id);
    if (txn.key !== key) txn = { key, id: txnId() }; // 동일 요청만 거래 ID 재사용
    void withBusy(btn, async () => {
      try { await c.send(room, body, txn.id, to?.msg.id, parts(c).slice(0, 1).flatMap((r) => membersOf(r, c.session.userId))); txn = { key: '', id: '' }; if (shouldClearSentDraft(input.value, submitted)) { input.value = ''; saveDraft(); updateLengthHint(); } if (reply === to) setReply(null); input.focus(); }
      catch (e) { toast(message(e), 'err'); }
    });
  });
  input.addEventListener('keydown', (e) => { if (cancelReplyKey(e, !!reply)) { e.preventDefault(); setReply(null); } else if (sendMessageKey(e, matchMedia('(pointer: fine)').matches)) { e.preventDefault(); form.requestSubmit(); } });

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
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, raw(roomTitle(r, me))), h('p', { class: 'muted' }, `참여 ${ids.length}명`),
      h('ul', { class: 'talk-list talk-people' }, ...ids.map((x) => { const p = r.members[x]; return h('li', { class: 'talk-row' }, avatar(p?.name ?? x, p?.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, raw(p?.name ?? x), x === me ? ' (나)' : null), h('small', {}, p?.membership === 'invite' ? '초대받음' : x))); })),
      r.title ? h('div', { class: 'talk-add' }, who, invite) : null,
      h('div', { class: 'talk-mine' },
        r.encrypted ? null : actBtn('채널·참여자 관리', 'btn--ghost btn--sm', async () => { m.close(); plus?.manage(c, r); }),
        r.encrypted ? null : actBtn('투표 만들기', 'btn--ghost btn--sm', async () => { m.close(); openPoll(c, target(c)); }),
        actBtn('모아 보기', 'btn--ghost btn--sm', async () => { m.close(); openDrawer(parts(c).flatMap((x) => x.msgs), jump); }),
        actBtn(r.fav ? '목록 고정 풀기' : '목록 위에 고정', 'btn--ghost btn--sm', async () => { const on = !r.fav; for (const x of parts(c)) await c.setFav(x.id, on); m.close(); }),
        actBtn(c.muted.has(r.id) ? '알림 켜기' : '알림 끄기', 'btn--ghost btn--sm', async () => { const on = !c.muted.has(r.id); for (const x of parts(c)) if (c.muted.has(x.id) !== on) await c.setMuted(x.id, on); m.close(); }),
        r.encrypted || !featureOn('aiSummary') ? null : actBtn('AI 요약', 'btn--ghost btn--sm', async () => {
          const events = parts(c).flatMap((x) => x.msgs.filter((v) => !v.deleted && !v.poll).map((v) => ({ event_id: v.id, sender: v.sender, type: 'm.room.message', origin_server_ts: v.ts, content: { body: v.body } }))).sort((a, b) => a.origin_server_ts - b.origin_server_ts);
          const req = summaryRequest(events, 0, (x) => r.members[x]?.name ?? x, { encrypted: r.encrypted });
          if (!req.ok) { toast(req.why.replace('안 읽은 메시지', '불러온 메시지'), 'err'); return; }
          const { text } = await askAi<{ text: string }>(c, { kind: 'summary', ...req.body });
          m.close(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, `최근 ${req.count}개 요약`), h('ul', { class: 'talk-ai' }, ...summaryLines(text).map((x) => h('li', {}, x))), h('p', { class: 'muted' }, 'AI 요약이라 빠지거나 틀린 내용이 있을 수 있어요.')), { label: '대화 요약' });
        }),
        r.encrypted ? null : actBtn('추천 카드', 'btn--ghost btn--sm', async () => { m.close(); openCtxSetting(); })), leave), { label: '대화방 정보' });
  });

  const more = actBtn('이전 대화 보기', 'btn--ghost btn--sm', async () => { const c = client; if (c) await Promise.all(parts(c).map((r) => c.older(r))); });
  const jump = (mid: string) => { const li = log.querySelector<HTMLElement>(`[data-id="${CSS.escape(mid)}"]`); if (li) li.scrollIntoView({ block: 'center' }); else toast('이전 대화 보기를 눌러 더 불러와 주세요.'); };
  const top = h('button', { class: 'talk-notice', type: 'button' });
  let first = '';
  const body = talkPage('채팅', (c) => {
    const r = c.rooms.get(id), me = c.session.userId;
    if (!r || r.invite) return [h('p', { class: 'empty' }, '대화를 불러오고 있어요. 계속 보이지 않으면 목록에서 다시 들어와 주세요.')];
    const key = `kkb-draft:${encodeURIComponent(me)}:${encodeURIComponent(id)}`;
    if (draftKey !== key) { draftKey = key; try { input.value = sessionStorage.getItem(key) ?? ''; } catch { input.value = ''; } updateLengthHint(); }
    title.textContent = roomTitle(r, me);
    const flame = streak(r, me);
    title.title = flame?.badge ? tr(`불러온 대화 기준 · 불꽃 ${flame.days}일`) : '';
    if (flame?.badge) title.textContent += ` · ${flame.badge} ${flame.days}일`;
    const all = parts(c), end = atEnd(), name = (x: string) => r.members[x]?.name ?? x;
    const msgs = all.flatMap((room) => [...room.msgs, ...(plus?.extras(room) ?? []).filter((m) => !room.msgs.some((x) => x.id === m.id))].map((m) => ({ m, room }))).sort((a, b) => a.m.ts - b.m.ts), byId = new Map(msgs.map(({ m }) => [m.id, m]));
    const sums = aggregate(all.flatMap((x) => x.extra), me);
    const rows: HTMLElement[] = []; let d = '';
    if (all.some((x) => x.prev)) rows.push(h('li', { class: 'talk-day' }, more));
    for (const { m, room } of msgs) {
      const today = day.format(m.ts); if (today !== d) rows.push(h('li', { class: 'talk-day' }, d = today));
      const n = unreadBy(room, m), got = sums.get(m.id), src = m.replyTo ? byId.get(m.replyTo) : undefined;
      rows.push(h('li', { class: m.sender === me ? 'is-me' : m.mentions?.includes(me) ? 'is-called' : undefined, 'data-id': m.id },
        m.sender === me ? null : h('b', {}, `${name(m.sender)}${!room.encrypted && roles(room).users[m.sender] ? ` · ${roles(room).users[m.sender]}` : ''}`),
        m.sender === me && !room.encrypted && roles(room).users[me] ? h('small', {}, roles(room).users[me]) : null,
        m.replyTo ? h('small', { class: 'talk-quote' }, src ? raw(`${name(src.sender)}: ${src.body}`) : '이전 메시지에 답장') : null,
        plus?.card(c, room, m) ?? (isOnce(m) ? h('p', {}, '한 번만 보기 사진') : m.image ? picture(c, m) : m.file ? fileBox(c, m) : m.poll ? pollBox(c, room, m) : h('p', { class: m.deleted ? 'is-gone' : undefined }, m.deleted ? m.body : raw(m.body))),
        reactionRow(c, room, m, got), ctxCard(room, m),
        h('span', { class: 'talk-meta' }, n ? h('i', { 'aria-label': `${n}명이 아직 안 읽음` }, n) : null, h('time', {}, clock.format(m.ts)),
          m.deleted || plus?.isState(m) ? null : h('button', { class: 'talk-dots', type: 'button', 'aria-label': '메시지 메뉴', onclick: () => openMenu(c, room, m, name(m.sender), got) }, '⋯'))));
    }
    const tall = log.scrollHeight, was = log.scrollTop, grew = first !== '' && first !== (msgs[0]?.m.id ?? '') && byId.has(first);
    first = msgs[0]?.m.id ?? '';
    set(log, ...rows);
    if (grew) log.scrollTop = was + log.scrollHeight - tall; // 앞에 대화가 붙어도 보던 자리를 지킨다
    else if (end) requestAnimationFrame(toEnd);
    if (!document.hidden) for (const x of all) void c.read(x).catch(() => {});
    const said = all.map((x) => notice(activePins(x), (q) => byId.get(q)?.deleted === true)).find((q) => q);
    top.hidden = !said;
    if (said) { top.textContent = `📢 ${byId.get(said)?.body ?? tr('공지 보기')}`; top.onclick = () => jump(said); }
    plus?.refresh();
    if (!r.encrypted && plus?.readOnly(r, me)) return [top, log, h('p', { class: 'talk-off' }, '이 채널은 운영자만 글을 보낼 수 있어요.')];
    return r.encrypted ? [log, locked] : [top, log, replyBar, names, ...(plus ? [plus.typing] : []), lengthHint, form];
  });
  const el = h('div', { class: 'talk-room' }, h('header', {}, back, title, info), body.el);
  document.addEventListener('visibilitychange', paint); // 다른 창을 보다 돌아오면 그때 읽음으로 보낸다
  const expiryTimer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...body, el, dispose: () => { disposed = true; clearInterval(expiryTimer); plus?.dispose(); document.removeEventListener('visibilitychange', paint); body.dispose?.(); } };
}
