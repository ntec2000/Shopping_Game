/** 나누어 내기, 이 방 프로필, 대화방 잠금, 방해 금지 시간, 사진 꾸며 보내기 */
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { isLocked, letIn, lockRoom, QUIET, quietNow, readQuiet, readSplit, share, SPLIT, SPLIT_OK, splitPaid } from './own-data.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { openPinSetup, readVault, unlock } from './pin.ts';
import { actBtn, avatar, jpegBlob, txnId } from './session.ts';

const won = (n: number) => tr(`${fmtNum(n)}원`), here = (r: Room) => Object.keys(r.members).filter((u) => r.members[u]!.membership === 'join'), nameOf = (r: Room, u: string) => r.members[u]?.name ?? u;
/* 나누어 내기 */
export function openSplit(c: MatrixClient, r: Room) {
  const me = c.session.userId, total = h('input', { class: 'inp', inputmode: 'numeric', placeholder: '모두 얼마인가요 (원)', 'aria-label': '모두 얼마인가요 (원)' }), memo = h('input', { class: 'inp', maxlength: 40, placeholder: '무엇인가요 (예: 점심값)', 'aria-label': '무엇인가요 (예: 점심값)' }), each = h('p', { role: 'status' });
  const boxes = here(r).slice(0, 100).map((u) => { const b = h('input', { type: 'checkbox', checked: true }); b.onchange = () => sum(); return { u, b, el: h('label', { class: 'talk-check' }, b, h('span', {}, raw(nameOf(r, u)), u === me ? h('small', {}, ' ', tr('(나)')) : null)) }; });
  const read = () => { const n = Number(total.value.replaceAll(',', '')), who = boxes.filter((x) => x.b.checked).map((x) => x.u); return Number.isInteger(n) && n >= who.length && n <= 100_000_000 && who.length > 1 ? { total: n, memo: memo.value.trim(), who: share(n, who) } : null; }, sum = () => { const x = read(); each.textContent = x ? tr(`한 사람에 ${fmtNum(Math.floor(x.total / Object.keys(x.who).length))}원쯤이에요`) : ''; }; total.oninput = sum;
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '나누어 내기'), total, memo, ...boxes.map((x) => x.el), each, h('p', { class: 'muted' }, '누가 얼마를 낼지 셈하고 표시만 해요. 돈은 앱에서 오가지 않아요.'),
    actBtn('나눠서 보내기', 'btn--block', async () => { const x = read(); if (!x) throw new Error('금액을 적고 두 사람 넘게 골라 주세요.'); await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `${tr('나누어 내기')}: ${x.memo ? `${x.memo} ` : ''}${won(x.total)}`, [SPLIT]: x }, txnId()); m.close(); })), { label: '나누어 내기' });
}
export function splitCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const ok = m.content?.[SPLIT_OK] as { user?: unknown; on?: unknown } | undefined; if (ok && typeof ok.user === 'string') return h('p', { class: 'is-gone' }, raw(`${nameOf(r, ok.user)} · ${tr(ok.on === false ? '보냈다는 표시를 지웠어요' : '돈을 보냈다고 표시했어요')}`));
  const s = m.deleted ? null : readSplit(m.content?.[SPLIT]); if (!s) return null; const me = c.session.userId, paid = splitPaid(m.id, m.sender, s, r.msgs), left = Object.keys(s.who).filter((u) => !paid.has(u)).length;
  const mark = (u: string) => actBtn(paid.has(u) ? '표시 지우기' : u === me ? '보냈어요' : '받았어요', `btn--sm${paid.has(u) ? ' btn--ghost' : ''}`, async () => { await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: tr('나누어 내기 표시'), [SPLIT_OK]: { id: m.id, user: u, on: !paid.has(u) } }, txnId()); });
  return h('div', { class: 'talk-file talk-call' }, h('b', {}, '나누어 내기'), s.memo ? h('span', {}, raw(s.memo)) : null, h('strong', { class: 'num' }, won(s.total)), h('small', {}, left ? tr(`${left}명이 아직이에요`) : '모두 보냈어요'),
    ...Object.entries(s.who).map(([u, n]) => h('div', { class: 'own-split' }, h('span', {}, raw(`${paid.has(u) ? '✅ ' : ''}${nameOf(r, u)}`)), h('span', { class: 'num' }, won(n)), u !== m.sender && (u === me || m.sender === me) ? mark(u) : null)));
}

/* 이 방에서만 쓰는 이름과 사진 */
export function openRoomFace(c: MatrixClient, r: Room) {
  const me = c.session.userId, now = r.members[me], name = h('input', { class: 'inp', maxlength: 30, value: now?.name ?? c.me.name, 'aria-label': '이 방에서 쓸 이름' }), pic = h('div', { class: 'own-face' }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true }); let mxc = now?.avatar ?? '';
  const draw = () => set(pic, avatar(name.value || c.me.name, mxc || undefined, me)); draw(); file.onchange = () => void (async () => { const f = file.files?.[0]; if (!f) return; try { mxc = await c.upload(jpegBlob(await shrinkKeep(f, 512)), 'face.jpg'); draw(); } catch { toast('이 사진은 쓸 수 없어요.', 'err'); } })();
  const save = async (n: string, a?: string) => { await c.setState(r.id, 'm.room.member', { membership: 'join', displayname: n, ...(a ? { avatar_url: a } : {}) }, me); m.close(); toast('이 방의 프로필을 바꿨어요.'); };
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '이 방에서 쓸 프로필'), pic, actBtn('사진 바꾸기', 'btn--ghost', async () => file.click()), file, h('label', { class: 'field' }, '이 방에서 쓸 이름', name), h('p', { class: 'muted' }, '이 방 사람에게만 이렇게 보여요. 내 프로필을 바꾸면 이 방에도 새 프로필이 보이니 그때 다시 정해 주세요.'),
    actBtn('저장', 'btn--block', async () => { const n = name.value.trim(); if (!n) throw new Error('이름을 적어 주세요.'); await save(n, mxc); }), actBtn('내 프로필로 되돌리기', 'btn--ghost btn--block', async () => save(c.me.name, c.me.avatar))), { label: '이 방에서 쓸 프로필' });
}

/* 대화방 잠금: 앱을 여는 PIN을 같이 쓴다 */
export function openLock(c: MatrixClient, r: Room, done: () => void) {
  if (isLocked(r.id)) { lockRoom(r.id, false); toast('대화방 잠금을 풀었어요.'); done(); return; }
  if (!readVault()) { toast('먼저 PIN 6자리를 정해 주세요. 그다음 다시 잠글 수 있어요.'); openPinSetup(c.session, () => {}); return; }
  lockRoom(r.id, true); letIn(r.id); toast('이 기기에서 이 대화방을 열 때 PIN을 물어요.'); done();
}
export function lockBox(id: string, done: () => void): HTMLElement {
  const pin = h('input', { class: 'inp', type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', required: true, 'aria-label': 'PIN 6자리' });
  const f = h('form', { class: 'sheet talk-ask' }, h('h2', {}, '잠긴 대화방이에요'), h('label', { class: 'field' }, 'PIN 6자리', pin), actBtn('열기', 'btn--block', async () => {
    if (!readVault()) throw new Error('PIN이 꺼져 있어요. 설정에서 PIN을 다시 정한 뒤 열어 주세요.');
    const x = await unlock(pin.value); pin.value = ''; if ('session' in x) { letIn(id); done(); return; }
    throw new Error(x.waitMs ? `${Math.ceil(x.waitMs / 60_000)}분 뒤에 다시 해 주세요.` : 'PIN이 맞지 않아요.');
  })); f.onsubmit = (e) => { e.preventDefault(); f.querySelector<HTMLButtonElement>('.btn')!.click(); }; return f;
}

/* 방해 금지 시간. 앱이 닫혀 있을 때 오는 알림은 서비스 워커가 같은 값을 읽어 소리 없이 보인다 */
export function openQuiet(c: MatrixClient) {
  const q = readQuiet(c.account.get(QUIET)), text = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`, min = (s: string) => { const [a, b] = s.split(':').map(Number); return a! * 60 + b!; };
  const on = h('input', { type: 'checkbox', checked: q.on }), from = h('input', { class: 'inp', type: 'time', value: text(q.from), required: true }), to = h('input', { class: 'inp', type: 'time', value: text(q.to), required: true });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '방해 금지 시간'), h('label', { class: 'talk-check' }, on, h('span', {}, '정한 시간에는 소리와 알림을 끄기')), h('label', { class: 'field' }, '시작', from), h('label', { class: 'field' }, '끝', to), h('p', { class: 'muted' }, '메시지는 그대로 와요. 전화는 울려요.'),
    actBtn('저장', 'btn--block', async () => { if (!from.value || !to.value) throw new Error('시간을 골라 주세요.'); const v = { on: on.checked, from: min(from.value), to: min(to.value) }; await c.setAccount(QUIET, v); await tellWorker(v); m.close(); toast(quietNow(v) ? '지금부터 알림을 쉬어요.' : '저장했어요.'); })), { label: '방해 금지 시간' });
}
const tellWorker = async (v: object) => { if (inApp()) void askApp({ do: 'quiet', ...v }); try { await (await caches.open('kkb-set')).put('./quiet', new Response(JSON.stringify(v))); } catch { /* 저장소를 쓸 수 없는 환경: 앱이 열려 있을 때만 */ } };

