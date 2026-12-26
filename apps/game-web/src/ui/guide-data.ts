/** 이용 가이드 내용. 화면(주소 앞부분)마다 카드 몇 장. 그림은 시험 계정으로 at 화면을 찍은 것(public/guide/키-번호.webp), sel은 동그라미를 칠 곳, pre는 찍기 전에 누를 곳.
 *  글만 고치면 화면이 따라 바뀐다. 그림은 scratchpad의 guide-shoot.mjs로 다시 찍는다 */
export interface GuideStep { t: string; d: string; at: string; sel?: string; pre?: string }
export interface Guide { name: string; steps: GuideStep[]; go?: string }

export const GUIDES: Record<string, Guide> = {
  '#/friends': { name: '친구 추가', go: '#/friends', steps: [
    { t: '친구 추가 단추', d: '친구 화면 오른쪽 위의 사람+ 단추를 눌러요.', at: '#/friends', sel: '[aria-label="친구 추가"]' },
    { t: '쉬운 방법 고르기', d: 'QR 찍기, 연락처, 아이디, 초대 링크 중 하나를 골라요. 아래에는 추천 친구가 있어요.', at: '#/friends', pre: '[aria-label="친구 추가"]', sel: '.add-grid' },
    { t: '내 연락처에서 찾기', d: '연락처 창에서 모두 선택을 누르면, 까까바톡 회원 옆 [추가]로 바로 친구가 돼요. 아직 회원이 아니면 [초대]로 문자를 보내요.', at: '#/friends', sel: '.k-book' },
  ] },
  '#/talk/r/': { name: '대화방', steps: [
    { t: '글 보내기', d: '아래 칸에 글을 쓰고 보내기를 눌러요. 왼쪽 + 단추로 사진, 파일, 일정을 보내요.', at: '@room', sel: 'textarea' },
    { t: '사람 사진과 글 누르기', d: '단톡에서 사람 사진을 누르면 프로필이 열리고, 친구가 아니면 [친구 추가]가 보여요. 글을 길게 누르면 답장, 공감, 복사, 전달, 삭제를 골라요.', at: '@room' },
  ] },
  '#/talk': { name: '채팅', go: '#/talk', steps: [
    { t: '새 대화', d: '오른쪽 위 말풍선+ 단추를 눌러 친구를 골라요. 여러 명을 고르면 단톡방이 돼요.', at: '#/talk', sel: '[aria-label="새 대화 (여럿 고르면 단톡)"]' },
    { t: '단톡방 찾기', d: '새 대화 창 아래 [단톡방 찾기]에서 공개된 방을 찾아 참여를 신청해요. 방장이 받아 주면 바로 들어가요.', at: '#/talk', pre: '[aria-label="새 대화 (여럿 고르면 단톡)"]', sel: '[role=dialog] .btn--ghost:last-of-type' },
    { t: '대화 나눠 보기', d: '위쪽 칸을 눌러 1:1, 단톡, 안 읽음, 가게 대화만 골라 봐요.', at: '#/talk', sel: '.talk-filters' },
  ] },
  '#/story': { name: '마이 스토리', go: '#/story', steps: [
    { t: '글 올리기', d: '[+ 첫 글 올리기]로 사진, 글, 짧은 영상을 올려요. 비밀로 올리면 고른 친구만 봐요.', at: '#/story', sel: 'main .btn' },
  ] },
  '#/club': { name: '커뮤니티', go: '#/club', steps: [
    { t: '모임 찾기와 만들기', d: '[모임 찾기]에서 가입을 신청하거나, [모임 만들기]로 직접 열어요. 운영진이 받아 주면 들어가요.', at: '#/club', sel: 'main .club' },
  ] },
  '#/perks': { name: '리워드', go: '#/perks', steps: [
    { t: '내 포인트', d: '맨 위에서 포인트, 할인권, 오늘 적립을 봐요. 포인트는 현금으로 바꿀 수 없어요.', at: '#/perks', sel: 'main section' },
    { t: '데일리 미션', d: '출석, 원판, 미니 게임, 친구 추가처럼 하루에 할 일을 하면 포인트가 쌓여요. 오늘 높은 포인트 미션은 위쪽에 있어요.', at: '#/perks', sel: 'main section:nth-of-type(2)' },
  ] },
  '#/my-rank': { name: '계급과 포인트', go: '#/my-rank', steps: [
    { t: '내 계급 보기', d: '마이페이지의 계급 카드를 누르면 열려요. 지금 계급과 다음 계급까지 남은 포인트가 보여요.', at: '#/my-rank', sel: '.rkc' },
    { t: '진급하면 받는 것', d: '축하 포인트를 한 번 받고, 활동으로 모을 때마다 더 받는 하루 보너스도 커져요.', at: '#/my-rank', sel: '.rg-gain' },
    { t: '활동별 포인트', d: '활동마다 얼마를 하루 몇 번 받는지 봐요. 줄을 누르면 그 화면이 열려요.', at: '#/my-rank?tab=acts', sel: '.rg-acts' },
    { t: '궁금할 때', d: '이용 안내에서 처음 할 일과 자주 묻는 것을 읽어요.', at: '#/my-rank?tab=how', sel: '.rg-steps' },
  ] },
  '#/play': { name: '게임', go: '#/play', steps: [
    { t: '바로 하는 게임', d: '[플레이]를 누르면 바로 시작해요. 오늘의 미션에 있는 게임은 끝까지 하면 포인트를 받아요.', at: '#/play', sel: 'text=플레이' },
  ] },
  '#/shops': { name: '가게', go: '#/shops', steps: [
    { t: '가게 찾기', d: '위쪽에서 종류를 고르고 내 동네를 정하면 가까운 가게가 나와요. 가게를 누르면 가게 톡이 열려요.', at: '#/shops', sel: 'text=내 동네 정하기' },
    { t: '견적과 예약', d: '[견적 요청하기]로 여러 가게에 한 번에 묻고, [견적·예약 보기]에서 값과 날짜를 비교해요.', at: '#/shops', sel: 'text=견적 요청하기' },
  ] },
  '#/bookings': { name: '예약', go: '#/bookings', steps: [
    { t: '받은 견적 비교', d: '여러 가게의 견적을 나란히 보고 골라요.', at: '#/bookings', sel: 'text=견적 요청하기' },
    { t: '예약·픽업 QR', d: '톡에서 예약하면 여기에 QR 카드가 생겨요. 가게에서 보여 주면 돼요.', at: '#/bookings', sel: 'text=톡에서 예약하러 가기' },
  ] },
  '#/me': { name: '마이페이지', go: '#/me', steps: [
    { t: '내 정보와 설정', d: '리워드, 선물함, 알림, 위치를 여기서 봐요. 오른쪽 위 QR로 친구가 나를 추가해요.', at: '#/me', sel: '[aria-label="내 친구 추가 QR"]' },
    { t: '사장님 모드', d: '켜면 내 가게를 열고 오늘의 특가를 톡으로 보낼 수 있어요.', at: '#/me', sel: 'text=사장님(제휴점) 모드' },
  ] },
  '#/': { name: '홈', go: '#/', steps: [
    { t: '홈 한눈에', d: '바로 하는 게임, 동네 인기 특가, 실시간 경매가 모여 있어요. 특가를 누르면 매장 톡이 바로 열려요.', at: '#/', sel: 'text=동네 인기 특가' },
  ] },
};
/** 이 화면에 맞는 가이드: 주소가 가장 길게 맞는 것 */
export function guideFor(route: string): [string, Guide] | null {
  const key = Object.keys(GUIDES).filter((k) => k === '#/' ? route === '#/' || route === '' : route.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return key ? [key, GUIDES[key]!] : null;
}
export const slug = (key: string) => key.replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') || 'home';
