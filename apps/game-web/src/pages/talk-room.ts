import { h, set, toast, withBusy, raw, tr, locale } from '../ui/dom.ts';
import { sent } from '../ui/alive.ts';
import type { Page } from '../ui/shell.ts';
import { lineAdRow } from '../talk/line-ad.ts';
import { shrinkKeep } from '../ui/image.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { icBack, icClose } from '../ui/icons.ts';
import { icCall, icMore, icPlus, icSearch, icSmile, icHash, iconBtn, menuGroup, menuRow } from '../talk/menu-ui.ts';
import { actBtn, avatar, client, dataUrl, draftKeyOf, jpegBlob, message, paint, shortId, talkPage, txnId } from '../talk/session.ts';
import { kindOf, MAX_FILE, others, readers, roomTitle, sideChats, stateOf, threadOf, twins, unreadBy, asking, canAnswer, MatrixError, noteText, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';
import { cancelReplyKey, messageLengthHint, sendMessageKey } from '../talk/keyboard.ts';
import { mediaRetry } from '../talk/media-retry.ts';
import '../talk/poke.css';
import { pokeCard } from '../talk/poke-ui.ts';
import { hiddenIds } from '../talk/unsend.ts';
import { canStartMessageSend, messageAttemptKey, shouldClearSentDraft } from '../talk/message-attempt.ts';

import { aggregate, type ReactionSum } from '../talk/kit/reactions.ts';
import { notices, unpin } from '../talk/kit/pins.ts';
import { activePins, isOnce, roles, streak, mayState } from '../talk/world-wire.ts';
import { askAi } from '../talk/ai.ts';
import { streakRepair } from '../talk/people-more.ts';
import { guessLang, type Lang, needsTranslate, TRANSLATE, summaryLines, summaryRequest } from '../talk/kit/together.ts';
import { canTranslateHere, translateHere } from '../talk/device-translate.ts';
import { lang } from '../talk/i18n/index.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import { addCard } from '../talk/link-card.ts';
import { richBody, richOf } from '../talk/rich-msg.ts';
import { applyLook, bodyNodes, firstUnread, openLook, player, readTalkLook, talkStyle, TALK_LOOK } from '../talk/msg-view.ts';
import { cheerCard } from '../talk/cheer.ts';
import { giftCard } from '../talk/gift.ts';
import { meetCard } from '../talk/meet.ts';
import { adviceOn, openAdvice, switchAdvice } from '../talk/advice-ui.ts';
import { orderCard, shopGiftCard } from '../talk/shop-order.ts';
import { answerBox, autoAnswer, autoShops, roomBar, type Bar } from '../talk/shop-list.ts';
import { deskBar, type DeskBar } from '../talk/desk-bar.ts';
import { deskLine, deskTitle, isDeskChat, supportNow, takeDesk } from '../talk/desk-chat.ts';
import { isShopChat, ownerSide, shopIdOf, shopLine, shopTitle, verdict } from '../talk/shop-chat.ts';
import { emoCard } from '../talk/emoticon.ts';
import { summonCard } from '../talk/summon.ts';
import { friendsOf, savedName, titleFor } from '../talk/friends.ts';
import { openPerson } from '../talk/people.ts';
import { STICKER } from '../talk/media-name.ts';
import { strangerCard, strangerOf } from '../talk/stranger.ts';
import '../talk/list-menu.css';
import { moneyCaution } from '../talk/app/safety.ts';
import { impostor, scamWords } from '../talk/guard/link.ts';
import { held as noType, hold as setNoType, isLocked, shut } from '../talk/own-data.ts';
import { lockBox, openLock, openRoomFace, splitCard } from '../talk/own-room.ts';
import { liveCard } from '../talk/live-card.ts';
import { askWay, fileWay, rtcCard, sendDirect } from '../talk/share-ui.ts';
import { easyOn } from '../ui/easy.ts';
import { canListen, canSpeak, hush, listen, speak } from '../ui/voice.ts';
import { cardOf } from '../talk/app/own.ts';
import { contactOf, linkOpen } from '../talk/room-more-data.ts';
import { docCard } from '../talk/quote-doc.ts';
import { drawCard, openDraw } from '../talk/draw-guess.ts';
import { manitoCard, openManito } from '../talk/manito.ts';
import { ctxCard, membersOf, heart, mentionBar, openCtxSetting, openDrawer, openForward, openPoll, openReport, pollBox, reactionPicker, reactionRow } from '../talk/room-tools.ts';

const clock = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(locale(), { dateStyle: 'full' });
const fileSize = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;

/** AI 번역이 되는 말. 화면 말이 여기 없으면 영어로 옮긴다 */
const toLang = () => { const l = lang().slice(0, 2); return ['ko', 'en', 'ja', 'zh'].includes(l) ? l : 'en'; };

/** 그림 글자 1~3개만 보낸 글은 말풍선 없이 크게 */
const BIG = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s?){1,3}$/u;
/** 접어 둔 공지 / 프로필 사진을 권한 때 (이 기기) */
import { foldedPins } from '../talk/folded-pins.ts';
const FOLDED = 'kkb-pin-fold';
const topicOf = (r: Room) => { const t = stateOf(r, 'm.room.topic').topic; return typeof t === 'string' ? t.slice(0, 200) : ''; };

export function roomPage(id: string): Page {
  const title = h('h1', {}, '채팅'), sub = h('small', {}), log = h('ol', { class: 'talk-log', 'aria-label': '대화 내용' });
  const input = h('textarea', { class: 'inp', rows: 1, maxlength: 4000, 'aria-label': '메시지', placeholder: '메시지 입력' });
  const btn = h('button', { class: 'btn talk-go', type: 'submit' }, h('span', {}, '보내기'));
  const pick = h('input', { type: 'file', hidden: true, multiple: true });
  const clip = h('button', { class: 'btn btn--ghost talk-pic', type: 'button', 'aria-label': '사진·파일 보내기' }, '첨부');
  const smile = iconBtn(icSmile, '이모티콘', () => void plus?.stickers().catch((e) => toast(message(e), 'err')));
  smile.disabled = true;
  const hash = iconBtn(icHash, '바로가기', () => { const c = client, r = c?.rooms.get(target(c)); if (c && r) void import('../talk/hash.ts').then((m) => m.openHash({ c, r, input, sendFiles })).catch((e: unknown) => toast(message(e), 'err')); });
  hash.classList.add('talk-hash');
  // 글 꾸미기: 스토리·게시판과 같은 글쓰기 도구를 열어 꾸민 글을 보낸다
  const lookBtn = h('button', { type: 'button', class: 'icon-btn talk-look-btn', 'aria-label': '글 꾸미기', onclick: () => { const c = client, r = c?.rooms.get(target(c)); if (!c || !r || noType(id)) return; void import('../talk/write-rich.ts').then((m) => m.writeRich(c, r, input.value, () => { input.value = ''; saveDraft(); updateLengthHint(); stick = true; toEnd(); })).catch((e: unknown) => toast(message(e), 'err')); } }, '가');
  const tools = h('div', { class: 'talk-tools' }, clip, smile, hash, lookBtn, btn);
  const form = h('form', { class: 'talk-send' }, pick, input, tools); // 카카오톡처럼 글 칸이 가로 전체, 단추는 그 아래 한 줄(사용자 12-29). 다시 둥근 칸 하나로 줄이지 말 것
  if (easyOn() && canListen()) { const mic = actBtn('🎤', 'btn--ghost talk-pic', async () => { const t = await listen(lang()); if (t) { input.value = `${input.value} ${t}`.trim().slice(0, 4000); input.dispatchEvent(new Event('input')); input.focus(); } }); mic.setAttribute('aria-label', tr('말하기')); btn.before(mic); }
  let plus: Awaited<ReturnType<typeof import('../talk/room-plus.ts').mountRoomPlus>> | undefined, disposed = false;
  const secret = () => !!client?.rooms.get(id)?.encrypted;
  const plusBtn = actBtn('', 'btn--ghost talk-pic', async () => { if (secret()) pick.click(); else if (plus) await plus.open(); }); plusBtn.append(icPlus());
  plusBtn.disabled = true; plusBtn.setAttribute('aria-label', tr('더하기')); tools.prepend(plusBtn);
  void import('../talk/room-plus.ts').then((m) => m.mountRoomPlus({ get: () => { const c = client, r = c?.rooms.get(target(c!)); return c && r ? { c, r } : null; }, input, attach: () => pick.click(), sendFiles: (f) => sendFiles(f), capture: () => { picked = new Map(); deleting = false; paint(); toast('담을 말풍선을 고르고 사진으로 저장을 눌러 주세요.'); } })).then((p) => {
    if (disposed) { p.dispose(); return; } plus = p; plusBtn.disabled = smile.disabled = false; clip.hidden = true; paint();
  }).catch(() => { plusBtn.remove(); smile.remove(); });
  const names = mentionBar(input, () => { const c = client, r = c?.rooms.get(id); return c && r ? membersOf(r, c.session.userId) : []; });
  const lengthHint = h('p', { class: 'muted', 'aria-live': 'polite' });
  const grows = CSS.supports('field-sizing', 'content'); // 없는 브라우저(옛 아이폰 등)에서만 글 높이를 직접 잰다
  const showCaret = () => { if (input.selectionEnd === input.value.length) input.scrollTop = input.scrollHeight; }; // 끝에 이어 쓰는 동안은 지금 치는 줄이 늘 보이게. 가운데를 고칠 때는 브라우저에 맡긴다
  const updateLengthHint = () => { if (!grows) { input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`; } lengthHint.textContent = tr(messageLengthHint(input.value)); lengthHint.hidden = !lengthHint.textContent; btn.classList.toggle('is-ready', !!input.value.trim()); form.classList.toggle('is-typing', !!input.value); showCaret(); };
  updateLengthHint();
  // 임시 글은 이 브라우저 탭에서만 보관한다. 계정과 방을 함께 구분한다.
  let draftKey = '';
  const saveDraft = () => { if (!draftKey) return; try { if (input.value) sessionStorage.setItem(draftKey, input.value); else sessionStorage.removeItem(draftKey); } catch { /* 저장할 수 없으면 입력만 유지 */ } };
  input.addEventListener('input', () => { saveDraft(); updateLengthHint(); });
  /** 같은 친구와의 방이 둘이면 합쳐 보여 주고, 첫 번째 방으로 보낸다 */
  const parts = (c: MatrixClient): Room[] => { const r = c.rooms.get(id); return r ? twins(c.rooms, r, c.session.userId) : []; };
  const target = (c: MatrixClient) => parts(c)[0]?.id ?? id;

  const tips = actBtn('✨ 답장 조언', 'btn--ghost btn--sm talk-tips', async () => { const c = client, r = c?.rooms.get(target(c)); if (c && r) await openAdvice(c, r, (t) => { input.value = t; input.dispatchEvent(new Event('input')); input.focus(); }); });
  clip.addEventListener('click', () => pick.click());
  const sendOne = async (c: MatrixClient, f: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      const set = secret() ? 'server' : fileWay(), way = set && (set === 'direct' || f.size <= MAX_FILE) ? set : await askWay(f); if (!way) return;
      if (way === 'direct') await sendDirect(c, target(c), f); else await c.sendFile(target(c), f, txnId());
      return;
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
    stick = true;
    if (files.length > 20) toast('한 번에 20개까지 보낼 수 있어요.');
    const list = files.slice(0, 20);
    void withBusy(clip, async () => {
      let n = 0;
      const { okToSend } = await import('../talk/guard/ui.ts');
      try { for (; n < list.length; n++) { sending.hidden = false; sending.textContent = tr(`보내는 중 ${n + 1}/${list.length}`); if (await okToSend(list[n]!, c.session.userId)) await sendOne(c, list[n]!); } } // 보내기 전에도 검사: 속인 파일은 막고 위험한 점은 알린다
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
  // 맨 아래에 붙어 있는지. 위로 올려 옛 글을 읽으면 풀리고, 맨 아래로 오거나 내가 보내면 다시 붙는다. 붙어 있으면 사진이 늦게 뜨거나 자판이 열려도 맨 아래를 지킨다
  let stick = true, newestId = '';
  // 방은 언제나 맨 아래(마지막 글)에서 연다. 안 읽은 글이 한 화면을 넘으면 위에 이 단추로 안 읽은 첫 글에 갈 수 있다
  const jumpNew = h('button', { class: 'talk-jump-new', type: 'button', hidden: true, onclick: () => { jumpNew.hidden = true; stick = false; log.querySelector('.talk-new')?.scrollIntoView({ block: 'start' }); } }, '안 읽은 글 보기');
  const keepEnd = () => { if (stick) toEnd(); };
  let lastTop = 0; // 늦게 온 scroll 이벤트를 위로 올린 것으로 잘못 보지 않게: 맨 아래면 붙고, 앞보다 조금이라도 위로 갔을 때 풀린다
  log.addEventListener('scroll', () => { const t = log.scrollTop; if (atEnd()) stick = true; else if (t < lastTop) stick = false; lastTop = t; if (!jumpNew.hidden && (log.querySelector('.talk-new')?.getBoundingClientRect().top ?? -1) >= log.getBoundingClientRect().top) jumpNew.hidden = true; }, { passive: true }); // 안 읽은 첫 글이 보이면 단추를 접는다
  for (const t of ['load', 'loadedmetadata']) log.addEventListener(t, keepEnd, true);
  const sized = new ResizeObserver(keepEnd); sized.observe(log);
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
  const paperBox = (c: MatrixClient, m: Msg) => {
    if (m.deleted || !cardOf(m.content)) return null;
    let box = cards.get(m.id);
    if (!box) { box = h('div', { class: 'talk-nc' }); cards.set(m.id, box); const into = box; void import('./own.ts').then((x) => into.replaceChildren(x.nameCard(c, m) ?? ''), () => { into.textContent = m.body; }); }
    return box;
  };
  // 여러 개 고르기: 전달·복사·삭제
  let picked: Map<string, { m: Msg; room: Room }> | null = null;
  const pickedN = h('b', { role: 'status' });
  let deleting = false; // 메뉴의 '삭제'로 들어오면 아래 줄에 삭제와 취소만 둔다
  const stopPick = () => { picked = null; deleting = false; paint(); };
  const pickBar = h('div', { class: 'talk-pickbar' }, pickedN,
    actBtn('전달', 'btn--sm', async () => { const c = client, list = sorted(); if (!c || !list.length) return; openForward(c, ...list.map((x) => x.m)); stopPick(); }),
    actBtn('복사', 'btn--sm btn--ghost', async () => { const list = sorted(); if (!list.length) return; try { await navigator.clipboard.writeText(list.map((x) => x.m.body).join('\n')); toast('복사했어요'); stopPick(); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } }),
    actBtn('사진으로 저장', 'btn--sm btn--ghost', async () => {
      const c = client, list = sorted(), r = c?.rooms.get(id); if (!c || !r || !list.length) return; const me = c.session.userId, t = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' });
      await (await import('../talk/capture.ts')).captureChat(roomTitle(r, me), list.map(({ m, room }) => ({ who: savedName(c, m.sender) || (room.members[m.sender]?.name ?? m.sender), mine: m.sender === me, text: m.body, img: m.image ? pics.get(m.id)?.querySelector('img') ?? undefined : undefined, time: t.format(m.ts) }))); toast('사진으로 저장했어요.'); stopPick();
    }),
    actBtn('삭제', 'btn--sm btn--ghost talk-pickdel', async () => { const c = client, all = sorted(); if (c && all.length) deleteAsk(c, all); }), actBtn('취소', 'btn--sm btn--ghost', async () => stopPick()));
  /** 나에게서만(이 기기에서 숨김) 또는 모두에게서(내가 보낸 것만) */
  const deleteAsk = (c: MatrixClient, all: { m: Msg; room: Room }[]) => {
    const mine = all.filter((x) => x.m.sender === c.session.userId && !x.m.deleted);
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, tr('고른 메시지 {0}개를 지울까요?').replace('{0}', String(all.length))),
      menuRow(h('span', {}, h('b', {}, '나에게서만 삭제'), h('small', {}, '이 기기에서만 안 보여요. 상대에게는 그대로 남아요.')), async () => { (await import('../talk/unsend.ts')).hideForMe(all.map((x) => x.m.id)); m.close(); stopPick(); toast('이 기기에서 지웠어요.'); }),
      mine.length ? menuRow(h('span', {}, h('b', {}, '모두에게서 삭제'), h('small', {}, mine.length < all.length ? tr('내가 보낸 {0}개만 모두의 화면에서 지워요. 되돌릴 수 없어요.').replace('{0}', String(mine.length)) : '모두의 화면에서 지워요. 되돌릴 수 없고, 상대가 이미 저장한 것은 남아요.')), async () => { const { unsend } = await import('../talk/unsend.ts'); for (const x of mine) await unsend(c, x.room.id, x.m); m.close(); stopPick(); }, 'is-danger') : null), { label: '메시지 삭제' });
  };
  const sorted = () => [...picked?.values() ?? []].sort((a, b) => a.m.ts - b.m.ts);
  const pickable = (room: Room, m: Msg) => !room.encrypted && !m.deleted && !m.poll && !isOnce(m);
  const isSticker = (m: Msg) => !!m.content && STICKER in m.content;
  const picture = (c: MatrixClient, m: Msg) => {
    const old = pics.get(m.id); if (old) return old;
    const st = isSticker(m), img = h('img', { alt: st ? '스티커' : '사진', width: m.image!.w, height: m.image!.h });
    if (m.image!.w && m.image!.h) img.style.setProperty('--r', String(m.image!.w / m.image!.h));
    const b = h('button', { class: `talk-img${st ? ' is-sticker' : ''}`, type: 'button', 'aria-label': '사진 크게 보기' }, img);
    let ready = false;
    const retry = mediaRetry(async () => { b.textContent = tr('사진 불러오는 중'); const data = await dataUrl(await c.image(m.image!.mxc)), end = atEnd(); img.src = data; await img.decode(); b.replaceChildren(img); b.setAttribute('aria-label', tr('사진 크게 보기')); ready = true; if (end) toEnd(); }, () => { ready = false; b.textContent = tr('사진 다시 불러오기'); b.setAttribute('aria-label', tr('사진 다시 불러오기')); });
    b.addEventListener('click', () => { if (!ready) { retry(); return; } const l = [...c.rooms.values()].find((r) => r.msgs.some((x) => x.id === m.id))?.msgs.filter((x) => x.image && !x.deleted && !isOnce(x)) ?? [m]; void import('../talk/photo-view.ts').then((v) => v.openPhotos(c, l, m.id, jump, false, undefined, img), (e) => toast(message(e), 'err')); });
    pics.set(m.id, b); retry();
    return b;
  };
  /** 함께 보낸 사진: 두 장은 크게 나란히(둘 다 세로면 세로 칸), 세 장 이상은 큰 2×2, 다섯 장 이상은 네 칸과 '+남은 수'(누르면 이 묶음 모아 보기) */
  const photoGroup = (c: MatrixClient, group: readonly Msg[]) => {
    const tall = group.every((x) => (x.image?.h ?? 0) > (x.image?.w ?? 0)), shown = group.length > 4 ? group.slice(0, 4) : group;
    const box = h('div', { class: `talk-imgs${group.length > 2 ? ' is-4' : ''}${tall ? ' is-tall' : ''}` }, ...shown.map((x) => picture(c, x)));
    if (group.length > 4) box.append(h('button', { type: 'button', class: 'talk-imgs__more', 'aria-label': tr('사진 {0}장 모두 보기').replace('{0}', String(group.length)), onclick: () => void import('../talk/photo-view.ts').then((v) => v.openPhotos(c, group.filter((x) => !x.deleted && !isOnce(x)), group[0]!.id, jump, true), (e) => toast(message(e), 'err')) }, raw(`+${group.length - 3}`)));
    return box;
  };
  /** 숫자를 누르면 이 글을 읽은 사람과 안 읽은 사람 */
  const showReaders = (room: Room, m: Msg) => { const { read, not } = readers(room, m), who = (ids: string[]) => ids.length ? h('ul', { class: 'talk-readers' }, ...ids.map((id) => h('li', {}, room.members[id]?.name ?? id))) : h('p', { class: 'muted' }, '없어요');
    openModal(h('div', { class: 'sheet' }, h('h2', {}, '읽음 확인'), h('h3', {}, tr('안 읽은 사람 {0}').replace('{0}', String(not.length))), who(not), h('h3', {}, tr('읽은 사람 {0}').replace('{0}', String(read.length))), who(read)), { label: '읽음 확인' }); };
  const fileBox = (c: MatrixClient, m: Msg) => {
    const b = actBtn('', '', async () => {
      const g = await import('../talk/guard/ui.ts'); await g.saveChecked(c, await c.media(m.file!.mxc), m.body, m.sender);
    });
    b.className = 'talk-file'; b.append(h('b', {}, raw(m.body)), h('small', {}, m.file!.size ? `${fileSize(m.file!.size)} · 내려받기` : '내려받기')); void import('../talk/guard/ui.ts').then((g) => { const x = g.runNote(m.body); if (x) b.append(x); });
    return b;
  };

  let reply: { room: string; msg: Msg } | null = null;
  const replyText = h('span', {}), replyBar = h('div', { class: 'talk-reply', hidden: true }, replyText, h('button', { class: 'icon-btn', type: 'button', 'aria-label': '답장 취소', onclick: () => setReply(null) }, '✕'));
  function setReply(v: typeof reply, who = '') { reply = v; replyBar.hidden = !v; replyText.textContent = v ? tr(`${who}에게 답장 · ${v.msg.body}`) : ''; if (v) input.focus(); }

  function openMenu(c: MatrixClient, room: Room, m: Msg, who: string, sums?: readonly ReactionSum[]) {
    const mine = m.sender === c.session.userId;
    const box = openModal(h('div', { class: 'sheet talk-ask talk-do' }, h('h2', { class: 'sr-only' }, '메시지 메뉴'), h('p', { class: 'talk-quote' }, raw(m.body.slice(0, 200))),
      room.encrypted ? null : reactionPicker(c, room, m, sums, () => box.close()),
      m.locked ? null : menuRow('답장', async () => { box.close(); setTimeout(() => setReply({ room: room.id, msg: m }, who)); }),
      room.encrypted || m.deleted || isOnce(m) || threadOf(m) || plus?.isState(m) || plus?.readOnly(room, c.session.userId) ? null : menuRow('작은 대화', async () => { box.close(); await side(m.id, room); }),
      room.encrypted || m.deleted || isOnce(m) ? null : menuRow('내 할 일·책갈피', async () => { box.close(); plus?.messageTools(c, room, m); }),
      pickable(room, m) ? menuRow('여러 개 고르기', async () => { box.close(); picked = new Map([[m.id, { m, room }]]); paint(); }) : null,
      mine && !m.locked && !contactOf(m.content) && !m.image && !m.file && !m.poll && !isOnce(m) ? menuRow('수정', async () => {
        if (richOf(m).length) { box.close(); (await import('../talk/write-rich.ts')).editRich(c, room, m); return; }
        box.close();
        const editInput = h('textarea', { class: 'inp', 'aria-label': '수정할 메시지', maxlength: 4000, rows: 4 }); editInput.value = m.body;
        const save = actBtn('수정 내용 보내기', 'btn--block', async () => { const text = editInput.value.trim(); if (!text) { toast('메시지를 입력해 주세요.'); return; } await c.edit(room.id, m, text, txnId()); editor.close(); });
        editInput.addEventListener('keydown', (event) => { if (sendMessageKey(event, false)) { event.preventDefault(); save.click(); } });
        const editor = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메시지 수정'), editInput, save, actBtn('글 꾸미기', 'btn--ghost btn--block', async () => { const text = editInput.value; editor.close(); (await import('../talk/write-rich.ts')).editRich(c, room, m, text); })), { label: '메시지 수정' }); editInput.focus();
      }) : null,
      room.encrypted || m.poll || isOnce(m) ? null : menuRow('전달', async () => { box.close(); openForward(c, m); }),
      mine || room.encrypted || plus?.readOnly(room, c.session.userId) ? null : menuRow('콕 찌르기', async () => { box.close(); await (await import('../talk/nudge.ts')).nudge(c, m.sender, room.members[m.sender]?.name ?? who, room.id); }),
      room.encrypted || isOnce(m) || !mayState(room, c.session.userId, 'm.room.pinned_events') ? null : menuRow(room.pinned.includes(m.id) ? '공지 내리기' : '공지로 올리기', async () => { box.close(); if (room.pinned.includes(m.id)) await c.setPinned(room.id, unpin(room.pinned, m.id)); else plus?.pinDialog(c, room, m); }),
      m.image || m.file || m.poll || isOnce(m) || m.body.length > 2000 || ['other', toLang()].includes(guessLang(m.body)) ? null : !canTranslateHere() ? menuRow('번역', async () => { box.close(); toast('이 브라우저에는 기기 안 번역기가 없어 번역할 수 없어요. 최신 Chrome에서 쓸 수 있어요.'); }) : menuRow('번역', async () => {
        let told = false; const show = (text: string, note: string) => { box.close(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '번역'), h('p', { class: 'talk-quote' }, raw(m.body)), h('p', { class: 'talk-ai' }, raw(text)), h('p', { class: 'muted' }, note)), { label: '번역' }); };
        // 기기 안 번역을 먼저 쓴다: 대화 글이 이 기기 밖으로 나가지 않는다. 처음에는 브라우저가 언어 팩을 받는다
        const here = canTranslateHere() ? await translateHere(m.body, guessLang(m.body), toLang(), () => { if (!told) { told = true; toast('번역할 언어 팩을 받고 있어요. 잠시만 기다려 주세요.'); } }).catch(() => null) : null;
        if (here !== null) return show(here, '이 기기 안에서 번역했어요. 대화 글은 밖으로 보내지 않아요.');
        toast('이 휴대폰에서는 아직 번역이 안 돼요.', 'err'); // 대화 글을 서버로 보내는 번역은 하지 않는다
      }),
      canSpeak() && !m.image && !m.file && !m.poll && !isOnce(m) && !m.deleted ? menuRow('읽어 주기', async () => { speak(m.body, guessLang(m.body)); box.close(); }) : null,
      m.image || m.file || m.poll || isOnce(m) ? null : menuRow('복사', async () => { try { await navigator.clipboard.writeText(m.body); toast('복사했어요'); } catch { toast('이 연결에서는 복사할 수 없어요.', 'err'); } box.close(); }),
      menuRow('삭제', async () => { box.close(); if (!pickable(room, m)) { deleteAsk(c, [{ m, room }]); return; } picked = new Map([[m.id, { m, room }]]); deleting = true; paint(); }, 'is-danger'),
      mine ? null : menuRow('신고하기', async () => { box.close(); openReport(c, room, m); }, 'is-danger'),
      mine ? null : menuRow('사기 신고', async () => { box.close(); const { openFraud } = await import('../talk/fraud.ts'); openFraud(c, { kind: 'chat', user: m.sender, room: room.id, event: m.id, title: roomTitle(room, c.session.userId) }, room.msgs); }, 'is-danger')), { label: '메시지 메뉴' });
  }

  let txn = { key: '', id: '' };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, submitted = input.value, body = submitted.trim(), to = reply;
    if (!c || noType(id) || !canStartMessageSend(btn.disabled, body)) return;
    stick = true; toEnd();
    const room = to?.room ?? target(c), key = messageAttemptKey(room, body, to?.msg.id);
    if (txn.key !== key) txn = { key, id: txnId() }; // 동일 요청만 거래 ID 재사용
    void withBusy(btn, async () => {
      try { await c.send(room, body, txn.id, to?.msg.id, parts(c).slice(0, 1).flatMap((r) => membersOf(r, c.session.userId))); txn = { key: '', id: '' }; if (shouldClearSentDraft(input.value, submitted)) { input.value = ''; saveDraft(); updateLengthHint(); } if (reply === to) setReply(null); input.focus(); stick = true; requestAnimationFrame(toEnd); sent(btn); }
      catch (e) { toast(message(e), 'err'); }
    });
  });
  input.addEventListener('keydown', (e) => { if (cancelReplyKey(e, !!reply)) { e.preventDefault(); setReply(null); } else if (sendMessageKey(e, matchMedia('(pointer: fine)').matches)) { e.preventDefault(); form.requestSubmit(); } });

  const locked = h('p', { class: 'talk-off', role: 'status' });
  const back = h('a', { class: 'icon-btn', href: '#/talk', 'aria-label': '채팅 목록으로' }, icBack());
  const info = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '대화방 정보' }, icMore()), who = h('button', { class: 'talk-who', type: 'button', onclick: () => info.click() }, title), pic = h('span', { class: 'talk-who__pic', onclick: (e: Event) => { const r = client?.rooms.get(id), o = r ? others(r, client!.session.userId) : []; if (!r || r.title || o.length !== 1 || isShopChat(r)) return; e.stopPropagation(); const p = r.members[o[0]!]!; openPerson(client!, o[0]!, p.name, p.avatar); } });
  const seek = iconBtn(icSearch, '대화 검색', () => { const c = client; if (c && c.rooms.get(id)) void import('../talk/room-more.ts').then((x) => x.openRoomSearch(c, parts(c), jump)).catch((e) => toast(message(e), 'err')); });
  /** 1:1 방은 위쪽 카메라를 누르면 바로 영상 통화. 단톡방은 전화 단추에서 고른다 */
  const film = iconBtn(() => lucide('video'), '영상 통화 걸기', async () => { const c = client, r = c?.rooms.get(target(c)); if (!c || !r || r.invite) return; try { await (await import('../talk/call-ui.ts')).startCall(c, r, true); } catch (e) { toast(message(e), 'err'); } });
  const phone = iconBtn(icCall, '전화 걸기', () => {
    const c = client, r = c?.rooms.get(target(c)); if (!c || !r || r.invite) return;
    const go = (video: boolean) => async () => { m.close(); await (await import('../talk/call-ui.ts')).startCall(c, r, video); };
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '전화 걸기'), menuRow('음성 통화', go(false)), menuRow('영상 통화', go(true)), r.encrypted ? null : menuRow('라이브미팅·방송', async () => { m.close(); (await import('../talk/live-ui.ts')).startLive(c, r); }), menuRow('영상 꾸미기', async () => { m.close(); await (await import('../talk/video-look-ui.ts')).previewLook(); })), { label: '전화 걸기' });
  });
  info.addEventListener('click', () => {
    const c = client, r = c?.rooms.get(id); if (!c || !r) return;
    const me = c.session.userId, ids = [me, ...others(r, me)], fix = streakRepair(c, r);
    const leave = h('div', {}, menuRow('대화방 나가기', async () => {
      set(leave, h('p', {}, '내 채팅 목록에서 대화가 사라져요. 다시 보려면 초대를 받아야 해요.'), actBtn('나가기', 'btn--block', async () => { for (const x of parts(c)) await c.leave(x.id); m.close(); location.hash = '#/talk'; }));
    }, 'is-danger'));
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, raw(roomTitle(r, me))), topicOf(r) ? h('p', {}, raw(topicOf(r))) : null, h('h3', {}, `참여 ${ids.length}명`),
      h('ul', { class: 'talk-list talk-people' }, ...ids.map((x) => { const p = r.members[x]; return h('li', { class: 'talk-row' }, avatar(p?.name ?? x, p?.avatar, x), h('span', { class: 'talk-row__t' }, h('b', {}, raw(p?.name ?? x), x === me ? ' (나)' : null), h('small', {}, p?.membership === 'invite' ? '초대받음' : raw(shortId(x, me)), p?.membership === 'join' && x !== me && p.since && Date.now() - p.since < 7 * 86_400_000 ? h('em', { class: 'talk-newbie' }, `새로 들어옴 · ${new Date(p.since).getMonth() + 1}월 ${new Date(p.since).getDate()}일`) : null))); })),
      r.title ? actBtn('친구 초대', 'btn--block', async () => { const x = await import('../talk/new-chat.ts'); m.close(); x.openNewChat(c, false, r); }) : null,
      r.encrypted ? menuGroup('비밀 대화', menuRow('안전 번호와 열쇠 보관', async () => { const x = await import('../talk/secret-ui.ts'); m.close(); x.openSecretInfo(c, r); })) : null,
      menuGroup('대화 보기', menuRow('모아 보기', async () => { m.close(); openDrawer(parts(c).flatMap((x) => x.msgs), jump); }), menuRow('대화 검색', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openRoomSearch(c, parts(c), jump); }),
        r.encrypted || !featureOn('aiSummary') ? null : menuRow('핵심 정리 (AI)', async () => {
          const events = parts(c).flatMap((x) => x.msgs.filter((v) => !v.deleted && !v.poll).map((v) => ({ event_id: v.id, sender: v.sender, type: 'm.room.message', origin_server_ts: v.ts, content: { body: v.body } }))).sort((a, b) => a.origin_server_ts - b.origin_server_ts);
          const req = summaryRequest(events, 0, (x) => r.members[x]?.name ?? x, { encrypted: r.encrypted });
          if (!req.ok) { toast(req.why.replace('안 읽은 메시지', '불러온 메시지'), 'err'); return; }
          const { text } = await askAi<{ text: string }>(c, req.body);
          m.close(); const done = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, `최근 ${req.count}개 요약`), h('ul', { class: 'talk-ai' }, ...summaryLines(text).map((x) => h('li', {}, x))), h('p', { class: 'muted' }, 'AI 요약이라 빠지거나 틀린 내용이 있을 수 있어요.'), actBtn('글·파워포인트·엑셀로 저장', 'btn--ghost btn--block', async () => {
            const { memo } = await import('../talk/memo-data.ts'); if ((memo.v.text || memo.v.sum) && !confirm(tr('정리 화면에 적던 글이 있어요. 지우고 이 대화로 바꿀까요?'))) return;
            memo.v = { title: roomTitle(r, me).slice(0, 60), text: req.body.lines.join('\n'), sum: summaryLines(text).join('\n') }; done.close(); location.hash = '#/memo';
          })), { label: '대화 요약' });
        }), menuRow('대화 내보내기', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.exportChat(parts(c), me); })),
      menuGroup('함께 하기', r.encrypted ? null : menuRow('투표 만들기', async () => { m.close(); openPoll(c, target(c)); }), r.encrypted ? null : menuRow('그림 맞히기', async () => { m.close(); openDraw(c, target(c)); }), menuRow('마니또', async () => { m.close(); openManito(c, target(c)); }), menuRow('하루 조각', async () => { const x = await import('../talk/day-clip.ts'); m.close(); x.openDayClip(c, target(c)); }), r.encrypted || !r.title ? null : menuRow('주제별 대화', async () => { const x = await import('./club-home.ts'); m.close(); x.openTopics(c, r); }), fix ? menuRow('끊긴 불꽃 되살리기', async () => { await fix(); m.close(); }) : null, r.encrypted || (!r.title && !linkOpen(r)) ? null : menuRow('사람 부르기 (초대 코드·링크)', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openInviteLink(c, r); })),
      menuGroup('나에게만 적용', menuRow(c.muted.has(r.id) ? '알림 켜기' : '알림 끄기', async () => { const on = !c.muted.has(r.id); for (const x of parts(c)) if (c.muted.has(x.id) !== on) await c.setMuted(x.id, on); m.close(); }), r.encrypted ? null : menuRow(adviceOn(c) ? '답장 조언 끄기' : '답장 조언 켜기', async () => { m.close(); switchAdvice(c); }), menuRow('키워드 알림', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openKeywords(c); }), menuRow(r.fav ? '목록 고정 풀기' : '목록 위에 고정', async () => { const on = !r.fav; for (const x of parts(c)) await c.setFav(x.id, on); m.close(); }), !canTranslateHere() ? null : menuRow(autoTr(r) ? '자동 번역 끄기' : '자동 번역 켜기', async () => { const on = !autoTr(r); if (on && await translateHere('hello', toLang() === 'ko' ? 'en' : 'ko', toLang()).catch(() => null) === null) { toast('이 휴대폰에서는 아직 번역이 안 돼요.', 'err'); return; } await c.setAccount(TRANSLATE, { on }, r.id); trStop = false; m.close(); paint(); }), menuRow('배경·글자 크기', async () => { m.close(); openLook(el); }), menuRow(noType(id) ? '입력창 잠금 풀기' : '입력창 잠그기 (잘못 보내기 막기)', async () => { setNoType(id, !noType(id)); m.close(); paint(); }), menuRow(isLocked(id) ? '대화방 잠금 풀기' : '대화방 잠그기 (PIN)', async () => { m.close(); openLock(c, r, paint); }), r.title && !r.encrypted ? menuRow('이 방에서 쓸 프로필', async () => { m.close(); openRoomFace(c, r); }) : null, r.encrypted ? null : menuRow('추천 카드', async () => { m.close(); openCtxSetting(); })),
      menuGroup('방 관리', !r.title || (r.state.get('m.room.create|')?.sender !== me && Number((stateOf(r, 'm.room.power_levels').users as Record<string, unknown> | undefined)?.[me] ?? 0) < 50) ? null : menuRow('대화방 통계', async () => { m.close(); location.hash = `#/insight?k=room&s=${encodeURIComponent(r.id)}`; }), r.encrypted ? null : menuRow('방 설정', async () => { const x = await import('../talk/room-more.ts'); m.close(); x.openRoomSettings(c, r); }), r.encrypted ? null : menuRow('채널·참여자 관리', async () => { m.close(); await plus?.manage(c, r); }), leave)), { label: '대화방 정보' });
  });

  const more = actBtn('이전 대화 보기', 'btn--ghost btn--sm', async () => { const c = client; if (c) await Promise.all(parts(c).map((r) => c.older(r))); reach.unobserve(more); reach.observe(more); });
  const reach = new IntersectionObserver(([x]) => { if (x?.isIntersecting && !more.disabled) more.click(); }, { root: log, rootMargin: '300px 0px 0px' }); reach.observe(more); // 위로 올리면 알아서 더 불러온다
  /** 작은 대화에 쓴 글 → 그 대화의 첫 글 */
  let sideOf = new Map<string, { root: string; room: Room }>();
  const side = async (root: string, room: Room) => { const c = client; if (c) (await import('./side-chat.ts')).openSide(c, room.id, root, !plus?.readOnly(room, c.session.userId)); };
  const openSideOf = (root: string, room: Room) => () => void side(root, room).catch((e) => toast(message(e), 'err'));
  const jump = (mid: string) => { const at = sideOf.get(mid); if (at) { openSideOf(at.root, at.room)(); return; } const li = log.querySelector<HTMLElement>(`[data-id="${CSS.escape(mid)}"]`); if (li) li.scrollIntoView({ block: 'center' }); else toast('이전 대화 보기를 눌러 더 불러와 주세요.'); };
  const pickBox = (m: Msg, room: Room) => {
    const box = h('input', { type: 'checkbox', checked: picked!.has(m.id) });
    box.addEventListener('change', () => { if (!picked) return; if (box.checked) { if (picked.size >= 30) { box.checked = false; toast('한 번에 30개까지 고를 수 있어요.'); return; } picked.set(m.id, { m, room }); } else picked.delete(m.id); paintPick(); });
    return h('label', { class: 'talk-pickone' }, box, h('span', { class: 'sr-only' }, '이 메시지 고르기'));
  };
  const paintPick = () => { pickBar.classList.toggle('is-del', deleting); pickedN.textContent = tr(`${picked?.size ?? 0}개 골랐어요`); };
  const askBar = h('button', { class: 'talk-care inv-bar', type: 'button', onclick: () => void import('../talk/invite.ts').then((x) => { const c = client, r = c?.rooms.get(id); if (c && r) x.openAsking(c, r); }) });
  const topText = h('button', { class: 'talk-notice__t', type: 'button' }), topNext = h('button', { class: 'talk-notice__n num', type: 'button', 'aria-label': '다음 공지', onclick: () => { pinAt++; paint(); } });
  const topFold = h('button', { class: 'talk-notice__x', type: 'button', onclick: () => { let old = foldedPins(); const on = pins.every((x) => old.includes(x)); old = old.filter((x) => !pins.includes(x)); try { localStorage.setItem(FOLDED, JSON.stringify((on ? old : [...pins, ...old]).slice(0, 200))); } catch { toast('이 기기에 저장하지 못했어요.', 'err'); } paint(); } });
  const top = h('div', { class: 'talk-notice', role: 'region', 'aria-label': '공지' }, topText, topNext, topFold); let pins: string[] = [], pinAt = 0;
   let bar: Bar | null = null, deskRow: DeskBar | null = null;
  let strange: HTMLElement | undefined;
  let first = '', checked = false, newFrom = '', landed = false, lastSeen = '';
  let index = new Map<string, { m: Msg; room: Room }>();
  // 길게 누르면(컴퓨터는 오른쪽 단추) 메뉴, 왼쪽으로 밀면 답장. 같은 일을 하는 메뉴 단추가 글마다 따로 있다
  const held = (t: EventTarget | null) => { const li = (t as Element | null)?.closest?.<HTMLElement>('li[data-id]'), x = li && index.get(li.dataset.id!); return li && x && !picked && !x.m.deleted && !plus?.isState(x.m) ? { li, ...x } : null; };
  const hold = (t: EventTarget | null) => { const c = client, x = held(t); if (!c || !x) return false; openMenu(c, x.room, x.m, c.rooms.get(id)?.members[x.m.sender]?.name ?? x.m.sender, aggregate(parts(c).flatMap((r) => r.extra), c.session.userId).get(x.m.id)); return true; };
  let touch: { x: number; y: number; t: EventTarget | null; li: HTMLElement | null; dx: number; timer: number; done: boolean } | null = null;
  const letGo = () => { if (!touch) return; clearTimeout(touch.timer); if (touch.li) touch.li.style.translate = ''; touch = null; };
  log.addEventListener('contextmenu', (e) => { if (!(e.target as Element).closest('a, input, .talk-dots') && !String(getSelection() ?? '') && (touch?.done || hold(e.target))) e.preventDefault(); });
  log.addEventListener('touchstart', (e) => {
    letGo(); if (e.touches.length !== 1) return;
    const p = e.touches[0]!, now = touch = { x: p.clientX, y: p.clientY, t: e.target, li: null, dx: 0, done: false, timer: 0 } as NonNullable<typeof touch>;
    now.timer = window.setTimeout(() => { if (touch === now && hold(now.t)) { now.done = true; navigator.vibrate?.(10); } }, 450);
  }, { passive: true });
  log.addEventListener('touchmove', (e) => {
    if (!touch || touch.done) return;
    const p = e.touches[0]!, dx = p.clientX - touch.x, dy = p.clientY - touch.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(touch.timer);
    if (!touch.li) { if (Math.abs(dy) > 10) { letGo(); return; } const x = dx < -14 && Math.abs(dx) > Math.abs(dy) * 1.5 ? held(touch.t) : null; if (!x || x.m.locked || !canDrop()) return; touch.li = x.li; }
    touch.dx = Math.max(-72, Math.min(0, dx + 14)); touch.li.style.translate = `${touch.dx}px 0`; touch.li.classList.toggle('is-reply', touch.dx < -44);
  }, { passive: true });
  log.addEventListener('touchend', (e) => {
    const now = touch; if (!now) return;
    if (now.done && e.cancelable) e.preventDefault(); // 메뉴를 연 손가락을 떼면서 아래 것이 눌리지 않게
    if (now.li) { now.li.classList.remove('is-reply'); const x = now.dx < -44 ? held(now.t) : null; if (x) setReply({ room: x.room.id, msg: x.m }, client?.rooms.get(id)?.members[x.m.sender]?.name ?? x.m.sender); }
    letGo();
  });
  log.addEventListener('touchcancel', letGo);
  // 초대 링크로 왔거나 아직 들어가지 않은 방
  const entry = h('div', { class: 'inv-box' });
  const joinBox = [h('p', { class: 'empty' }, '아직 들어가지 않은 대화방이에요.'), actBtn('이 방에 들어가기', 'btn--block', async () => { const c = client; if (!c) return;
    try { await c.join(id); toast('들어왔어요. 대화를 불러오고 있어요.'); }
    catch (e) { if (!(e instanceof MatrixError && e.code === 'M_FORBIDDEN') || client?.rooms.get(id)?.invite) throw e; const { codeEntry } = await import('../talk/invite.ts'); set(entry, h('p', {}, '이 방은 초대 코드를 넣거나 방장이 받아 줘야 들어갈 수 있어요.'), ...codeEntry(c), actBtn('방장에게 들어가기 신청', 'btn--block', async () => { await c.knock(id); set(entry, h('p', { role: 'status' }, '신청을 보냈어요. 방장이 받아 주면 채팅 목록에 초대가 와요.')); })); }
  }), entry];
  let lines = new Map<string, { sig: string; li: HTMLElement }>(), trBusy = false, trStop = false;
  const translated = new Map<string, string>(), autoTr = (r: Room) => canTranslateHere() && r.mine.get(TRANSLATE)?.on === true; // 기기 안 번역만
  /** 켠 방에서만, 최근 남의 글 20개까지 하나씩 옮긴다. 실패하면 이 화면에서는 멈춘다 */
  const translateNew = async (c: MatrixClient, all: readonly Msg[]) => {
    if (trBusy || trStop || document.hidden) return;
    const m = all.slice(-20).reverse().find((x) => x.sender !== c.session.userId && !x.deleted && !x.image && !x.file && !x.poll && !isOnce(x) && !translated.has(x.id) && needsTranslate(x.body, toLang() as Lang, true)); if (!m) return;
    trBusy = true;
    const text = await translateHere(m.body, guessLang(m.body), toLang()).catch(() => null);
    if (text === null) { trStop = true; toast('이 휴대폰에서는 아직 번역이 안 돼요.', 'err'); } else translated.set(m.id, text);
    trBusy = false; if (!disposed && !trStop) paint();
  };
  const body = talkPage('채팅', (c) => {
    const r = c.rooms.get(id), me = c.session.userId;
    if (!r || r.invite) { if (r && isDeskChat(r)) takeDesk(c, supportNow(() => paint())); return joinBox; }
    if (shut(id)) { title.textContent = titleFor(c, r); sub.textContent = ''; return [lockBox(id, paint)]; }
    input.readOnly = noType(id); input.placeholder = tr(noType(id) ? '입력창이 잠겨 있어요. 대화방 정보에서 풀 수 있어요.' : '메시지 입력');
    if (kindOf(r) === 'board') { location.replace(`#/board/${encodeURIComponent(id)}`); return []; } // 알림은 게시판인지 모르고 이 주소로 온다
    const key = draftKeyOf(me, id);
    if (draftKey !== key) { draftKey = key; try { input.value = sessionStorage.getItem(key) ?? ''; } catch { input.value = ''; } updateLengthHint(); }
    const peers = others(r, me), solo = !r.title && peers.length === 1 ? peers[0]! : '', dk = isDeskChat(r), help = dk ? supportNow(() => paint()) : null, label = isShopChat(r) ? shopTitle(c, r) : dk ? deskTitle(r, me) : titleFor(c, r);
    title.textContent = label; film.hidden = !solo; seek.hidden = !!solo; // 1:1 방의 대화 검색은 대화방 정보 안에 있다
    const roomPic = stateOf(r, 'm.room.avatar').url, look = `${label}|${String(roomPic)}|${solo ? r.members[solo]!.avatar ?? '' : ''}`;
    if (pic.dataset.look !== look) { pic.dataset.look = look; set(pic, avatar(label, typeof roomPic === 'string' && roomPic ? roomPic : solo ? r.members[solo]!.avatar : undefined, solo || r.id)); set(who, pic, h('span', { class: 'talk-who__t' }, title, sub)); }
    sub.textContent = tr(solo ? shortId(solo, me) : `${peers.length + 1}명`);
    if (isShopChat(r)) { sub.textContent = shopLine(c, r, () => paint()); sub.dataset.shop = '1'; }
    if (dk) { sub.textContent = deskLine(r, me, help); sub.dataset.shop = '1'; }
    const flame = streak(r, me);
    title.title = flame?.badge ? tr(`불러온 대화 기준 · 불꽃 ${flame.days}일`) : '';
    if (flame?.badge) title.textContent += ` · ${flame.badge} ${flame.days}일`;
    const all = parts(c), name = (x: string) => savedName(c, x) || (r.members[x]?.name ?? x);
    const every = all.flatMap((room) => [...room.msgs, ...(room.notes ?? []), ...(plus?.extras(room) ?? []).filter((m) => !room.msgs.some((x) => x.id === m.id))].map((m) => ({ m, room }))).sort((a, b) => a.m.ts - b.m.ts), byId = new Map(every.map(({ m }) => [m.id, m]));
    // 작은 대화에 쓴 글은 가장 새것 자리에 한 줄로만 보인다
    const sides = sideChats(every); sideOf = new Map([...sides].flatMap(([root, list]) => list.map((x) => [x.m.id, { root, room: x.room }])));
    const hid = hiddenIds(), msgs = every.filter(({ m }) => { const s = sideOf.get(m.id); return !hid.has(m.id) && (!s || sides.get(s.root)!.at(-1)!.m === m); });
    const sums = aggregate(all.flatMap((x) => x.extra), me), bots = routeOn('#/shops') ? autoShops(c, r) : [];
    if (msgs.length) lastList = msgs.map(({ m }) => m);
    if (!checked && msgs.length) { checked = true; newFrom = firstUnread(msgs.map(({ m, room }) => ({ id: m.id, sender: m.sender, ts: m.ts, read: room.reads[me] ?? 0 })), me); } // 들어온 순간의 자리. 나갈 때까지 그대로 둔다
    const rows: HTMLElement[] = [], kept = new Map<string, { sig: string; li: HTMLElement }>(); let d = '', dayNo = NaN, today = '';
    // 바뀌지 않은 줄은 그대로 다시 쓴다: 대화가 길어도 새 글 하나에 전부 다시 그리지 않게
    const keep = (key: string, sig: string, make: () => HTMLElement) => { const old = lines.get(key), x = old?.sig === sig ? old : { sig, li: make() }; kept.set(key, x); rows.push(x.li); };
    const off = new Date().getTimezoneOffset() * 60_000, counts = msgs.map(({ m, room }) => unreadBy(room, m)), auto = autoTr(r);
    index = new Map(msgs.map((x) => [x.m.id, x]));
    const newest = msgs.at(-1)?.m.id ?? '', fresh = landed && newest !== lastSeen && msgs.at(-2)?.m.id === lastSeen ? newest : ''; lastSeen = newest; // 방금 온 글만 살짝 튀어나오게
    const alone = r.title ? [] : others(r, me), odd = alone.length === 1 ? impostor(r.members[alone[0]!]?.name ?? '', !!friendsOf(c).friends[alone[0]!], Object.entries(friendsOf(c).friends).filter(([id]) => id !== alone[0]).map(([id]) => c.rooms.size ? [...c.rooms.values()].find((x) => x.members[id])?.members[id]?.name ?? '' : '')) : '';
    if (odd) keep('odd', odd, () => h('li', { class: 'talk-guard talk-care', role: 'alert' }, odd));
    if (all.some((x) => x.prev)) keep('more', '', () => h('li', { class: 'talk-day' }, more));
    if (!msgs.length && !r.encrypted) keep('hello', '', () => h('li', { class: 'talk-hello' }, '아직 대화가 없어요'));
    let noteTo = -1;
    for (const [at, { m, room }] of msgs.entries()) {
      if (at <= noteTo) continue;
      const no = Math.floor((m.ts - off) / 86_400_000), newDay = no !== dayNo; if (newDay) { dayNo = no; today = day.format(m.ts); }
      if (today !== d) { d = today; keep(`day${no}`, today, () => h('li', { class: 'talk-day' }, today)); }
      if (m.id === newFrom) keep('new', '', () => h('li', { class: 'talk-day talk-new' }, '여기까지 읽었어요'));
      if (m.note) { // 같은 일이 잇달아 생기면 한 줄로 묶는다
        const x = m.note, same = (y?: { m: Msg }) => !!y?.m.note && y.m.note.kind === x.kind && y.m.note.by === x.by && y.m.note.how === x.how && y.m.ts - m.ts < 300_000 && y.m.id !== newFrom;
        noteTo = at; while (same(msgs[noteTo + 1])) noteTo++;
        const text = noteText(x.kind, msgs.slice(at, noteTo + 1).map((y) => y.m.note!.who), x.by, x.how);
        keep(`note${m.id}`, text, () => h('li', { class: 'talk-day talk-note' }, text));
        continue;
      }
      const own = sideOf.get(m.id);
      if (own) {
        const top = byId.get(own.root)!, count = sides.get(own.root)!.length;
        keep(`side${own.root}`, JSON.stringify([count, m.id, m.body, top.body, name(m.sender)]), () => h('li', { class: 'talk-side' }, h('button', { type: 'button', onclick: openSideOf(own.root, room) }, h('b', {}, `작은 대화 ${count}개`), h('span', {}, raw(top.body)), h('small', {}, raw(`${name(m.sender)}: ${m.body}`)))));
        continue;
      }
      if (m.deleted) { keep(m.id, 'gone', () => h('li', { class: 'talk-day talk-note' }, m.body)); continue; } // 지운 글은 말풍선 없이 가운데 안내 한 줄
      // 같은 사람이 같은 분에 이어 보낸 사진은 한 말풍선에 모은다
      const pic = (x?: { m: Msg }) => !!x && !picked && !!x.m.image && !isSticker(x.m) && !x.m.deleted && !isOnce(x.m) && !x.m.replyTo && !sums.get(x.m.id)?.length && !sideOf.has(x.m.id) && x.m.id !== newFrom && x.m.sender === m.sender && Math.floor(x.m.ts / 60_000) === Math.floor(m.ts / 60_000);
      if (pic(msgs[at]) && pic(msgs[at - 1])) continue;
      let last = at; if (pic(msgs[at])) while (pic(msgs[last + 1])) last++;
      const group = msgs.slice(at, last + 1).map((x) => x.m);
      try {
      const n = counts[at]!, got = sums.get(m.id), src = m.replyTo ? byId.get(m.replyTo) : undefined, mine = m.sender === me;
      // 같은 사람이 이어 쓴 글은 묶고, 시각은 같은 분의 마지막 글에만 적는다
      const near = (x?: { m: Msg }) => !!x && !x.m.deleted && x.m.sender === m.sender && Math.floor(x.m.ts / 60_000) === Math.floor(m.ts / 60_000);
      const cont = near(msgs[at - 1]) && m.id !== newFrom && !newDay, tail = !near(msgs[last + 1]) || counts[last + 1] !== n;
      const role = room.encrypted ? '' : roles(room).users[m.sender] ?? '', can = !m.deleted && !picked && !plus?.isState(m);
      const big = !m.deleted && !m.image && !m.file && !m.poll && BIG.test(m.body);
      const ctx = ctxCard(room, m), special = pokeCard(c, room, m) ?? contactBox(c, m) ?? docCard(c, room, m) ?? drawCard(c, room, m) ?? manitoCard(c, room, m) ?? paperBox(c, m) ?? rtcCard(c, room, m) ?? liveCard(c, room, m) ?? splitCard(c, room, m) ?? cheerCard(c, room, m) ?? giftCard(c, room, m) ?? meetCard(c, twins(c.rooms, room, me).find((x) => x.msgs.some((y) => y.id === m.id)) ?? room, m) ?? orderCard(c, twins(c.rooms, room, me).find((x) => x.msgs.some((y) => y.id === m.id)) ?? room, m) ?? shopGiftCard(m, me) ?? summonCard(m) ?? emoCard(m) ?? plus?.card(c, room, m) ?? null, said = auto && !mine ? translated.get(m.id) : undefined;
      const bot = special ? null : autoAnswer(bots, m);
      const build = () => { const content = special ?? (isOnce(m) ? h('p', {}, '한 번만 보기 사진') : m.image ? (group.length > 1 ? photoGroup(c, group) : picture(c, m)) : m.file ? (m.file.play ? mediaBox(c, m) : fileBox(c, m)) : m.poll ? pollBox(c, room, m) : richBody(c, m) ?? h('p', { class: m.deleted ? 'is-gone' : big ? 'is-big' : undefined, style: m.deleted ? undefined : talkStyle(readTalkLook(m.content?.[TALK_LOOK])), ondblclick: () => { if (!picked && pickable(room, m)) void heart(c, room, m, got).catch((e) => toast(message(e), 'err')); } }, ...(m.deleted ? [m.body] : bodyNodes(m.body))));
        if (!special && !m.deleted && !picked && !room.encrypted && !m.image && !m.file && !m.poll && !isOnce(m) && !richOf(m).length && content instanceof HTMLElement) addCard(content, m.body, c.session.token);
      return h('li', { class: [mine ? 'is-me' : 'is-you', m.mentions?.includes(me) && !mine ? 'is-called' : '', cont ? 'is-cont' : '', m.id === fresh ? 'is-fresh' : ''].filter(Boolean).join(' '), 'data-id': m.id },
        picked && pickable(room, m) ? pickBox(m, room) : null,
        mine ? null : cont ? h('span', { class: 'talk-gap' }) : h('button', { class: 'talk-who1', type: 'button', disabled: picked ? true : undefined, 'aria-label': tr('{0} 프로필 보기').replace('{0}', name(m.sender)), onclick: () => openPerson(c, m.sender, r.members[m.sender]?.name ?? m.sender, r.members[m.sender]?.avatar) }, avatar(name(m.sender), r.members[m.sender]?.avatar, m.sender)),
        h('div', { class: 'talk-b' },
          mine ? (role && !cont ? h('small', {}, raw(role)) : null) : h('b', { class: cont ? 'sr-only' : undefined }, raw(name(m.sender)), role ? h('span', { class: 'talk-role' }, raw(role)) : null),
          m.replyTo ? h('button', { class: 'talk-quote', type: 'button', onclick: () => jump(m.replyTo!) }, src ? raw(`${name(src.sender)}: ${src.body}`) : '이전 메시지에 답장') : null,
          h('div', { class: 'talk-line' }, content, h('span', { class: 'talk-meta' }, n ? h('button', { type: 'button', class: 'talk-cnt', 'aria-label': tr('{0}명이 아직 안 읽음. 눌러서 읽은 사람 보기').replace('{0}', String(n)), onclick: () => showReaders(room, m) }, raw(String(n))) : null, tail ? h('time', {}, clock.format(m.ts)) : null,
            can && !mine && tail && !got?.length && !room.encrypted ? h('button', { class: 'talk-feel', type: 'button', 'aria-label': '공감하기', onclick: (e: Event) => { const li = (e.currentTarget as HTMLElement).closest('li')!, had = li.querySelector('.talk-feels'); if (had) had.remove(); else { const x = reactionPicker(c, room, m, got, () => x.remove()); x.classList.add('talk-feels'); li.querySelector('.talk-b')!.append(x); x.scrollIntoView({ block: 'nearest' }); } } }, icSmile()) : null,
            can ? h('button', { class: 'talk-dots', type: 'button', 'aria-label': '메시지 메뉴', onclick: () => openMenu(c, room, m, name(m.sender), got) }, icMore()) : null)),
          said ? h('p', { class: 'talk-tr' }, raw(said)) : null, bot ? answerBox(bot) : null, !mine && !m.deleted && !special && (scamWords(m.body) || moneyCaution(m.body)) ? h('p', { class: 'talk-care' }, '돈이나 인증 번호를 달라는 글이에요. 먼저 전화로 본인인지 확인하세요.', easyOn() ? actBtn('가족에게 물어보기', 'btn--block', async () => { const x = await import('./simple.ts'); if (!x.helpersOf(c).length) { location.hash = '#/simple'; toast('먼저 도와줄 가족을 정해 주세요.'); return; } if (confirm('이 글을 가족에게 보내 물어볼까요?')) { await x.askHelp(c, `이런 글을 받았어요. 사기인지 봐 주세요.\n“${m.body.slice(0, 500)}”`); toast('가족에게 물어봤어요.'); } }) : null) : null, reactionRow(c, room, m, got), ctx)); };
      if (picked || special || ctx || m.poll || isOnce(m)) rows.push(build());
      else keep(m.id, JSON.stringify([m.body, m.deleted, m.image?.mxc, m.file?.mxc, n, got?.map((x) => [x.key, x.count, x.mine]), src && [name(src.sender), src.body], m.replyTo, mine, name(m.sender), r.members[m.sender]?.avatar, role, cont, tail, can, m.id === fresh, m.mentions?.includes(me), room.pinned.includes(m.id), said, bot, group.map((x) => x.id).join()]), build);
      if (!picked && !m.deleted && !special && !dk && !isShopChat(r) && msgs[last + 1]?.m.sender !== m.sender) { const ad = lineAdRow(m.id, mine); if (ad) rows.push(ad); } // 한 사람이 이어 보낸 글의 마지막 글 아래 광고줄. 본문에 넣지 않고 보는 기기마다 그린다
      } catch (e) { console.error(e); rows.push(h('li', { 'data-id': m.id }, h('p', { class: 'is-gone' }, '내용을 확인할 수 없는 메시지예요.'))); } // 글 하나가 잘못돼도 나머지는 보인다
    }
    const last1 = msgs.at(-1)?.m; if (last1 && last1.id !== newestId) { if (newestId && last1.sender === c.session.userId) stick = true; newestId = last1.id; } // 다른 기기·이모티콘·사진으로 보낸 내 글도 맨 아래로
    const tall = log.scrollHeight, was = log.scrollTop, grew = first !== '' && first !== (msgs[0]?.m.id ?? '') && byId.has(first);
    first = msgs[0]?.m.id ?? '';
    lines = kept; const stay = new Set<Node>(rows); for (const x of [...log.childNodes]) if (!stay.has(x)) { if (x instanceof Element) sized.unobserve(x); x.remove(); }
    let at: ChildNode | null = log.firstChild; for (const x of rows) if (x === at) at = at.nextSibling; else log.insertBefore(x, at);
    for (const x of rows) if (x instanceof Element) sized.observe(x); // 줄마다: 링크 미리보기·번역·공감·카드가 늦게 커져도 맨 아래를 지킨다
    if (auto) void translateNew(c, msgs.map((x) => x.m));
    if (grew) log.scrollTop = was + log.scrollHeight - tall; // 앞에 대화가 붙어도 보던 자리를 지킨다
    else if (!landed && msgs.length) { landed = true; requestAnimationFrame(() => { const from = log.querySelector<HTMLElement>('.talk-new'); toEnd(); jumpNew.hidden = !(from && from.getBoundingClientRect().top < log.getBoundingClientRect().top); stick = true; paintDown(); }); } // 언제나 맨 아래에서 시작
    else if (stick) requestAnimationFrame(toEnd); // 맨 아래에 붙어 있을 때만(보내면 붙는다). 위로 올려 읽는 중이면 그대로
    paintDown(); paintPick();
    if (!document.hidden) for (const x of all) void c.read(x, !!strangerOf(c, x)).catch(() => {});
    const newestPin = pins[0]; pins = all.flatMap((x) => notices(activePins(x), (q) => byId.get(q)?.deleted === true));
    if (pins[0] !== newestPin) pinAt = 0; // 새 공지부터 보인다
    top.hidden = !pins.length;
    if (pins.length) {
      const off = foldedPins(), folded = pins.every((x) => off.includes(x)); // 새 공지가 오르면 다시 펴진다
      const i = pinAt % pins.length, said = pins[i]!; top.classList.toggle('is-folded', folded);
      topText.textContent = folded ? '📢' : `📢 ${byId.get(said)?.body ?? tr('공지 보기')}`; topText.setAttribute('aria-label', folded ? tr('공지 펴기') : topText.textContent); topText.onclick = () => { if (folded) topFold.click(); else jump(said); };
      topNext.hidden = folded || pins.length < 2; topNext.textContent = `${i + 1}/${pins.length}`; topFold.hidden = folded; set(topFold, icClose()); topFold.setAttribute('aria-label', tr('공지 접기'));
    }
    plus?.refresh();
    if (!r.encrypted && plus?.readOnly(r, me)) return [top, jumpNew, log, down, ...(picked ? [pickBar] : []), h('p', { class: 'talk-off' }, '이 채널은 운영자만 글을 보낼 수 있어요.')];
    if (picked) return [top, jumpNew, log, down, pickBar];
    if (r.encrypted && !c.crypt) { locked.textContent = tr(c.cryptFail || '비밀 대화를 켜고 있어요.'); return [log, locked]; }
    const waiting = canAnswer(r, me) ? asking(r).length : 0; if (waiting) askBar.textContent = tr('{0}명이 이 방에 들어오고 싶어 해요. 눌러서 보기').replace('{0}', String(waiting));
    const quick = () => void import('../talk/quick-reply.ts').then((x) => x.openQuick(c, input), (e: unknown) => toast(message(e), 'err'));
    const sc = isShopChat(r) && peers.length === 1, owner = sc && ownerSide(r, me) && verdict(c, r, () => paint()).v === 'ok';
    bar = (solo || sc) && !r.encrypted && routeOn('#/shops') ? roomBar(c, all, solo || peers[0]!, bar, owner ? () => void import('../talk/shop-order.ts').then((x) => { try { x.quoteForm(c, null, { id: shopIdOf(r), name: r.title }, r); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } }) : undefined, quick, sc && !ownerSide(r, me) ? `#/shops/${encodeURIComponent(shopIdOf(r))}` : '') : null;
    if (dk) deskRow = deskBar(c, r, help, deskRow, quick);
    const who1 = strangerOf(c, r); if (who1) strange ??= strangerCard(c, r, who1);
    return [...(waiting ? [askBar] : []), top, jumpNew, log, down, ...(bar?.el ? [bar.el] : []), ...(dk && deskRow?.el ? [deskRow.el] : []), sending, replyBar, names, ...(plus ? [plus.typing] : []), ...(!dk && adviceOn(c) && !r.encrypted && msgs.length && msgs.at(-1)!.m.sender !== me ? [tips] : []), lengthHint, ...(who1 ? [strange!] : []), form];
  });
  const el = h('div', { class: 'talk-room' }, h('header', {}, back, who, film, phone, seek, info), body.el);
  applyLook(el);
  // 휴대폰 자판: 보이는 화면(visualViewport) 높이에 대화방을 맞춰 입력 칸과 마지막 글이 자판 위에 오게 한다(아이폰은 자판이 화면을 줄이지 않는다)
  const vv = window.visualViewport, fit = () => { if (!vv || vv.scale > 1.02) return; const kb = innerHeight - vv.height > 80, end = atEnd(); el.classList.toggle('is-kb', kb); el.style.height = kb ? `${Math.round(vv.height)}px` : ''; el.style.top = kb ? `${Math.round(vv.offsetTop)}px` : ''; if (kb) el.style.setProperty('--room-h', `${Math.round(vv.height)}px`); else el.style.removeProperty('--room-h'); showCaret(); if (kb && end) requestAnimationFrame(toEnd); };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  document.addEventListener('visibilitychange', paint); // 다른 창을 보다 돌아오면 그때 읽음으로 보낸다
  const expiryTimer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...body, el, dispose: () => { disposed = true; vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); reach.disconnect(); sized.disconnect(); hush(); clearInterval(expiryTimer); plus?.dispose(); document.removeEventListener('visibilitychange', paint); for (const x of players.values()) { const src = x.querySelector<HTMLMediaElement>('video, audio')?.src; if (src?.startsWith('blob:')) URL.revokeObjectURL(src); } body.dispose?.(); } };
}
