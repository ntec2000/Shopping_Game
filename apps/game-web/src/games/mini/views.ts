/** 미니게임 5종의 그림. 규칙은 rules.ts에만 있고, 여기서는 그 상태를 그리고 누른 곳을 동작으로 바꾼다 */
import { prefersReducedMotion } from '../../ui/dom.ts';
import { W, type Box, type G, type Img, type Pen } from './engine.ts';
import * as C from './palette.ts';
import { Candle, CANDLE, Cross, CROSS, Juice, JUICE, Pop, POP, Tiles, TILES } from './rules.ts';

export type Dir = 'up' | 'down' | 'left' | 'right' | 'act';
export interface View {
  /** 화면을 누름 → 동작 번호. 동작이 아니면 null */
  tap(x: number, y: number): number | null;
  key(d: Dir): number | null;
  /** 동작이 규칙에서 받아들여진 뒤 */
  done(a: number): void;
  draw(t: number): void;
}
const calm = prefersReducedMotion;
const ring = (g: G, x: number, y: number, w: number, h: number) => { g.lineStyle(3, C.INK, 1); g.strokeRoundedRect(x, y, w, h, 10); };

/* 1. 길 건너기 */
export const CROSS_H = 480, S = 40;
export class CrossView implements View {
  s: Cross; g: G; me: Img; shop: Img; cam = 0; x = 4; y = 0; p: Pen;
  constructor(p: Pen, s: Cross) { this.p = p; this.s = s; this.g = p.graphics(); this.shop = p.image('1f3ea', W / 2, 0, 38); this.me = p.image('1f9f8', 0, 0, 38); }
  tap() { return 0; }
  key(d: Dir) { return { up: 0, act: 0, down: 1, left: 2, right: 3 }[d]; }
  done() { /* 자리는 draw가 따라간다 */ }
  draw(t: number) {
    const { g, s } = this, k = calm() ? 1 : .45;
    this.x += (s.x - this.x) * k; this.y += (s.y - this.y) * k; this.cam += (Math.max(0, s.y - 2) - this.cam) * (calm() ? 1 : .12);
    const top = (y: number) => CROSS_H - 60 - (y - this.cam) * S;
    g.clear();
    for (let y = Math.floor(this.cam) - 2; y <= this.cam + 12; y++) {
      const row = s.rows[y], ty = top(y);
      if (!row?.road) {
        g.fillStyle(y % 2 ? C.GRASS2 : C.GRASS); g.fillRect(0, ty, W, S + 1);
        if (y === CROSS.goal) { g.fillStyle(C.LIME); g.fillRect(0, ty, W, S + 1); }
        for (const x of row?.trees ?? []) { const cx = x * S + 20, cy = ty + 20; g.fillStyle(C.SHADE, .12); g.fillEllipse(cx, cy + 13, 30, 10); g.fillStyle(C.LEAF); g.fillCircle(cx, cy, 15); g.fillStyle(C.LEAF2); g.fillCircle(cx - 4, cy - 5, 8); }
        continue;
      }
      g.fillStyle(C.ROAD); g.fillRect(0, ty, W, S + 1);
      if (s.rows[y + 1]?.road) { g.fillStyle(C.LANE); for (let x = 8; x < W; x += 36) g.fillRect(x, ty - 1, 18, 2); }
      const at = s.carAt(row, t), turn = Math.floor((row.off + row.dir * row.speed * t) / row.period), len = row.len * S / 100;
      for (let m = -1; at + m * row.period < 900; m++) {
        const x = (at + m * row.period) * S / 100; if (x + len < 0) continue;
        const n = Math.abs(y * 3 + m - turn), f = row.dir > 0;
        g.fillStyle(C.SHADE, .25); g.fillRoundedRect(x + 1, ty + 9, len, 27, 8);
        g.fillStyle(C.CARS[n % C.CARS.length]!); g.fillRoundedRect(x, ty + 6, len, 27, 8);
        g.fillStyle(C.GLASS); g.fillRoundedRect(f ? x + len - 17 : x + 9, ty + 9, 8, 21, 3); if (row.len < 150) g.fillRoundedRect(f ? x + 7 : x + len - 13, ty + 10, 6, 19, 3); else { g.fillStyle(C.SHADE, .1); g.fillRect(f ? x + 6 : x + 24, ty + 9, len - 30, 21); }
        g.fillStyle(C.WHITE); g.fillRect(f ? x + len - 3 : x, ty + 9, 3, 6); g.fillRect(f ? x + len - 3 : x, ty + 24, 3, 6);
      }
    }
    this.shop.y = top(CROSS.goal) + 20;
    const hop = Math.min(1, Math.hypot(s.x - this.x, s.y - this.y)), px = this.x * S + 20, py = top(this.y) + 20;
    g.fillStyle(C.SHADE, .2); g.fillEllipse(px, py + 16, 26, 8);
    this.me.setPosition(px, py - hop * 10); this.me.setAngle(s.over && !s.cleared ? 90 : 0);
  }
}

/* 2. 초 꽂기 */
export const CANDLE_H = 470;
const CX = W / 2, CY = 200, R = 96;
export class CandleView implements View {
  s: Candle; p: Pen; cake: Box; sticks: G; g: G; stage = -1; n = 0; drop = 0;
  constructor(p: Pen, s: Candle) {
    this.p = p; this.s = s; const under = p.graphics(); under.fillStyle(C.SHADE, .08); under.fillEllipse(CX, CY + 10, 222, 218);
    this.cake = p.box(CX, CY); this.sticks = p.graphics(this.cake); const c = p.graphics(this.cake);
    c.fillStyle(C.PLATE); c.fillCircle(0, 0, R + 10); c.fillStyle(C.WHITE); c.fillCircle(0, 0, R + 6); c.fillStyle(C.CAKE); c.fillCircle(0, 0, R);
    c.fillStyle(C.CREAM); for (let i = 0; i < 16; i++) c.fillCircle(Math.cos(i * Math.PI / 8) * (R - 12), Math.sin(i * Math.PI / 8) * (R - 12), 12);
    c.fillCircle(0, 0, R - 26); for (let i = 0; i < 8; i++) { const x = Math.cos(i * Math.PI / 4) * (R - 42), y = Math.sin(i * Math.PI / 4) * (R - 42); c.fillStyle(C.BERRY); c.fillCircle(x, y, 9); c.fillStyle(C.WHITE, .55); c.fillCircle(x - 3, y - 3, 2.5); }
    c.fillStyle(C.LIME); c.fillCircle(0, 0, 20);
    this.g = p.graphics();
  }
  /** 바깥으로 뻗은 초 하나 (a: 라디안, r: 안쪽 끝까지 거리) */
  private stick(g: G, a: number, r: number, k: number, ox = 0, oy = 0) {
    const c = Math.cos(a), n = Math.sin(a), at = (d: number): [number, number] => [ox + c * d, oy + n * d];
    g.lineStyle(9, C.CANDLES[k % 4]!, 1); g.lineBetween(...at(r), ...at(r + 36)); g.lineStyle(3, C.WHITE, .6); g.lineBetween(...at(r + 6), ...at(r + 30));
    g.fillStyle(C.FLAME); g.fillCircle(...at(r + 43), 6); g.fillStyle(C.CREAM); g.fillCircle(...at(r + 42), 3);
  }
  tap() { return 0; }
  key() { return 0; }
  done() { /* 날아가는 초는 draw가 그린다 */ }
  draw(t: number) {
    const { s, g } = this;
    if (s.stage !== this.stage || s.put.length !== this.n) {
      if (s.stage !== this.stage && this.stage >= 0 && !calm()) { this.cake.setScale(.92); this.p.tween({ targets: this.cake, scale: 1, duration: 260, ease: 'Back.Out' }); }
      this.stage = s.stage; this.n = s.put.length; this.sticks.clear(); s.put.forEach((a, i) => this.stick(this.sticks, a * Math.PI / 1800, R + 2, i));
    }
    this.cake.setRotation(s.ang * Math.PI / 1800); g.clear();
    const rest = CY + R + 100;
    if (s.fail >= 0) { this.drop += 4; this.stick(g, Math.PI / 2 + this.drop / 40, 0, 1, CX + this.drop / 3, CY + R + 40 + this.drop); }
    else if (s.land) { const k = 1 - (s.land - t) / CANDLE.fly; this.stick(g, Math.PI / 2, 0, this.n, CX, rest + (CY + R + 2 - rest) * k); }
    else if (!s.over) this.stick(g, Math.PI / 2, 0, this.n, CX, rest);
    for (let i = 0; i < s.need; i++) { g.fillStyle(C.CANDLES[i % 4]!); g.fillRoundedRect(16, CANDLE_H - 26 - i * 13, 26, 8, 4); }
  }
}

/** 칸으로 된 게임의 키보드 선택 칸 */
class Cursor {
  at = 0; on = false;
  w: number; n: () => number;
  constructor(w: number, n: () => number) { this.w = w; this.n = n; }
  move(d: Dir): boolean { if (d === 'act') return this.on; if (!this.on) { this.on = true; return false; } const k = this.at + { up: -this.w, down: this.w, left: -1, right: 1 }[d]; if (k >= 0 && k < this.n()) this.at = k; return false; }
}

/* 3. 묶음 팡 */
export const POP_H = 448;
const PC = 44, px = (i: number) => 4 + (i % POP.w) * PC + PC / 2, py = (i: number) => 4 + Math.floor(i / POP.w) * PC + PC / 2;
export const POP_ICONS = ['1f337', '1f33b', '1f340', '1f48e'];
export class PopView implements View {
  s: Pop; p: Pen; cells: (Box | null)[]; g: G; cur = new Cursor(POP.w, () => POP.w * POP.h); before = 0;
  constructor(p: Pen, s: Pop) {
    this.p = p; this.s = s;
    this.cells = s.b.map((k, i) => { const b = p.box(px(i), py(i)), t = p.graphics(b); t.fillStyle(C.PADS[k]!); t.fillRoundedRect(-20, -20, 40, 40, 10); p.image(POP_ICONS[k]!, 0, 0, 32, b); return b; });
    this.g = p.graphics();
  }
  tap(x: number, y: number) { this.cur.on = false; const cx = Math.floor((x - 4) / PC), cy = Math.floor((y - 4) / PC); return cx < 0 || cy < 0 || cx >= POP.w || cy >= POP.h ? null : cy * POP.w + cx; }
  key(d: Dir) { return this.cur.move(d) ? this.cur.at : null; }
  done(a: number) {
    const { s, p } = this, old = this.cells, gain = s.score - this.before; this.before = s.score;
    this.cells = s.from.map((f) => (f < 0 ? null : old[f]!)); const keep = new Set(this.cells);
    for (const b of old) if (b && !keep.has(b)) p.tween({ targets: b, scale: .6, alpha: 0, duration: 140, ease: 'Cubic.Out', onComplete: () => b.destroy() });
    this.cells.forEach((b, i) => { if (b && (b.x !== px(i) || b.y !== py(i))) p.tween({ targets: b, x: px(i), y: py(i), duration: calm() ? 1 : 200, ease: 'Cubic.Out' }); });
    p.float(`+${gain}`, px(a), py(a));
  }
  draw() { this.g.clear(); if (this.cur.on) ring(this.g, px(this.cur.at) - 21, py(this.cur.at) - 21, 42, 42); }
}

/* 4. 주스 나누기 */
export const JUICE_H = 420;
const CUPW = 48, SEG = 34, cupX = (i: number) => 22 + (i % 5) * 67, cupY = (i: number) => 28 + Math.floor(i / 5) * 200;
export class JuiceView implements View {
  s: Juice; g: G; pick = -1; cur = new Cursor(5, () => this.s.cups.length); lift: number[] = []; flow: { to: number; n: number; k: number } | null = null; size: number[];
  constructor(p: Pen, s: Juice) { this.s = s; this.g = p.graphics(); this.size = s.cups.map((c) => c.length); }
  private choose(i: number): number | null {
    if (this.pick < 0) { if (this.s.cups[i]?.length) this.pick = i; return null; }
    const a = this.pick; this.pick = -1; if (a === i) return null;
    if (!this.s.pour(a, i)) { if (this.s.cups[i]?.length) this.pick = i; return null; }
    return a * 10 + i;
  }
  tap(x: number, y: number) { this.cur.on = false; const i = this.s.cups.findIndex((_, k) => x >= cupX(k) - 9 && x < cupX(k) + CUPW + 9 && y >= cupY(k) - 24 && y < cupY(k) + 170); if (i < 0) { this.pick = -1; return null; } return this.choose(i); }
  key(d: Dir) { return this.cur.move(d) ? this.choose(this.cur.at) : null; }
  done(a: number) { if (a !== JUICE.extra) { const to = a % 10; this.flow = { to, n: this.s.cups[to]!.length - this.size[to]!, k: calm() ? 1 : 0 }; } this.size = this.s.cups.map((c) => c.length); }
  /** 되돌리기: 앞 상태로 바꿔 끼운다 */
  swap(s: Juice) { this.s = s; this.pick = -1; this.flow = null; this.size = s.cups.map((c) => c.length); }
  /** 색만으로 가르지 않게 색마다 다른 무늬 */
  private mark(k: number, x: number, y: number) {
    const g = this.g; g.fillStyle(C.WHITE, .75); g.lineStyle(3, C.WHITE, .75);
    if (k === 0) g.fillCircle(x, y, 5); else if (k === 1) g.fillRect(x - 5, y - 5, 10, 10); else if (k === 2) g.fillTriangle(x - 6, y + 5, x + 6, y + 5, x, y - 6); else if (k === 3) g.fillRect(x - 9, y - 2, 18, 4);
    else if (k === 4) g.strokeCircle(x, y, 5); else if (k === 5) { g.fillCircle(x - 6, y, 3.5); g.fillCircle(x + 6, y, 3.5); } else { g.fillRect(x - 7, y - 1.5, 14, 3); g.fillRect(x - 1.5, y - 7, 3, 14); }
  }
  draw() {
    const { g, s } = this; g.clear(); if (this.flow) { this.flow.k += .09; if (this.flow.k >= 1) this.flow = null; }
    s.cups.forEach((c, i) => {
      const want = this.pick === i ? 14 : 0; this.lift[i] = (this.lift[i] ?? 0) + (want - (this.lift[i] ?? 0)) * (calm() ? 1 : .35);
      const x = cupX(i), y = cupY(i) - this.lift[i]!, h = SEG * JUICE.cap, full = c.length === JUICE.cap && c.every((v) => v === c[0]);
      g.fillStyle(C.WHITE); g.fillRoundedRect(x, y, CUPW, h + 12, { tl: 4, tr: 4, bl: 14, br: 14 });
      const hide = this.flow?.to === i ? this.flow.n * (1 - this.flow.k) : 0, level = c.length - hide;
      c.forEach((k, n) => {
        const part = Math.min(1, level - n); if (part <= 0) return;
        const by = y + h + 6 - n * SEG, hh = SEG * part; g.fillStyle(C.JUICES[k]!); g.fillRoundedRect(x + 6, by - hh, CUPW - 12, hh + .5, n === 0 ? { tl: 0, tr: 0, bl: 9, br: 9 } : 0); if (part > .8) this.mark(k, x + CUPW / 2, by - SEG / 2);
      });
      g.lineStyle(this.pick === i ? 3 : 2, C.INK, this.pick === i || full ? 1 : .35); g.strokeRoundedRect(x, y, CUPW, h + 12, { tl: 4, tr: 4, bl: 14, br: 14 });
      if (full) { g.fillStyle(C.LIME); g.fillRoundedRect(x - 3, y - 9, CUPW + 6, 12, 5); g.lineStyle(2, C.INK, 1); g.strokeRoundedRect(x - 3, y - 9, CUPW + 6, 12, 5); }
      if (this.cur.on && this.cur.at === i) ring(g, x - 7, y - 14, CUPW + 14, h + 34);
    });
  }
}

/* 5. 그림 짝 잇기 */
export const TILES_H = 476;
const TX = 42, TY = 45, tx = (x: number) => 12 + x * TX + TX / 2, ty = (y: number) => 13 + y * TY + TY / 2;
export const TILE_ICONS = ['1f370', '1f381', '1f388', '1f3ae', '1f3b2', '1f3c6', '1f48e', '1f4a1', '1f4f8', '1f514', '1f52e', '1f680', '1f6d2', '1f9f8', '1f9e9', '1f33b', '1f340', '26bd', '1f3b3', '1f35c'];
export class TilesView implements View {
  s: Tiles; p: Pen; back: G; g: G; pics: (Img | null)[]; pick = -1; cur = new Cursor(TILES.w, () => TILES.w * TILES.h); way: [number, number][] = []; wait = 0; mark: number[] = []; mixed: number;
  constructor(p: Pen, s: Tiles) { this.p = p; this.s = s; this.mixed = s.shuffled; this.back = p.graphics(); this.pics = this.put(); this.g = p.graphics(); }
  private put() { return this.s.b.map((k, i) => (k < 0 ? null : this.p.image(TILE_ICONS[k]!, tx(i % TILES.w), ty(Math.floor(i / TILES.w)), 32))); }
  private choose(i: number): number | null {
    if ((this.s.b[i] ?? -1) < 0) { this.pick = -1; return null; }
    if (this.pick < 0 || this.pick === i) { this.pick = this.pick === i ? -1 : i; return null; }
    const a = this.pick, w = this.s.path(a, i); if (!w) { this.pick = i; return null; }
    this.way = w; this.pick = -1; return a * 100 + i;
  }
  tap(x: number, y: number) { this.cur.on = false; const cx = Math.floor((x - 12) / TX), cy = Math.floor((y - 13) / TY); return cx < 0 || cy < 0 || cx >= TILES.w || cy >= TILES.h ? null : this.choose(cy * TILES.w + cx); }
  key(d: Dir) { return this.cur.move(d) ? this.choose(this.cur.at) : null; }
  hint() { this.mark = this.s.hint() ?? []; }
  done(a: number) {
    this.wait = 18; this.mark = [];
    for (const i of [Math.trunc(a / 100), a % 100]) { const im = this.pics[i]!; this.pics[i] = null; this.p.tween({ targets: im, alpha: 0, scale: im.scale * .7, duration: 200, ease: 'Cubic.Out', onComplete: () => im.destroy() }); }
    if (this.s.shuffled !== this.mixed) { this.mixed = this.s.shuffled; this.pics.forEach((x) => x?.destroy()); this.pics = this.put(); this.p.root.bringToTop(this.g); }
  }
  draw() {
    const { back, g, s } = this; back.clear(); g.clear();
    s.b.forEach((k, i) => {
      if (k < 0) return; const x = tx(i % TILES.w) - 20, y = ty(Math.floor(i / TILES.w)) - 21, on = this.pick === i || this.mark.includes(i);
      back.fillStyle(C.SHADE, .16); back.fillRoundedRect(x, y + 3, 40, 41, 8); back.fillStyle(on ? C.LIME : C.WHITE); back.fillRoundedRect(x, y, 40, 41, 8); if (on) { back.lineStyle(2, C.INK, 1); back.strokeRoundedRect(x, y, 40, 41, 8); }
    });
    if (this.wait > 0) {
      this.wait--; const pts = this.way.map(([x, y]) => [Math.max(5, Math.min(W - 5, tx(x))), Math.max(6, Math.min(TILES_H - 6, ty(y)))] as const);
      for (const [w, c] of [[8, C.INK], [4, C.LIME]] as const) { g.lineStyle(w, c, 1); for (let i = 1; i < pts.length; i++) g.lineBetween(...pts[i - 1]!, ...pts[i]!); }
    }
    if (this.cur.on) ring(g, tx(this.cur.at % TILES.w) - 21, ty(Math.floor(this.cur.at / TILES.w)) - 22, 42, 44);
  }
}
