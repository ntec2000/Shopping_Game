/** 위젯 목록과 배치. 관리자가 화면마다 기본 배치를 정하고, 회원은 자기 기기에서 바꾼다 */
export const SCREENS = { home: '홈', friends: '친구', me: '마이' } as const;
export type Screen = keyof typeof SCREENS;
/** wide: 가로 두 칸, tall: 세로 두 칸(그림이 있는 것). 나머지는 한 칸이고, 짝이 안 맞는 마지막 한 칸은 가로로 넓힌다. to: 누르면 여는 화면(그 기능이 꺼져 있으면 위젯도 숨긴다) */
export interface Widget { name: string; say: string; e: string; to: string; wide?: true; tall?: true }
export const WIDGETS: Record<string, Widget> = {
  weather: { name: '날씨', say: '고른 도시의 지금 기온', e: '☀️', to: '#/weather', tall: true }, clock: { name: '세계 시계', say: '고른 도시의 바늘 시계', e: '🌍', to: '#/clock', wide: true },
  now: { name: '시계', say: '큰 바늘 시계와 오늘 날짜', e: '⏱️', to: '#/clock', tall: true }, dday: { name: 'D-day', say: '가장 가까운 기념일', e: '💖', to: '#/anniv' },
  birthday: { name: '다가오는 생일', say: '친구 생일 세 명까지', e: '🎂', to: '#/anniv', wide: true }, plan: { name: '일정', say: '오늘과 다음 일정', e: '📅', to: '#/calendar' },
  todo: { name: '할 일', say: '끝내지 않은 할 일', e: '📋', to: '#/work' }, memo: { name: '메모', say: '이 기기에만 남는 쪽지', e: '✍️', to: '', tall: true }, alarm: { name: '알람', say: '다음에 울릴 알람', e: '⏰', to: '#/clock' },
  unread: { name: '안 읽은 톡', say: '읽지 않은 메시지 수', e: '💬', to: '#/talk' }, wallet: { name: '포인트와 할인권', say: '내 포인트와 할인권 수', e: '🪙', to: '#/history' }, attend: { name: '출석', say: '이어서 출석한 날', e: '🏅', to: '#/perks' },
  lotto: { name: '행운 번호', say: '오늘의 로또 재미 번호', e: '🍀', to: '#/lotto', wide: true }, fortune: { name: '오늘의 운세', say: '생일로 보는 오늘', e: '🔮', to: '#/fortune' },
  news: { name: '뉴스', say: '새 뉴스 제목 세 줄', e: '📰', to: '', wide: true }, steps: { name: '걷기', say: '오늘 걸음과 목표', e: '🏃', to: '#/steps' }, rank: { name: '활동 계급', say: '지금 계급과 다음까지', e: '🏆', to: '#/points' },
  mission: { name: '오늘의 미션', say: '세 가지 중 끝낸 수', e: '🎯', to: '#/missions' }, type16: { name: '성격 유형', say: '내 성격 유형', e: '🧠', to: '#/type16', tall: true },
  board: { name: '게시판 새 글', say: '공개 게시판 새 글 세 개', e: '🗣️', to: '#/club', wide: true }, photo: { name: '사진 추억', say: '몇 년 전 오늘이나 최근 사진', e: '📸', to: '#/photos', tall: true },
  parcel: { name: '택배', say: '아직 받지 않은 택배', e: '📦', to: '#/parcels' }, auction: { name: '다음 경매', say: '실시간 경매까지 남은 시간', e: '🔨', to: '#/live' },
  games: { name: '게임 바로가기', say: '자주 하는 게임 네 칸', e: '🎮', to: '#/play', wide: true }, ad: { name: '광고', say: '매장과 까까바 광고', e: '📣', to: '', wide: true },
};
export type Plan = Partial<Record<Screen | 'off', string[]>>;
export const DEFAULT: Record<Screen, string[]> = { home: ['weather', 'dday', 'plan', 'clock'], friends: ['birthday'], me: ['now', 'memo'] };

const list = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && Object.hasOwn(WIDGETS, x)))] : undefined;
/** 서버나 기기에 적힌 값. 모르는 위젯은 뺀다. 화면이 하나도 없으면 null(아직 정하지 않음) */
export function readPlan(v: unknown): Plan | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, out: Plan = {};
  for (const k of ['home', 'friends', 'me', 'off'] as const) { const l = list(o[k]); if (l) out[k] = l; }
  return Object.keys(out).length ? out : null;
}
/** 회원이 정한 배치: 계정에 적힌 것이 기준이고, 없으면 이 기기 것 */
export function minePlan(account: unknown, local: string): Plan | null { return readPlan(account !== undefined ? account : parsed(local)); }
/** 아직 못 올린 바꿈: 바꾼 화면만. null은 '처음 배치로' */
export type Edit = Partial<Record<Screen, string[] | null>>;
const parsed = (s: string): unknown => { try { return JSON.parse(s || 'null'); } catch { return null; } };
export function readEdit(s: string): Edit {
  const o = (parsed(s) ?? {}) as Record<string, unknown>, out: Edit = {};
  for (const k of Object.keys(SCREENS) as Screen[]) { const l = o[k] === null ? null : list(o[k]); if (l !== undefined) out[k] = l; }
  return out;
}
/** 배치 위에 바꾼 화면만 얹는다 */
export function overlay(base: Plan | null, edit: Edit): Plan | null {
  const out: Plan = { ...base };
  for (const [k, l] of Object.entries(edit) as [Screen, string[] | null][]) { if (l) out[k] = l; else delete out[k]; }
  return Object.keys(out).length ? out : null;
}
/** 고를 수 있는 위젯: 관리자가 끈 것은 뺀다 */
export const pool = (admin: Plan | null) => Object.keys(WIDGETS).filter((k) => !admin?.off?.includes(k));
/** 회원이 정한 배치 → 관리자가 정한 배치 → 처음 배치 */
export const shown = (at: Screen, admin: Plan | null, mine: Plan | null): string[] => { const can = pool(admin); return (mine?.[at] ?? admin?.[at] ?? DEFAULT[at]).filter((k) => can.includes(k)); };
