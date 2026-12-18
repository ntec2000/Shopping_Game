/**
 * 전체 메뉴 목록 (카카오톡 "더보기"·네이버 "전체 서비스"·쿠팡 "카테고리" 화면 구성을 참고).
 * 화면 없는 순수 데이터·규칙만 두어 node:test로 시험한다.
 * 참고한 공개 소스(MIT, 코드 복사 없이 구성 방식만): Vant Grid·Swipe·IndexBar, NutUI Category, Ant Design Mobile SideBar·SearchBar.
 */
import type { ArtKey } from '../ui/art.ts';

export interface MenuItem { href: string; name: string; art: ArtKey; tags?: string; badge?: string }
export interface MenuGroup { id: string; name: string; items: MenuItem[] }

export const MENU: MenuGroup[] = [
  { id: 'benefit', name: '혜택·포인트', items: [
    { href: '#/missions', name: '오늘의 미션', art: 'list', tags: '출석 할일', badge: 'HOT' },
    { href: '#/perks', name: '포인트 더 받기', art: 'coin', tags: '적립 보너스' },
    { href: '#/points', name: '포인트 현황', art: 'chart', tags: '그래프 통계' },
    { href: '#/history', name: '포인트 내역', art: 'list', tags: '적립 사용 기록' },
    { href: '#/exchange', name: '할인권 교환', art: 'ticket', tags: '쿠폰 바꾸기' },
    { href: '#/wallet', name: '쿠폰 지갑', art: 'ticket', tags: 'QR 할인권' },
    { href: '#/invite', name: '친구 초대', art: 'friends', tags: '추천 공유' },
    { href: '#/badges', name: '배지', art: 'medal', tags: '업적 등급' },
    { href: '#/ranking', name: '랭킹', art: 'rank', tags: '순위' },
  ] },
  { id: 'auction', name: '경매·흥정', items: [
    { href: '#/live', name: '실시간 경매', art: 'auction', tags: '라이브 15분', badge: 'LIVE' },
    { href: '#/bid', name: '실시간 입찰', art: 'auction', tags: '자동입찰' },
    { href: '#/game', name: '경매 게임', art: 'auction', tags: '할인 게임' },
    { href: '#/haggle', name: '흥정 경매', art: 'shop', tags: '가격 깎기', badge: 'NEW' },
    { href: '#/results', name: '경매 결과·시세', art: 'chart', tags: '낙찰가 시세' },
    { href: '#/mybox', name: '내 경매함', art: 'list', tags: '낙찰 신청' },
  ] },
  { id: 'game', name: '게임', items: [
    { href: '#/play', name: '게임 라운지', art: 'game', tags: '30종 전체' },
    { href: '#/arcade', name: '무료 게임', art: 'game', tags: '아케이드 벽돌' },
    { href: '#/memory', name: '카드 뒤집기', art: 'cards', tags: '기억력' },
    { href: '#/shoot', name: '상품 격파', art: 'game', tags: '슈팅' },
    { href: '#/quiz', name: '가격 맞히기', art: 'quiz', tags: '1분 게임' },
    { href: '#/trivia', name: '상식 퀴즈', art: 'quiz', tags: '그림 퀴즈 인물' },
    { href: '#/play?tab=casino', name: '카지노', art: 'casino', tags: '재미로만 슬롯 블랙잭' },
    { href: '#/play?tab=board', name: '보드 게임', art: 'board', tags: '오목 바둑 체스 맞고' },
  ] },
  { id: 'fun', name: '재미·운세', items: [
    { href: '#/lotto', name: '로또 행운 번호', art: 'lotto', tags: '추첨기 당첨번호', badge: 'HOT' },
    { href: '#/fortune', name: '오늘의 운세', art: 'fortune', tags: '사주 타로 띠 별자리' },
    { href: '#/farm', name: '텃밭', art: 'farm', tags: '키우기 물주기' },
    { href: '#/raffle', name: '주간 응모', art: 'ticket', tags: '무료 응모' },
    { href: '#/prize', name: '경품 응모', art: 'gift', tags: '돌림판 활쏘기' },
    { href: '#/roulette', name: '매장 룰렛', art: 'casino', tags: '무료' },
    { href: '#/jackpot', name: '잭팟', art: 'casino', tags: '상품 맞추기' },
  ] },
  { id: 'shop', name: '쇼핑·동네', items: [
    { href: '#/stores', name: '매장 둘러보기', art: 'shop', tags: '가게 메뉴' },
    { href: '#/nearby', name: '동네 매장', art: 'pin', tags: '근처 지도' },
    { href: '#/favorites', name: '찜', art: 'heart', tags: '좋아요 관심' },
    { href: '#/stamps', name: '단골 스탬프', art: 'stamp', tags: '도장' },
    { href: '#/events', name: '공연·행사', art: 'show', tags: '축제 전시' },
  ] },
  { id: 'info', name: '영상·생활', items: [
    { href: '#/videos', name: '영상 보고 적립', art: 'video', tags: '광고 시청' },
    { href: '#/interests', name: '관심사', art: 'news', tags: '뉴스 맞춤' },
    { href: '#/health', name: '건강', art: 'sun', tags: '걸음 물' },
    { href: '#/inbox', name: '알림함', art: 'bell', tags: '알림 소식' },
  ] },
  { id: 'my', name: '내 정보·사장님', items: [
    { href: '#/me', name: '내 정보', art: 'user', tags: '닉네임 레벨' },
    { href: '#/profile', name: '내 프로필', art: 'user', tags: '미니홈' },
    { href: '#/owner', name: '사장님 매장 관리', art: 'shop', tags: '상품 등록 사장' },
    { href: '#/ad-info', name: '매장 광고 안내', art: 'news', tags: '광고 신청 홍보' },
  ] },
];

/** 모든 메뉴 (중복 주소 없음) */
export const ALL_ITEMS: MenuItem[] = MENU.flatMap((g) => g.items);
const byHref = new Map(ALL_ITEMS.map((i) => [i.href, i]));
export const findItem = (href: string) => byHref.get(href);

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 한글 초성만 뽑기: "로또" → "ㄹㄸ" (네이버처럼 초성으로도 찾기) */
export function choseong(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    out += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)]! : ch;
  }
  return out;
}
const norm = (s: string) => s.toLowerCase().replace(/[\s·]/g, '');
const isCho = (s: string) => /^[ㄱ-ㅎ]+$/.test(s);

/** 이름·태그·초성으로 찾기. 이름 앞부분이 맞는 것부터 */
export function searchMenu(q: string, items: MenuItem[] = ALL_ITEMS): MenuItem[] {
  const k = norm(q);
  if (!k) return [];
  const score = (i: MenuItem) => {
    const n = norm(i.name);
    if (n.startsWith(k)) return 0;
    if (n.includes(k)) return 1;
    if (isCho(k) && choseong(n).includes(k)) return 2;
    if (norm(i.tags ?? '').includes(k)) return 3;
    return -1;
  };
  return items.map((i) => [i, score(i)] as const).filter(([, s]) => s >= 0).sort((a, b) => a[1] - b[1]).map(([i]) => i);
}
