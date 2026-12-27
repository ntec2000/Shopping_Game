/** 한 그릇 라면집 규칙: 손님 말에 맞춰 물·면·간·고명을 맞춘다. 손님 다섯 분, 한 분에 100점 */
export const GUESTS = 5;
export const WATER = { low: 450, mid: 550, high: 650 } as const;
/** 면을 넣고 익히는 시간(분). 놀이에서는 1분이 3초다 */
export const NOODLE = { firm: 3, mid: 4, soft: 5 } as const;
export const MINUTE = 3, POUR = 190, FULL = 800, HEAT = 2.4;
export type Water = keyof typeof WATER; export type Noodle = keyof typeof NOODLE; export type Taste = 'mild' | 'mid' | 'hot'; export type Egg = 'none' | 'soft' | 'hard';
export const EXTRAS = ['onion', 'cheese', 'kimchi', 'dumpling'] as const; export type Extra = (typeof EXTRAS)[number];
export interface Order { water: Water; noodle: Noodle; taste: Taste; egg: Egg; extras: Extra[]; face: string }
export const SAY = {
  water: { low: '국물은 적게', mid: '국물은 보통으로', high: '국물은 넉넉히' }, noodle: { firm: '면은 꼬들하게', mid: '면은 알맞게', soft: '면은 푹 퍼지게' },
  taste: { mild: '간은 싱겁게', mid: '간은 보통으로', hot: '맛은 얼큰하게' }, egg: { none: '계란은 빼고', soft: '계란은 반숙으로', hard: '계란은 완숙으로' },
  extras: { onion: '대파', cheese: '치즈', kimchi: '김치', dumpling: '만두' } as Record<Extra, string>,
};
/** 맛 맞추기: 스프 반 봉 단위와 고춧가루 */
export const SOUP: Record<Taste, [number, number]> = { mild: [1, 0], mid: [2, 0], hot: [2, 1] };
/** 계란이 익는 시간(분): 반숙 1~2분, 완숙 2.5분 이상 */
export const eggState = (min: number): Egg => (min < 0 ? 'none' : min >= 2.5 ? 'hard' : 'soft');
export interface Grade { water: number; noodle: number; taste: number; top: number; total: number; say: string }
type Rng = () => number;
export type Step = 'water' | 'heat' | 'cook' | 'done';
const FACES = ['granny', 'man', 'girl', 'student', 'woman', 'grandpa', 'boy', 'worker', 'blond', 'beard'];

export function makeOrders(rng: Rng): Order[] {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rng() * a.length)]!; const faces = [...FACES];
  return Array.from({ length: GUESTS }, (_, i) => {
    const left = [...EXTRAS], extras: Extra[] = []; for (let k = 0; k < (i === 0 ? 0 : i < 3 ? 1 : 2); k++) extras.push(left.splice(Math.floor(rng() * left.length), 1)[0]!);
    return { water: pick(['low', 'mid', 'high'] as const), noodle: pick(['firm', 'mid', 'soft'] as const), taste: i === 0 ? pick(['mild', 'mid'] as const) : pick(['mild', 'mid', 'hot'] as const), egg: i === 0 ? 'none' : pick(['none', 'soft', 'hard'] as const), extras, face: faces.splice(Math.floor(rng() * faces.length), 1)[0]! };
  });
}
const near = (d: number, ok: number, bad: number) => Math.round(25 * Math.max(0, Math.min(1, (bad - d) / (bad - ok))));
export class Ramen {
  readonly orders: Order[]; at = 0; score = 0; grades: Grade[] = [];
  step: Step = 'water'; ml = 0; pouring = false; heat = 0; boil = false;
  /** 면·계란을 넣은 뒤 지난 시간(분). 넣지 않았으면 -1 */
  noodle = -1; egg = -1; soup = 0; chili = 0; extras: Extra[] = []; events: ('boil' | 'minute')[] = [];
  constructor(rng: Rng = Math.random) { this.orders = makeOrders(rng); }
  get order(): Order { return this.orders[Math.min(this.at, GUESTS - 1)]!; }
  get over() { return this.at >= GUESTS; }
  tick(dt: number) {
    if (this.step === 'water' && this.pouring) this.ml = Math.min(FULL, this.ml + POUR * dt);
    if (this.step === 'heat' && (this.heat += dt) >= HEAT) { this.step = 'cook'; this.boil = true; this.events.push('boil'); }
    if (this.step === 'cook') { const was = Math.floor(this.noodle); if (this.noodle >= 0) { this.noodle = Math.min(12, this.noodle + dt / MINUTE); if (Math.floor(this.noodle) > was) this.events.push('minute'); } if (this.egg >= 0) this.egg += dt / MINUTE; }
  }
  light() { if (this.step !== 'water' || this.ml < 100) return false; this.pouring = false; this.step = 'heat'; return true; }
  add(x: 'noodle' | 'soup' | 'chili' | 'egg' | Extra): boolean {
    if (this.step !== 'cook') return false;
    if (x === 'noodle') { if (this.noodle >= 0) return false; this.noodle = 0; }
    else if (x === 'egg') { if (this.egg >= 0) return false; this.egg = 0; }
    else if (x === 'soup') { if (this.soup >= 4) return false; this.soup++; }
    else if (x === 'chili') { if (this.chili >= 3) return false; this.chili++; }
    else { if (this.extras.includes(x)) return false; this.extras.push(x); }
    return true;
  }
  serve(): Grade | null {
    if (this.step !== 'cook' || this.noodle < 0) return null;
    const o = this.order, [s, c] = SOUP[o.taste];
    const water = near(Math.abs(this.ml - WATER[o.water]), 20, 130), noodle = near(Math.abs(this.noodle - NOODLE[o.noodle]), .25, 1.8);
    const taste = Math.max(0, 25 - Math.abs(this.soup - s) * 10 - Math.abs(this.chili - c) * 8);
    const wrong = EXTRAS.filter((x) => o.extras.includes(x) !== this.extras.includes(x)).length, e = eggState(this.egg);
    const top = Math.max(0, 25 - wrong * 9 - (e === o.egg ? 0 : e === 'none' || o.egg === 'none' ? 12 : 7));
    const worst = Math.min(water, noodle, taste, top);
    const say = worst >= 22 ? '딱 제가 바라던 맛이에요' : worst === noodle ? this.noodle > NOODLE[o.noodle] ? '면이 조금 퍼졌어요' : '면이 덜 익었어요'
      : worst === water ? this.ml > WATER[o.water] ? '국물이 많아요' : '국물이 모자라요' : worst === taste ? this.soup * 2 + this.chili > s * 2 + c ? '간이 너무 세요' : '간이 심심해요' : '고명이 주문과 달라요';
    const g = { water, noodle, taste, top, total: water + noodle + taste + top, say }; this.grades.push(g); this.score += g.total; this.step = 'done'; return g;
  }
  next() { if (this.step !== 'done') return; this.at++; this.step = 'water'; this.ml = 0; this.pouring = false; this.heat = 0; this.boil = false; this.noodle = this.egg = -1; this.soup = this.chili = 0; this.extras = []; }
}
