// 까까 텃밭(육성 게임) 규칙. 화면과 분리한 순수 함수라 서버(PHP)로 옮길 때 그대로 따라 쓰면 된다.
// 미리보기 단계: 이 기기에만 저장하고 포인트·할인권은 실제로 주지 않는다.

export type CropId = 'tomato' | 'berry' | 'potato' | 'apple';
export interface Crop { id: CropId; icon: string; name: string; goal: number; reward: string }
/** goal = 수확까지 필요한 성장치. 물 1번 = 10. 하루 기본 물방울 10개 기준 약 1~3주 */
export const CROPS: Crop[] = [
  { id: 'tomato', icon: '🍅', name: '방울토마토', goal: 700, reward: '1,000원 할인권' },
  { id: 'berry', icon: '🍓', name: '딸기', goal: 1000, reward: '2,000원 할인권' },
  { id: 'potato', icon: '🍠', name: '고구마', goal: 1400, reward: '3,000원 할인권' },
  { id: 'apple', icon: '🍎', name: '사과', goal: 2100, reward: '5,000원 할인권' },
];
export const STAGES = ['씨앗', '새싹', '떡잎', '줄기', '꽃', '열매'] as const;
export const GROW_PER_DROP = 10;
export const DAILY_DROPS = 10;
/** 3일 이상 연속으로 들르면 하루 보너스 */
export const STREAK_BONUS = 5;
/** 실제 연결 때 미션별 물방울 (미리보기에서는 안내만) */
export const MISSION_DROPS: [string, number][] = [['출석', 5], ['영상 1편', 3], ['상식 퀴즈 정답', 1], ['경매 참여', 2], ['룰렛·잭팟', 1]];

export interface FarmState { crop: CropId | null; grow: number; drops: number; lastDay: string; streak: number; harvests: number }
export const newFarm = (): FarmState => ({ crop: null, grow: 0, drops: 0, lastDay: '', streak: 0, harvests: 0 });

const crop = (id: CropId) => CROPS.find((c) => c.id === id)!;
const prevDay = (day: string) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
/** 한국 시간 날짜 (YYYY-MM-DD) */
export const kstDay = (now = Date.now()) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);

export function plant(s: FarmState, id: CropId): FarmState {
  if (s.crop) throw new Error('이미 키우는 작물이 있어요');
  if (!CROPS.some((c) => c.id === id)) throw new Error('없는 작물이에요');
  return { ...s, crop: id, grow: 0 };
}

/** 하루 한 번 물방울 받기. 받은 개수와 새 상태를 돌려준다 */
export function claimDaily(s: FarmState, today: string): { state: FarmState; got: number } {
  if (s.lastDay === today) return { state: s, got: 0 };
  const streak = s.lastDay === prevDay(today) ? s.streak + 1 : 1;
  const got = DAILY_DROPS + (streak >= 3 ? STREAK_BONUS : 0);
  return { state: { ...s, drops: s.drops + got, lastDay: today, streak }, got };
}

/** 물 주기 (n번). 수확 가능 수치를 넘겨서는 주지 않는다 */
export function water(s: FarmState, n = 1): FarmState {
  if (!s.crop) throw new Error('먼저 씨앗을 심어 주세요');
  const room = Math.ceil((crop(s.crop).goal - s.grow) / GROW_PER_DROP);
  const use = Math.min(n, s.drops, room);
  if (use <= 0) throw new Error(room <= 0 ? '이제 수확할 수 있어요' : '물방울이 없어요');
  return { ...s, drops: s.drops - use, grow: s.grow + use * GROW_PER_DROP };
}

export function progress(s: FarmState) {
  if (!s.crop) return { pct: 0, stage: 0, ready: false, left: 0 };
  const g = crop(s.crop).goal, pct = Math.min(1, s.grow / g);
  return { pct, stage: Math.min(STAGES.length - 1, Math.floor(pct * (STAGES.length - 1))), ready: s.grow >= g, left: Math.max(0, Math.ceil((g - s.grow) / GROW_PER_DROP)) };
}

export function harvest(s: FarmState): { state: FarmState; reward: string } {
  if (!s.crop || !progress(s).ready) throw new Error('아직 수확할 수 없어요');
  return { state: { ...s, crop: null, grow: 0, harvests: s.harvests + 1 }, reward: crop(s.crop).reward };
}
