import '../club.css';
import { h, set, toast, raw } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { adTop } from '../ui/ads.ts';
import { avatar, talkPage, actBtn, txnId, jpegBlob, dataUrl } from '../talk/session.ts';
import { isSpace, isChat, KIND, stateOf, statesOf, MatrixError, type MatrixClient, type Room } from '../talk/matrix.ts';
import { communitySpace } from '../talk/kit/community.ts';
import { KitError } from '../talk/kit/errors.ts';
import { can } from '../talk/kit/groups.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { ONBOARD, onboardSetup, joinAnswer, MEMBER_CARD, memberCard, findMembers, activityScore, autoBadges, autoMod } from '../talk/app/community2.ts';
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
export const field = (label: string, max = 200, long = false) => long ? h('textarea', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: max, rows: 5 }) : h('input', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: max });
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
export function safeText(r: Room, me: string, text: string) {
  const bad = bannedWord(text); if (bad || WAGER.test(text)) throw new KitError('invalid', '쓸 수 없는 말이 있어요.');
  const clean = maskPii(text).text;
  const check = spamCheck(r.msgs.filter((m) => m.sender === me).map((m) => ({ at: m.ts, text: m.body })), clean, Date.now());
  if (!check.ok) throw new KitError('wait', '잠시 뒤에 다시 올려 주세요.');
  const mod = autoMod({ minAccountDays: 0, minScore: -5, blockLinks: true, words: [] }, clean, 0, activityScore(events(r), me), power(r, me));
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

async function accept(c: MatrixClient, r: Room) {
  if (r.invite && !r.state.has(`${ONBOARD}|`)) { // 초대장에는 규칙이 없다. 들어간 뒤 규칙 확인을 받아야 게시판이 열린다
    await c.join(r.id); toast(isSpace(r) ? '들어왔어요. 가입 규칙을 확인해 주세요.' : '초대를 받았어요.'); return;
  }
  const raw = stateOf(r, ONBOARD), o = onboardSetup(strings(raw.rules, 10), strings(raw.questions, 3), strings(raw.interests, 30));
  const yes = h('input', { type: 'checkbox', 'aria-label': '규칙에 동의합니다' });
  const answers = o.questions.map((q) => field(q, 300));
  dialog('가입하기', [...o.rules.map((x) => h('p', {}, x)), h('label', {}, yes, '규칙에 동의합니다'), ...answers], async () => {
    const a = joinAnswer(o, yes.checked, answers.map((x) => x.value), []);
    await c.join(r.id);
    if (isSpace(r)) { await c.event(r.id, ONBOARD, a, txnId()); await c.setAccount(ONBOARD, { agreed: true }, r.id); }
    toast('가입했어요. 게시판 초대도 수락해 주세요.');
  });
}
export function inviteButton(c: MatrixClient, r: Room) {
  return action('초대 수락', () => accept(c, r));
}
async function addBoard(c: MatrixClient, space: string, name: string, kind: 'board' | 'market') {
  const server = c.session.userId.split(':').slice(1).join(':');
  const child = await c.create({ name: name.trim().slice(0, 60), preset: 'private_chat', initial_state: [kindState(kind), { type: 'm.space.parent', state_key: space, content: { via: [server], canonical: true } }], power_level_content_override: { users: { [c.session.userId]: 100 }, events_default: 0, state_default: 50, redact: 50 } });
  await c.setState(space, 'm.space.child', { via: [server], order: kind }, child);
  for (const [who, member] of Object.entries(c.rooms.get(space)?.members ?? {})) if (who !== c.session.userId && member.membership === 'join') await c.invite(child, who);
}
export function clubPage(id?: string) {
  const query = field('회원 소개 찾기', 30), membersBox = panel(), ad = adTop(3);
  return talkPage('커뮤니티', (c) => {
    const root = h('div', { class: 'club' });
    if (!id) {
      const mine = [...c.rooms.values()].filter((r) => isSpace(r) && !r.encrypted), joined = (r: Room) => Object.values(r.members).filter((m) => m.membership === 'join').length;
      root.append(ad, mine.length ? h('ul', { class: 'talk-list' }, ...mine.map((r) => {
        const name = str(r.title, 50) || '커뮤니티', top = [avatar(name, undefined, r.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, r.invite ? '초대를 받았어요' : `회원 ${joined(r)}명`))];
        return h('li', {}, r.invite ? h('div', { class: 'talk-row' }, ...top, inviteButton(c, r)) : h('a', { class: 'talk-row', href: href('club', r.id) }, ...top));
      })) : h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 들어간 커뮤니티가 없어요'), h('p', {}, '초대를 받거나 전달받은 커뮤니티 아이디로 들어가요. 공개 검색은 제공하지 않아요.')));
      root.append(action('커뮤니티 만들기', async () => {
        const name = field('커뮤니티 이름', 50), rules = field('규칙 (한 줄에 하나)', 2000, true), questions = field('가입 질문 (최대 3줄)', 300, true);
        dialog('커뮤니티 만들기', [name, rules, questions], async () => {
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
          for (const [kind, label] of [['board', '게시판'], ['market', '장터']] as const) {
            await addBoard(c, space, `${name.value.trim()} ${label}`, kind);
          }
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
    root.append(link('커뮤니티 목록', '#/club'));
    if (!r) {
      root.append(h('p', {}, '가입 질문과 규칙은 초대를 받은 뒤 확인할 수 있어요. 신청을 지원하지 않으면 운영자에게 초대를 요청해 주세요.'), action('가입 신청 보내기', async () => {
        const note = field('가입 인사', 300);
        dialog('가입 신청', [note], async () => { await knock(c, id, note.value); toast('신청을 보냈어요. 운영자의 초대를 기다려 주세요.'); });
      })); return [root];
    }
    if (r.encrypted || !isSpace(r)) { root.append(h('p', {}, '열 수 없는 커뮤니티예요.')); return [root]; }
    root.append(h('h2', {}, raw(str(r.title, 50))), h('p', {}, r.id));
    if (r.invite) { root.append(inviteButton(c, r)); return [root]; }
    root.append(action('가입 규칙 확인', () => accept(c, r)));
    const children = statesOf(r, 'm.space.child').filter((x) => roomId(x.state_key) && strings(x.content.via).length);
    if (can('settings', power(r, c.session.userId))) root.append(action('게시판 추가', async () => {
      const name = field('게시판 이름', 60), kind = h('select', { 'aria-label': '게시판 종류' }, h('option', { value: 'board' }, '게시판'), h('option', { value: 'market' }, '장터'));
      dialog('게시판 추가', [name, kind], async () => { if (!name.value.trim()) throw new KitError('required', '이름을 넣어 주세요.'); await addBoard(c, r.id, name.value, kind.value === 'market' ? 'market' : 'board'); });
    }));
    for (const ch of children) {
      const child = c.rooms.get(ch.state_key); if (child?.encrypted) continue;
      root.append(panel(child ? link(str(child.title, 80) || '게시판', href('board', child.id)) : h('p', {}, `게시판 초대가 필요해요: ${ch.state_key}`)));
    }
    if (can('settings', power(r, c.session.userId))) root.append(action('회원 초대', async () => {
      const input = field('회원 아이디 (@로 시작)', 401);
      dialog('회원 초대', [input], async () => {
        const who = input.value.trim(); if (!userId(who)) throw new KitError('address', '회원 아이디를 확인해 주세요.');
        await c.invite(r.id, who); for (const child of children) await c.invite(child.state_key, who);
        toast('초대를 보냈어요.');
      });
    }));
    if (can('settings', power(r, c.session.userId))) for (const [who, member] of Object.entries(r.members)) if (member.membership === 'knock') {
      root.append(panel(h('p', {}, `${str(member.name, 80) || who}님의 가입 신청`), h('p', {}, raw(str(stateOf(r, 'm.room.member', who).reason, 300))), action('신청자 초대', async () => { await c.invite(r.id, who); for (const child of children) await c.invite(child.state_key, who); })));
    }
    root.append(action('내 소개 쓰기', async () => {
      const intro = field('소개', 120), interests = field('관심사 (쉼표로 구분)', 170), listed = h('input', { type: 'checkbox', 'aria-label': '회원 찾기에 표시' });
      dialog('내 소개', [intro, interests, h('label', {}, listed, '회원 찾기에 표시')], async () => { await c.event(r.id, MEMBER_CARD, memberCard(safeText(r, c.session.userId, intro.value), interests.value.split(','), listed.checked), txnId()); });
    }));
    const cards = new Map<string, ReturnType<typeof memberCard> & { user: string }>();
    for (const e of events(r).filter((e) => e.type === MEMBER_CARD && !e.redacted).sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
      if (r.members[e.sender]?.membership !== 'join') continue;
      cards.set(e.sender, { ...memberCard(str(e.content.intro, 120), strings(e.content.interests, 10), e.content.listed === true), user: e.sender });
    }
    const all = children.flatMap((ch) => { const child = c.rooms.get(ch.state_key); return child && !child.encrypted && !child.invite ? events(child) : []; });
    const show = () => set(membersBox, ...findMembers([...cards.values()], { text: query.value }).map((m) => {
      const own = all.filter((e) => e.sender === m.user && !e.redacted && Date.now() - e.origin_server_ts < 30 * 86400000 && e.type === 'm.room.message');
      const joined = r.state.get(`m.room.member|${m.user}`)?.origin_server_ts;
      const badges = joined ? autoBadges(joined, own.length, own.filter((e) => { const rel = record(e.content['m.relates_to']); return rel.rel_type === 'm.thread' && all.some((p) => p.event_id === rel.event_id && p.sender !== m.user); }).length, Date.now()) : [];
      return panel(h('b', {}, raw(str(r.members[m.user]?.name, 80) || m.user)), h('p', {}, raw(m.intro)), h('small', {}, `${m.interests.join(' · ')} · 활동 ${activityScore(all, m.user)} · ${badges.join(' ')}`));
    }));
    query.oninput = show; show(); root.append(query, membersBox, h('p', {}, '활동 점수와 배지는 불러온 글 기준이에요. 포인트나 보상으로 바뀌지 않아요.'));
    return [root];
  });
}
