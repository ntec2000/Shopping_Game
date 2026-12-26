/** 기념일: 내가 적은 날, 생일을 공개한 친구, 내가 가입한 모임의 창립일. 축하 카드도 여기서 쓴다 */
import { datePick } from '../ui/date-pick.ts';
import { acts, h, locale, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { icPlus, iconBtn } from '../talk/menu-ui.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, client, paint, talkPage } from '../talk/session.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { ANNIV, dayCount, KINDS, putAnniv, readAnnivs, upcoming, type Anniv, type AnnivKind, type Design } from '../talk/app/anniv.ts';
import { friendDays, loadFriends } from '../talk/anniv-watch.ts';
import { celebrate, writeCard } from '../talk/cheer.ts';
import { friendsOf } from '../talk/friends.ts';
import { morning } from '../talk/app/later.ts';
import { kindTpl } from '../talk/app/greet.ts';
import { cardState } from '../talk/card-state.ts';
import { queue, type Queued } from '../talk/later.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { whenText } from '../ui/when-pick.ts';
import { undo } from '../ui/alive.ts';

const ART: Record<AnnivKind, Design> = { couple: 'heart', wedding: 'ring', baby: 'baby', birthday: 'cake', join: 'trophy', club: 'balloon', home: 'clover', friend: 'flower', memorial: 'candle', etc: 'star' };
const ICON: Record<AnnivKind, LucideName> = { couple: 'heart', wedding: 'gem', baby: 'star', birthday: 'cake', join: 'graduation-cap', club: 'users', home: 'house', friend: 'handshake', memorial: 'flame', etc: 'calendar-days' };
const two = (n: number) => String(n).padStart(2, '0');
function edit(c: MatrixClient, old?: Anniv) {
  const title = h('input', { class: 'inp', maxlength: 40, value: old?.title ?? '', placeholder: '이름 (예: 우리 처음 만난 날)', 'aria-label': '이름' }), pick = datePick('날짜', old ? `${old.y}-${two(old.m)}-${two(old.d)}` : '', '1900-01-01', '2200-12-31'), date = pick.el;
  const kind = h('select', { class: 'inp', 'aria-label': '종류' }, ...Object.entries(KINDS).map(([k, v]) => h('option', { value: k }, v))); kind.value = old?.kind ?? 'couple';
  const people = Object.entries(friendsOf(c).friends).filter(([, f]) => !f.hidden).map(([id, f]) => [id, f.name || [...c.rooms.values()].find((r) => r.members[id])?.members[id]?.name || id.slice(1).split(':')[0]!] as const).sort((a, b) => a[1].localeCompare(b[1], 'ko'));
  const who = h('select', { class: 'inp', 'aria-label': '누구의 날인가요?' }, h('option', { value: '' }, '친구 고르기 (선택)'), ...people.map(([id, n]) => h('option', { value: id }, raw(n)))); who.value = people.some(([id]) => id === old?.who) ? old!.who! : '';
  const mine = () => readAnnivs(c.account.get(ANNIV)?.items);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, old ? '기념일 고치기' : '기념일 만들기'), kind, title, date, people.length ? who : null, h('p', { class: 'muted' }, '나만 볼 수 있어요. 일주일 전, 하루 전, 그날 알려 드려요. 친구를 고르면 친구 이름 옆에 디데이가 보여요.'),
    acts(actBtn('저장', 'btn--block', async () => { if (!pick.value()) throw new Error('날짜를 골라 주세요.'); const [y, mo, d] = pick.value().split('-').map(Number); await c.setAccount(ANNIV, { items: putAnniv(mine(), { id: old?.id ?? crypto.randomUUID(), title: title.value, kind: kind.value, y, m: mo, d, ...(who.value && { who: who.value }) }) }); m.close(); toast('기념일을 저장했어요.'); }),
    old ? actBtn('지우기', 'btn--ghost btn--block', async () => { await c.setAccount(ANNIV, { items: mine().filter((x) => x.id !== old.id) }); m.close(); undo('기념일을 지웠어요.', () => c.setAccount(ANNIV, { items: [...mine(), old] })); }) : null)), { label: '기념일' });
}
export function annivPage(): Page {
  let only: AnnivKind | '' = '', booked: Queued[] = [], asked = false;
  const ask = (c: MatrixClient) => { asked = true; void queue(c).then((q) => { booked = q; paint(); }, () => {}); }; // 예약 기능이 없는 서버면 표시만 빠진다
  const page = talkPage('기념일', (c) => {
    void loadFriends(c); if (!asked) ask(c);
    const mine = readAnnivs(c.account.get(ANNIV)?.items), ids = new Set(mine.map((a) => a.id)), now = Date.now(), all = upcoming([...mine, ...friendDays(c)], now), kinds = (Object.keys(KINDS) as AnnivKind[]).filter((k) => all.some((x) => x.a.kind === k)); if (!kinds.includes(only as AnnivKind)) only = '';
    const list = all.filter((x) => !only || x.a.kind === only);
    const row = (x: typeof list[number]) => {
      const own = ids.has(x.a.id), user = x.a.id.startsWith('friend:') ? x.a.id.slice(7) : '', first = new Date(x.a.y, x.a.m - 1, x.a.d), when = new Date(now + x.left * 86_400_000), whom = user || (x.a.who ?? ''), sent = whom ? cardState(c, whom, when.getTime(), booked, now) : null;
      const body = [h('b', {}, raw(x.a.title)), h('small', {}, x.label === KINDS[x.a.kind] ? null : `${tr(KINDS[x.a.kind])} · `, tr(x.label), ` · ${new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'short' }).format(when)}`), own && x.a.kind !== 'birthday' && first.getTime() <= now ? h('small', {}, `오늘로 ${dayCount(x.a, now).toLocaleString('ko-KR')}일째`) : null, sent ? h('small', { class: 'ann-card' }, lucide(sent.kind === 'booked' ? 'alarm-clock' : 'check'), h('span', {}, raw(tr(sent.kind === 'booked' ? '카드 예약함 · {0}' : '카드 보냄 · {0}').replace('{0}', () => whenText(sent.at))))) : null];
      const cheer = () => user ? writeCard(c, { user, to: x.a.title, tpl: 'cake', at: morning(now, x.left), booked: () => ask(c) }) : celebrate(ART[x.a.kind], x.a.title, tr(x.label));
      return h('li', {}, h('span', { class: 'ann-ic', 'aria-hidden': 'true' }, lucide(ICON[x.a.kind])), own ? h('button', { type: 'button', class: 'ann-own', onclick: () => edit(c, x.a) }, ...body) : h('div', { class: 'talk-row__t' }, ...body), h('span', { class: `ann-d${x.left ? '' : ' ann-today'}` }, x.left ? raw(`D-${x.left}`) : '오늘'), x.left === 0 || user ? h('button', { type: 'button', class: 'btn btn--sm', onclick: cheer }, user ? '카드 쓰기' : '축하하기') : x.a.who ? h('button', { type: 'button', class: 'btn btn--sm', onclick: () => writeCard(c, { user: x.a.who, to: friendsOf(c).friends[x.a.who!]?.name ?? '', tpl: kindTpl[x.a.kind], at: morning(now, x.left), booked: () => ask(c) }) }, '카드 쓰기') : null);
    };
    return [h('div', { class: 'ann' }, kinds.length > 1 ? h('div', { class: 'pc-pills', role: 'group', 'aria-label': '기념일 종류' }, ...(['', ...kinds] as const).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === only), onclick: () => { only = k; paint(); } }, k ? KINDS[k] : '전체', raw(` ${k ? all.filter((x) => x.a.kind === k).length : all.length}`)))) : null, list.length ? h('ul', { class: 'ann-list' }, ...list.map(row)) : h('div', { class: 'talk-hello' }, h('p', {}, '소중한 날을 적어 두면 미리 알려 드려요.'), h('button', { type: 'button', class: 'btn', onclick: () => edit(c) }, '기념일 만들기')),
      acts(h('button', { type: 'button', class: 'btn btn--line', onclick: () => writeCard(c) }, '축하 카드 보내기'), h('a', { class: 'btn btn--line', href: '#/later' }, '예약함 보기')),
      h('p', { class: 'muted' }, '친구 생일은 본인이 공개한 것만 보여요.'))];
  });
  return { ...page, tools: [iconBtn(icPlus, '기념일 만들기', () => { if (client) edit(client); })] };
}
