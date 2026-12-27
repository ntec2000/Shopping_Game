/** 활동별 포인트 안내의 이름, 갈 곳, 설명. 얼마를 하루 몇 번 주는지는 서버(GET /v1/points/guide)가 정한다 */
import { ACTS, EVENTS, type Act, type EventKind } from '../talk/earn-data.ts';

/** 묶음 이름과 그 안의 id. 적힌 차례대로 보인다 */
export const GROUPS: readonly [title: string, ids: readonly string[]][] = [
  ['날마다 하는 일', ['attendance', 'attendanceWeek', 'mission', 'timer', 'raffle', 'poll', 'roulette', 'gift', 'fortune', 'jackpot']],
  ['톡과 친구', ['talkmsg', 'act.talk', 'evt.friend', 'act.friend', 'evt.chon', 'evt.chonAsk', 'evt.call', 'evt.greet', 'evt.join', 'evt.visit']],
  ['글과 사진', ['evt.blog', 'evt.media', 'evt.post', 'act.post', 'evt.comment', 'act.comment', 'evt.share', 'evt.browse', 'evt.like', 'act.answer', 'evt.photo', 'evt.gotLike', 'evt.gotComment', 'evt.gotShare']],
  ['게임과 퀴즈', ['games', 'game', 'memory', 'priceQuiz', 'easy', 'quizbank', 'auctionWin', 'liveJoin', 'farm', 'evt.play']],
  ['영상과 광고', ['video', 'videoAd', 'adView']],
  ['생활과 기록', ['health', 'evt.walk', 'evt.sleep', 'evt.sing', 'evt.air', 'evt.plan', 'evt.test', 'act.market', 'act.work', 'act.money', 'act.pet', 'act.card', 'act.news', 'act.ai']],
  ['처음 한 번이나 가끔', ['evt.profile', 'invite', 'stamp', 'puzzle']],
];
type Row = readonly [name: string, href: string, note?: string];
const ROWS: Record<string, Row> = {
  attendance: ['출석하기', '#/perks', '7일 동안 날마다 값이 달라요'], attendanceWeek: ['7일 모두 출석', '#/perks', '이어서 7일을 채울 때'],
  mission: ['오늘의 미션 3개', '#/missions', '3개를 모두 하면'], timer: ['타임 혜택', '#/perks', '기다린 뒤 받기'], raffle: ['매일 포인트', '#/raffle'], poll: ['오늘의 질문', '#/perks'],
  roulette: ['룰렛', '#/roulette', '무엇이 나와도 같은 값'], gift: ['선물 상자', '#/perks', '무엇이 나와도 같은 값'], fortune: ['운세 보기', '#/fortune'], jackpot: ['상품 맞추기', '#/jackpot', '무엇이 나와도 같은 값'],
  talkmsg: ['톡 메시지 보내기', '#/talk', '1분에 20개까지'], 'evt.visit': ['친구 스토리 둘러보기', '#/story'],
  'evt.gotLike': ['내 글이 좋아요를 받음', '#/story'], 'evt.gotComment': ['내 글에 댓글이 달림', '#/story'], 'evt.gotShare': ['내 글이 공유됨', '#/story'],
  games: ['게임 한 판 끝내기', '#/arcade', '게임마다 하루 3판, 그다음은 1P'], memory: ['카드 뒤집기', '#/memory'], priceQuiz: ['가격 맞히기', '#/quiz', '5문제 중 4개'], easy: ['쉬운 게임', '#/play', '5문제 중 4개'],
  quizbank: ['상식 퀴즈 한 문제', '#/trivia', '맞힌 문제마다'], auctionWin: ['경매 게임 낙찰', '#/game'], liveJoin: ['실시간 경매 신청', '#/live', '경매마다 한 번'], farm: ['텃밭 수확', '#/farm', '작물마다 값이 달라요'],
  video: ['영상 끝까지 보기', '#/videos', '영상마다 한 번'], videoAd: ['영상 광고 보기', '#/video-ads', '광고마다 한 번'], adView: ['대화 속 광고 끝까지 보기', '#/talk', '광고마다 하루 한 번'],
  health: ['건강 체크', '#/health'], 'evt.profile': ['프로필 완성하기', '#/profile', '처음 한 번'], invite: ['친구 초대', '#/invite', '친구가 가입하면 둘 다'], stamp: ['단골 도장판 채우기', '#/stamps', '한 판을 채울 때마다'], puzzle: ['조각 9개 모으기', '#/perks', '출석한 날 조각 하나'],
};
const EVENT_TO: Partial<Record<EventKind, string>> = { friend: '#/friends', chonAsk: '#/story', chon: '#/story', join: '#/club', call: '#/talk', greet: '#/anniv', photo: '#/photos', air: '#/onair', plan: '#/calendar', test: '#/type16', sing: '#/sing', walk: '#/steps', sleep: '#/health', play: '#/face-play' };
/** 모르는 id(서버가 먼저 새로워졌을 때)는 null: 보이지 않는다 */
export function rowOf(id: string): Row | null {
  if (Object.hasOwn(ROWS, id)) return ROWS[id]!;
  const [kind, name] = id.split('.') as [string, string];
  if (kind === 'act' && Object.hasOwn(ACTS, name)) return ACTS[name as Act];
  if (kind === 'evt' && Object.hasOwn(EVENTS, name)) return [EVENTS[name as EventKind], EVENT_TO[name as EventKind] ?? '#/story'];
  return id === 'game' ? ACTS.game : null;
}
