/** 초대 코드(talk-api/invite.php): 코드 하나로 가입 허락, 초대한 사람과 친구, 단톡방 들어가기까지 잇는다 */
import { acts, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { heldInvite, holdInvite } from '../ui/access-gate.ts';
import { myRef, withRef } from '../ui/referral.ts';
import { befriend } from './friends.ts';
import { KitError } from './kit/errors.ts';
import { openModal } from '../ui/modal.ts';
import { asking, roomTitle, type MatrixClient, type Room } from './matrix.ts';
import { actBtn, client, message, roomHref, shortId, talkPage } from './session.ts';
import { sure } from '../ui/sure.ts';

interface Code { code: string; by: string; room: string | null; max: number; used: number; until: number; joins: boolean }
interface Used { from: string | null; room: string | null; missed?: boolean; name?: string }
class InviteError extends KitError { readonly status: number; constructor(status: number, say: string) { super('invalid', say); this.status = status; } }

async function invite<T = object>(c: MatrixClient, q: Record<string, unknown>): Promise<T> {
  const r = await fetch('/talk-api/invite.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(q), signal: AbortSignal.timeout(20000) }).catch(() => null);
  const v = await r?.json().catch(() => null) as T & { message?: unknown } | null;
  if (!r?.ok || !v) throw new InviteError(r?.status ?? 0, typeof v?.message === 'string' ? tr(v.message) : '초대 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  return v;
}
/** 써도 되는 계정인지. 톡 서버에 초대 기능을 아직 놓지 않았으면 막지 않는다 */
export const entered = (c: MatrixClient) => invite<{ in: boolean }>(c, { do: 'enter' }).then((x) => x.in, (e: unknown) => { if (e instanceof InviteError && (e.status === 404 || e.status === 503)) return true; throw e; });
/** 내 초대로 들어온 사람(mine)과 나를 초대한 사람(by). 서버에 아직 없으면 빈 목록 */
export const joinedPeople = (c: MatrixClient) => invite<{ people?: unknown }>(c, { do: 'joined' }).then((x) => (Array.isArray(x.people) ? x.people : [])
  .filter((p): p is { id: string; at: number; how: 'mine' | 'by'; name?: string } => typeof p?.id === 'string' && typeof p.at === 'number' && (p.how === 'mine' || p.how === 'by')), (e: unknown) => { if (e instanceof InviteError && (e.status === 404 || e.status === 503 || e.status === 400)) return []; throw e; });
const show = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
/** 연락처 초대 한 번에 쓰는 가입 링크: 보낼 때마다 한 사람용 코드(7일)를 만든다. 코드는 # 뒤라 서버 기록에 남지 않는다. 못 만들면 앱 주소만 */
export async function onceLink(c: MatrixClient): Promise<string> {
  try { const { code, joins } = await invite<{ code: string; joins?: boolean }>(c, { do: 'make', room: null, max: 1, days: 7, once: true }); if (joins === false) toast('지금은 이 링크로 새로 가입할 수 없어요. 이미 까까바톡 회원인 친구만 들어올 수 있어요.', 'err'); return withRef(inviteUrl(code), await myRef()); }
  catch { return `${location.origin}${location.pathname}`; } // 못 만들면 앱 주소만(회원 아이디는 글에 넣지 않는다)
}
export const inviteUrl = (code: string) => `${location.origin}${location.pathname}#/join?c=${code}`;

/** 코드를 쓴다. 잘 되면 기억해 두고, 방에 들어간 뒤 지운다 */
const use = async (c: MatrixClient, code: string) => { const x = await invite<Used>(c, { do: 'use', code }); holdInvite(code); return x; };
const codeInput = () => h('input', { class: 'inp inv-code', maxlength: 12, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', placeholder: 'ABCD-2345', 'aria-label': '초대 코드', value: heldInvite() });

/** 가입 첫 화면에서 코드를 받는다 */
export function codeStep(c: MatrixClient, done: () => void, out: () => Promise<void>): HTMLElement[] {
  const input = codeInput(), go = actBtn('다음', 'btn--block', async () => { if (!input.value.trim()) throw new KitError('invalid', '초대 코드를 적어 주세요.'); const x = await use(c, input.value); if (x.from) await befriend(c, x.from, typeof x.name === 'string' ? x.name : undefined).catch(() => {}); done(); }); // 가입하자마자 초대한 사람과 친구
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
  return [h('p', {}, '지금은 초대받은 분만 쓸 수 있어요. 받은 링크를 눌러 들어왔다면 코드가 이미 적혀 있어요.'), h('label', { class: 'field' }, '초대 코드', input), go,
    h('p', { class: 'muted' }, '코드가 없으면 초대해 준 분에게 링크나 코드를 받아 주세요.'), actBtn('로그아웃', 'btn--ghost btn--block', out)];
}
/** 친구로 더하고 방에 들어간다 */
async function follow(c: MatrixClient, code: string) {
  const x = await use(c, code);
  if (x.from) await befriend(c, x.from, typeof x.name === 'string' ? x.name : undefined);
  if (x.room && c.rooms.get(x.room)?.members[c.session.userId]?.membership !== 'join') await c.join(x.room);
  holdInvite('');
  toast(x.missed ? '이 방에는 지금 들어갈 수 없어요. 초대해 준 분에게 알려 주세요.' : x.room ? '들어왔어요. 대화를 불러오고 있어요.' : '친구로 추가했어요', x.missed ? 'err' : undefined);
  location.hash = x.room ? roomHref(x.room) : '#/friends';
}
/** 초대 링크로 왔을 때 (#/join?c=코드). 모르는 사이 친구나 방이 늘지 않게 한 번 눌러야 들어간다 */
export function joinPage(): Page {
  const input = codeInput(), body = [h('section', { class: 'sheet inv-join' }, h('h1', {}, '초대받으셨어요'), h('p', {}, '들어가면 초대한 분과 친구가 되고, 함께 쓰는 단톡방이 바로 열려요.'), h('label', { class: 'field' }, '초대 코드', input),
    acts(actBtn('들어가기', 'btn--block', async () => { if (!input.value.trim()) throw new KitError('invalid', '초대 코드를 적어 주세요.'); await follow(client!, input.value); }),
    actBtn('나중에', 'btn--ghost btn--block', async () => { holdInvite(''); location.hash = '#/talk'; })))];
  return talkPage('초대', () => body);
}
/** 아직 들어가지 않은 방에서: 코드로 들어가기 */
export const codeEntry = (c: MatrixClient) => { const input = codeInput(); return [h('label', { class: 'field' }, '초대 코드', input), actBtn('코드로 들어가기', 'btn--ghost btn--block', async () => { if (!input.value.trim()) throw new KitError('invalid', '초대 코드를 적어 주세요.'); await follow(c, input.value); })]; };

/** 코드 만들기와 목록. rooms에서 고르게 하고, 하나뿐이면(방 안에서 열면) 그 방 것만 */
export function codeBox(c: MatrixClient, rooms: readonly Room[], admin: boolean): HTMLElement {
  const only = admin ? null : rooms[0]!, me = c.session.userId, opt = (v: string | number, t: string | Node) => h('option', { value: String(v) }, t);
  const room = h('select', { class: 'inp' }, opt('', '방 없이 가입만'), ...rooms.map((r) => opt(r.id, raw(roomTitle(r, me)))));
  const max = h('select', { class: 'inp' }, ...[1, 10, 50, 300, 1000, 2000].map((n) => opt(n, `${n}명`))), days = h('select', { class: 'inp' }, ...[1, 7, 30].map((n) => opt(n, `${n}일`)));
  max.value = '50'; days.value = '7'; if (admin && rooms[0]) room.value = rooms[0].id;
  const list = h('ul', { class: 'gd-devices' }), box = h('div', { class: 'inv-box' }); let ref = ''; void myRef().then((x) => { ref = x; void load(); });
  const row = (x: Code) => {
    const url = withRef(inviteUrl(x.code), ref), r = x.room ? c.rooms.get(x.room) : null;
    return h('li', { class: 'adm-row' }, h('b', { class: 'inv-code num' }, raw(show(x.code))),
      h('small', {}, raw([x.room ? r ? roomTitle(r, me) : tr('내가 없는 방') : tr('방 없이 가입만'), tr('{0}명 중 {1}명 들어옴').replace('{0}', String(x.max)).replace('{1}', String(x.used)), tr('{0}까지').replace('{0}', new Date(x.until * 1000).toLocaleDateString(locale()))].join(' · '))),
      x.joins ? null : h('small', {}, '이미 가입한 사람만 쓸 수 있어요'),
      h('div', { class: 'adm-acts' }, actBtn('링크 복사', 'btn--sm', async () => { await navigator.clipboard.writeText(url); toast('링크를 복사했어요.'); }),
        typeof navigator.share === 'function' ? actBtn('보내기', 'btn--ghost btn--sm', async () => { try { await navigator.share({ title: tr('까까바톡 초대'), url }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; } }) : null,
        actBtn('지우기', 'btn--ghost btn--sm', async () => { if (!await sure(tr('이 코드를 지울까요? 이미 들어온 사람은 그대로 있어요.'))) return; await invite(c, { do: 'stop', code: x.code }); await load(); })));
  };
  const load = async () => {
    try { const { codes } = await invite<{ codes: Code[] }>(c, { do: 'list', ...(only && { room: only.id }) }); set(list, ...codes.map(row)); }
    catch (e) { set(list, h('li', { role: 'alert' }, message(e))); }
  };
  set(box, admin ? h('label', { class: 'field' }, '들어갈 단톡방', room) : null, h('div', { class: 'inv-two' }, h('label', { class: 'field' }, '몇 명까지', max), h('label', { class: 'field' }, '며칠 동안', days)),
    actBtn('초대 코드 만들기', 'btn--block', async () => { await invite(c, { do: 'make', room: only?.id ?? (room.value || null), max: Number(max.value), days: Number(days.value) }); toast('초대 코드를 만들었어요.'); await load(); }), list);
  void load(); return box;
}
/** 방에 들어가기를 신청한 사람을 받거나 거절한다 */
export function openAsking(c: MatrixClient, room: Room) {
  const box = h('div', {}), draw = () => {
    const r = c.rooms.get(room.id) ?? room, l = asking(r);
    set(box, l.length ? h('ul', { class: 'gd-devices' }, ...l.map((u) => h('li', { class: 'adm-row' }, h('b', {}, raw(r.members[u]!.name)), h('small', {}, raw(shortId(u, c.session.userId))), h('div', { class: 'adm-acts' },
      actBtn('받아 주기', 'btn--sm', () => c.invite(r.id, u)), actBtn('거절', 'btn--ghost btn--sm', () => c.kick(r.id, u)))))) : h('p', { class: 'muted' }, '기다리는 사람이 없어요.'));
  };
  draw(); addEventListener('kkb-talk', draw);
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '들어가기를 신청한 사람'), box), { label: '들어가기를 신청한 사람', onClose: () => removeEventListener('kkb-talk', draw) });
}
