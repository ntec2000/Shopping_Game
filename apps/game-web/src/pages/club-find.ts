/** 모임 찾기: 모임장이 "모임 찾기에 보이기"를 켠 모임만 톡 서버의 공개 목록에 나온다. 들어가려면 신청하고 운영진이 받아 줘야 한다 */
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { avatar } from '../talk/session.ts';
import { isSpace, MatrixError, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { CLUB, listText, readClub } from '../talk/app/club3.ts';
import { REASONS } from '../talk/room-tools.ts';
import { KitError } from '../talk/kit/errors.ts';
import { action, confirmAction, dialog, field, href, knock, link, record, roomId, str } from './club.ts';

export function openFind(c: MatrixClient) {
  const input = field('모임 이름이나 동네', 50), out = h('div', { class: 'club', role: 'status' }); let turn = 0;
  const load = async (since = '') => {
    const mine = ++turn, r = record(await c.call('POST', '/publicRooms', { limit: 20, ...(since && { since }), filter: { room_types: ['m.space'], ...(input.value.trim() && { generic_search_term: input.value.trim() }) } }));
    if (mine !== turn) return; // 그 사이 다시 찾았다
    const found = (Array.isArray(r.chunk) ? r.chunk : []).map(record).filter((x) => roomId(str(x.room_id, 401))), next = str(r.next_batch, 500);
    if (!since) set(out, found.length ? '' : h('p', {}, '찾은 모임이 없어요. 다른 말로 찾거나 모임을 직접 만들어 보세요.'));
    out.append(...found.map((x) => {
      const id = str(x.room_id, 401), name = str(x.name, 50) || '모임', n = Number(x.num_joined_members) || 0, joined = c.rooms.get(id), done = h('small', {}, '가입을 신청했어요. 운영진이 받아 주면 초대가 와요.');
      const ask = action('가입 신청', async () => { const note = field('가입 인사', 300); dialog('가입 신청', [note], async () => { await knock(c, id, note.value); ask.replaceWith(done); }); });
      return h('section', { class: 'club-panel' }, h('div', { class: 'talk-row' }, avatar(name, str(x.avatar_url, 300) || undefined, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, `회원 ${n}명`))),
        str(x.topic, 500) ? h('p', {}, raw(str(x.topic, 500))) : null, ...(joined ? [link(joined.invite ? '초대 확인하기' : '들어가기', href('club', joined.invite ? '' : id))] : [ask, action('신고', async () => reportClub(c, id, name))]));
    }));
    if (next) { const more = action('더 보기', async () => { more.remove(); await load(next); }); out.append(more); }
  };
  const go = action('찾기', () => load(), 'btn--primary');
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
  const m = openModal(h('div', { class: 'club' }, h('h2', {}, '모임 찾기'), input, go, out), { label: '모임 찾기' });
  out.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) m.close(); });
  go.click();
}
export function reportClub(c: MatrixClient, id: string, name: string) {
  const why = h('select', { 'aria-label': '이유' }, ...REASONS.map(([v, label]) => h('option', { value: v }, label)));
  dialog('모임 신고', [h('p', {}, raw(name)), h('label', {}, '이유', why), h('p', {}, '서로 다른 세 사람이 신고하면 모임 찾기에서 먼저 내려가고, 관리자가 확인해요.')], async () => {
    const r = await fetch('/talk-api/room-report.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId: id, reason: why.value }), signal: AbortSignal.timeout(15000) });
    const { code } = record(await r.json().catch(() => ({})));
    if (!r.ok) throw new KitError('invalid', code === 'NOT_LISTED' ? '이제 모임 찾기에 없는 모임이에요.' : code === 'RATE_LIMITED' ? '너무 자주 시도했어요. 잠시 뒤에 다시 해 주세요.' : r.status === 404 || r.status === 503 ? '톡 서버에서 모임 신고를 아직 열지 않았어요.' : '신고를 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
    toast('신고했어요');
  });
}
/** 모임장이 공개 목록에 올리고 내린다 */
export async function openListing(c: MatrixClient, r: Room) {
  if (!isSpace(r)) return;
  const path = `/directory/list/room/${encodeURIComponent(r.id)}`, on = (await c.call<{ visibility?: string }>('GET', path)).visibility === 'public';
  if (on) { confirmAction('모임 찾기에서 내릴까요? 지금 회원은 그대로 있어요.', async () => { await c.call('PUT', path, { visibility: 'private' }); await c.setState(r.id, 'm.room.topic', { topic: '' }); toast('이제 모임 찾기에 나오지 않아요.'); }); return; }
  const text = listText(readClub(stateOf(r, CLUB)));
  dialog('모임 찾기에 보이기', [h('p', {}, '로그인한 모든 사람에게 모임 이름, 사진, 회원 수와 아래 소개가 보여요. 글과 회원 이름은 보이지 않아요.'), h('p', { class: 'club-body' }, raw(text)), h('p', {}, '들어오려면 신청하고 운영진이 받아 줘야 해요.')], async () => {
    if (stateOf(r, 'm.room.join_rules').join_rule !== 'knock') await c.setState(r.id, 'm.room.join_rules', { join_rule: 'knock' });
    try { await c.call('PUT', path, { visibility: 'public' }); }
    catch (e) { if (e instanceof MatrixError && e.status === 403) throw new KitError('invalid', '톡 서버에서 모임 찾기를 아직 열지 않았어요.'); throw e; }
    await c.setState(r.id, 'm.room.topic', { topic: text }); toast('이제 모임 찾기에 나와요.');
  });
}
