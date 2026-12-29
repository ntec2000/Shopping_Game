/** 톡 앱의 리워드 위쪽: 포인트 카드, 메뉴 여덟 칸, 할 일 묶음 일곱. 차례와 자리는 docs/화면_기준_1228.md */
import { emoji3d } from '../ui/emoji3d.ts';
import { routeOn } from '../ui/features.ts';
import { fmtNum, h, set, tr } from '../ui/dom.ts';
import type { Overview } from '../perks/rules.ts';

/** 그림, 할 일, 설명, 단추, 주소. 몇 포인트인지는 서버(관리자 설정)가 정하므로 적지 않는다 */
export type Way = readonly [string, string, string, string, string];
export const WAYS: readonly (readonly [string, string, readonly Way[]])[] = [
  ['📅', '날마다 하는 일', [
    ['🏅', '출석하기', '7일 동안 날마다 값이 달라요', '출석', '#/'], ['🎁', '7일 모두 출석', '이어서 7일을 채울 때 추가 보너스', '보기', '#/'], ['🎯', '오늘의 미션 3개', '3개를 모두 하면 추가 보상', '미션', '#/missions'],
    ['🐷', '목표 모으기', '돼지 저금통처럼 모아 두기', '열기', '#/goals'],
    ['⏱️', '타임 혜택', '기다린 뒤 무료로 받기', '받기', '#/missions'], ['✨', '매일 포인트', '하루 한 번 응모하고 받기', '참여', '#/raffle'], ['🗳️', '오늘의 질문', '투표하고 포인트 받기', '투표', '#/perks?at=poll'],
    ['🎡', '룰렛', '무엇이 나와도 같은 값 (하루 한 번)', '돌리기', '#/roulette'], ['🎀', '선물 상자', '매일 열리는 보너스 상자', '열기', '#/missions'], ['🔮', '운세 보기', '오늘의 운세 확인', '보기', '#/fortune'], ['🎰', '상품 맞추기', '무엇이 나와도 같은 값', '참여', '#/jackpot']]],
  ['💬', '톡과 친구', [
    ['💬', '톡 메시지 보내기', '친구나 단톡방에 글을 보내면', '톡', '#/talk'], ['📩', '첫 대화 보내기', '오늘의 첫 톡 적립', '보내기', '#/talk'], ['🤝', '새 친구 추가하기 (QR 포함)', '새 친구를 더하거나 QR로 추가', '추가', '#/friends'],
    ['🙋', '1촌 신청하기', '가까운 사이 신청', '이동', '#/story'], ['💞', '1촌 맺기', '서로 1촌 수락', '이동', '#/story'], ['👥', '모임에 들어가기', '관심 모임 가입', '모임', '#/club'], ['📞', '1분 넘게 통화하기', '음성·영상 통화 1분 이상', '통화', '#/talk'],
    ['💌', '축하 카드 보내기', '기념일 축하 카드 보내기', '이동', '#/anniv'], ['👀', '친구 스토리 둘러보기', '친구 소식 확인', '스토리', '#/story']]],
  ['📝', '글과 사진', [
    ['✍️', '짧은 글 쓰기', '모임이나 스토리에 글쓰기', '쓰기', '#/club'], ['🖼️', '사진·영상 글 올리기', '사진이나 영상이 든 글', '올리기', '#/club'], ['📄', '긴 글 쓰기', '300자 이상 블로그 글', '쓰기', '#/story'], ['💭', '댓글 쓰기', '댓글 남기기', '이동', '#/club'],
    ['👍', '좋아요 누르기', '공감 표현하기', '이동', '#/story'], ['🔁', '공유와 리포스트', '좋은 글 퍼트리기', '이동', '#/story'], ['📖', '남의 글 끝까지 읽기', '끝까지 읽으면 적립', '읽기', '#/story'], ['🗳️', '투표·설문·예약에 답하기', '모임 참여 활동', '이동', '#/club'],
    ['📷', '사진첩에 사진 담기', '사진 기록 저장', '이동', '#/photos'], ['❤️', '내 글이 좋아요·댓글·공유 받음', '반응이 달리면 저절로 적립', '스토리', '#/story']]],
  ['🎮', '게임과 퀴즈', [
    ['🎮', '게임 한 판 끝내기', '이기고 지는 것과 상관없이 끝까지 하면', '하기', '#/play'], ['🃏', '카드 뒤집기', '짝 맞추기 게임', '하기', '#/play'], ['💰', '가격 맞히기', '5문제 중 4개 이상 맞히기', '도전', '#/play'], ['⭐', '쉬운 게임', '5문제 중 4개 이상', '하기', '#/play'],
    ['❓', '상식 퀴즈 한 문제', '맞힌 문제마다 적립', '풀기', '#/trivia'], ['🛍️', '쇼핑 게임', '흥정하고 경매에 참여해요', '하기', '#/game'], ['🔨', '경매 게임 낙찰', '쇼핑게임의 경매 모음', '경매', '#/game'], ['🔥', '실시간 경매 신청', '경매마다 한 번', '경매', '#/live'], ['🌱', '텃밭 수확', '작물마다 값이 달라요', '수확', '#/farm'], ['😄', '얼굴 놀이와 윷놀이', '함께 즐기는 놀이', '하기', '#/play']]],
  ['📺', '영상과 광고', [['▶️', '영상 끝까지 보기', '영상마다 한 번', '보기', '#/videos'], ['📺', '영상 광고 보기', '광고마다 한 번', '보기', '#/video-ads'], ['📢', '대화 속 광고 끝까지 보기', '광고마다 하루 한 번', '톡', '#/talk']]],
  ['🌿', '생활과 기록', [
    ['❤️‍🩹', '건강 체크', '매일 건강 상태 기록', '기록', '#/health'], ['🚶', '걷기 기록', '하루 걸음 기록', '이동', '#/steps'], ['😴', '잠 기록', '잔 시간 적기', '이동', '#/health'], ['🎤', '노래방에서 노래하기', '노래 부르고 적립', '이동', '#/sing'], ['🎙️', '방송 5분 넘게 하기', '라이브 방송 진행', '이동', '#/onair'],
    ['📅', '일정과 예약 적기', '달력과 예약 관리', '이동', '#/calendar'], ['🧠', '성격 유형 테스트', '끝까지 하면 적립', '이동', '#/type16'], ['🧺', '중고 물건 올리기', '중고 거래와 나눔 등록', '올리기', '#/flea'], ['💼', '할 일 끝내기·출퇴근 적기', '근무와 할 일 체크', '이동', '#/work'], ['📒', '가계부 적기', '수입과 지출 기록', '이동', '#/ledger'],
    ['🐶', '반려동물 기록하기', '반려동물 일기', '이동', '#/pets'], ['🪪', '명함 담기', '디지털 명함 저장', '이동', '#/namecards'], ['📰', '카드 뉴스 끝까지 보기', '오늘의 소식', '보기', '#/cards'], ['🤖', 'AI 비서에게 묻기', '궁금한 것 물어보기', '묻기', '#/ai']]],
  ['🎉', '처음 한 번이나 가끔', [['👤', '프로필 완성하기', '처음 한 번 적립', '설정', '#/profile'], ['📨', '친구 초대', '친구가 가입하면 둘 다 적립', '초대', '#/invite'], ['📍', '단골 도장판 채우기', '한 판을 채울 때마다', '보기', '#/stamps'], ['🧩', '조각 9개 모으기', '출석한 날 조각 하나', '보기', '#/perks?at=puzzle']]],
];
const MENU8: readonly (readonly [string, string, string])[] = [['#/video-ads', '📺', '영상 광고'], ['#/missions', '🎯', '미션'], ['#/play', '🎮', '게임'], ['#/wallet', '🎟️', '지갑'], ['#/invite', '🤝', '친구 초대'], ['#/lotto', '🍀', '행운 번호'], ['#/fortune', '🔮', '운세'], ['#/history', '🧾', '적립 내역']];
const on = (href: string) => routeOn(href.split('?')[0]!);

/** 한 줄: 그림과 할 일, 설명, 오른쪽 연두 단추 */
export const wayRow = ([em, t, d, go, href]: Way, done = false) => h('li', {}, emoji3d(em, 24), h('span', {}, h('b', {}, t), h('small', {}, d)), done ? h('span', { class: 'btn btn--sm btn--ghost', 'aria-disabled': 'true' }, '완료')
  : h('a', { class: 'btn btn--sm', href, 'aria-label': `${tr(t)} ${tr(go)}`, onclick: href.startsWith('#/perks?at=') ? (e: Event) => { const el = document.getElementById(href.endsWith('poll') ? 'pl-h' : 'pz-h'); e.preventDefault(); el?.scrollIntoView({ block: 'start' }); } : undefined }, go));

export function perksTop(got: Promise<Overview>, attended: Promise<boolean>): { card: HTMLElement; groups: HTMLElement } {
  const have = h('b', { class: 'num ly-bal' }, '…'), sub = h('small', { class: 'num' }), groups = h('div', { class: 'ly' });
  void got.then((o) => { set(have, `${fmtNum(o.balance)}P`); set(sub, tr('오늘 적립 {0}P · 할인권 {1}장').replace('{0}', fmtNum(o.today.earned)).replace('{1}', fmtNum(o.coupons))); }, () => set(have, '-'));
  const draw = (came: boolean) => set(groups, ...WAYS.map(([em, name, list]) => { const l = list.filter((w) => on(w[4])); return l.length ? h('section', { class: 'ly-ways' }, h('h2', {}, emoji3d(em, 22), h('span', {}, name), h('i', { class: 'num' }, `(${l.length})`)), h('ul', {}, ...l.map((w) => wayRow(w, came && w[1] === '출석하기')))) : null; }));
  draw(false); void attended.then((y) => { if (y) draw(true); }, () => {});
  return { groups, card: h('div', { class: 'ly' }, h('section', { class: 'ly-balance' }, h('small', {}, '까까바톡 포인트'), have, sub, h('div', { class: 'ly-two' }, h('a', { class: 'btn', href: '#/missions' }, '내 리워드 보기'), h('a', { class: 'btn btn--line', href: routeOn('#/exchange') ? '#/exchange' : '#/wallet' }, '할인권 교환소'))),
    h('div', { class: 'ly-h' }, h('h2', {}, '리워드 메뉴')), h('nav', { class: 'ly-fun', 'aria-label': '리워드 메뉴' }, ...MENU8.filter(([x]) => on(x)).map(([href, em, n]) => h('a', { href }, emoji3d(em, 28), h('b', {}, n))))) };
}
