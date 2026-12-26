/** v9 작은 기능 규칙 (서버 apps/api-php/src/Services/Extras.php 와 같은 숫자) */
export const MISSIONS: Record<string, [name: string, href: string]> = {
  attendance: ['출석 체크하기', '#/'], video: ['영상 1개 보기', '#/videos'], quiz: ['상식 퀴즈 맞히기', '#/trivia'],
  mini: ['1분 게임 성공하기', '#/play'], roulette: ['매장 룰렛 돌리기', '#/roulette'], fortune: ['오늘의 운세 보기', '#/fortune'],
  game: ['경매 게임 하기', '#/game'], live: ['실시간 경매 입찰하기', '#/live'], gift: ['선물 상자 열기', '#/roulette'],
};
export const MISSION_BONUS = 300, INVITE_POINTS = 500, INVITE_MAX = 30, STAMP_GOAL = 10, STAMP_POINTS = 1000, HEALTH_POINTS = 100, HEALTH_MIN = 3;

const fnv = (s: string) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0; return x; };
/** 날짜마다 바뀌는 미션 3개 (같은 날엔 누구나 같은 3개) */
export const pickMissions = (day: string) => Object.keys(MISSIONS).sort((a, b) => fnv(`${day}|${a}`) - fnv(`${day}|${b}`)).slice(0, 3);
/** 랭킹에 보이는 이름: 아이디를 가린 4글자 */
export const maskName = (id: string) => `까까 회원 ${(fnv(`rank|${id}`) & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
export const validCode = (c: string) => /^[A-Z2-9]{8}$/.test(c.trim().toUpperCase());
/** 이번 주 월요일 (KST 날짜 문자열 기준) */
export function mondayOf(day: string) {
  const d = new Date(`${day}T00:00:00Z`), back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}
