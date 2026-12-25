/** 골목 식당 규칙: 손님 주문 → 불에 올리기 → 다 되면 접시에 → 고명 얹기 → 손님께. 세 분을 놓치면 끝난다 */
export const DISHES = ['ramen', 'dumpling', 'curry', 'oden', 'stew'] as const;
export const TOPS = ['egg', 'cheese', 'chili', 'greens'] as const;
export type Dish = (typeof DISHES)[number]; export type Top = (typeof TOPS)[number];
export const NAME: Record<Dish | Top, string> = { ramen: '라면', dumpling: '만두', curry: '카레', oden: '어묵', stew: '찌개', egg: '계란', cheese: '치즈', chili: '고추', greens: '상추' };
/** 익는 시간(초) */
export const TIME: Record<Dish, number> = { ramen: 3, dumpling: 4, curry: 5, oden: 3.5, stew: 6 };
/** 다 된 뒤 타기까지(초) */
export const HOLD = 7;
export const FACES = ['granny', 'man', 'girl', 'student', 'woman', 'grandpa', 'boy', 'worker', 'blond', 'beard'] as const;
export const SEATS = 3, FIRES = 3, MISSES = 3;
/** 낸 그릇 수가 이만큼이 되면 새 메뉴·고명이 열린다 */
const DISH_AT = [0, 0, 6, 12, 20], TOP_AT = [2, 5, 10, 16];

export interface Plate { dish: Dish; tops: Top[] }
export interface Guest extends Plate { face: string; left: number; max: number; id: number }
export interface Fire { dish: Dish; t: number }
export type CookEvent = 'guest' | 'ready' | 'burn' | 'leave' | 'served' | 'wrong' | 'open';
type Rng = () => number;

export class Cook {
  guests: (Guest | null)[] = Array.from({ length: SEATS }, () => null);
  fires: (Fire | null)[] = Array.from({ length: FIRES }, () => null);
  plate: Plate | null = null;
  score = 0; served = 0; combo = 0; missed = 0; over = false; time = 0; gain = 0; events: CookEvent[] = [];
  private next = .5; private n = 0;
  private readonly rng: Rng;
  constructor(rng: Rng = Math.random) { this.rng = rng; }

  dishes(): Dish[] { return DISHES.filter((_, i) => this.served >= DISH_AT[i]!); }
  tops(): Top[] { return TOPS.filter((_, i) => this.served >= TOP_AT[i]!); }
  private pick<T>(a: readonly T[]): T { return a[Math.floor(this.rng() * a.length)]!; }

  private seat() {
    const empty = this.guests.flatMap((g, i) => (g ? [] : [i])); if (!empty.length) return;
    const tops = this.tops(), want = tops.length ? Math.min(tops.length, Math.floor(this.rng() * (this.served > 12 ? 3 : 2) + (this.served > 6 ? .35 : 0))) : 0;
    const left = [...tops], got: Top[] = []; while (got.length < want) got.push(left.splice(Math.floor(this.rng() * left.length), 1)[0]!);
    const here = new Set(this.guests.map((g) => g?.face)), max = Math.max(13, 30 - this.served * .45);
    this.guests[this.pick(empty)] = { dish: this.pick(this.dishes()), tops: got, face: this.pick(FACES.filter((f) => !here.has(f))), left: max, max, id: ++this.n };
    this.events.push('guest');
  }
  step(dt: number) {
    if (this.over) return;
    this.time += dt; this.next -= dt;
    if (this.next <= 0 || (this.next > 1.2 && this.guests.every((g) => !g))) { this.seat(); this.next = Math.max(2.2, 5 - this.served * .09); }
    this.fires.forEach((f) => { if (!f) return; const done = TIME[f.dish], was = f.t; f.t += dt; if (was < done && f.t >= done) this.events.push('ready'); if (was < done + HOLD && f.t >= done + HOLD) this.events.push('burn'); });
    this.guests.forEach((g, i) => {
      if (!g) return; g.left -= dt; if (g.left > 0) return;
      this.guests[i] = null; this.combo = 0; this.missed++; this.events.push('leave'); if (this.missed >= MISSES) this.over = true;
    });
  }
  state(i: number): 'empty' | 'cook' | 'done' | 'burnt' { const f = this.fires[i]; return !f ? 'empty' : f.t < TIME[f.dish] ? 'cook' : f.t < TIME[f.dish] + HOLD ? 'done' : 'burnt'; }
  /** 빈 불에 올린다 */
  put(dish: Dish): boolean { const i = this.fires.indexOf(null); if (this.over || i < 0 || !this.dishes().includes(dish)) return false; this.fires[i] = { dish, t: 0 }; return true; }
  /** 다 된 것은 접시로, 탄 것은 치운다 */
  take(i: number): boolean {
    const s = this.state(i); if (this.over || s === 'empty' || s === 'cook') return false;
    if (s === 'done') { if (this.plate) return false; this.plate = { dish: this.fires[i]!.dish, tops: [] }; }
    this.fires[i] = null; return true;
  }
  top(t: Top): boolean { if (this.over || !this.plate || this.plate.tops.includes(t) || !this.tops().includes(t)) return false; this.plate.tops.push(t); return true; }
  clear(): boolean { if (this.over || !this.plate) return false; this.plate = null; return true; }
  fits(g: Guest | null | undefined): boolean { const p = this.plate; return !!p && !!g && p.dish === g.dish && p.tops.length === g.tops.length && p.tops.every((t) => g.tops.includes(t)); }
  serve(i: number): boolean {
    const g = this.guests[i]; if (this.over || !g || !this.plate) return false;
    if (!this.fits(g)) { this.combo = 0; g.left -= 3; this.events.push('wrong'); return false; }
    const open = this.dishes().length + this.tops().length;
    this.gain = 100 + g.tops.length * 30 + Math.round(g.left / g.max * 50) + Math.min(100, this.combo * 10);
    this.score += this.gain; this.combo++; this.served++; this.plate = null; this.guests[i] = null; this.events.push('served');
    if (this.dishes().length + this.tops().length > open) this.events.push('open');
    return true;
  }
}
