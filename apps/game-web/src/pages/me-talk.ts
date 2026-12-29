/** 톡 앱의 마이: 프로필, 숫자 세 칸, 그 아래 묶음 여덟. 차례와 자리는 docs/화면_기준_1228.md */
import '../lay.css';
import type { Coupon, RewardSummary } from '../api/index.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { routeOn } from '../ui/features.ts';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { goingCard, goings, KINDS, type Going } from '../ui/order-block.ts';
import { town } from '../ui/deal-tile.ts';
import { readCart } from '../mall/api.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { avatar, message, onTalk, roomHref } from '../talk/session.ts';
import { allOrders, whenText } from '../talk/shop-order.ts';

interface Row { em: string; name: string; tag?: string | Node; href?: string; run?: () => void }
const row = (x: Row) => { const kids = [emoji3d(x.em, 24), h('span', {}, h('b', {}, x.name)), x.tag ? h('small', { class: 'num' }, x.tag) : null, h('i', { class: 'go', 'aria-hidden': 'true' })]; return x.href ? h('a', { href: x.href }, ...kids) : h('button', { type: 'button', onclick: x.run }, ...kids); };
const group = (em: string, title: string, rows: Row[]) => { const l = rows.filter((x) => !x.href || routeOn(x.href.split('?')[0]!)); return l.length ? h('section', { class: 'ly-rows' }, h('h2', {}, em ? emoji3d(em, 22) : null, h('span', {}, title)), h('div', { class: 'ly-rows__b' }, ...l.map(row))) : null; };
const sheet = (title: string, ...body: (Node | null)[]) => { const card = h('div', { class: 'ly-sheet' }, h('h2', {}, title), ...body), m = openModal(card, { label: title }); card.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) m.close(); }); };
const none = (t: string, why: string) => h('div', { class: 'ly-order' }, h('b', {}, t), h('span', { class: 'ly-order__w' }, why));
const more = (href: string, t: string) => h('a', { class: 'btn btn--line', href }, t);

export function talkMe(c: MatrixClient, sum: RewardSummary | null, coupons: Coupon[], badges: number | null, out: { logout: () => void; withdraw: () => void; hold: (off: () => void) => void }): { top: HTMLElement[]; groups: (HTMLElement | null)[] } {
  const me = c.session.userId, mine = allOrders(c).filter((o) => o.who === me), cart = readCart().reduce((n, l) => n + l.qty, 0);
  const first = h('div', { class: 'ly' }), third = h('div', { class: 'ly' }); let list: Going[] | null = null;
  const cnt = (n: number) => tr('{0}건').replace('{0}', fmtNum(n)), key = (o: typeof mine[number]) => roomHref(o.r.id);
  const show = (title: string, l: Going[], why: string, href: string, go: string) => sheet(title, h('div', { class: 'ly-orders' }, ...(l.length ? l.slice(0, 50).map(goingCard) : [none('아직 내역이 없어요', why)])), more(href, go));
  const off = mine.filter((o) => ['no', 'gone'].includes(o.state)), offOf = (book: boolean) => off.filter((o) => o.mine.order === 'book' && (!o.mine.dlv && o.mine.way !== 'pickup') === book);
  const offCard = (o: typeof mine[number]) => h('a', { class: 'ly-order', href: key(o) }, h('span', { class: 'ly-order__h' }, h('b', {}, raw(o.mine.shopName)), h('i', {}, o.state === 'no' ? '거절됨' : '취소됨')), h('span', {}, raw(o.mine.title)), h('span', { class: 'ly-order__w' }, raw(whenText(o.mine.order === 'book' ? o.mine.start : o.at))));
  const offSheet = (title: string, l: typeof mine, why: string, ...extra: Node[]) => sheet(title, h('div', { class: 'ly-orders' }, ...(l.length ? l.map(offCard) : [none('취소한 내역이 없어요', why)])), ...extra);
  const draw = () => {
    const l = list ?? [], of = (...k: Going['kind'][]) => l.filter((g) => k.includes(g.kind)), doing = (k: Going['kind']) => { const on = of(k).filter((g) => !g.done); return on.length ? `${tr(KINDS[k].steps[on[0]!.step]!)} ${fmtNum(on.length)}` : list ? cnt(0) : ''; }, buy = of('dlv', 'post', 'pick'), asked = of('ask').filter((g) => g.step < 2), quoted = of('ask').filter((g) => g.step >= 2);
    set(first, group('🛒', '주문 · 배송 · 포장', [
      { em: '📦', name: '주문 전체 내역', tag: list ? cnt(buy.length) : '', run: () => show('주문 전체 내역', buy, '가게 톡이나 쇼핑몰에서 주문하면 여기에 모여요.', '#/orders', '주문 화면으로 가기') },
      { em: '🚚', name: '배달 주문 내역', tag: doing('dlv'), run: () => show('배달 주문 내역', of('dlv'), '배달하는 가게의 톡에서 주문할 수 있어요.', '#/shops?cat=food', '음식점 보기') },
      { em: '📬', name: '택배 · 배송 조회', tag: doing('post'), run: () => show('택배 · 배송 조회', of('post'), '송장 번호를 넣어 두면 어디쯤인지 볼 수 있어요.', '#/parcels', '송장 번호로 조회하기') },
      { em: '🛍️', name: '포장 · 픽업 내역', tag: doing('pick'), run: () => show('포장 · 픽업 내역', of('pick'), '매장에서 받을 상품을 주문하면 여기에 보여요.', '#/orders', '주문 화면으로 가기') },
      { em: '🧺', name: '장바구니', tag: cnt(cart), href: '#/mall/cart' }]),
    group('💳', '결제 · 영수증 · 환불', [
      routeOn('#/pay') ? { em: '💰', name: '결제 내역', href: '#/pay' } : { em: '💰', name: '결제 내역', tag: '준비 중', run: () => sheet('결제 내역', none('앱에서 결제한 내역이 없어요', '지금은 가게에서 만나 직접 결제해요. 결제 회사와 계약하면 여기에 모여요.')) },
      { em: '🧾', name: '영수증 · 현금영수증', tag: '준비 중', run: () => sheet('영수증 · 현금영수증', none('아직 앱에서 발급하지 않아요', '지금은 가게에서 직접 결제해요. 영수증과 현금영수증은 결제한 가게에 말해 주세요. 결제 회사와 계약하면 여기서 볼 수 있어요.')) },
      { em: '↩️', name: '취소 · 교환 · 환불 내역', tag: cnt(offOf(false).length), run: () => offSheet('취소 · 교환 · 환불 내역', offOf(false), '취소, 교환, 반품은 주문 화면에서 신청할 수 있어요.', more('#/orders', '주문 화면으로 가기')) },
      { em: '🏦', name: '결제 수단 관리', tag: '준비 중', run: () => sheet('결제 수단 관리', none('등록한 결제 수단이 없어요', '결제 회사와 계약한 뒤 열려요. 그 전에는 카드 번호나 계좌 번호를 묻지 않아요.')) },
      { em: '📍', name: '배송지 · 픽업 주소 관리', tag: town() ? raw(town()) : '고르기', run: () => sheet('배송지 · 픽업 주소 관리', none('내 동네', '동네를 고르면 가까운 가게와 특가가 먼저 보여요.'), h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn', onclick: () => void import('../ui/region-sheet.ts').then((m) => m.openRegion(draw)) }, '지역 변경'), more('#/my-info', '내 주소 고치기'))) }]));
    set(third, group('📅', '예약 · 견적 받기', [
      { em: '🗓️', name: '예약 내역', tag: list ? cnt(of('book').length) : '', run: () => show('예약 내역', of('book'), '예약을 받는 가게에서 날짜와 시간을 고를 수 있어요.', '#/bookings', '예약 화면으로 가기') },
      { em: '🔄', name: '예약 변경 · 취소 내역', tag: cnt(offOf(true).length), run: () => offSheet('예약 변경 · 취소 내역', offOf(true), '변경과 취소는 예약 카드에서 할 수 있어요.', more('#/bookings', '예약 화면으로 가기')) },
      { em: '📋', name: '견적 받기 신청 내역', tag: list ? cnt(asked.length) : '', run: () => show('견적 받기 신청 내역', asked, '여러 가게에 한 번에 물어볼 수 있어요.', '#/shops?do=ask', '견적 요청하기') },
      { em: '✅', name: '도착한 견적 · 확정 내역', tag: list ? cnt(quoted.length) : '', run: () => show('도착한 견적 · 확정 내역', quoted, '가게가 답하면 여기서 비교하고 정할 수 있어요.', '#/bookings', '견적 비교하기') }]));
  };
  draw(); void goings(c).then((l) => { list = l; draw(); }, () => { list = []; draw(); });
  const home = () => void import('../talk/profile-home.ts').then((p) => p.openHome(c, me, c.me.name, c.me.avatar)), edit = () => void import('../talk/profile-home.ts').then((p) => p.editHome(c)).catch((e) => toast(message(e), 'err'));
  const album = h('div', {}); void import('./story-album.ts').then((x) => { const mine = x.keepAlbum({}); out.hold(onTalk(() => { const a = mine(c); if (a.parentNode !== album) album.replaceChildren(a); })); }, () => {}); // 프로필 바로 아래의 내 스토리. 글을 올리거나 고치면 바로 바뀐다
  const kpi = (href: string, v: string, k: string) => h('a', { href }, h('b', { class: 'num' }, v), h('span', {}, k));
  return {
    top: [h('button', { class: 'ly-me', type: 'button', onclick: home }, avatar(c.me.name, c.me.avatar, me), h('span', {}, h('b', {}, raw(c.me.name)), h('small', {}, raw(me.split(':')[0]!), town() ? raw(` · ${town()}`) : null))),
      h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn', onclick: edit }, '프로필 설정'), h('button', { type: 'button', class: 'btn btn--line', onclick: home }, '내 프로필 보기')), album,
      h('nav', { class: 'd-kpi ly-kpi', 'aria-label': '내 요약' }, kpi('#/points', sum ? fmtNum(sum.points) : '…', '포인트'), kpi('#/wallet', sum ? tr('{0}장').replace('{0}', fmtNum(coupons.length)) : '…', '할인권'), kpi('#/badges', badges === null ? '…' : tr('{0}개').replace('{0}', fmtNum(badges)), '배지'))],
    groups: [first, third,
      group('🎁', '혜택 · 단골 매장', [{ em: '🎟️', name: '할인권 · 쿠폰함', tag: sum ? tr('{0}장').replace('{0}', fmtNum(coupons.length)) : '', href: '#/wallet' }, { em: '🎁', name: '보낸 · 받은 선물함', href: '#/gifts' }, { em: '❤️', name: '찜한 매장 · 상품', href: '#/favorites' }, { em: '💬', name: '작성한 리뷰 · 매장 문의', href: '#/talk' }]),
      group('', '활동', [{ em: '🏅', name: '포인트 더 받기', href: '#/perks' }, { em: '🎯', name: '미션', href: '#/missions' }, { em: '🎮', name: '게임 라운지', href: '#/play' }, { em: '🔨', name: '실시간 경매', href: '#/live' }, { em: '🍀', name: '로또 행운 번호', href: '#/lotto' }, { em: '🔮', name: '운세', href: '#/fortune' }, { em: '🐷', name: '목표 모으기', href: '#/goals' }, { em: '🌱', name: '텃밭', href: '#/farm' }, { em: '🤝', name: '친구 초대', href: '#/invite' }, { em: '🏅', name: '배지', href: '#/badges' }, { em: '💪', name: '건강', href: '#/health' }]),
      group('', '내 정보', [{ em: '🙂', name: '내 프로필', run: home }, { em: '✏️', name: '프로필 설정', run: edit }, { em: '🎀', name: '꾸미기 상점 · 포인트 선물', href: '#/profile' }, { em: '📖', name: '마이 스토리', href: '#/story' }, { em: '💡', name: '관심사', href: '#/interests' }, { em: '🧾', name: '포인트 내역', href: '#/history' }, { em: '🏆', name: '포인트 현황', href: '#/points' }, { em: '❤️', name: '찜', href: '#/favorites' }]),
      group('', '사장님', [{ em: '👔', name: '사장님 모드', href: '#/owner' }, { em: '🧑‍🍳', name: '판매자센터', href: '#/shop-center' }, { em: '🏪', name: '내 가게', href: '#/mall/my' }, { em: '📣', name: '매장 광고 안내', href: '#/ad-info' }]),
      group('', '앱', [{ em: '🔔', name: '알림함', href: '#/inbox' }, { em: '⚙️', name: '앱 설정', href: '#/settings' }, { em: '🎨', name: '테마와 색', href: '#/theme' }, { em: '📢', name: '소식', href: '#/notices' }, { em: '❓', name: '도움 요청', href: '#/help' }, { em: '🚨', name: '내 신고', href: '#/fraud' }, { em: '📄', name: '개인정보와 약관', href: '#/my-info' }]),
      h('section', { class: 'ly-rows' }, h('div', { class: 'ly-rows__b' }, row({ em: '🚪', name: '로그아웃', run: out.logout }), row({ em: '✖️', name: '탈퇴하기', run: out.withdraw })))],
  };
}

/** 앱 설정 요약: 지금 상태를 한눈에 보고 바로 고친다 */
export const setup = (redraw: () => void) => group('', '앱 설정 요약', [{ em: '🔔', name: '알림', tag: 'Notification' in window && Notification.permission === 'granted' ? '받는 중' : '꺼짐', href: '#/settings' }, { em: '🔒', name: '전화번호 보호', tag: '켜짐', href: '#/my-info' },
  { em: '📍', name: '위치', tag: town() ? raw(town()) : '고르기', run: () => void import('../ui/region-sheet.ts').then((m) => m.openRegion(redraw)) }, { em: '🎯', name: '맞춤 광고', tag: '고르기', href: '#/interests' }]);
/** 사장님 모드: 켜면 판매자센터로 간다. 가게가 없으면 거기서 연다 */
export const ownerFlip = (has: boolean) => h('label', { class: 'd-sheet set-flip' }, h('span', {}, h('b', {}, '사장님(제휴점) 모드'), h('small', {}, has ? '켜면 판매자센터가 열려요. 오늘의 타임특가를 직접 톡으로 보내요.' : '켜면 내 가게를 열고 오늘의 타임특가를 직접 톡으로 보낼 수 있어요.')), h('input', { type: 'checkbox', role: 'switch', onchange: () => { location.hash = '#/shop-center'; } }));
