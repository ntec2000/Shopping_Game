/** 방파제 낚시 대회 규칙: 던지기 → 가라앉히기 → 입질에 채기 → 줄이 끊어지지 않게 감기. 2분 30초 동안 가장 큰 다섯 마리의 길이를 더한다 */
export const W = 340, H = 400, SEA = 118, FLOOR = 372, TIP = { x: 92, y: 64 };
export const TIME = 150, KEEP = 5;
export type Pattern = 'plain' | 'stripes' | 'spots' | 'waves' | 'line';
export interface Species {
  id: string; name: string; min: number; max: number;
  /** 사는 깊이(0 물 위 ~ 1 바닥)와 거리(0 방파제 ~ 1 먼바다) */
  deep: [number, number]; far: [number, number];
  /** 힘과 나오는 비율 */
  pull: number; many: number;
  /** 그림: 몸 높이(길이 1에 대해)와 무늬. 색은 palette.ts의 FISH */
  tall: number; mark: Pattern; shape?: 'flat' | 'ribbon' | 'octopus';
}
const S = (id: string, name: string, min: number, max: number, deep: [number, number], far: [number, number], pull: number, many: number, tall: number, mark: Pattern, shape?: Species['shape']): Species => ({ id, name, min, max, deep, far, pull, many, tall, mark, shape });
export const SPECIES: Species[] = [
  S('jeon', '전갱이', 15, 30, [.05, .45], [0, .6], .3, 10, .27, 'line'),
  S('bol', '볼락', 15, 28, [.35, .8], [0, .4], .35, 9, .4, 'stripes'),
  S('go', '고등어', 25, 42, [.05, .45], [.2, 1], .5, 9, .24, 'waves'),
  S('ureok', '우럭', 22, 45, [.7, 1], [0, .7], .5, 7, .38, 'spots'),
  S('gam', '감성돔', 28, 52, [.45, .9], [.1, .6], .65, 5, .43, 'stripes'),
  S('gwang', '광어', 35, 72, [.9, 1], [.3, 1], .6, 4, .5, 'spots', 'flat'),
  S('mun', '문어', 35, 65, [.88, 1], [.1, .8], .7, 3, .6, 'spots', 'octopus'),
  S('nong', '농어', 45, 85, [.1, .5], [.45, 1], .8, 3, .25, 'plain'),
  S('cham', '참돔', 35, 78, [.6, .95], [.5, 1], .85, 3, .43, 'spots'),
  S('gal', '갈치', 60, 110, [.65, 1], [.65, 1], .75, 2, .1, 'plain', 'ribbon'),
  S('bang', '방어', 60, 105, [.25, .7], [.7, 1], 1, 2, .27, 'line'),
];
export interface Fish { id: number; sp: Species; cm: number; x: number; y: number; vx: number; home: number; mood: 'swim' | 'come' | 'nibble' | 'bite' | 'flee' | 'hooked'; t: number }
export interface Catch { sp: Species; cm: number }
export interface Rival { goal: number; total: number; next: number }
export type Phase = 'idle' | 'power' | 'fly' | 'sink' | 'wait' | 'fight' | 'show';
export type FishEvent = 'cast' | 'splash' | 'nibble' | 'bite' | 'hook' | 'early' | 'late' | 'snap' | 'slip' | 'caught' | 'end';
type Rng = () => number;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const LEFT = 120, RIGHT = 326;
/** 방파제 가까이는 얕고 먼 곳은 깊다 */
export const floorAt = (x: number) => FLOOR - 70 * (1 - clamp((x - LEFT) / 140, 0, 1));
/** 채도 되는 시간(초). 큰 고기일수록 조금 짧다 */
export const biteTime = (sp: Species) => 1.05 - sp.pull * .3;

export class Fishing {
  phase: Phase = 'idle'; time = TIME; over = false;
  power = 0; lure = { x: TIP.x, y: TIP.y }; hold = false; tension = 0; line = 0; full = 1; slack = 0; surge = 0;
  fish: Fish[] = []; hooked: Fish | null = null; bag: Catch[] = []; last: Catch | null = null; events: FishEvent[] = [];
  rivals: Rival[];
  private up = 1; private n = 0; private t = 0; private from = 0; private quiet = 0;
  private readonly rng: Rng;
  constructor(rng: Rng = Math.random) {
    this.rng = rng;
    this.rivals = [330, 265, 200, 130].map((goal) => ({ goal: Math.round(goal * (.88 + rng() * .24)), total: 0, next: 12 + rng() * 18 }));
    for (let i = 0; i < 9; i++) this.spawn(true);
  }
  /** 가장 큰 다섯 마리의 길이 합 */
  get total() { return [...this.bag].sort((a, b) => b.cm - a.cm).slice(0, KEEP).reduce((s, c) => s + c.cm, 0); }
  get rank() { return 1 + this.rivals.filter((r) => r.total > this.total).length; }
  /** at을 주면 그 자리에 사는 고기가 옆에서 들어온다 */
  private spawn(inside = false, at?: { x: number; y: number }) {
    const far = at ? (at.x - LEFT) / (RIGHT - LEFT) : 0, deep = at ? clamp((at.y - SEA - 14) / (floorAt(at.x) - SEA - 24), 0, 1) : 0;
    const here = at ? SPECIES.filter((s) => far >= s.far[0] - .08 && far <= s.far[1] + .08 && deep >= s.deep[0] - .1 && deep <= s.deep[1] + .1) : SPECIES, pool = here.length ? here : SPECIES;
    const all = pool.reduce((s, x) => s + x.many, 0); let k = this.rng() * all; const sp = pool.find((x) => (k -= x.many) < 0) ?? pool[0]!;
    const x0 = LEFT + sp.far[0] * (RIGHT - LEFT), x1 = LEFT + sp.far[1] * (RIGHT - LEFT), x = x0 + this.rng() * (x1 - x0);
    const bed = floorAt(x), home = SEA + 14 + (bed - SEA - 24) * (sp.deep[0] + this.rng() * (sp.deep[1] - sp.deep[0]));
    const right = this.rng() < .5, sz = this.rng();
    this.fish.push({ id: ++this.n, sp, cm: Math.round(sp.min + (sp.max - sp.min) * sz * (.45 + .55 * sz)), x: at ? clamp(at.x + (right ? 75 : -75), LEFT, W + 20) : inside ? x : W + 30, y: at ? at.y + 10 : home, vx: (inside ? right ? 1 : -1 : right || !at ? -1 : 1) * (8 + this.rng() * 12), home, mood: 'swim', t: inside ? 1 : 0 }); // t는 나타나는 정도를 그릴 때도 쓴다
  }
  press() {
    if (this.over || this.hold) return; this.hold = true;
    if (this.phase === 'idle') { this.phase = 'power'; this.power = 0; this.up = 1; }
    else if (this.phase === 'sink') this.phase = 'wait';
    else if (this.phase === 'wait') this.strike();
    else if (this.phase === 'show' && this.t > .5) this.home();
  }
  release() {
    if (!this.hold) return; this.hold = false;
    if (this.phase === 'power') { this.phase = 'fly'; this.t = 0; this.from = LEFT + 6 + this.power * (RIGHT - LEFT - 12); this.events.push('cast'); }
  }
  private home() { this.phase = 'idle'; this.lure = { ...TIP }; this.hooked = null; this.last = null; this.tension = 0; }
  private strike() {
    const f = this.fish.find((x) => x.mood === 'bite' || x.mood === 'nibble' || x.mood === 'come');
    if (f?.mood === 'bite') {
      f.mood = 'hooked'; this.hooked = f; this.phase = 'fight'; this.t = 0; this.tension = .35; this.slack = 0; this.surge = 1 + this.rng();
      this.line = this.full = Math.hypot(this.lure.x - TIP.x, this.lure.y - TIP.y); this.events.push('hook'); this.calm();
    } else { if (f) { this.flee(f); this.events.push('early'); } this.home(); }
  }
  private flee(f: Fish) { f.mood = 'flee'; f.t = 0; f.vx = f.x < 220 ? 95 : -95; }
  /** 다른 고기는 하던 대로 */
  private calm() { for (const f of this.fish) if (f.mood === 'come') f.mood = 'swim'; }
  step(dt: number) {
    if (this.over) return;
    this.t += dt;
    if (this.phase !== 'show') { // 잡은 고기를 보는 동안은 시계가 멈춘다
      this.time = Math.max(0, this.time - dt);
      const gone = TIME - this.time;
      for (const r of this.rivals) if (gone > r.next) { r.total = Math.min(r.goal, r.total + Math.round(r.goal * (.13 + this.rng() * .17))); r.next = gone + 9 + this.rng() * 16; }
    } else if (this.t > 2.6) this.home();
    if (this.phase === 'power') { this.power += dt * .85 * this.up; if (this.power >= 1) { this.power = 1; this.up = -1; } else if (this.power <= 0) { this.power = 0; this.up = 1; } }
    else if (this.phase === 'fly') {
      const u = Math.min(1, this.t / .7); this.lure = { x: TIP.x + (this.from - TIP.x) * u, y: TIP.y + (SEA - TIP.y) * u - Math.sin(u * Math.PI) * 46 };
      if (u >= 1) { this.phase = 'sink'; this.events.push('splash'); }
    } else if (this.phase === 'sink') { this.lure.y += 46 * dt; const b = floorAt(this.lure.x) - 6; if (this.lure.y >= b) { this.lure.y = b; this.phase = 'wait'; } }
    this.swim(dt);
    if (this.phase === 'fight') this.fight(dt);
    if (this.time <= 0 && this.phase !== 'fight' && this.phase !== 'show') { for (const r of this.rivals) r.total = Math.max(r.total, r.goal); this.over = true; this.events.push('end'); } // 걸린 고기는 끝까지 올릴 수 있다
  }
  private swim(dt: number) {
    const open = this.phase === 'wait' && !this.fish.some((f) => f.mood === 'come' || f.mood === 'nibble' || f.mood === 'bite');
    if (open) { // 미끼 깊이에 사는 가까운 고기가 다가온다
      let near: Fish | null = null, best = 95;
      for (const f of this.fish) { const d = Math.hypot(f.x - this.lure.x, (f.y - this.lure.y) * 1.8); if (f.mood === 'swim' && d < best) { best = d; near = f; } }
      this.quiet += dt; if (!near && this.quiet > 2) { this.quiet = 0; if (this.fish.length > 10) this.fish.shift(); this.spawn(false, this.lure); } // 오래 조용하지 않게
      if (near && this.rng() < dt * 1.6) { near.mood = 'come'; near.t = 0; this.quiet = 0; }
    } else this.quiet = 0;
    for (const f of this.fish) {
      f.t += dt;
      if (f.mood === 'swim') {
        f.x += f.vx * dt; f.y += (Math.min(f.home, floorAt(f.x) - 8) + Math.sin(f.t * 1.3 + f.id) * 3 - f.y) * Math.min(1, dt * 2);
        const a = LEFT + 4 + f.sp.far[0] * (RIGHT - LEFT) * .8, b = LEFT + f.sp.far[1] * (RIGHT - LEFT); if (f.x < a) f.vx = Math.abs(f.vx); else if (f.x > b) f.vx = -Math.abs(f.vx);
      } else if (f.mood === 'flee') { f.x += f.vx * dt; if (f.t > .9) { f.mood = 'swim'; f.vx *= .16; } }
      else if (f.mood === 'hooked') { f.x = this.lure.x; f.y = this.lure.y; }
      else if (this.phase !== 'wait') f.mood = 'swim';
      else if (f.mood === 'come') {
        const dx = this.lure.x - f.x, dy = this.lure.y - f.y, d = Math.hypot(dx, dy); f.vx = (dx < 0 ? -1 : 1) * Math.abs(f.vx);
        if (d < 7) { f.mood = 'nibble'; f.t = 0; this.events.push('nibble'); f.home = f.y; } else { const v = Math.min(1, 42 * dt / d); f.x += dx * v; f.y += dy * v; }
      } else if (f.mood === 'nibble') { if (f.t > .7 + (f.id * 7 % 10) / 8) { f.mood = 'bite'; f.t = 0; this.events.push('bite'); } }
      else if (f.mood === 'bite' && f.t > biteTime(f.sp)) { this.flee(f); this.events.push('late'); this.home(); }
    }
    if (this.fish.length < 9 && this.rng() < dt) this.spawn();
  }
  /** 오래 겨룬 고기는 지쳐서 힘이 빠진다 */
  private fight(dt: number) {
    const f = this.hooked!, tired = Math.max(.3, 1 - this.t / 24), p = tired * f.sp.pull * (.75 + .5 * (f.cm - f.sp.min) / (f.sp.max - f.sp.min));
    this.surge -= dt; const run = this.surge < 0; if (this.surge < -(.5 + p * .6)) this.surge = 1.1 + this.rng() * 1.5; // 가끔 세게 달아난다
    if (this.hold) { this.tension += dt * (.3 + p * .22 + (run ? .3 + p * .4 : 0)); this.line -= dt * (run ? 14 : 62 - p * 16); }
    else { this.tension -= dt * (run ? .25 : .62); this.line += dt * (run ? (22 + p * 18) * tired : 3); }
    this.tension = Math.max(0, this.tension); this.line = Math.min(this.line, this.full * 1.25 + 30);
    this.slack = this.tension <= .02 ? this.slack + dt : 0;
    const u = clamp(this.line / this.full, 0, 1.12), bx = TIP.x + 22, tx = this.from; this.lure.x = bx + (tx - bx) * u; this.lure.y = clamp(SEA + (this.lure.y - SEA) + ((SEA + 6 + (floorAt(this.lure.x) - SEA - 20) * Math.min(1, u * .8)) - this.lure.y) * Math.min(1, dt * 3), SEA + 4, floorAt(this.lure.x) - 6);
    f.x = this.lure.x; f.y = this.lure.y;
    if (this.tension >= 1) { this.flee(f); this.events.push('snap'); this.home(); }
    else if (this.slack > 1.1) { this.flee(f); this.events.push('slip'); this.home(); }
    else if (this.line <= 26) { this.fish = this.fish.filter((x) => x !== f); this.last = { sp: f.sp, cm: f.cm }; this.bag.push(this.last); this.phase = 'show'; this.t = 0; this.events.push('caught'); }
  }
  get running() { return this.phase === 'fight' && this.surge < 0; }
}
