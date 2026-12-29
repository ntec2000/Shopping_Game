/** 업종마다 다른 안내 칸. 가게가 스스로 적은 글이고 앱이 확인한 것이 아니다. 모르는 이름의 칸은 버린다 */
export type Fact = [string, string];
type Ask = [string, string];
const STAY: Ask[] = [['들어가는 시간', '예: 오후 3시부터'], ['나가는 시간', '예: 오전 11시까지'], ['대실', '예: 4시간, 낮 12시부터 저녁 8시까지'], ['취소 안내', '예: 하루 전까지 무료']];
const CLINIC: Ask[] = [['진료 과목', '예: 내과, 소아청소년과'], ['점심시간', '예: 오후 1시부터 2시'], ['야간·24시', '예: 수요일은 밤 9시까지'], ['휴진 안내', '예: 공휴일은 쉬어요']];
const DRUG: Ask[] = [['약국 종류', '예: 일반 약국, 심야 약국'], ['처방 조제', '예: 처방전을 가져오면 조제해요'], ['야간·휴일', '예: 토요일은 저녁 6시까지']];
const ROOM: Ask[] = [['인원', '예: 기준 2명, 최대 4명'], ['침대', '예: 퀸 1개'], ['대실 값', '예: 4시간 30,000원'], ['편의시설', '예: 와이파이, 주차, 금연']];
const STYLE: Ask[] = [['걸리는 시간', '예: 60분'], ['담당', '예: 원장']];
const MENU: Ask[] = [['원산지', '예: 돼지고기 국내산'], ['알레르기 재료', '예: 밀, 달걀, 우유'], ['추가 선택', '예: 공기밥 1,000원']];
const ALL = new Set([STAY, CLINIC, DRUG, ROOM, STYLE, MENU].flat().map(([n]) => n));

export const shopAsks = (cat: string, biz: string): Ask[] => cat === 'stay' ? STAY : /^K14\.[015](\.|$)/.test(biz) ? CLINIC : /^K14\.2(\.|$)/.test(biz) ? DRUG : [];
export const goodsAsks = (kind: string, biz: string): Ask[] => kind === 'stay' ? ROOM : /^K13(\.|$)/.test(biz) ? STYLE : /^K0[12](\.|$)|^K03\.7(\.|$)/.test(biz) ? MENU : [];
/** 받은 값을 다시 고른다. 칸마다 60자, 같은 칸은 한 번 */
export function readFacts(v: unknown): Fact[] {
  const out = new Map<string, string>();
  for (const x of (Array.isArray(v) ? v : []).slice(0, 8)) if (Array.isArray(x) && typeof x[0] === 'string' && ALL.has(x[0]) && typeof x[1] === 'string') { const t = x[1].replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 60); if (t) out.set(x[0], t); }
  return [...out];
}
