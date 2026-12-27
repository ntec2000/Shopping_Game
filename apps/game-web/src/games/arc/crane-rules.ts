/**
 * 종이학 편대 규칙(그리기 없음). 줄지어 곡선으로 들어와 대열을 만들고, 몇 마리씩 내려와 덮친다.
 * 네 판마다 한 번은 쏘지 않고 지나가기만 하는 보너스 판이다.
 */
export const W = 320, H = 460, PLANE_Y = 408;
export type Kind = 0 | 1 | 2; // 0 종이학, 1 종이비행기, 2 대장 학
export interface Foe { kind: Kind; hp: number; col: number; row: number; x: number; y: number; dir: number; state: 'wait' | 'in' | 'home' | 'dive' | 'back'; t: number; path: number; sx: number; phase: number; shots: number; hit: number }
export interface Dot { x: number; y: number; vx: number; vy: number }
export type Event = { type: 'shoot' | 'hit' | 'down' | 'hurt' | 'power' | 'wave' | 'perfect'; x: number; y: number; kind?: Kind };
type Rng = () => number;
const HP = [1, 1, 2], POINT = [50, 80, 150];

/** 들어오는 길: 화면 위나 옆에서 들어와 한 바퀴 돈다. u는 0~1, 홀수 길은 좌우를 뒤집는다 */
export function lane(path: number, u: number): [number, number] {
  const flip = path % 2 === 1, a = u * Math.PI * 2;
  const [x, y] = path < 2 ? [40 + 190 * u - 60 * Math.sin(a), -20 + 250 * Math.sin(u * Math.PI * .92)] : [-20 + 200 * u + 50 * Math.sin(a), 300 - 190 * u - 60 * Math.sin(a)];
  return [flip ? W - x : x, y];
}
/** 보너스 판의 길: 화면을 크게 가로질러 나간다 */
export function parade(path: number, u: number): [number, number] {
  const x = -24 + (W + 48) * u, y = 90 + path * 26 + 80 * Math.sin(u * Math.PI * 2 + path);
  return [path % 2 ? W - x : x, y];
}

export class Crane {
  x = W / 2; lives = 3; score = 0; wave = 0; over = false; power = 1; safe = 0; rest = 1.4; time = 0;
  foes: Foe[] = []; shots: Dot[] = []; darts: Dot[] = []; stars: Dot[] = []; events: Event[] = [];
  bonus = false; downed = 0; total = 0;
  private fire = 0; private nextDive = 2;
  private readonly rng: Rng;
  constructor(rng: Rng = Math.random) { this.rng = rng; }

  move(x: number) { this.x = Math.max(16, Math.min(W - 16, x)); }
  home(f: Foe): [number, number] { return [W / 2 + (f.col - 3) * 38 + Math.sin(this.time * .9) * 18, 52 + f.row * 34 + Math.sin(this.time * 1.7) * 3]; }

  private start() {
    this.wave++; this.bonus = this.wave % 4 === 0; this.downed = 0; this.foes = []; this.darts = []; this.nextDive = 2.5;
    const rows = this.bonus ? 4 : Math.min(5, 2 + Math.ceil(this.wave / 2));
    for (let row = 0; row < rows; row++) for (let col = 0; col < 7; col++) {
      const kind: Kind = !this.bonus && row === 0 ? (col >= 2 && col <= 4 ? 2 : 1) : row === 1 || (this.bonus && row % 2) ? 1 : 0;
      this.foes.push({ kind, hp: this.bonus ? 1 : HP[kind]!, col, row, x: -40, y: -40, dir: Math.PI / 2, state: 'wait', t: -(row * 1.5 + col * .16), path: this.bonus ? row : row % 4, sx: 0, phase: 0, shots: 0, hit: 0 });
    }
    this.total = this.foes.length;
    this.events.push({ type: 'wave', x: W / 2, y: H / 2 });
  }
  private place(f: Foe, x: number, y: number) { if (Math.abs(x - f.x) + Math.abs(y - f.y) > .01) f.dir = Math.atan2(y - f.y, x - f.x); f.x = x; f.y = y; }

  private moveFoe(f: Foe, dt: number) {
    f.t += dt; f.hit = Math.max(0, f.hit - dt);
    if (f.state === 'wait') { if (f.t >= 0) { f.state = 'in'; [f.x, f.y] = (this.bonus ? parade : lane)(f.path, 0); } return; }
    if (f.state === 'in') {
      if (this.bonus) { const u = f.t / 3.4; if (u >= 1) f.hp = 0; else this.place(f, ...parade(f.path, u)); return; }
      const u = f.t / 2; if (u < 1) this.place(f, ...lane(f.path, u)); else f.state = 'back';
      return;
    }
    const [hx, hy] = this.home(f);
    if (f.state === 'home') { f.x = hx; f.y = hy; f.dir = Math.PI / 2; return; }
    if (f.state === 'back') {
      const d = Math.hypot(hx - f.x, hy - f.y), go = 210 * dt;
      if (d <= go + 1) f.state = 'home'; else this.place(f, f.x + (hx - f.x) / d * go, f.y + (hy - f.y) / d * go);
      return;
    }
    // 덮치기: 내 쪽으로 조금씩 옮겨 가며 물결 모양으로 내려온다
    const speed = 135 + Math.min(110, this.wave * 9);
    f.sx += Math.max(-55, Math.min(55, this.x - f.sx)) * dt;
    this.place(f, Math.max(10, Math.min(W - 10, f.sx + Math.sin(f.t * 3 + f.phase) * 42 - Math.sin(f.phase) * 42)), f.y + speed * dt);
    if (f.shots > 0 && f.y > 270 - f.shots * 70 && f.y < 320) { f.shots--; this.dart(f); }
    if (f.y > H + 24) { f.x = hx; f.y = -24; f.state = 'back'; }
  }
  private dart(f: Foe) { const vy = 150 + Math.min(110, this.wave * 8); this.darts.push({ x: f.x, y: f.y + 8, vx: Math.max(-95, Math.min(95, (this.x - f.x) / ((PLANE_Y - f.y) / vy))), vy }); }

  private dive(dt: number) {
    this.nextDive -= dt; if (this.nextDive > 0) return;
    const ready = this.foes.filter((f) => f.state === 'home'), busy = this.foes.filter((f) => f.state === 'dive').length;
    this.nextDive = Math.max(.7, 2.3 - this.wave * .13) * (.7 + this.rng() * .6);
    if (!ready.length || busy >= 2 + Math.floor(this.wave / 2)) return;
    const lead = ready[Math.floor(this.rng() * ready.length)]!;
    // 대장이 내려올 때는 가까운 학 둘이 같이 따라온다
    const team = lead.kind === 2 ? [lead, ...ready.filter((f) => f !== lead && f.kind !== 2 && Math.abs(f.col - lead.col) <= 1).slice(0, 2)] : [lead];
    const phase = this.rng() * Math.PI;
    for (const f of team) { f.state = 'dive'; f.t = 0; f.sx = f.x; f.phase = phase; f.shots = this.wave > 2 ? 2 : 1; }
  }

  step(dt: number) {
    if (this.over) return;
    this.time += dt; this.safe = Math.max(0, this.safe - dt);
    if (!this.foes.length) {
      if (this.bonus && this.total && this.downed === this.total) { this.score += 1000; this.events.push({ type: 'perfect', x: W / 2, y: H / 2 }); }
      this.total = 0; this.rest -= dt; if (this.rest <= 0) { this.rest = 1.4; this.start(); }
    }
    this.fire -= dt;
    if (this.fire <= 0 && this.foes.length) {
      this.fire = .24; this.events.push({ type: 'shoot', x: this.x, y: PLANE_Y });
      for (let i = 0; i < this.power; i++) this.shots.push({ x: this.x + (i - (this.power - 1) / 2) * 14, y: PLANE_Y - 16, vx: 0, vy: -430 });
    }
    for (const list of [this.shots, this.darts, this.stars]) for (const s of list) { s.x += s.vx * dt; s.y += s.vy * dt; }
    for (const f of this.foes) this.moveFoe(f, dt);
    if (!this.bonus) this.dive(dt);

    for (const s of this.shots) for (const f of this.foes) if (f.hp > 0 && f.state !== 'wait' && Math.abs(s.x - f.x) < 15 && Math.abs(s.y - f.y) < 13) {
      s.y = -99; f.hp--; f.hit = .12;
      if (f.hp > 0) { this.events.push({ type: 'hit', x: f.x, y: f.y }); break; }
      this.downed++; this.score += POINT[f.kind]! * (f.state === 'dive' ? 2 : 1);
      this.events.push({ type: 'down', x: f.x, y: f.y, kind: f.kind });
      if (f.kind === 2 && this.power < 3 && !this.stars.length) this.stars.push({ x: f.x, y: f.y, vx: 0, vy: 90 });
      break;
    }
    for (const s of this.stars) if (Math.hypot(s.x - this.x, s.y - PLANE_Y) < 26) { s.y = H + 99; this.power = Math.min(3, this.power + 1); this.events.push({ type: 'power', x: this.x, y: PLANE_Y }); }
    if (!this.safe) {
      const dart = this.darts.find((d) => Math.abs(d.x - this.x) < 9 && Math.abs(d.y - PLANE_Y) < 13);
      const foe = this.foes.find((f) => f.hp > 0 && f.state !== 'wait' && Math.abs(f.x - this.x) < 18 && Math.abs(f.y - PLANE_Y) < 16);
      if (dart || foe) {
        if (foe) foe.hp = 0;
        this.darts = []; this.lives--; this.safe = 2.2; this.power = 1; this.events.push({ type: 'hurt', x: this.x, y: PLANE_Y });
        if (this.lives <= 0) this.over = true;
      }
    }
    this.foes = this.foes.filter((f) => f.hp > 0);
    this.shots = this.shots.filter((s) => s.y > -10); this.darts = this.darts.filter((s) => s.y < H + 10); this.stars = this.stars.filter((s) => s.y < H + 10);
  }
}
