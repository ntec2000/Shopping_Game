/**
 * 너구리 도둑 잡기 규칙(두더지 잡기 변형). 도둑이 숨기 전에 누르고, 이웃은 누르지 않는다.
 * 대장은 세 번 눌러야 하고, 스무 초마다 불이 꺼져 그림자만 보인다. 가게 물건 다섯 개를 모두 잃으면 끝난다.
 */
export const HOLES = 9, GOODS = 5, DARK_EVERY = 20, DARK_FOR = 5;
export const PEOPLE = ['granny', 'police', 'girl', 'dog', 'student', 'grandpa', 'woman', 'worker'] as const;
export interface Pop { who: string; thief: boolean; boss: boolean; hp: number; t: number; life: number; gone: '' | 'caught' | 'fled' | 'sorry'; id: number }
export type ThiefEvent = { type: 'caught' | 'knock' | 'fled' | 'sorry' | 'dark' | 'light'; at: number; gain?: number };
type Rng = () => number;

export class Thief {
  holes: (Pop | null)[] = Array.from({ length: HOLES }, () => null);
  score = 0; caught = 0; combo = 0; goods = GOODS; time = 0; over = false; dark = false; events: ThiefEvent[] = [];
  private next = .6; private n = 0;
  private readonly rng: Rng;
  constructor(rng: Rng = Math.random) { this.rng = rng; }

  /** 시간이 갈수록 빨라진다 */
  get level() { return Math.min(1, this.time / 100); }
  private pop() {
    const free = this.holes.flatMap((x, i) => (x ? [] : [i])); if (!free.length) return;
    const thief = this.rng() < .68, boss = thief && this.time > 15 && this.rng() < .14;
    const life = (1.75 - this.level * .95) * (boss ? 1.7 : 1) * (this.dark ? 1.2 : 1);
    this.holes[free[Math.floor(this.rng() * free.length)]!] = { who: thief ? 'raccoon' : PEOPLE[Math.floor(this.rng() * PEOPLE.length)]!, thief, boss, hp: boss ? 3 : 1, t: 0, life, gone: '', id: ++this.n };
  }
  private lose(at: number, type: 'fled' | 'sorry') { this.combo = 0; this.goods--; this.events.push({ type, at }); if (this.goods <= 0) this.over = true; }
  step(dt: number) {
    if (this.over) return;
    this.time += dt;
    const dark = this.time % DARK_EVERY > DARK_EVERY - DARK_FOR;
    if (dark !== this.dark) { this.dark = dark; this.events.push({ type: dark ? 'dark' : 'light', at: -1 }); }
    for (let i = 0; i < HOLES; i++) {
      const p = this.holes[i]; if (!p) continue;
      p.t += dt;
      if (p.gone) { if (p.t > .35) this.holes[i] = null; continue; }
      if (p.t >= p.life) { p.gone = 'fled'; p.t = 0; if (p.thief) this.lose(i, 'fled'); }
    }
    this.next -= dt;
    if (this.next <= 0) { this.pop(); if (this.level > .5 && this.rng() < .3) this.pop(); this.next = (.85 - this.level * .42) * (.75 + this.rng() * .5); }
  }
  tap(at: number): boolean {
    const p = this.holes[at]; if (this.over || !p || p.gone) return false;
    if (!p.thief) { p.gone = 'sorry'; p.t = 0; this.lose(at, 'sorry'); return true; }
    p.hp--; if (p.hp > 0) { this.events.push({ type: 'knock', at }); return true; }
    p.gone = 'caught'; p.t = 0; this.caught++;
    const gain = (p.boss ? 50 : 10) + Math.min(20, this.combo); this.combo++; this.score += gain; this.events.push({ type: 'caught', at, gain });
    return true;
  }
}
