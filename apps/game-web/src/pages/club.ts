import { EDITORS, readRich, styled } from '../ui/rich.ts';
import { noVideoLines } from '../talk/app/clip-link.ts';
import '../club.css';
import { h, toast, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { adTop } from '../ui/ads.ts';
import { avatar, client, talkPage, actBtn, txnId, jpegBlob, dataUrl } from '../talk/session.ts';
import { SHARED, isSpace, isChat, KIND, kindOf, stateOf, statesOf, MatrixError, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { JOIN_ANSWER, ONBOARD, onboardSetup, joinAnswer, activityScore, autoMod, CHANNEL, channelMeta } from '../talk/app/community2.ts';
import { ageFits, CLUB, isFull, readClub } from '../talk/app/club3.ts';
import { clubHome } from './club-home.ts';
import { isSquare, newest } from './forum.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { ageBand, ageOn, allowed, bannedWord, maskPii, spamCheck, WAGER } from '../talk/app/safety.ts';
import { PROFILE2 } from '../talk/kit/profile2.ts';
import { FINAL, sure } from '../ui/sure.ts';

export const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const str = (v: unknown, max = 200) => typeof v === 'string' ? v.slice(0, max) : '';
export const strings = (v: unknown, max = 20) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 200).slice(0, max) : [];
export const roomId = (v: string) => /^![^\s/#?:]{1,200}(:[^\s/#?]{1,200})?$/.test(v);
export const userId = (v: string) => /^@[^\s/#?]{1,200}:[^\s/#?]{1,200}$/.test(v);
export const href = (kind: 'club' | 'board' | 'story', id = '', event = '') => `#/${kind}${id ? '/' + encodeURIComponent(id) : ''}${event ? '/' + encodeURIComponent(event) : ''}`;
export const kindState = (kind: string) => ({ type: KIND, state_key: '', content: { kind } });
export const ownerOf = (r: Room) => str(stateOf(r, 'm.room.create').creator, 401) || r.state.get('m.room.create|')?.sender || '';
export const link = (text: string, to: string) => h('a', { class: 'btn btn--ghost', href: to }, text);
export const panel = (...nodes: (HTMLElement | string)[]) => h('section', { class: 'club-panel' }, ...nodes);
export function field(label: string, max: number, long: true): HTMLTextAreaElement;
export function field(label: string, max?: number): HTMLInputElement;
export function field(label: string, max = 200, long = false): HTMLInputElement | HTMLTextAreaElement {
  return long ? h('textarea', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: max, rows: 5 }) : h('input', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: max });
}
export function action(label: string, fn: () => Promise<unknown>, look = 'btn--ghost') {
  return actBtn(label, look, async () => { try { return await fn(); } catch (e) { if (e instanceof KitError) { toast(e.message, 'err'); return; } throw e; } });
}
/** 창 안 입력: 이름표 없는 칸에는 칸 위 이름표를, 고를 것이 적은 선택 칸은 누르는 단추 묶음으로 */
function tidy(el: HTMLElement): HTMLElement {
  const tag = el.tagName; // 시험용 가짜 DOM에는 HTML…Element 클래스가 없어 이름으로 본다
  if (tag === 'SELECT' && (el as HTMLSelectElement).options.length <= 16) return chips(el as HTMLSelectElement);
  if (tag === 'LABEL') { const s = el.querySelector('select'); if (s && s.options.length <= 16) { const p = s.parentNode!, next = s.nextSibling; p.insertBefore(chips(s), next); } return el; } // chips가 s를 품으므로 replaceWith는 오류가 난다
  if (el.classList.contains?.('wr-title')) return el; // 글쓰기의 제목은 상자 없이 큰 글씨로
  if ((tag === 'INPUT' && !/^(checkbox|radio|file|hidden)$/.test((el as HTMLInputElement).type) || tag === 'TEXTAREA') && el.getAttribute('aria-label')) {
    const name = el.getAttribute('aria-label')!.split(' (')[0]!; el.removeAttribute('aria-label'); return h('label', {}, name, el);
  }
  return el;
}
/** 선택 칸을 눌러 고르는 단추 묶음으로 보여 준다. 값은 그대로 원래 칸에 있다 */
export function chips(sel: HTMLSelectElement): HTMLElement {
  const box = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': sel.getAttribute('aria-label') ?? '' }), mark = () => [...box.children].forEach((b, i) => b.setAttribute('aria-checked', String(sel.options[i]?.value === sel.value)));
  for (const o of [...sel.options]) box.append(h('button', { type: 'button', role: 'radio', onclick: () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); mark(); } }, o.text));
  sel.hidden = true; sel.addEventListener('change', mark); queueMicrotask(mark); return h('div', { class: 'k-chips-w' }, sel, box);
}
export function dialog(title: string, fields: HTMLElement[], run: () => Promise<unknown>, ok = '확인') {
  const save = action(ok, async () => { await run(); modal.close(); }, 'btn--primary');
  const modal = openModal(h('div', { class: 'club' }, h('h2', {}, title), ...fields.map(tidy), save), { label: title });
}
/** 긴 글 쓰기: 전체 화면, 위에 취소·올리기, 꾸미기 막대는 키보드 바로 위(보이는 높이에 맞춘다) */
export function writer(title: string, fields: HTMLElement[], bar: HTMLElement, run: () => Promise<unknown>, ok = '올리기') {
  const vv = window.visualViewport, box = h('div', { class: 'wr' }), fit = () => { if ((vv?.scale ?? 1) > 1.02) return; box.style.height = `${Math.round(vv?.height ?? innerHeight)}px`; box.style.top = `${Math.round(vv?.offsetTop ?? 0)}px`; }; // 자판이 올라오며 화면이 밀려도 보이는 자리에 딱 맞춘다
  const draft = draftOf(`${title}:${(globalThis.location?.hash ?? "").split("?")[0]}`, box);
  const post = action(ok, async () => { await run(); draft.clear(); modal.close(); }, 'btn--primary btn--sm');
  box.append(h('header', { class: 'wr__top' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => modal.close() }, '취소'), h('h2', {}, title), ...bar.querySelectorAll<HTMLElement>('.rich-undo'), post), bar, h('div', { class: 'wr__body' }, ...fields.map(tidy)));
  const modal = openModal(box, { label: title, onClose: () => { for (const k of ['resize', 'scroll']) vv?.removeEventListener(k, fit); draft.stop(); } });
  fit(); for (const k of ['resize', 'scroll']) vv?.addEventListener(k, fit); draft.start();
}
/** 쓰던 글 임시 저장: 이 기기에만 7일. 글자와 꾸밈을 남기고 올리면 지운다. 사진·파일은 남기지 않는다 */
function draftOf(id: string, box: HTMLElement) {
  const key = `kkb-draft:${client?.session.userId ?? ''}:${id}`, WEEK = 7 * 86_400_000;
  const fields = () => [...box.querySelectorAll<HTMLElement>('.wr__body input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=datetime-local]), .wr__body textarea, .wr__body [contenteditable="true"]')].filter((el) => !el.closest('.pt-form'));
  const read = (el: HTMLElement) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.innerText;
  /** 꾸밈이 있으면 꾸밈째. 아직 올리지 않은 사진은 이 창에만 있어 뺀다 */
  const keep = (el: HTMLElement) => { const ps = EDITORS.get(el)?.read().filter((p) => p.kind !== 'photo'); return ps && styled(ps) ? ps : read(el); };
  let t = 0;
  const save = () => { clearTimeout(t); t = window.setTimeout(() => { try { const v = fields().map(keep); if (v.some((x) => typeof x !== 'string' || x.trim())) localStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); else localStorage.removeItem(key); } catch { /* 저장소가 차면 임시 저장만 쉰다 */ } }, 800); };
  return {
    start() {
      try {
        const d = JSON.parse(localStorage.getItem(key) ?? 'null') as { at?: number; v?: unknown } | null;
        if (d && Array.isArray(d.v) && Date.now() - Number(d.at) < WEEK) {
          fields().forEach((el, i) => { const v = (d.v as unknown[])[i]; if (Array.isArray(v) && EDITORS.has(el) && !read(el).trim()) { EDITORS.get(el)!.fill(readRich(v)); return; } if (typeof v !== 'string' || !v || read(el).trim()) return; if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = v; else el.innerText = v; });
          toast('쓰던 글을 불러왔어요.');
        } else if (d) localStorage.removeItem(key);
      } catch { /* 못 읽으면 새로 쓴다 */ }
      box.oninput = save;
    },
    stop() { box.oninput = null; },
    clear() { clearTimeout(t); try { localStorage.removeItem(key); } catch { /* 없음 */ } },
  };
}
export function confirmAction(text: string, run: () => Promise<unknown>) { if (FINAL.test(text)) void sure(text, run); else dialog('다시 확인해 주세요', [h('p', {}, text)], run); }
/** 프로필에 적은 생년월일로 센 나이. 없거나 틀리면 null (본인 인증은 아니다) */
export function myAge(c: MatrixClient) {
  const birth = record(c.account.get(PROFILE2)?.birthday), y = Number(birth.y), m = Number(birth.m), d = Number(birth.d);
  if (![y, m, d].every(Number.isInteger) || y < 1900 || y > new Date().getFullYear()) return null;
  const date = new Date(y, m - 1, d); if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return ageOn({ y, m, d }, new Date());
}
export const isAdult = (c: MatrixClient) => { const a = myAge(c); return a !== null && allowed(ageBand(a), 'marketPost'); };
export function power(r: Room, id: string) {
  const p = stateOf(r, 'm.room.power_levels'), n = record(p.users)[id] ?? p.users_default;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}
/** 이 방에 글을 쓰려면 필요한 힘 */
export const needOf = (r: Room) => { const p = stateOf(r, 'm.room.power_levels'), n = record(p.events)['m.room.message'] ?? p.events_default; return typeof n === 'number' ? n : 0; };
export function events(r: Room): TEvent[] {
  return [...r.msgs.map((m) => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: record(m.content), redacted: m.deleted })), ...r.extra]
    .filter((e) => typeof e.event_id === 'string' && e.event_id.length <= 512 && userId(e.sender) && Number.isSafeInteger(e.origin_server_ts) && e.origin_server_ts >= 0 && e.origin_server_ts <= Date.now() + 60000 && e.content && typeof e.content === 'object');
}
export function clubGate(c: MatrixClient, r: Room): HTMLElement | null {
  const parent = statesOf(r, 'm.space.parent').find((e) => roomId(e.state_key) && e.content.canonical === true);
  if (!parent) return null;
  const space = c.rooms.get(parent.state_key), me = c.session.userId;
  if (space && !space.invite && !space.encrypted && (power(space, me) >= 50 || space.mine.get(ONBOARD)?.agreed === true || events(space).some((e) => !e.redacted && (e.type === JOIN_ANSWER || e.type === ONBOARD) && e.sender === me && typeof e.content.reason === 'string' && (() => { try { return record(JSON.parse(str(e.content.reason, 1500))).agreed === true; } catch { return false; } })()))) return null;
  return panel(h('p', {}, '먼저 커뮤니티 초대를 수락하고 가입 규칙을 확인해 주세요.'), link('가입 규칙 확인', href('club', parent.state_key)));
}
/** 모임에서 정한 자동 관리 규칙 (게시판마다 같은 값을 둔다) */
export const AUTOMOD = 'com.kkakkabatalk.automod';
export function safeText(r: Room, me: string, text: string) {
  const bad = bannedWord(text); if (bad || WAGER.test(text)) throw new KitError('invalid', '쓸 수 없는 말이 있어요.');
  const clean = maskPii(text).text;
  const check = spamCheck(r.msgs.filter((m) => m.sender === me).map((m) => ({ at: m.ts, text: m.body })), clean, Date.now());
  if (!check.ok) throw new KitError('wait', '잠시 뒤에 다시 올려 주세요.');
  const rule = stateOf(r, AUTOMOD);
  const mod = autoMod({ minAccountDays: 0, minScore: -5, blockLinks: rule.blockLinks !== false, words: strings(rule.words, 50) }, noVideoLines(clean), 0, activityScore(events(r), me), power(r, me));
  if (mod.action !== 'ok') throw new KitError('invalid', '링크나 제한된 내용을 빼고 올려 주세요.');
  return clean;
}
export function photoInput() { return h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '사진 첨부 (최대 10장)', multiple: true }); }
export async function uploadPhotos(c: MatrixClient, r: Room, input: { files: ArrayLike<File> | null }) {
  if (r.encrypted || r.invite) throw new KitError('invalid', '이 방에는 사진을 올릴 수 없어요.');
  const files = Array.from(input.files ?? []); if (files.length > 10) throw new KitError('limit', '사진은 10장까지예요.');
  const blobs: Blob[] = [];
  for (const f of files) { try { blobs.push(jpegBlob(await shrinkKeep(f))); } catch { throw new KitError('invalid', '15MB 이하 JPG·PNG·WEBP 사진을 골라 주세요.'); } }
  const out: string[] = []; for (const b of blobs) out.push(await c.upload(b, 'photo.jpg')); return out;
}
export function photos(c: MatrixClient, values: unknown) {
  const box = h('div', { class: 'club-photos' });
  for (const url of strings(values, 10).filter((x) => /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(x))) {
    const img = h('img', { alt: '첨부 사진', loading: 'lazy' }); box.append(img);
    void c.image(url).then(dataUrl).then((src) => { img.src = src; }).catch(() => { img.alt = '사진을 불러오지 못했어요'; });
  }
  return box;
}
export const friends = (c: MatrixClient) => [...new Set([...c.rooms.values()].filter((r) => !r.invite && isChat(r) && Object.keys(r.members).filter((u) => r.members[u]?.membership === 'join').length === 2).flatMap((r) => Object.keys(r.members).filter((u) => u !== c.session.userId && r.members[u]?.membership === 'join')))];

export async function knock(c: MatrixClient, id: string, note: string) {
  if (!roomId(id)) throw new KitError('address', '커뮤니티 아이디를 확인해 주세요.');
  const reason = maskPii(note.trim().slice(0, 300)).text;
  if (bannedWord(reason) || WAGER.test(reason)) throw new KitError('invalid', '가입 인사를 다시 확인해 주세요.');
  const response = await fetch(`/_matrix/client/v3/knock/${encodeURIComponent(id)}`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  const result = record(await response.json());
  if (response.ok) return;
  if (['M_UNRECOGNIZED', 'M_FORBIDDEN', 'M_NOT_FOUND'].includes(str(result.errcode))) throw new KitError('invalid', '가입 신청을 받지 않는 방이에요. 운영자에게 초대를 요청해 주세요.');
  throw new MatrixError(response.status, str(result.errcode, 80), '가입 신청을 보내지 못했어요.');
}

export async function accept(c: MatrixClient, r: Room) {
  if (r.invite && !r.state.has(`${ONBOARD}|`)) { // 초대장에는 규칙이 없다. 들어간 뒤 규칙 확인을 받아야 게시판이 열린다
    await c.join(r.id); void import('../talk/talk-points.ts').then((m) => m.evt('join', r.id)).catch(() => {}); toast(isSpace(r) ? '들어왔어요. 가입 규칙을 확인해 주세요.' : '초대를 받았어요.'); return;
  }
  const info = stateOf(r, ONBOARD), o = onboardSetup(strings(info.rules, 10), strings(info.questions, 3), strings(info.interests, 30));
  const club = readClub(stateOf(r, CLUB)), age = myAge(c);
  if (!ageFits(club, age)) throw new KitError('ownerOnly', age === null ? '나이를 정한 모임이에요. 프로필에 생년월일을 먼저 넣어 주세요.' : '모임에서 정한 나이와 맞지 않아 들어갈 수 없어요.');
  if (isFull(club, Object.entries(r.members).filter(([u, m]) => u !== c.session.userId && m.membership === 'join').length)) throw new KitError('limit', '정원이 찼어요. 운영진에게 물어봐 주세요.');
  const yes = h('input', { type: 'checkbox', 'aria-label': '규칙에 동의합니다' });
  const answers = o.questions.map((q) => field(q, 300));
  const picks = o.interests.map((x) => ({ x, el: h('input', { type: 'checkbox', 'aria-label': x }) }));
  dialog('가입하기', [...o.rules.map((x) => h('p', {}, raw(x))), h('label', {}, yes, '규칙에 동의합니다'), ...answers, ...(picks.length ? [h('p', {}, '관심사를 골라 주세요 (선택)'), h('div', { class: 'bd-pick' }, ...picks.map((p) => h('label', {}, p.el, raw(p.x))))] : [])], async () => {
    const a = joinAnswer(o, yes.checked, answers.map((x) => x.value), picks.filter((p) => p.el.checked).map((p) => p.x));
    await c.join(r.id); void import('../talk/talk-points.ts').then((m) => m.evt('join', r.id)).catch(() => {});
    if (isSpace(r)) { await c.event(r.id, JOIN_ANSWER, a, txnId()).catch((e: unknown) => { if (e instanceof MatrixError && e.code === 'M_FORBIDDEN') return c.event(r.id, ONBOARD, a, txnId()); throw e; }); await c.setAccount(ONBOARD, { agreed: true }, r.id); } // 예전 모임은 새 타입을 몰라 옛 타입으로
    toast('가입했어요.');
  });
}
export function inviteButton(c: MatrixClient, r: Room) {
  return action('초대 수락', () => accept(c, r));
}
export async function addBoard(c: MatrixClient, space: string, name: string, kind: 'board' | 'market', meta = channelMeta(kind === 'market' ? 'market' : 'text'), open = false) {
  const server = c.session.userId.split(':').slice(1).join(':');
  const child = await c.create({ name: name.trim().slice(0, 60), preset: 'private_chat', initial_state: [kindState(kind), ...(open ? [{ type: 'm.room.join_rules', state_key: '', content: { join_rule: 'restricted', allow: [{ type: 'm.room_membership', room_id: space }] } }] : []), { type: CHANNEL, state_key: '', content: meta }, { type: 'm.space.parent', state_key: space, content: { via: [server], canonical: true } }], power_level_content_override: { users: { [c.session.userId]: 100 }, events_default: 0, state_default: 50, redact: 50, ...SHARED } });
  await c.setState(space, 'm.space.child', { via: [server], order: kind }, child);
  for (const [who, member] of Object.entries(c.rooms.get(space)?.members ?? {})) if (who !== c.session.userId && member.membership === 'join' && power(c.rooms.get(space)!, who) >= meta.minRole) await c.invite(child, who);
}
export function clubPage(id?: string, attend?: string) {
  const ad = adTop(3), home = clubHome(attend);
  return talkPage('커뮤니티', (c) => {
    const root = h('div', { class: 'club' });
    if (!id) {
      const mine = [...c.rooms.values()].filter((r) => isSpace(r) && !r.encrypted), joined = (r: Room) => Object.values(r.members).filter((m) => m.membership === 'join').length;
      const sq = mine.find((r) => !r.invite && isSquare(r.id)), openSq = async () => { await (await import('./square.ts')).openSquare(c); };
      const boards = sq ? statesOf(sq, 'm.space.child').map((x) => c.rooms.get(x.state_key)).filter((x): x is Room => !!x && !x.invite && !x.encrypted && kindOf(x) === 'board') : [], posts = boards.length ? newest(c, boards, 6) : null;
      root.append(h('section', { class: 'sheet cx' }, h('div', { class: 'd-h' }, h('h2', {}, '공개 게시판'), sq ? h('a', { href: href('club', sq.id) }, '모두 보기') : null),
        posts?.childElementCount ? posts : h('p', { class: 'bd-empty' }, '회원 누구나 읽고 쓰는 게시판이에요.'), sq && posts?.childElementCount ? null : action('공개 게시판 열기', openSq, 'btn--block')));
      const rest = mine.filter((r) => r !== sq);
      root.append(h('div', { class: 'd-h' }, h('h2', {}, '내 모임'), h('small', {}, rest.length ? tr('{0}곳').replace('{0}', String(rest.length)) : null)), rest.length ? h('ul', { class: 'talk-list cx-links' }, ...rest.map((r) => {
        const name = str(r.title, 50) || '커뮤니티', top = [avatar(name, undefined, r.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, r.invite ? '초대를 받았어요' : `회원 ${joined(r)}명`))];
        return h('li', {}, r.invite ? h('div', { class: 'talk-row' }, ...top, inviteButton(c, r)) : h('a', { class: 'talk-row', href: href('club', r.id) }, ...top));
      })) : h('section', { class: 'empty-state sheet' }, h('p', { class: 'empty-state__title' }, '아직 들어간 모임이 없어요'), action('모임 찾기', async () => { (await import('./club-find.ts')).openFind(c); }, '')));
      const line = (ic: LucideName, label: string, run: () => unknown) => h('li', {}, h('button', { type: 'button', onclick: () => void Promise.resolve(run()).catch((e: unknown) => toast(e instanceof Error ? e.message : '열지 못했어요', 'err')) }, lucide(ic), h('span', {}, label)));
      root.append(h('ul', { class: 'cx-links' }, line('map-pin', '모임 찾기', async () => { (await import('./club-find.ts')).openFind(c); }), line('user-plus', '모임 만들기', async () => { await (await import('./club-info.ts')).makeClub(c); }),
        [...c.rooms.values()].some((r) => !r.invite && kindOf(r) === 'market') ? line('shopping-cart', '동네 장터 모아 보기', () => { location.hash = '#/market-talk'; }) : null,
        line('at-sign', '받은 아이디로 들어가기', () => {
          const input = field('커뮤니티 아이디 (!로 시작)', 401);
          dialog('받은 커뮤니티', [input, h('p', {}, '가입한 곳은 바로 열고, 아직 초대받지 않은 곳은 가입 신청을 보낼 수 있어요.')], async () => {
            if (!roomId(input.value.trim())) throw new KitError('address', '커뮤니티 아이디를 확인해 주세요.');
            location.hash = href('club', input.value.trim());
          });
        })), ad);
      return [root];
    }
    const r = c.rooms.get(id);
    if (!r) {
      root.append(h('p', {}, '가입 질문과 규칙은 초대를 받은 뒤 확인할 수 있어요. 신청을 지원하지 않으면 운영자에게 초대를 요청해 주세요.'), action('가입 신청 보내기', async () => {
        const note = field('가입 인사', 300);
        dialog('가입 신청', [note], async () => { await knock(c, id, note.value); toast('신청을 보냈어요. 운영자의 초대를 기다려 주세요.'); });
      })); return [root];
    }
    if (r.encrypted || !isSpace(r)) { root.append(h('p', {}, '열 수 없는 커뮤니티예요.')); return [root]; }
    if (r.invite) { root.append(h('h2', {}, raw(str(r.title, 50))), inviteButton(c, r)); return [root]; }
    return home(c, r);
  });
}
