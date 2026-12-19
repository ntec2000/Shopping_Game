import { h, set, toast, withBusy, raw, tr, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { icBack } from '../ui/icons.ts';
import { actBtn, avatar, client, dataUrl, jpegBlob, message, paint, talkPage, txnId } from '../talk/session.ts';
import { fullId, MAX_FILE, others, roomTitle, stateOf, twins, unreadBy, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';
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
import { applyLook, bodyNodes, firstUnread, openLook, player } from '../talk/msg-view.ts';
import { contactOf, linkOpen } from '../talk/room-more-data.ts';
import { ctxCard, membersOf, heart, mentionBar, openCtxSetting, openDrawer, openForward, openPoll, openReport, pollBox, reactionPicker, reactionRow } from '../talk/room-tools.ts';

const clock = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(locale(), { dateStyle: 'full' });
const fileSize = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;

/** AI 번역이 되는 말. 화면 말이 여기 없으면 영어로 옮긴다 */
const toLang = () => { const l = lang().slice(0, 2); return ['ko', 'en', 'ja', 'zh'].includes(l) ? l : 'en'; };

const topicOf = (r: Room) => { const t = stateOf(r, 'm.room.topic').topic; return typeof t === 'string' ? t.slice(0, 200) : ''; };

export function roomPage(id: string): Page {
  const title = h('h1', {}, '채팅'), log = h('ol', { class: 'talk-log', 'aria-label': '대화 내용' });
  const input = h('textarea', { class: 'inp', rows: 1, maxlength: 4000, 'aria-label': '메시지', placeholder: '메시지 입력' });
  const btn = h('button', { class: 'btn', type: 'submit' }, '보내기');
  const pick = h('input', { type: 'file', hidden: true, multiple: true });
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
  const sendOne = async (c: MatrixClient, f: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      if (f.size > MAX_FILE) { toast('파일은 20MB까지 보낼 수 있어요.', 'err'); return; }
      await c.sendFile(target(c), f, txnId()); return;
    }
    let url: string;
    try { url = await shrinkKeep(f, 1600); } catch { toast('이 사진은 보낼 수 없어요. 15MB 이하인지 확인해 주세요.', 'err'); return; } // 줄이면서 위치 같은 사진 정보도 지워진다
    const img = new Image(); img.src = url; await img.decode();
    await c.sendImage(target(c), jpegBlob(url), img.naturalWidth, img.naturalHeight, txnId());
  };
  const sending = h('p', { class: 'muted', role: 'status', hidden: true });
  /** 고른 순서대로 하나씩 보낸다 (한 번에 20개까지) */
  const sendFiles = (files: File[]) => {
    const c = client; if (!c || !files.length) return;
    if (files.length > 20) toast('한 번에 20개까지 보낼 수 있어요.');
    const list = files.slice(0, 20);
    void withBusy(clip, async () => {
      let n = 0;
      try { for (; n < list.length; n++) { sending.hidden = false; sending.textContent = tr(`보내는 중 ${n + 1}/${list.length}`); await sendOne(c, list[n]!); } }
      catch (e) { toast(n ? tr(`${n}개를 보낸 뒤 멈췄어요.`) : message(e), 'err'); }
      finally { sending.hidden = true; }
    });
  };
  pick.addEventListener('change', () => { const list = [...pick.files ?? []]; pick.value = ''; sendFiles(list); });
  const canDrop = () => form.isConnected; // 글을 쓸 수 없는 방에서는 받지 않는다
  input.addEventListener('paste', (e) => { const list = [...e.clipboardData?.files ?? []]; if (list.length) { e.preventDefault(); sendFiles(list); } });
  log.addEventListener('dragover', (e) => { if (canDrop() && e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  log.addEventListener('drop', (e) => { const list = [...e.dataTransfer?.files ?? []]; if (list.length) { e.preventDefault(); if (canDrop()) sendFiles(list); } });

  // 사진은 한 번만 받고, 새 글이 와도 같은 요소를 다시 쓴다
  const pics = new Map<string, HTMLElement>();
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const toEnd = () => { log.scrollTop = log.scrollHeight; };
  // 위쪽 대화를 보고 있을 때 맨 아래로 가는 단추. 그 사이 온 글 수도 보여 준다
  let seenTs = 0, lastList: { sender: string; ts: number }[] = [];
  const downN = h('b', {}), down = h('button', { class: 'talk-down', type: 'button', 'aria-label': '맨 아래로', hidden: true, onclick: () => toEnd() }, '↓', downN);
  const paintDown = () => {
    const end = atEnd(), me = client?.session.userId; down.hidden = end;
    if (end) seenTs = lastList.at(-1)?.ts ?? 0;
    const n = lastList.filter((m) => m.ts > seenTs && m.sender !== me).length; downN.textContent = n ? String(n) : '';
    down.setAttribute('aria-label', tr(n ? `새 메시지 ${n}개, 맨 아래로` : '맨 아래로'));
  };
  log.addEventListener('scroll', paintDown, { passive: true });
  const players = new Map<string, HTMLElement>();
  const mediaBox = (c: MatrixClient, m: Msg) => {
    const old = players.get(m.id); if (old) return old;
    const box = h('div', { class: 'talk-play' }), open = actBtn('', '', async () => {
      const p = player(m.file!.play!, await c.media(m.file!.mxc), m.body);
      if (!p) { box.replaceChildren(fileBox(c, m)); return; }
      const end = atEnd(); box.replaceChildren(p, fileBox(c, m)); if (end) toEnd(); void p.play().catch(() => {});
    });
    open.className = 'talk-file'; open.append(h('b', {}, m.file!.play === 'video' ? '▶ 동영상 보기' : '▶ 소리 듣기'), h('small', {}, raw(`${m.body}${m.file!.size ? ` · ${fileSize(m.file!.size)}` : ''}`)));
    box.append(open); players.set(m.id, box); return box;
  };
  const cards = new Map<string, HTMLElement>();
  const contactBox = (c: MatrixClient, m: Msg) => {
    const who = m.deleted ? null : contactOf(m.content); if (!who) return null;
    let box = cards.get(m.id);
    if (!box) { box = h('div', { class: 'talk-contact' }); cards.set(m.id, box); const into = box; void import('../talk/room-more.ts').then((x) => into.replaceChildren(x.contactCard(c, who)), () => { into.textContent = m.body; }); }
    return box;
  };
  // 여러 개 고르기: 전달·복사·삭제
  let picked: Map<string, { m: Msg; room: Room }> | null = null;
  const pickedN = h('b', { role: 'status' });
  const stopPick = () => { picked = null; paint(); };
  const pickBar = h('div', { class: 'talk-pickbar' }, pickedN,
    actBtn('전달', 'btn--sm', async () => { const c = client, list = sorted(); if (!c || !list.length) return; openForward(c, ...list.map((x) => x.m)); stopPick(); }),
    actBtn('복사', 'btn--sm btn--ghost', async () => { const list = sorted(); if (!list.length) return; try { await navigator.clipboard.writeText(list.map((x) => x.m.body).join('\n')); toast('복사했어요'); stopPick(); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } }),
    actBtn('삭제', 'btn--sm btn--ghost', async () => {
      const c = client, all = sorted(), mine = all.filter((x) => x.m.sender === c?.session.userId); if (!c || !all.length) return;
      if (!mine.length) { toast('내가 보낸 메시지만 지울 수 있어요.'); return; }
      const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, `내 메시지 ${mine.length}개를 지울까요?`), h('p', { class: 'muted' }, '모두의 화면에서 지워지고 되돌릴 수 없어요.'),
        actBtn('모두에게서 삭제', 'btn--block', async () => { for (const x of mine) await c.remove(x.room.id, x.m.id, txnId()); m.close(); stopPick(); })), { label: '메시지 삭제' });
    }), actBtn('취소', 'btn--sm btn--ghost', async () => stopPick()));
  const sorted = () => [...picked?.values() ?? []].sort((a, b) => a.m.ts - b.m.ts);
  const pickable = (room: Room, m: Msg) => !room.encrypted && !m.deleted && !m.poll && !isOnce(m);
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
      pickable(room, m) ? actBtn('여러 개 고르기', 'btn--ghost btn--block', async () => { box.close(); picked = new Map([[m.id, { m, room }]]); paint(); }) : null,
      mine && !room.encrypted && !contactOf(m.content) && !m.image && !m.file && !m.poll && !isOnce(m) ? actBtn('수정', 'btn--ghost btn--block', async () => {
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
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, raw(roomTitle(r, me))), h('p', { class: 'muted' }, `참여 ${ids.length}명`), topicOf(r) ? h('p', {}, raw(topicOf(r))) : null,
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
        actBtn('대화 검색', 'btn--ghost btn--sm', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openRoomSearch(c, parts(c), jump); }),
        r.encrypted ? null : actBtn('방 설정', 'btn--ghost btn--sm', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openRoomSettings(c, r); }),
        r.encrypted || (!r.title && !linkOpen(r)) ? null : actBtn('초대 링크', 'btn--ghost btn--sm', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openInviteLink(c, r); }),
        actBtn('대화 내보내기', 'btn--ghost btn--sm', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.exportChat(parts(c), me); }),
        actBtn('키워드 알림', 'btn--ghost btn--sm', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openKeywords(c); }),
        actBtn('배경·글자 크기', 'btn--ghost btn--sm', async () => { m.close(); openLook(el); }),
        r.encrypted ? null : actBtn('추천 카드', 'btn--ghost btn--sm', async () => { m.close(); openCtxSetting(); })), leave), { label: '대화방 정보' });
  });

  const more = actBtn('이전 대화 보기', 'btn--ghost btn--sm', async () => { const c = client; if (c) await Promise.all(parts(c).map((r) => c.older(r))); });
  const jump = (mid: string) => { const li = log.querySelector<HTMLElement>(`[data-id="${CSS.escape(mid)}"]`); if (li) li.scrollIntoView({ block: 'center' }); else toast('이전 대화 보기를 눌러 더 불러와 주세요.'); };
  const pickBox = (m: Msg, room: Room) => {
    const box = h('input', { type: 'checkbox', checked: picked!.has(m.id) });
    box.addEventListener('change', () => { if (!picked) return; if (box.checked) { if (picked.size >= 30) { box.checked = false; toast('한 번에 30개까지 고를 수 있어요.'); return; } picked.set(m.id, { m, room }); } else picked.delete(m.id); paintPick(); });
    return h('label', { class: 'talk-pickone' }, box, h('span', { class: 'sr-only' }, '이 메시지 고르기'));
  };
  const paintPick = () => { pickedN.textContent = tr(`${picked?.size ?? 0}개 골랐어요`); };
  const top = h('button', { class: 'talk-notice', type: 'button' });
  let first = '', checked = false, newFrom = '', landed = false;
  // 초대 링크로 왔거나 아직 들어가지 않은 방
  const joinBox = [h('p', { class: 'empty' }, '아직 들어가지 않은 대화방이에요.'), actBtn('이 방에 들어가기', 'btn--block', async () => { const c = client; if (!c) return; await c.join(id); toast('들어왔어요. 대화를 불러오고 있어요.'); })];
  const body = talkPage('채팅', (c) => {
    const r = c.rooms.get(id), me = c.session.userId;
    if (!r || r.invite) return joinBox;
    const key = `kkb-draft:${encodeURIComponent(me)}:${encodeURIComponent(id)}`;
    if (draftKey !== key) { draftKey = key; try { input.value = sessionStorage.getItem(key) ?? ''; } catch { input.value = ''; } updateLengthHint(); }
    title.textContent = roomTitle(r, me);
    const flame = streak(r, me);
    title.title = flame?.badge ? tr(`불러온 대화 기준 · 불꽃 ${flame.days}일`) : '';
    if (flame?.badge) title.textContent += ` · ${flame.badge} ${flame.days}일`;
    const all = parts(c), end = atEnd(), name = (x: string) => r.members[x]?.name ?? x;
    const msgs = all.flatMap((room) => [...room.msgs, ...(plus?.extras(room) ?? []).filter((m) => !room.msgs.some((x) => x.id === m.id))].map((m) => ({ m, room }))).sort((a, b) => a.m.ts - b.m.ts), byId = new Map(msgs.map(({ m }) => [m.id, m]));
    const sums = aggregate(all.flatMap((x) => x.extra), me);
    if (msgs.length) lastList = msgs.map(({ m }) => m);
    if (!checked && msgs.length) { checked = true; newFrom = firstUnread(msgs.map(({ m, room }) => ({ id: m.id, sender: m.sender, ts: m.ts, read: room.reads[me] ?? 0 })), me); } // 들어온 순간의 자리. 나갈 때까지 그대로 둔다
    const rows: HTMLElement[] = []; let d = '';
    if (all.some((x) => x.prev)) rows.push(h('li', { class: 'talk-day' }, more));
    for (const { m, room } of msgs) {
      const today = day.format(m.ts); if (today !== d) rows.push(h('li', { class: 'talk-day' }, d = today));
      if (m.id === newFrom) rows.push(h('li', { class: 'talk-day talk-new' }, '여기까지 읽었어요'));
      try {
      const n = unreadBy(room, m), got = sums.get(m.id), src = m.replyTo ? byId.get(m.replyTo) : undefined;
      rows.push(h('li', { class: m.sender === me ? 'is-me' : m.mentions?.includes(me) ? 'is-called' : undefined, 'data-id': m.id },
        picked && pickable(room, m) ? pickBox(m, room) : null,
        m.sender === me ? null : h('b', {}, `${name(m.sender)}${!room.encrypted && roles(room).users[m.sender] ? ` · ${roles(room).users[m.sender]}` : ''}`),
        m.sender === me && !room.encrypted && roles(room).users[me] ? h('small', {}, roles(room).users[me]) : null,
        m.replyTo ? h('button', { class: 'talk-quote', type: 'button', onclick: () => jump(m.replyTo!) }, src ? raw(`${name(src.sender)}: ${src.body}`) : '이전 메시지에 답장') : null,
        contactBox(c, m) ?? plus?.card(c, room, m) ?? (isOnce(m) ? h('p', {}, '한 번만 보기 사진') : m.image ? picture(c, m) : m.file ? (m.file.play ? mediaBox(c, m) : fileBox(c, m)) : m.poll ? pollBox(c, room, m) : h('p', { class: m.deleted ? 'is-gone' : undefined, ondblclick: () => { if (!picked && pickable(room, m)) void heart(c, room, m, got).catch((e) => toast(message(e), 'err')); } }, ...(m.deleted ? [m.body] : bodyNodes(m.body)))),
        reactionRow(c, room, m, got), ctxCard(room, m),
        h('span', { class: 'talk-meta' }, n ? h('i', { 'aria-label': `${n}명이 아직 안 읽음` }, n) : null, h('time', {}, clock.format(m.ts)),
          m.deleted || picked || plus?.isState(m) ? null : h('button', { class: 'talk-dots', type: 'button', 'aria-label': '메시지 메뉴', onclick: () => openMenu(c, room, m, name(m.sender), got) }, '⋯'))));
      } catch (e) { console.error(e); rows.push(h('li', { 'data-id': m.id }, h('p', { class: 'is-gone' }, '내용을 확인할 수 없는 메시지예요.'))); } // 글 하나가 잘못돼도 나머지는 보인다
    }
    const tall = log.scrollHeight, was = log.scrollTop, grew = first !== '' && first !== (msgs[0]?.m.id ?? '') && byId.has(first);
    first = msgs[0]?.m.id ?? '';
    set(log, ...rows);
    if (grew) log.scrollTop = was + log.scrollHeight - tall; // 앞에 대화가 붙어도 보던 자리를 지킨다
    else if (!landed && msgs.length) { landed = true; requestAnimationFrame(() => { const from = log.querySelector('.talk-new'); toEnd(); if (from) { from.scrollIntoView({ block: 'center' }); } paintDown(); }); }
    else if (end) requestAnimationFrame(toEnd);
    paintDown(); paintPick();
    if (!document.hidden) for (const x of all) void c.read(x).catch(() => {});
    const said = all.map((x) => notice(activePins(x), (q) => byId.get(q)?.deleted === true)).find((q) => q);
    top.hidden = !said;
    if (said) { top.textContent = `📢 ${byId.get(said)?.body ?? tr('공지 보기')}`; top.onclick = () => jump(said); }
    plus?.refresh();
    if (!r.encrypted && plus?.readOnly(r, me)) return [top, log, down, ...(picked ? [pickBar] : []), h('p', { class: 'talk-off' }, '이 채널은 운영자만 글을 보낼 수 있어요.')];
    if (picked) return [top, log, down, pickBar];
    return r.encrypted ? [log, locked] : [top, log, down, sending, replyBar, names, ...(plus ? [plus.typing] : []), lengthHint, form];
  });
  const el = h('div', { class: 'talk-room' }, h('header', {}, back, title, info), body.el);
  applyLook(el);
  document.addEventListener('visibilitychange', paint); // 다른 창을 보다 돌아오면 그때 읽음으로 보낸다
  const expiryTimer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...body, el, dispose: () => { disposed = true; clearInterval(expiryTimer); plus?.dispose(); document.removeEventListener('visibilitychange', paint); for (const x of players.values()) { const src = x.querySelector<HTMLMediaElement>('video, audio')?.src; if (src?.startsWith('blob:')) URL.revokeObjectURL(src); } body.dispose?.(); } };
}
