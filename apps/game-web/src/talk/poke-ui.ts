/** 콕 카드(대화방)와 받은 콕 모아 보기 */
import { h, raw, set, toast, tr, locale } from '../ui/dom.ts';
import { blank } from '../ui/blank.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { answered, mutual, pokesIn, readOff, type Poke } from './app/pokes.ts';
import { NUDGE } from './kit/world.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { actBtn, avatar, paint } from './session.ts';
import { hiddenIds, hideForMe } from './unsend.ts';

const nameOf = (r: Room, u: string) => (r.members[u]?.name ?? u).slice(0, 50);
const say = (text: string, ...v: string[]) => raw(v.reduce((s, x, i) => s.replace(`{${i}}`, () => x), tr(text)));
const both = () => h('span', { class: 'pk-both' }, lucide('heart'), '서로 콕 찔렀어요');
const back = (c: MatrixClient, r: Room, from: string, then: () => void = paint) => actBtn('나도 콕 찌르기', 'btn--sm', async () => { await (await import('./nudge.ts')).nudge(c, from, nameOf(r, from), r.id); then(); });
const drop = (id: string, then: () => void = paint) => actBtn('지우기', 'btn--ghost btn--sm', async () => { hideForMe([id]); toast('이 기기에서 지웠어요.'); then(); });

export function pokeCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const me = c.session.userId, all = pokesIn(r.msgs), p = pokesIn([m])[0]; if (!p) return null; const toMe = p.to === me, open = toMe && !answered(all, p) && !all.some((q) => q.from === p.from && q.to === me && q.ts > p.ts); // 단추는 마지막 콕에만
  return h('div', { class: 'pk-card' }, h('p', {}, lucide('pointer'), h('b', {}, p.from === me ? say('{0}님을 콕 찔렀어요', nameOf(r, p.to)) : toMe ? say('{0}님이 나를 콕 찔렀어요', nameOf(r, p.from)) : say('{0}님이 {1}님을 콕 찔렀어요', nameOf(r, p.from), nameOf(r, p.to)))), mutual(all, p) ? both() : null,
    open ? h('div', { class: 'pk-do' }, back(c, r, p.from), drop(p.id)) : null, toMe ? h('button', { type: 'button', class: 'pk-all', onclick: () => openPokes(c) }, '받은 콕 모아 보기') : null);
}
/** 사람마다 마지막 콕 하나씩, 새것부터 */
export function openPokes(c: MatrixClient) {
  const me = c.session.userId, box = h('div', {}), wish = () => readOff(c.account.get(NUDGE)), save = async (v: object) => { await c.setAccount(NUDGE, { ...wish(), ...v }); c.account.set(NUDGE, { ...wish(), ...v }); draw(); };
  function draw() {
    const hid = hiddenIds(), w = wish(), list: { r: Room; p: Poke; all: Poke[] }[] = [], seen = new Set<string>();
    for (const r of c.rooms.values()) if (!r.invite) { const all = pokesIn(r.msgs); for (const p of all) if (p.to === me && !hid.has(p.id) && !w.off.includes(p.from)) list.push({ r, p, all }); }
    list.sort((a, b) => b.p.ts - a.p.ts); const rows = list.filter(({ p }) => !seen.has(p.from) && !!seen.add(p.from)).slice(0, 50), stop = h('input', { type: 'checkbox', checked: w.all }); stop.onchange = () => void save({ all: stop.checked }).catch(() => { stop.checked = !stop.checked; toast('바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.', 'err'); });
    set(box, rows.length ? h('ul', { class: 'pk-list' }, ...rows.map(({ r, p, all }) => h('li', {}, avatar(nameOf(r, p.from), r.members[p.from]?.avatar, p.from), h('div', {}, h('b', {}, raw(nameOf(r, p.from))), h('small', {}, raw(new Date(p.ts).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }))), mutual(all, p) || answered(all, p) ? both() : null,
      h('div', { class: 'pk-do' }, answered(all, p) ? null : back(c, r, p.from, draw), actBtn('지우기', 'btn--ghost btn--sm', async () => { hideForMe(list.filter((x) => x.p.from === p.from).map((x) => x.p.id)); draw(); paint(); }), actBtn('그만 받기', 'btn--ghost btn--sm', async () => { await save({ off: [...new Set([...w.off, p.from])] }); toast(tr('{0}님의 콕을 받지 않아요. 상대에게는 알리지 않아요.').replace('{0}', () => nameOf(r, p.from))); })))))) : blank(() => lucide('pointer'), '받은 콕이 없어요.', '친구 프로필에서 먼저 콕 찔러 보세요.'),
      w.off.length ? actBtn('그만 받기로 한 사람 모두 풀기', 'btn--ghost btn--block', async () => { await save({ off: [] }); toast('다시 콕을 받아요.'); }) : null, h('label', { class: 'talk-check' }, stop, h('span', {}, '아무에게도 콕을 받지 않기')));
  }
  draw(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '받은 콕'), box), { label: '받은 콕', onClose: paint });
}
