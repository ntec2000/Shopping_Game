/** 대화방에 붙는 도구: 공감·투표·공지·부르기·전달·신고·모아 보기·추천 카드. 규칙은 kit/·app/ 부품이 정하고 여기서는 그리기만 한다. */
import { h, set, toast, raw, tr, locale } from '../ui/dom.ts';
import { pop } from '../ui/alive.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import { actBtn, avatar, client, message, paint, txnId } from './session.ts';
import { others, roomTitle, twins, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { savedName } from './friends.ts';
import type { TEvent } from './kit/event.ts';
import { REACTIONS, reactionContent, toggle, type ReactionSum } from './kit/reactions.ts';
import { POLL_END, POLL_RESPONSE, POLL_START, pollEnd, pollStart, pollVote, tally } from './kit/poll.ts';
import { forwardContent } from './kit/extras.ts';
import { drawer, type DrawerItem } from './kit/drawer.ts';
import { suggest, type Member } from './kit/mention.ts';
import { reportBody, type ReportReason } from './app/safety.ts';
import { cardBadge, cardFor, CTX_CONSENT_TEXT, CTX_DEFAULT, CTX_SAMPLE, ctxActive, giveCtxConsent, loadCatalog, muteKey, muteTopic, withdrawCtxConsent, type CtxCard, type CtxPrefs, type ShownLog } from './app/context-ads.ts';
import { forMe, NO_LIKES, readLikes, type Likes } from './app/likes.ts';
import { roomHidden } from './list-settings.ts';
import { TTL } from './kit/secure.ts';
import { pairOnly } from '../stats/calc.ts';
import { watchAd } from '../stats/seen.ts';
import { t } from './i18n/index.ts';

const eventOf = (m: Msg): TEvent => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: m.content ?? {}, redacted: m.deleted });

/* ── 공감 ── */
/** 방금 내가 붙인 공감. 말풍선 아래에 처음 그려질 때 한 번만 커졌다 돌아온다 */
let just = '';
const react = (c: MatrixClient, room: Room, m: Msg, sums: readonly ReactionSum[] | undefined, key: string) => {
  const { redact } = toggle(sums, key); just = redact ? '' : `${m.id} ${key}`;
  return redact ? c.remove(room.id, redact, txnId()) : c.event(room.id, 'm.reaction', reactionContent(m.id, key), txnId());
};
const reactBtn = (label: string, name: string, on: boolean, fn: () => Promise<unknown>) => {
  const b = actBtn(label, '', fn);
  b.className = 'talk-react'; b.setAttribute('aria-label', tr(name)); b.setAttribute('aria-pressed', String(on));
  return b;
};
/** 두 번 눌러 하트. 다시 두 번 누르면 거둔다 */
export const heart = (c: MatrixClient, room: Room, m: Msg, sums: readonly ReactionSum[] | undefined) => react(c, room, m, sums, REACTIONS[0]);
export function reactionRow(c: MatrixClient, room: Room, m: Msg, sums: readonly ReactionSum[] | undefined): HTMLElement | null {
  if (!sums?.length || m.deleted) return null;
  return h('span', { class: 'talk-reacts' }, ...sums.map((s) => { const b = reactBtn(`${s.key} ${s.count}`, `공감 ${s.key} ${s.count}명`, !!s.mine, () => react(c, room, m, sums, s.key)); if (s.mine && just === `${m.id} ${s.key}`) { just = ''; pop(b); } return b; }), room.encrypted ? null : feelMore(c, room, m, sums));
}
/** 공감 전체와 누른 사람 보기 */
export const feelMore = (c: MatrixClient, room: Room, m: Msg, sums: readonly ReactionSum[] | undefined, done = () => {}) => reactBtn('＋', '다른 공감과 누른 사람 보기', false, async () => { const { pickFeel } = await import('./feel-pick.ts'); done();
  pickFeel((sums ?? []).filter((s) => s.mine).map((s) => s.key), (sums ?? []).map((s) => ({ key: s.key, names: s.senders.map((u) => savedName(c, u) || (room.members[u]?.name ?? u)) })), (k) => react(c, room, m, sums, k).catch((e) => toast(message(e), 'err'))); });
export function reactionPicker(c: MatrixClient, room: Room, m: Msg, sums: readonly ReactionSum[] | undefined, done: () => void): HTMLElement {
  return h('div', { class: 'talk-reacts', role: 'group', 'aria-label': '공감' },
    ...REACTIONS.map((k) => reactBtn(k, `공감 ${k}`, !!sums?.find((s) => s.key === k)?.mine, async () => { await react(c, room, m, sums, k); done(); })),
    feelMore(c, room, m, sums, done));
}

/* ── 투표 ── */
export function openPoll(c: MatrixClient, roomId: string) {
  const q = h('input', { class: 'inp', maxlength: 100 }), a = h('textarea', { class: 'inp', rows: 4, maxlength: 600, placeholder: '돈가스\n냉면' });
  const secret = h('input', { type: 'checkbox' }), txn = txnId(), byDate = h('input', { type: 'checkbox' }) as HTMLInputElement;
  // 날짜로 고르기: 모일 날을 정할 때. 보기는 날짜·시각 글로 들어간다
  const dates = h('div', { class: 'talk-dates', hidden: true }), addDate = () => { if (dates.children.length < 10) dates.append(h('input', { class: 'inp', type: 'datetime-local', 'aria-label': '날짜' })); };
  addDate(); addDate(); const more = h('button', { type: 'button', class: 'btn btn--line btn--sm', hidden: true, onclick: addDate }, '+ 날짜');
  byDate.addEventListener('change', () => { dates.hidden = more.hidden = !byDate.checked; (a.closest('label') as HTMLElement).hidden = byDate.checked; });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '투표 만들기'), h('label', { class: 'field' }, '질문', q), h('label', { class: 'talk-check' }, byDate, '날짜로 고르기'), h('label', { class: 'field' }, '보기 (한 줄에 하나)', a), dates, more,
    h('label', { class: 'talk-check' }, secret, '끝날 때까지 결과 숨기기'),
    actBtn('투표 올리기', 'btn--block', async () => {
      const when = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
      const list = byDate.checked ? [...new Set([...dates.querySelectorAll('input')].map((x) => (x as HTMLInputElement).value).filter(Boolean).sort().map((v) => when.format(new Date(v))))] : [...new Set(a.value.split('\n').map((x) => x.trim()).filter(Boolean))];
      if (!q.value.trim() || list.length < 2) { toast(t('err.poll'), 'err'); return; }
      await c.event(roomId, POLL_START, pollStart(q.value, list, { disclosed: !secret.checked }), txn); m.close();
    })), { label: '투표 만들기' });
}
export function pollBox(c: MatrixClient, room: Room, m: Msg): HTMLElement {
  const start = room.extra.find((e) => e.event_id === m.id), v = start && tally(start, room.extra, c.session.userId);
  if (!v) return h('p', {}, raw(m.body));
  return h('div', { class: 'talk-poll' }, h('b', {}, v.question), ...v.answers.map((a) => {
    const on = v.myVote.includes(a.id);
    const b = actBtn('', '', async () => {
      const next = on ? v.myVote.filter((x) => x !== a.id) : v.max === 1 ? [a.id] : [...v.myVote, a.id].slice(-v.max);
      await c.event(room.id, POLL_RESPONSE, pollVote(m.id, next), txnId());
    });
    b.className = 'talk-poll__a'; b.setAttribute('aria-pressed', String(on)); b.disabled = v.ended;
    set(b, h('span', {}, raw(`${v.winners.includes(a.id) ? '🏆 ' : ''}${a.text}`)), v.showResults ? h('small', {}, `${a.votes}표`) : null);
    return b;
  }), h('small', {}, `${v.ended ? '끝난 투표' : '진행 중'} · ${v.total}명 참여${v.showResults ? '' : ' · 결과는 끝나면 보여요'}`),
  m.sender === c.session.userId && !v.ended ? actBtn('투표 끝내기', 'btn--ghost btn--sm', () => c.event(room.id, POLL_END, pollEnd(m.id), txnId())) : null);
}

/* ── 전달 ── */
/** 전달할 사진·영상·파일을 새로 올린 주소로 바꾼다(작은 미리보기 그림도). 못 받으면 전달을 멈춘다 */
async function reupload(c: MatrixClient, x: Record<string, unknown>): Promise<Record<string, unknown>> {
  const again = async (mxc: unknown) => typeof mxc === 'string' && mxc.startsWith('mxc://') ? c.upload(await c.media(mxc), typeof x.body === 'string' ? x.body.slice(0, 100) : 'file') : mxc;
  const info = x.info && typeof x.info === 'object' ? { ...(x.info as Record<string, unknown>) } : null;
  if (info?.thumbnail_url) info.thumbnail_url = await again(info.thumbnail_url);
  return { ...x, ...(x.url ? { url: await again(x.url) } : {}), ...(info ? { info } : {}) };
}
/** 보낼 대화방을 고르는 창. 전달하기와 카드 보내기가 함께 쓴다 */
function pickRooms(c: MatrixClient, title: string, head: (box: { close(): void }) => (HTMLElement | null)[], send: (id: string) => Promise<unknown>, told: string, before = async (_: HTMLElement) => {}) {
  const me = c.session.userId;
  const rooms = [...c.rooms.values()].filter((r) => !r.invite && !r.encrypted && twins(c.rooms, r, me)[0] === r).sort((a, b) => (b.msgs.at(-1)?.ts ?? 0) - (a.msgs.at(-1)?.ts ?? 0));
  const picked = new Set<string>(), find = h('input', { class: 'inp', type: 'search', placeholder: tr('이름으로 찾기'), 'aria-label': '대화 찾기', maxlength: 40 }) as HTMLInputElement, list2 = h('ul', { class: 'talk-pick' });
  const go = actBtn('보내기', 'btn--block', async () => {
    if (!picked.size) throw new Error(tr('보낼 곳을 골라 주세요.'));
    await before(go); for (const id of [...picked]) { await send(id); picked.delete(id); } // 보낸 곳은 빼서 다시 눌러도 두 번 가지 않는다
    box.close(); toast(told);
  });
  const paintGo = () => { go.textContent = picked.size ? tr('{0}곳에 보내기').replace('{0}', String(picked.size)) : tr('보내기'); };
  const draw = () => { const q = find.value.trim().toLowerCase(); set(list2, ...rooms.filter((r) => !q || roomTitle(r, me).toLowerCase().includes(q)).slice(0, 80).map((r) => {
    const cb = h('input', { type: 'checkbox', checked: picked.has(r.id) }) as HTMLInputElement; cb.addEventListener('change', () => { if (cb.checked) { if (picked.size >= 10) { cb.checked = false; toast('한 번에 10곳까지 보낼 수 있어요.', 'err'); return; } picked.add(r.id); } else picked.delete(r.id); paintGo(); });
    const who = others(r, me), one = who.length === 1 ? r.members[who[0]!] : undefined;
    return h('li', {}, h('label', { class: 'talk-row' }, cb, avatar(roomTitle(r, me), one?.avatar, r.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(roomTitle(r, me))))));
  })); };
  find.addEventListener('input', draw); draw();
  const box: { close(): void } = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, title), ...head({ close: () => box.close() }), find, list2, go), { label: title });
}
export function openForward(c: MatrixClient, ...list: Msg[]) {
  const contents = list.map((m) => forwardContent(eventOf(m))), text = list.map((m) => m.body).join('\n').slice(0, 2000); let fresh: Record<string, unknown>[] | null = null;
  pickRooms(c, '어디로 전달할까요?', (box) => [h('p', { class: 'talk-quote' }, list.length > 1 ? `메시지 ${list.length}개` : raw(list[0]!.body)), typeof navigator.share === 'function' ? actBtn('다른 앱·SNS로 보내기', 'btn--line btn--block', async () => { try { await navigator.share({ text }); box.close(); } catch { /* 닫음 */ } }) : null],
    async (id) => { const txns = fresh!.map(() => txnId()); for (let i = 0; i < fresh!.length; i++) await c.event(id, 'm.room.message', fresh![i]!, txns[i]!); }, '전달했어요',
    async (go) => { if (!fresh) { go.textContent = tr('사진·파일 준비 중…'); fresh = await Promise.all(contents.map((x) => reupload(c, x))); } }); // 전달하는 사람 이름으로 새로 올려, 원래 사람이 지워도 사본은 남는다
}
/** 기기에서 만든 그림 한 장을 고른 대화방에 보낸다 */
export function openSendPicture(c: MatrixClient, f: Blob, done: () => void) {
  const size = createImageBitmap(f).then((b) => { const v = [b.width, b.height] as const; b.close(); return v; }), sent = async (id: string) => { const [w, hh] = await size; await c.sendImage(id, f, w, hh, txnId()); done(); };
  pickRooms(c, '어디로 보낼까요?', () => [], sent, '카드를 보냈어요');
}

/* ── 신고: 톡 서버 관리자에게 간다 ── */
export const REASONS: [ReportReason, string][] = [['spam', '광고·도배'], ['abuse', '욕설·괴롭힘'], ['sexual', '음란한 내용'], ['scam', '사기 의심'], ['illegal', '불법 내용'], ['minor', '청소년에게 해로움'], ['privacy', '개인정보 노출'], ['other', '그 밖']];
export function openReport(c: MatrixClient, room: Room, m: Msg) {
  const why = h('select', { class: 'inp' }, ...REASONS.map(([v, label]) => h('option', { value: v }, label)));
  const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '신고하기'), h('p', { class: 'talk-quote' }, raw(m.body)),
    h('p', { class: 'muted' }, '이 메시지를 톡 서버 관리자에게 알려요.'), h('label', { class: 'field' }, '이유', why),
    actBtn('신고하기', 'btn--block', async () => { await c.report(room.id, m.id, reportBody(why.value as ReportReason)); box.close(); toast('신고했어요'); })), { label: '신고하기' });
}

/* ── 사진·파일·링크 모아 보기 (불러온 대화에서) ── */
const KIND: Record<DrawerItem['kind'], string> = { photo: '사진', video: '동영상', file: '파일', link: '링크' };
export function openDrawer(msgs: readonly Msg[], jump: (id: string) => void) {
  const all = Object.values(drawer(msgs.map(eventOf))).flat().sort((a, b) => b.ts - a.ts);
  const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '사진·파일·링크'), h('p', { class: 'muted' }, '불러온 대화에서 모았어요. 누르면 그 대화로 가요.'),
    all.length ? h('div', { class: 'talk-people' }, ...all.map((x) => h('button', { class: 'talk-row', type: 'button', onclick: () => { box.close(); jump(x.eventId); } },
      h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name)), h('small', {}, `${KIND[x.kind]} · ${new Date(x.ts).toLocaleDateString(locale())}`))))) : h('p', { class: 'empty' }, '아직 없어요.')), { label: '사진·파일·링크' });
}

/* ── @부르기 자동 완성 ── */
export const membersOf = (r: Room, me: string): Member[] => others(r, me).map((userId) => ({ userId, name: r.members[userId]!.name }));
export function mentionBar(input: HTMLTextAreaElement, members: () => Member[]): HTMLElement {
  const bar = h('div', { class: 'talk-reacts', hidden: true, role: 'group', 'aria-label': '부를 사람' });
  const draw = () => {
    const hit = suggest(input.value, input.selectionStart, members(), '');
    bar.hidden = !hit; if (!hit) return;
    set(bar, ...hit.list.map((m) => h('button', { class: 'talk-react', type: 'button', onclick: () => {
      input.setRangeText(`@${m.name} `, hit.start, input.selectionStart, 'end'); input.focus(); input.dispatchEvent(new Event('input'));
    } }, `@${m.name}`)));
  };
  input.addEventListener('input', draw); input.addEventListener('click', draw);
  return bar;
}

/* ── 받은 메시지 아래 맞춤 카드: 처음엔 꺼짐. 직접 고른 관심사로만 고르고 대화 글은 읽지 않는다 ── */
// 앱에 든 예시 광고는 연습용에서만 보인다. 진짜 광고는 총관리자가 서버에 올린 것만 내려온다
let catalog = loadCatalog(CTX_SAMPLE, Date.now()).filter((e) => e.kind === 'info' || api.mode !== 'http'), asked = false;
/** 광고 두 개를 비교할 때 이 기기에 어느 쪽을 보일지 정하는 값. 서버로 보내지 않는다 */
function seed(): string { try { let s = localStorage.getItem('kkb-pair'); if (!s) localStorage.setItem('kkb-pair', s = crypto.randomUUID()); return s; } catch { return ''; } }
const waiting: (() => void)[] = []; let got = false;
/** 서버의 카드 목록이 오면 한 번 부른다(대화 화면이 아닌 곳은 paint로 다시 그려지지 않는다) */
export const onCards = (f: () => void) => { if (api.mode === 'http' && !got) waiting.push(f); };
/** 추천 카드를 켠 사람만 목록을 한 번 내려받는다. 서버가 없거나 비어 있으면 앱에 든 목록을 그대로 쓴다 */
function loadCards() {
  if (asked || api.mode !== 'http') return;
  asked = true;
  void api.raw<{ items?: unknown }>('GET', '/v1/ctx/catalog').then((r) => { got = true; const list = pairOnly(loadCatalog(r.items, Date.now()), seed()); if (!list.length) return; catalog = list; for (const [k, v] of cards) if (!v) cards.delete(k); paint(); waiting.splice(0).forEach((f) => f()); }).catch(() => {}); // 받기 전에 정한 '카드 없음'은 다시 본다
}
const key = () => `kkb-ctx:${client?.session.userId ?? ''}`;
export function ctxPrefs(): CtxPrefs { try { return { ...CTX_DEFAULT, ...JSON.parse(localStorage.getItem(key()) ?? '{}') as Partial<CtxPrefs> }; } catch { return CTX_DEFAULT; } }
function savePrefs(p: CtxPrefs) { try { localStorage.setItem(key(), JSON.stringify(p)); } catch { toast('이 브라우저에는 설정을 저장할 수 없어요.', 'err'); } cards.clear(); paint(); }
const likeKey = () => `kkb-like:${client?.session.userId ?? ''}`;
export function likes(): Likes {
  try {
    const old = localStorage.getItem(likeKey()), l = readLikes(JSON.parse(old ?? 'null'));
    if (old?.includes('"seen"')) localStorage.setItem(likeKey(), JSON.stringify(l)); // 옛 판이 대화에서 센 관심사는 지운다
    return l;
  } catch { return NO_LIKES; }
}
/** 가입 화면에서 선택 동의를 고른 사람. 만 14세 이상인지는 가입 1단계에서 이미 확인했다 */
export const agreeCtx = () => savePrefs(giveCtxConsent({ ...ctxPrefs(), ads: true }, Date.now()));
export const muteCard = (e: { id: string; topic: string }) => savePrefs(muteTopic(ctxPrefs(), muteKey(e)));
export function saveLikes(l: Likes) { try { localStorage.setItem(likeKey(), JSON.stringify(l)); } catch { toast('이 브라우저에는 설정을 저장할 수 없어요.', 'err'); } }
export const mine = (max?: number) => { loadCards(); return forMe(catalog, likes(), ctxPrefs(), 'teen', Date.now(), max); };
const cards = new Map<string, CtxCard | null>(); // 메시지마다 한 번만 정한다: 다시 그려도 카드가 바뀌지 않게
let shown: ShownLog[] = [];
export function ctxCard(room: Room, m: Msg): HTMLElement | null {
  const prefs = ctxPrefs();
  if (!ctxActive(prefs)) return null;
  if (m.deleted || m.sender === client?.session.userId) return null; // 보낸 사람에게는 붙이지 않는다
  const id = `${key()} ${m.id}`;
  if (!cards.has(id)) {
    if (room.msgs.at(-1)?.id !== m.id) return null; // 방금 받은 글에만 새로 붙인다
    const picks = mine(20); if (!picks.length) return null; // 목록을 아직 받는 중일 수 있어 '없음'으로 적어 두지 않는다
    // 나이를 아직 모르므로 청소년 기준으로 거른다. 14세 미만은 켤 때 확인한다
    const info = { encrypted: room.encrypted, ttl: typeof m.content?.[TTL] === 'number', hidden: !!client && roomHidden(client, room) };
    const r = cardFor({ room: room.id, roomInfo: info, band: 'teen', prefs, picks, log: shown, now: Date.now() });
    cards.set(id, r.card); shown = r.log;
  }
  const card = cards.get(id);
  if (!card) return null;
  const link = h('a', { href: new URL(card.url).hash }, h('small', {}, cardBadge(card, t)), h('b', {}, `${card.emoji ?? ''} ${card.title}`), card.sub ? h('span', {}, card.sub) : null);
  if (card.label === 'ad') { // 광고: 보이면 키워드 포인트, 누르면 앱 안 광고 화면(타이머 뒤 완료로 포인트)
    void import('./talk-points.ts').then((x) => x.adShown(card.id));
    watchAd(link, card.id);
    link.addEventListener('click', (e) => { e.preventDefault(); void import('./talk-points.ts').then((x) => x.openAdView(card)); });
  }
  return h('div', { class: 'talk-ctx' }, link,
    h('button', { class: 'talk-dots', type: 'button', 'aria-label': t('ctx.mute'), onclick: () => muteCard(card) }, '✕'));
}
export function openCtxSetting(after: () => void = () => {}) {
  const p = ctxPrefs(), age = h('input', { type: 'checkbox' }), ads = h('input', { type: 'checkbox' }); ads.checked = ctxActive(p) && p.ads;
  const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '맞춤 소식과 광고'), h('p', {}, CTX_CONSENT_TEXT), h('label', { class: 'talk-check' }, ads, '광고도 받을게요 (선택, 광고라고 표시돼요)'),
    ...(ctxActive(p) ? [actBtn('저장', 'btn--block', async () => { savePrefs({ ...p, ads: ads.checked }); box.close(); after(); }), actBtn('맞춤 소식 끄기', 'btn--ghost btn--block', async () => { savePrefs(withdrawCtxConsent(p)); box.close(); after(); toast('맞춤 소식을 껐어요.'); })]
      : [h('label', { class: 'talk-check' }, age, '만 14세 이상이에요'), actBtn('동의하고 켜기', 'btn--block', async () => {
        if (!age.checked) { toast('만 14세 이상만 켤 수 있어요.', 'err'); return; }
        savePrefs(giveCtxConsent({ ...p, ads: ads.checked, muted: [] }, Date.now())); box.close(); after(); toast(likes().picked.length ? '맞춤 소식을 켰어요.' : '맞춤 소식을 켰어요. 좋아하는 것을 고르면 소식이 보여요.');
      })])), { label: '맞춤 소식과 광고' });
}
