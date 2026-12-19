import '../club.css';
import { h, toast, raw } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { adTop } from '../ui/ads.ts';
import { avatar, talkPage, actBtn, txnId, jpegBlob, dataUrl } from '../talk/session.ts';
import { isSpace, isChat, KIND, stateOf, statesOf, MatrixError, type MatrixClient, type Room } from '../talk/matrix.ts';
import { communitySpace } from '../talk/kit/community.ts';
import { KitError } from '../talk/kit/errors.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { ONBOARD, onboardSetup, joinAnswer, MEMBER_CARD, activityScore, autoMod, CHANNEL, channelMeta, type ChannelKind } from '../talk/app/community2.ts';
import { clubHome } from './club-home.ts';
import { bannedWord, maskPii, spamCheck, WAGER } from '../talk/app/safety.ts';

export const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const str = (v: unknown, max = 200) => typeof v === 'string' ? v.slice(0, max) : '';
export const strings = (v: unknown, max = 20) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 200).slice(0, max) : [];
export const roomId = (v: string) => /^![^\s/#?]{1,200}:[^\s/#?]{1,200}$/.test(v);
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
export function action(label: string, fn: () => Promise<unknown>) {
  return actBtn(label, 'btn--ghost', async () => { try { return await fn(); } catch (e) { if (e instanceof KitError) { toast(e.message, 'err'); return; } throw e; } });
}
export function dialog(title: string, fields: HTMLElement[], run: () => Promise<unknown>) {
  const save = action('확인', async () => { await run(); modal.close(); });
  const modal = openModal(h('div', { class: 'club' }, h('h2', {}, title), ...fields, save), { label: title });
}
export function confirmAction(text: string, run: () => Promise<unknown>) { dialog('다시 확인해 주세요', [h('p', {}, text)], run); }
export function power(r: Room, id: string) {
  const p = stateOf(r, 'm.room.power_levels'), n = record(p.users)[id] ?? p.users_default;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}
export function events(r: Room): TEvent[] {
  return [...r.msgs.map((m) => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: record(m.content), redacted: m.deleted })), ...r.extra]
    .filter((e) => typeof e.event_id === 'string' && e.event_id.length <= 512 && userId(e.sender) && Number.isSafeInteger(e.origin_server_ts) && e.origin_server_ts >= 0 && e.origin_server_ts <= Date.now() + 60000 && e.content && typeof e.content === 'object');
}
export function clubGate(c: MatrixClient, r: Room): HTMLElement | null {
  const parent = statesOf(r, 'm.space.parent').find((e) => roomId(e.state_key) && e.content.canonical === true);
  if (!parent) return null;
  const space = c.rooms.get(parent.state_key), me = c.session.userId;
  if (space && !space.invite && !space.encrypted && (power(space, me) >= 50 || space.mine.get(ONBOARD)?.agreed === true || events(space).some((e) => !e.redacted && e.type === ONBOARD && e.sender === me && typeof e.content.reason === 'string' && (() => { try { return record(JSON.parse(str(e.content.reason, 1500))).agreed === true; } catch { return false; } })()))) return null;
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
  const mod = autoMod({ minAccountDays: 0, minScore: -5, blockLinks: rule.blockLinks !== false, words: strings(rule.words, 50) }, clean, 0, activityScore(events(r), me), power(r, me));
  if (mod.action !== 'ok') throw new KitError('invalid', '링크나 제한된 내용을 빼고 올려 주세요.');
  return clean;
}
export function photoInput() { return h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '사진 첨부 (최대 10장)', multiple: true }); }
export async function uploadPhotos(c: MatrixClient, r: Room, input: HTMLInputElement) {
  if (r.encrypted || r.invite) throw new KitError('invalid', '이 방에는 사진을 올릴 수 없어요.');
  const files = [...(input.files ?? [])]; if (files.length > 10) throw new KitError('limit', '사진은 10장까지예요.');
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
    await c.join(r.id); toast(isSpace(r) ? '들어왔어요. 가입 규칙을 확인해 주세요.' : '초대를 받았어요.'); return;
  }
  const info = stateOf(r, ONBOARD), o = onboardSetup(strings(info.rules, 10), strings(info.questions, 3), strings(info.interests, 30));
  const yes = h('input', { type: 'checkbox', 'aria-label': '규칙에 동의합니다' });
  const answers = o.questions.map((q) => field(q, 300));
  const picks = o.interests.map((x) => ({ x, el: h('input', { type: 'checkbox', 'aria-label': x }) }));
  dialog('가입하기', [...o.rules.map((x) => h('p', {}, raw(x))), h('label', {}, yes, '규칙에 동의합니다'), ...answers, ...(picks.length ? [h('p', {}, '관심사를 골라 주세요 (선택)'), h('div', { class: 'bd-pick' }, ...picks.map((p) => h('label', {}, p.el, raw(p.x))))] : [])], async () => {
    const a = joinAnswer(o, yes.checked, answers.map((x) => x.value), picks.filter((p) => p.el.checked).map((p) => p.x));
    await c.join(r.id);
    if (isSpace(r)) { await c.event(r.id, ONBOARD, a, txnId()); await c.setAccount(ONBOARD, { agreed: true }, r.id); }
    toast('가입했어요.');
  });
}
export function inviteButton(c: MatrixClient, r: Room) {
  return action('초대 수락', () => accept(c, r));
}
export async function addBoard(c: MatrixClient, space: string, name: string, kind: 'board' | 'market', meta = channelMeta(kind === 'market' ? 'market' : 'text')) {
  const server = c.session.userId.split(':').slice(1).join(':');
  const child = await c.create({ name: name.trim().slice(0, 60), preset: 'private_chat', initial_state: [kindState(kind), { type: CHANNEL, state_key: '', content: meta }, { type: 'm.space.parent', state_key: space, content: { via: [server], canonical: true } }], power_level_content_override: { users: { [c.session.userId]: 100 }, events_default: 0, state_default: 50, redact: 50 } });
  await c.setState(space, 'm.space.child', { via: [server], order: kind }, child);
  for (const [who, member] of Object.entries(c.rooms.get(space)?.members ?? {})) if (who !== c.session.userId && member.membership === 'join' && power(c.rooms.get(space)!, who) >= meta.minRole) await c.invite(child, who);
}
/** 모임 종류마다 처음 만들어 주는 게시판 */
const SHAPES: { name: string; boards: [ChannelKind, string, string[]?][] }[] = [
  { name: '친목 모임', boards: [['text', '자유 게시판'], ['notice', '공지'], ['market', '나눔 장터']] },
  { name: '동네 이웃', boards: [['forum', '동네 소식', ['분실물', '추천 가게', '안전 알림', '자유']], ['notice', '공지'], ['market', '동네 장터']] },
  { name: '운동', boards: [['forum', '운동 기록', ['인증', '질문', '대회']], ['notice', '공지']] },
  { name: '공부', boards: [['forum', '공부 기록', ['인증', '질문', '자료']], ['notice', '공지']] },
  { name: '가족', boards: [['text', '우리 가족 소식']] },
  { name: '팬 모임', boards: [['forum', '팬 게시판', ['소식', '사진', '후기']], ['notice', '공지'], ['market', '교환 장터']] },
  { name: '학교·반', boards: [['notice', '알림장'], ['text', '반 게시판']] },
];
export function clubPage(id?: string) {
  const ad = adTop(3), home = clubHome();
  return talkPage('커뮤니티', (c) => {
    const root = h('div', { class: 'club' });
    if (!id) {
      const mine = [...c.rooms.values()].filter((r) => isSpace(r) && !r.encrypted), joined = (r: Room) => Object.values(r.members).filter((m) => m.membership === 'join').length;
      root.append(ad, mine.length ? h('ul', { class: 'talk-list' }, ...mine.map((r) => {
        const name = str(r.title, 50) || '커뮤니티', top = [avatar(name, undefined, r.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, r.invite ? '초대를 받았어요' : `회원 ${joined(r)}명`))];
        return h('li', {}, r.invite ? h('div', { class: 'talk-row' }, ...top, inviteButton(c, r)) : h('a', { class: 'talk-row', href: href('club', r.id) }, ...top));
      })) : h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 들어간 커뮤니티가 없어요'), h('p', {}, '초대를 받거나 전달받은 커뮤니티 아이디로 들어가요. 공개 검색은 제공하지 않아요.')));
      root.append(action('커뮤니티 만들기', async () => {
        const shape = h('select', { 'aria-label': '모임 종류' }, ...SHAPES.map((x, i) => h('option', { value: i }, x.name)));
        const name = field('커뮤니티 이름', 50), rules = field('규칙 (한 줄에 하나)', 2000, true), questions = field('가입 질문 (최대 3줄)', 300, true);
        dialog('커뮤니티 만들기', [name, shape, rules, questions], async () => {
          const setup = communitySpace(name.value, c.session.userId, c.session.userId.split(':').slice(1).join(':'));
          const onboarding = onboardSetup(rules.value.split('\n'), questions.value.split('\n'), []);
          const request = { ...setup.space, initial_state: [...setup.space.initial_state, { type: ONBOARD, state_key: '', content: onboarding }], power_level_content_override: { ...setup.space.power_level_content_override, events: { [MEMBER_CARD]: 0, [ONBOARD]: 0 } } };
          let space: string;
          try { space = await c.create(request); }
          catch (e) {
            if (!(e instanceof MatrixError) || !['M_UNSUPPORTED_ROOM_VERSION', 'M_INVALID_PARAM'].includes(e.code)) throw e;
            space = await c.create({ ...request, initial_state: request.initial_state.map((x) => x.type === 'm.room.join_rules' ? { ...x, content: { join_rule: 'invite' } } : x) });
            toast('이 서버에서는 초대로만 가입할 수 있어요.');
          }
          location.hash = href('club', space);
          for (const [kind, label, tags] of (SHAPES[Number(shape.value) || 0] ?? SHAPES[0]!).boards) await addBoard(c, space, label, kind === 'market' ? 'market' : 'board', channelMeta(kind, 0, tags));
        });
      }), action('받은 아이디로 들어가기', async () => {
        const input = field('커뮤니티 아이디 (!로 시작)', 401);
        dialog('받은 커뮤니티', [input, h('p', {}, '가입한 곳은 바로 열고, 아직 초대받지 않은 곳은 가입 신청을 보낼 수 있어요.')], async () => {
          if (!roomId(input.value.trim())) throw new KitError('address', '커뮤니티 아이디를 확인해 주세요.');
          location.hash = href('club', input.value.trim());
        });
      }));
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
