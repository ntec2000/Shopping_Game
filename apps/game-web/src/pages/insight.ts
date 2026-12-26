/** 통계 화면 (#/insight?k=종류&s=자리). 볼 수 있는지는 언제나 서버가 정한다. 단톡방(k=room)은 이 기기에 있는 글로만 센다 */
import '../club.css';
import { api } from '../api/index.ts';
import { h, locale, raw, tr, type Child } from '../ui/dom.ts';
import { KIND, kindOf, roomTitle, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { SHOP } from '../talk/app/shop.ts';
import { POST } from '../talk/kit/community.ts';
import { talkPage } from '../talk/session.ts';
import type { Page } from '../ui/shell.ts';
import { kstDay, roomStat, type Stat, type StatKind } from '../stats/calc.ts';
import { nameKey } from '../stats/seen.ts';
import { adsPart, regularBox, weeklyBox } from '../stats/shop-extra.ts';
import { note, say, statsBox, type StatOpts, type Tab } from '../stats/view.ts';
import { events, href, ownerOf, power, record, str } from './club.ts';

const EMPTY: Record<StatKind, string> = {
  shop: '손님이 가게와 상품을 보기 시작하면 여기에 쌓여요. 가게 주소를 톡이나 스토리에 나눠 보세요.', tshop: '손님이 가게를 열어 보면 여기에 쌓여요. 단골에게 특가를 보내거나 가게 QR을 붙여 보세요.',
  ad: '광고가 나가면 본 사람과 누른 사람이 여기에 쌓여요.', story: '다른 회원이 내 스토리를 보면 여기에 쌓여요. 새 글을 올려 보세요.', board: '지금부터 게시판을 본 회원 수를 세요. 내일부터 하루치 숫자가 보여요.', admin: '회원이 앱을 쓰기 시작하면 여기에 쌓여요.',
};
const FILE: Record<StatKind, string> = { shop: 'shop', tshop: 'shop', ad: 'ad', story: 'story', board: 'board', admin: 'admin' };
const get = (kind: StatKind, scope: string) => (days: number) => api.raw<Stat>('GET', `/v1/stats?kind=${kind}&scope=${encodeURIComponent(scope)}&days=${days}`);

/** 다른 화면(판매자센터·관리자)에도 그대로 넣는 통계 한 벌 */
export function insight(kind: StatKind, scope = '', more: Partial<StatOpts> = {}): HTMLElement {
  const seller: Partial<StatOpts> = kind === 'shop' ? { ads: adsPart, foot: (s) => [s.regular ? regularBox(s.regular) : null, weeklyBox()] } : kind === 'tshop' ? { foot: () => [weeklyBox()] } : {};
  return statsBox(get(kind, scope), { empty: EMPTY[kind], file: `kkakkaba-${FILE[kind]}`, ...seller, ...more });
}

/** 글 제목은 서버가 모른다. 이 기기에 있는 글에서 찾는다 */
const posts = (r: Room, kind: 'story' | 'board') => (id: string) => {
  const e = events(r).find((x) => x.event_id === id && !x.redacted); if (!e) return null;
  const c = record(e.content), title = str(record(c[POST]).title, 80) || str(c.body, 60).split('\n')[0]!;
  return { title: title || tr('사진'), href: href(kind, r.id, id) };
};

function roomBox(c: MatrixClient, r: Room): HTMLElement {
  const now = () => c.rooms.get(r.id) ?? r, joined = () => Object.values(now().members).filter((m) => m.membership === 'join').map((m) => m.since ?? 0).filter(Boolean);
  let pages = 0;
  const load = async (days: number) => {
    const old = () => now().msgs[0]?.ts ?? Date.now(), from = Date.now() - days * 2 * 86_400_000;
    for (let i = 0; i < 6 && now().prev && old() > from; i++) { pages++; await c.older(now()).catch(() => { i = 6; }); } // 한 번에 300개까지만 더 받는다
    return roomStat(now().msgs, joined(), days, Date.now(), !now().prev);
  };
  const lead = (s: Stat): Child[] => { const since = (s as Stat & { since: number }).since; return [h('section', { class: 'sheet st-panel' }, h('p', {}, '이 휴대폰에 있는 글로만 셌어요. 대화 내용과 숫자는 어디로도 보내지 않아요.'), since && kstDay(since) > s.from ? h('p', { class: 'muted' }, raw(say('{0}부터 받은 글까지 셌어요. 더 옛날 글은 빠져 있어요.', new Date(since).toLocaleDateString(locale())))) : null)]; };
  return statsBox(load, { empty: '이 방에 글이 쌓이면 하루 글 수, 말한 사람 수, 바쁜 시간이 보여요.', file: 'kkakkaba-room', lead });
}

export function insightPage(k: string, scope: string, tab = ''): Page {
  const title = { ad: '광고 통계', shop: '가게 통계', tshop: '가게 통계', story: '스토리 통계', board: '게시판 통계', room: '대화방 통계', week: '지난주 성적표' }[k] ?? '통계', el = h('div', { class: 'club st-page' });
  const t = { tab: (tab || undefined) as Tab | undefined };
  if (k === 'week') { el.append(h('div', { class: 'st-glass' }, weeklyBox(true))); return { el, title }; }
  if (k === 'shop') { el.append(insight(k, '', t)); return { el, title }; }
  if (k === 'ad') {
    const name = h('h2', {}, title); el.append(name, insight(k, scope, t), h('a', { class: 'btn btn--ghost btn--block', href: '#/insight?k=shop&t=ads' }, '광고 모두 보기'));
    void api.raw<Stat>('GET', '/v1/stats?kind=shop&days=7').then((s) => { const a = s.ads?.find((x) => x.id === scope); if (a) name.replaceChildren(raw(a.title)); }).catch(() => {});
    return { el, title };
  }
  // 톡 자료가 필요한 것: 톡에 이어진 뒤 한 번만 만든다
  let box: HTMLElement | null = null;
  return talkPage(title, (c) => {
    if (box) return [box];
    const me = c.session.userId, r = c.rooms.get(scope), no = (s: string) => [h('div', { class: 'club' }, note(s))];
    if (k === 'story') { const s = [...c.rooms.values()].find((x) => !x.invite && !x.encrypted && ownerOf(x) === me && (stateOf(x, 'm.room.create')['com.kkakkabatalk.story'] === true || stateOf(x, KIND).kind === 'story') && stateOf(x, 'm.room.join_rules').join_rule === 'public'); el.append(insight('story', '', { ...t, titleOf: s ? posts(s, 'story') : undefined })); return [box = el]; }
    if (k === 'tshop') { const shop = [...c.rooms.values()].find((x) => ownerOf(x) === me && record(stateOf(x, SHOP)).sid === scope), goods = record(shop ? stateOf(shop, SHOP) : {}).goods; const names = new Map((Array.isArray(goods) ? goods : []).map((g) => str(record(g).name, 60)).map((n) => [nameKey(n), n] as const)); el.append(insight('tshop', scope, { ...t, titleOf: (id) => names.has(id) ? { title: names.get(id)! } : null })); return [box = el]; }
    if (!r) return [...no('대화방이나 게시판을 찾지 못했어요. 통계를 볼 곳에서 메뉴를 눌러 주세요.'), h('a', { class: 'btn btn--primary btn--block', href: '#/story/me' }, '내 스토리로 가기')];
    if (k === 'board') { if (kindOf(r) !== 'board' || power(r, me) < 100) return no('지금 방장만 볼 수 있어요.'); el.append(h('h2', {}, raw(str(r.title, 80))), insight('board', scope, { ...t, titleOf: posts(r, 'board') })); return [box = el]; }
    if (k === 'room') { if (power(r, me) < 50 && ownerOf(r) !== me) return no('방장과 부방장만 볼 수 있어요.'); el.append(h('h2', {}, raw(roomTitle(r, me))), roomBox(c, r)); return [box = el]; }
    return no('없는 통계예요.');
  });
}
