/** 경매 긴급 호출: 친구와 단체방에 경매 카드를 보낸다. 받는 사람은 설정에서 알림을 끌 수 있다 */
import '../gift.css';
import { h, raw, toast, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { friendsOf } from './friends.ts';
import { isChat, others, roomTitle, twins, type Msg } from './matrix.ts';
import { contacts } from './new-chat.ts';
import { actBtn, avatar, client, txnId } from './session.ts';
import { readSummon, SUMMON, SUMMON_MAX, summonContent, summonUsed, summonWrong, type Summon } from './summon-data.ts';

const hm = () => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' });
export function openSummon(s: Summon) {
  const c = client; if (!c) { toast('톡에 로그인하면 친구를 부를 수 있어요.'); return; }
  const bad = summonWrong(c.account.get(SUMMON), s, Date.now()); if (bad) { toast(bad, 'err'); return; }
  const me = c.session.userId, friends = friendsOf(c).friends;
  const list = [...contacts(c).filter((x) => friends[x.id]).map((x) => ({ name: x.name, face: avatar(x.name, x.avatar, x.id), room: () => c.openDm(x.id) })),
    ...[...c.rooms.values()].filter((r) => isChat(r) && !r.invite && !r.encrypted && (r.title || others(r, me).length > 1) && twins(c.rooms, r, me)[0] === r).map((r) => ({ name: roomTitle(r, me), face: avatar(roomTitle(r, me), undefined, r.id), room: async () => r.id }))]
    .map((x) => ({ ...x, box: h('input', { type: 'checkbox' }), txn: txnId(), sent: false }));
  if (!list.length) { toast('부를 친구가 아직 없어요. 톡에서 친구를 추가해 주세요.'); return; }
  const picked = () => list.filter((x) => x.box.checked); let counted = false;
  const go = actBtn('긴급 호출 보내기', 'btn--block', async () => {
    const now = Date.now(); if (s.at <= now) throw new Error('이미 시간이 지난 경매예요.');
    if (!counted) { const v = c.account.get(SUMMON), no = summonWrong(v, s, now); if (no) throw new Error(no); await c.setAccount(SUMMON, summonUsed(v, s, now)); counted = true; }
    for (const x of picked()) if (!x.sent) { await c.event(await x.room(), 'm.room.message', summonContent(s), x.txn); x.sent = true; } // 중간에 끊겨도 보낸 곳에는 다시 보내지 않는다
    m.close(); toast(`${picked().length}곳에 긴급 호출을 보냈어요.`);
  });
  const update = () => { const n = picked().length; go.disabled = !n; list.forEach((x) => { x.box.disabled = !x.box.checked && n >= SUMMON_MAX; }); };
  list.forEach((x) => x.box.addEventListener('change', update));
  const m = openModal(h('section', { class: 'sheet talk-ask talk-pick' }, h('h2', {}, '긴급 호출'), h('p', { class: 'talk-quote' }, raw(s.title)),
    h('ul', { class: 'talk-list talk-people' }, ...list.map((x) => h('li', {}, h('label', { class: 'talk-row' }, x.face, h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name))), x.box)))),
    h('small', { class: 'muted' }, '한 번에 5곳, 하루 3번까지 부를 수 있어요. 같은 경매는 한 번만 부를 수 있어요.'), go), { label: '긴급 호출' });
  update();
}

export function summonCard(m: Msg): HTMLElement | null {
  const s = m.deleted ? null : readSummon(m.content); if (!s) return null;
  const live = s.kind === 'live', over = Date.now() > s.at + (live ? 600_000 : 0); // 내림 경매는 시작한 뒤에도 잠시 이어진다
  return h('div', { class: 'talk-file gift-card', 'data-kind': 'summon' }, h('span', { 'aria-hidden': 'true' }, '🚨'), h('b', {}, '경매 긴급 호출'), h('p', {}, raw(s.title)),
    h('small', {}, over ? '끝난 경매예요' : `${hm().format(new Date(s.at))} ${live ? '시작' : '마감'}`), over ? null : h('a', { class: 'btn btn--sm', href: s.route }, '경매 보러 가기'));
}
