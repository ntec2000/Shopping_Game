/** 톡 앱 여러 화면의 위쪽 배치. 차례와 자리는 docs/화면_기준_1228.md. 아래쪽 자세한 기능은 각 화면이 그대로 그린다 */
import '../lay.css';
import type { Auction, Coupon, PointStats, RoundView } from '../api/index.ts';
import { api } from '../api/index.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { routeOn } from '../ui/features.ts';
import { fmtNum, fmtWon, h, raw, set, tr } from '../ui/dom.ts';

const on = (href: string) => routeOn(href.split('?')[0]!);
/** 화면 맨 위의 한 줄 설명 */
export const lead = (...t: (string | Node)[]) => h('p', { class: 'ly-lead' }, ...t);
const head = (em: string, title: string, side: Node | string | null = null) => h('div', { class: 'ly-h' }, h('h2', {}, em ? emoji3d(em, 22) : null, h('span', {}, title)), side && h('span', { class: 'muted' }, side));
const tile = (href: string, em: string, name: string, sub: string, now = false) => h('a', { href, 'aria-current': now ? 'page' : undefined }, emoji3d(em, 28), h('b', {}, name), h('small', {}, sub));

/** 경매 모음 세 칸 */
export function auctionHub(at: 'live' | 'game'): HTMLElement {
  return h('nav', { class: 'ly', 'aria-label': '경매 모음' }, head('🔨', '경매 모음', '모든 경매가 여기 있어요'), h('div', { class: 'ly-hub' }, ...([['#/live', '⏱️', '실시간 경매', '15분마다', 'live'], ['#/auction2', '🎁', '이색 경매', '오늘의 경매품', ''], ['#/game', '🔨', '경매 할인', '혼자 하는 경매', 'game']] as const)
    .filter(([x]) => on(x)).map(([x, em, n, s, k]) => tile(x, em, n, k === at ? '현재 화면' : s, k === at))));
}
/** 오늘의 경매: 하던 경매가 있으면 그것부터. 아래 단추로 다른 상품을 고른다 */
export function auctionToday(list: Auction[], active: RoundView | null): HTMLElement {
  let at = list.find((a) => a.id === active?.auctionId) ?? list[0]!; const box = h('section', { class: 'ly', 'aria-label': '오늘의 경매' });
  const draw = () => { const mine = active?.auctionId === at.id ? active : null, href = `#/game/${at.id}`;
    set(box, head('', '오늘의 경매', '매일 바뀌어요'), h('b', { class: 'ly-lot' }, at.name), h('small', { class: 'muted' }, mine ? '현재 최저가' : '시작가'), h('b', { class: 'num ly-bal' }, fmtWon(mine ? mine.currentPrice : at.startPrice)),
      h('small', { class: 'muted num' }, mine ? tr('내 입찰가 {0} · {1}번 깎음').replace('{0}', fmtWon(mine.bidPrice)).replace('{1}', String(mine.requestCount)) : '아직 입찰가를 정하지 않았어요 · 예시 가격'),
      ...(mine ? [h('a', { class: 'btn btn--block', href }, '할인 요청하기'), h('a', { class: 'btn btn--line btn--block', href }, '내 입찰가 보기')] : [h('a', { class: 'btn btn--block', href }, '내 입찰가 정하기')]),
      h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '경매 상품' }, ...list.map((a) => h('button', { type: 'button', 'aria-pressed': String(a === at), onclick: () => { at = a; draw(); } }, a.name)))); };
  draw(); return box;
}
const FOUR = [['#/memory', '🃏', '카드 뒤집기', '같은 상품 카드 두 장을 찾아요'], ['#/shoot', '💥', '상품 격파', '떨어지는 상품을 30초 동안 터뜨려요'], ['#/quiz', '🏷️', '가격 맞히기', '매장 상품 가격을 4지선다로 맞혀요'], ['#/game', '🔨', '경매 할인', '깎이는 가격이 입찰가와 맞으면 낙찰돼요']] as const;
const big = (l: readonly (readonly [string, string, string, string])[]) => h('div', { class: 'ly-big' }, ...l.filter(([x]) => on(x)).map(([x, em, n, s]) => tile(x, em, n, s)));
export const loungeFour = () => h('section', { class: 'ly', 'aria-label': '게임 라운지' }, h('div', { class: 'ly-h' }, h('h2', {}, '게임 라운지'), h('a', { href: '#/games' }, '전체 게임')), big(FOUR));
/** 게임 탭의 위쪽: 포인트 게임 세 가지와 무료 미니 게임 */
export const playTop = (free: { href: string; em: string; name: string; sub: string }[]) => h('div', { class: 'ly' }, lead('포인트를 모으는 게임과 무료 게임을 한곳에서 해요.'), head('', '포인트 게임'), big(FOUR.slice(0, 3)), h('div', { class: 'ly-h' }, h('h2', {}, '무료 미니 게임'), h('a', { href: '#/games' }, '전체 게임')), big(free.map((g) => [g.href, g.em, g.name, g.sub] as const)));

/** 지갑: 장수, 교환소, 할인권 줄, QR */
export function walletTop(list: Coupon[], qr: () => void): HTMLElement {
  return h('div', { class: 'ly' }, h('section', { class: 'ly-balance' }, h('small', {}, '보유 할인권'), h('b', { class: 'num ly-bal' }, tr('{0}장').replace('{0}', fmtNum(list.length))), on('#/exchange') ? h('a', { href: '#/exchange' }, '포인트 › 할인권 교환소') : null,
    list.length ? h('ul', { class: 'ly-lines' }, ...list.slice(0, 5).map((c) => h('li', {}, emoji3d('🎟️', 24), h('span', {}, h('b', {}, raw(c.title)), h('small', { class: 'num' }, raw(c.code))), h('i', { class: 'ly-new' }, c.status === 'ISSUED' ? '앱으로 보냄' : '연결 대기')))) : h('small', {}, '아직 바꾼 할인권이 없어요.'),
    h('button', { type: 'button', class: 'btn btn--block', onclick: qr }, '내 QR 크게 보기')), h('p', { class: 'ly-foot' }, '1,000P가 1,000원 할인권 1장이에요. 포인트는 현금으로 바꿀 수 없어요.'));
}
/** 포인트 현황: 내 포인트, 계급까지 남은 만큼, 단추 둘 */
export function pointsTop(got: Promise<PointStats>): HTMLElement {
  const have = h('b', { class: 'num ly-bal' }, '…'), next = h('small', { class: 'num' }), bar = h('progress', { max: 100, value: 0, hidden: true, 'aria-label': '다음 계급까지' });
  void got.then((s) => set(have, `${fmtNum(s.balance)}P`), () => set(have, '-'));
  void Promise.all([api.raw<{ rank: number; earned: number; at: number[] }>('GET', '/v1/ranks'), import('../ui/rank.ts')]).then(([v, { RANKS }]) => { const to = v.at[v.rank + 1], from = v.at[v.rank]!; bar.value = to === undefined ? 100 : Math.max(0, Math.min(100, (v.earned - from) / (to - from) * 100)); bar.hidden = false;
    set(next, raw(tr(RANKS[v.rank]![0])), to === undefined ? null : raw(` · ${tr('다음까지 {0}P').replace('{0}', fmtNum(Math.max(0, to - v.earned)))}`)); }).catch(() => {});
  return h('section', { class: 'ly' }, h('div', { class: 'ly-balance' }, h('small', {}, '내 포인트'), have, next, bar, h('div', { class: 'ly-two' }, h('a', { class: 'btn btn--line', href: '#/history' }, '포인트 내역'), h('a', { class: 'btn btn--line', href: '#/my-rank' }, '계급과 포인트'))));
}
/** 사장님: 오늘 숫자 셋과 바로 가는 칸 */
export function ownerTop(): HTMLElement {
  const nums = h('div', { class: 'ly-stats' }), put = (a: string, b: string, c: string) => set(nums, ...([['오늘 주문', a], ['오늘 문의', b], ['단골', c]] as const).map(([k, v]) => h('span', {}, h('small', {}, k), h('b', { class: 'num' }, raw(v))))); put('-', '-', '-');
  void Promise.all([import('../talk/session.ts'), import('../talk/shop-order.ts'), import('./shops.ts')]).then(([{ client }, { allOrders }, { myShops }]) => { const c = client as MatrixClient | null; if (!c) return;
    const day = new Date().setHours(0, 0, 0, 0), l = allOrders(c).filter((o) => o.who !== c.session.userId && o.at >= day), shops = myShops(c);
    put(fmtNum(l.filter((o) => o.mine.order === 'book').length), fmtNum(l.filter((o) => o.mine.order !== 'book').length), fmtNum(shops.reduce((n, v) => n + Math.max(0, Object.values(v.room!.members).filter((m) => m.membership === 'join').length - 1), 0))); }).catch(() => {});
  return h('div', { class: 'ly' }, lead('사장님 모드 · 내 가게를 톡과 가게 화면에서 알려요.'), nums, h('nav', { class: 'ly-shops', 'aria-label': '사장님 메뉴' }, ...([['#/shop-center', '🧑‍🍳', '판매자센터', '상품·주문·재고 관리'], ['#/mall/my', '🏪', '내 가게', '가게 화면 미리 보기'], ['#/ad-info', '📣', '매장 광고 안내', '가게 톡·홈 광고'], ['#/talk-admin', '🛠️', '관리자', '방 관리와 신고 확인']] as const).filter(([x]) => on(x))
    .map(([x, em, n, s]) => h('div', { class: 'ly-shop' }, h('a', { href: x }, h('span', { class: 'ly-place__i' }, emoji3d(em, 28)), h('span', {}, h('b', {}, n), h('small', {}, s)))))));
}
/** 배지: 받은 것은 또렷하게, 아직인 것은 흐리게 */
export const badgeTiles = (l: { icon: string; name: string; got: boolean }[]) => h('ul', { class: 'ly-badges' }, ...[...l].sort((a, b) => Number(b.got) - Number(a.got)).map((b) => h('li', { class: b.got ? undefined : 'is-off' }, emoji3d(b.icon, 32), h('b', {}, b.name), h('small', { class: 'sr-only' }, b.got ? '받았어요' : '아직이에요'))));
/** 로또: 번호 여섯 칸과 다시 뽑기 */
export function luckySix(draw: () => number[]): HTMLElement {
  const box = h('div', { class: 'ly-six', role: 'status', 'aria-label': '행운 번호' }), roll = () => set(box, ...draw().map((n) => h('b', { class: 'num' }, raw(String(n))))); roll();
  return h('section', { class: 'ly' }, head('', '로또 행운 번호'), box, h('button', { type: 'button', class: 'btn btn--block', onclick: roll }, '다시 뽑기'), h('p', { class: 'ly-foot' }, '재미로 보는 번호예요. 실제 로또 구매와는 상관없어요.'));
}
/** 도움 요청 위의 자주 묻는 질문 */
export const faq = () => h('div', { class: 'ly' }, lead('도움 요청 · 막힌 일을 적어 보내면 운영자가 확인해요.'), ...([['로그인이 안 돼요', '아이디와 비밀번호를 다시 확인해 주세요. 한 계정은 기기 하나에서만 쓸 수 있어서, 다른 기기에서 로그인하면 이 기기는 로그아웃돼요.'], ['포인트가 안 들어왔어요', '마이의 포인트 내역에서 먼저 확인해 주세요. 하루 한도를 넘었거나 이미 받은 활동이면 쌓이지 않아요.'], ['주문·예약을 취소하고 싶어요', '예약 화면의 주문 카드에서 취소할 수 있어요. 가게가 준비를 시작했다면 가게와 먼저 대화해 주세요.']] as const).map(([q, a]) => h('details', { class: 'ly-ask' }, h('summary', {}, q), h('p', {}, a))));
/** 미션 위쪽 네 줄 */
export async function missionTop(came: boolean): Promise<HTMLElement> {
  const { wayRow } = await import('./perks-talk.ts');
  return h('div', { class: 'ly' }, lead('할수록 포인트가 쌓여요.'), h('section', { class: 'ly-ways' }, h('ul', {}, wayRow(['🏅', '출석 체크', '7일 이어서 오면 더 받아요', '출석', '#/'], came), ...([['⏱️', '타임 혜택', '기다린 뒤 무료로 받기', '받기', '#/perks'], ['📺', '영상 보기', '영상을 끝까지 보고 받기', '보기', '#/video-ads'], ['🎮', '미니 게임 한 판', '이기고 지는 것과 상관없이 끝까지 하면', '하기', '#/play']] as const).filter((x) => on(x[4])).map((x) => wayRow(x)))), h('p', { class: 'ly-foot' }, '모든 보상은 무료 참여 포인트예요. 포인트는 현금으로 바꿀 수 없어요.'));
}
/** 내 프로필: 사진, 이름, 상태 메시지, 저장 */
export async function profileTop(): Promise<HTMLElement | null> {
  const s = await import('../talk/session.ts'), c = s.client as MatrixClient | null; if (!c) return null;
  const [{ readProfileExtra, savePublicProfile }, { readLook }] = await Promise.all([import('../talk/profile-extra-data.ts'), import('../talk/look-data.ts')]), me = await c.profile(c.session.userId);
  const name = h('input', { class: 'inp', maxlength: 30, value: me.name }), say = h('input', { class: 'inp', maxlength: 60, value: me.status, placeholder: '상태 메시지' });
  const save = s.actBtn('저장', 'btn--block', async () => {
    const n = name.value.trim(), t = say.value.trim(); if (!n) throw new Error('이름을 적어 주세요.');
    if (n !== me.name) { await c.setName(n); me.name = n; }
    const now = await c.profile(c.session.userId), x = readProfileExtra(now.extra); // 다른 화면에서 바꾼 꾸미기를 지우지 않게 새로 읽는다
    await savePublicProfile(c, { links: x.links, birthday: x.birthday, showcase: x.showcase.map((b) => ({ id: b.id, lv: Number(b.value) })), status: t ? { text: t, until: t === now.status ? x.status?.until : undefined } : undefined, look: readLook((now.extra as { look?: unknown } | null | undefined)?.look) });
    const { toast } = await import('../ui/dom.ts'); toast('프로필을 저장했어요');
  });
  return h('section', { class: 'ly', 'aria-label': '이름과 상태 메시지' }, h('div', { class: 'ly-me' }, s.avatar(me.name, me.avatar, c.session.userId), h('span', {}, h('b', {}, raw(me.name)), h('small', {}, raw(c.session.userId.split(':')[0]!)))), h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn btn--line', onclick: () => void import('../talk/profile-home.ts').then((p) => p.openHome(c, c.session.userId, c.me.name, c.me.avatar)) }, '내 프로필 보기'), h('button', { type: 'button', class: 'btn btn--line', onclick: () => void import('../talk/profile-home.ts').then((p) => p.editHome(c)) }, '프로필 설정')), h('label', { class: 'field' }, '이름', name), h('label', { class: 'field' }, '상태 메시지', say), save);
}
/** 영상: 카드마다 시청 단추 */
export async function videoList(): Promise<HTMLElement> {
  const list = (await api.videoFeed().catch(() => [])).filter((v) => v.src), min = (ms: number) => ms >= 60_000 ? tr('{0}분').replace('{0}', String(Math.round(ms / 60_000))) : tr('{0}초').replace('{0}', String(Math.max(1, Math.round(ms / 1000))));
  return h('div', { class: 'ly' }, lead('까까바 공식 영상과 동네 소식을 영상으로 봐요.'), list.length ? h('ul', { class: 'ly-shops' }, ...list.map((v) => h('li', { class: 'ly-shop ly-clip' }, h('a', { href: `#/videos?v=${encodeURIComponent(v.id)}` }, h('span', { class: 'ly-place__i' }, emoji3d(v.ad ? '📺' : '🎬', 28)), h('span', {}, h('b', {}, raw(v.title)), h('small', {}, raw([v.store, v.durationMs ? min(v.durationMs) : ''].filter(Boolean).join(' · '))))), h('a', { class: 'btn btn--block', href: `#/videos?v=${encodeURIComponent(v.id)}` }, v.rewarded ? '다시 보기' : '시청하고 적립')))) : h('p', { class: 'empty' }, '지금 올라온 적립 영상이 없어요.'),
    on('#/video-ads') ? h('a', { class: 'btn btn--line btn--block', href: '#/video-ads' }, '영상 광고 보기') : null, h('a', { class: 'btn btn--line btn--block', href: '#/videos?k=all' }, '위로 넘기며 보기'));
}
