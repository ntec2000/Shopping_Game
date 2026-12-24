/** 내 아바타 스티커: 몸짓마다 움직이는 그림을 기기 안에서 만들어 보낸다 */
import './avatar-studio.css';
import { h, prefersReducedMotion, set, toast, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';
import { message } from './session.ts';
import { loadMine, type Mine } from './avatar-mine.ts';
import { apng, framesOf, STICKERS, type Mark, type Sticker } from './avatar-sticker-data.ts';
import { poseAt } from './avatar3d/motion.ts';
import type { Stage } from './avatar3d/stage.ts';

const S = 300, INK = '#101010', PAPER = '#ffffff';
/** 표시 하나. k는 0~1로 도는 때 */
function mark(g: CanvasRenderingContext2D, m: Mark, k: number) {
  const up = Math.abs(Math.sin(k * Math.PI)), draw = (fill: string, d: string) => { const p = new Path2D(d); g.lineJoin = 'round'; g.strokeStyle = PAPER; g.lineWidth = 9; g.stroke(p); g.fillStyle = fill; g.fill(p); };
  const text = (s: string, x: number, y: number, size: number, c: string) => { g.font = `800 ${size}px ${APP_FONT}`; g.lineJoin = 'round'; g.strokeStyle = PAPER; g.lineWidth = 9; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); };
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (m === 'heart') for (const [x, y, s] of [[238, 66, 1], [62, 96, .66]] as const) { g.save(); g.translate(x, y - up * 8); const q = s * (.9 + up * .2); g.scale(q, q); draw('#ff5c7a', 'M0 24C-34 2-28-26-10-24-3-23 0-16 0-12 0-16 3-23 10-24 28-26 34 2 0 24z'); g.restore(); }
  else if (m === 'spark') for (const [x, y, s] of [[242, 60, 1], [58, 74, .7], [262, 112, .5]] as const) { g.save(); g.translate(x, y); const q = s * (.75 + up * .35); g.scale(q, q); draw('#ffc928', 'M0-24C3-6 6-3 24 0 6 3 3 6 0 24-3 6-6 3-24 0-6-3-3-6 0-24z'); g.restore(); }
  else if (m === 'drop') { g.translate(212, 116 + k * 26); draw('#5bb7f0', 'M0-18C8-4 12 2 12 9A12 12 0 0 1-12 9C-12 2-8-4 0-18z'); }
  else if (m === 'anger') { g.translate(232, 66); g.scale(.9 + up * .2, .9 + up * .2); g.lineCap = 'round'; for (const [c, w] of [[PAPER, 15], ['#ef4444', 7]] as const) { g.strokeStyle = c; g.lineWidth = w; g.stroke(new Path2D('M-20-6C-8-6-6-8-6-20M6-20C6-8 8-6 20-6M20 6C8 6 6 8 6 20M-6 20C-6 8-8 6-20 6')); } }
  else if (m === 'bang') text('!!', 238, 66 - up * 6, 54, '#ef4444');
  else if (m === 'dots') text('?', 238, 66 - up * 6, 52, '#5b86b4');
  else [[204, 92, 24], [228, 66, 32], [258, 34, 42]].forEach(([x, y, s], i) => { g.globalAlpha = Math.min(1, Math.max(.15, 1.6 - Math.abs(k * 3 - i))); text('Z', x!, y! - up * 4, s!, '#5b86b4'); });
  g.restore();
}
/** 스티커를 그리는 사람. 3D를 못 여는 기기에서는 2D로 그린다 */
export class StickerPress {
  private st: Stage | null = null; private flat = new Map<string, HTMLImageElement>(); private mine: Mine; private me: HTMLCanvasElement | null = null; private cut = h('canvas', { width: S, height: S });
  constructor(m: Mine) { this.mine = m; }
  /** 카툰·2D·실사는 만든 모습 그대로 움직인다. 예전 3D만 몸짓이 있다 */
  async ready() {
    const { photo, mix, flat, line } = this.mine;
    if (photo || (flat && line)) { const F = await import('./face-mix.ts'); this.me = photo ? await F.drawMix(mix, 540, 'transparent') : await F.drawLine(line!, 540, 'transparent'); return; }
    if (!flat) try { const { Stage } = await import('./avatar3d/stage.ts'); this.st = new Stage(S, true); await this.st.set(this.mine.a); } catch { this.st?.dispose(); this.st = null; }
  }
  private async face(s: Sticker) { if (this.me) return this.me; let i = this.flat.get(s.key); if (!i) { const { draw2 } = await import('./avatar2d.ts'); i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(draw2({ ...this.mine.p, eyes: s.face.eyes ?? this.mine.p.eyes, brow: s.face.brow ?? this.mine.p.brow }, s.face.lips))}`; await i.decode(); this.flat.set(s.key, i); } return i; }
  /** k(0~1) 때의 한 장 */
  async draw(cv: HTMLCanvasElement, s: Sticker, k: number) {
    const g = cv.getContext('2d')!, c = this.cut.getContext('2d')!; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S);
    if (this.st) { this.st.pose(poseAt(s.key, k * s.loop, 1, false), false); this.st.frame('act'); this.st.draw(); c.drawImage(this.st.renderer.domElement, 14, 6, S - 28, S - 28); }
    else { const i = await this.face(s), w = Math.sin(k * Math.PI * 2), up = Math.abs(Math.sin(k * Math.PI)); c.translate(S / 2, S - 30); if (s.move === 'sway') c.rotate(w * .05); else if (s.move === 'hop') c.translate(0, -up * 14); else if (s.move === 'shake') c.translate(w * 5, 0); else c.scale(1 + up * .05, 1 + up * .05); c.drawImage(i, -120, -240, 240, 240); if (this.me && this.mine.photo && !this.mine.mix.toon) { c.font = `700 13px ${APP_FONT}`; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = INK; c.fillStyle = PAPER; c.strokeText(tr('가상 인물'), 0, -46); c.fillText(tr('가상 인물'), 0, -46); } }
    // 흰 테두리: 같은 모양을 조금씩 옮겨 희게 깔고 그 위에 그린다
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, S, S); for (let i = 0; i < 12; i++) g.drawImage(this.cut, Math.cos(i * Math.PI / 6) * 4, Math.sin(i * Math.PI / 6) * 4); g.globalCompositeOperation = 'source-in'; g.fillStyle = PAPER; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-over'; g.drawImage(this.cut, 0, 0);
    if (s.mark) mark(g, s.mark, k);
    const t = tr(s.text); let z = 46; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; do { g.font = `800 ${z}px ${APP_FONT}`; z -= 2; } while (z > 20 && g.measureText(t).width > S - 28); g.lineJoin = 'round'; g.lineWidth = 11; g.strokeStyle = PAPER; g.strokeText(t, S / 2, S - 16); g.fillStyle = INK; g.fillText(t, S / 2, S - 16);
  }
  /** 보낼 파일. 한 바퀴를 여러 장으로 그려 묶는다 */
  async file(s: Sticker): Promise<Blob> {
    const cv = h('canvas', { width: S, height: S }), n = prefersReducedMotion() ? 1 : framesOf(s), out: Uint8Array[] = [];
    for (let i = 0; i < n; i++) { await this.draw(cv, s, i / n); const b = await new Promise<Blob | null>((ok) => { cv.toBlob(ok, 'image/png'); }); if (!b) throw new Error('스티커를 만들지 못했어요.'); out.push(new Uint8Array(await b.arrayBuffer())); }
    return apng(out, s.loop * 1000 / n);
  }
  stop() { this.st?.dispose(); this.st = null; }
}
/** 이모티콘 창의 '내 아바타' 칸 */
export function stickerTab(send: (png: Blob, size: number, text: string) => Promise<unknown>, make: () => void): { el: HTMLElement; stop: () => void } {
  const mine = loadMine(), el = h('div', { class: 'av-stickers' }); let over = false, busy = false, press: StickerPress | null = null;
  const open = h('button', { class: `btn ${mine ? 'btn--ghost' : 'btn--primary'}`, type: 'button', onclick: make }, mine ? '아바타 고치기' : '아바타 만들기');
  if (!mine) { set(el, h('p', {}, '아바타를 만들면 내 얼굴로 된 움직이는 스티커 15개가 생겨요.'), open); return { el, stop: () => {} }; }
  const grid = h('div', { class: 'av-stickers__grid' }), note = h('p', { class: 'muted', role: 'status' }, '스티커를 그리고 있어요'); set(el, note, grid, open);
  void (async () => {
    const p = press = new StickerPress(mine); await p.ready();
    for (const s of STICKERS) {
      if (over) break; const cv = h('canvas', { width: S, height: S, 'aria-hidden': 'true' }); await p.draw(cv, s, .3);
      const b = h('button', { type: 'button', 'aria-label': s.text, onclick: async () => { if (busy) return; busy = true; b.setAttribute('aria-busy', 'true'); try { await send(await p.file(s), S, tr(s.text)); } catch (e) { toast(message(e), 'err'); } finally { busy = false; b.removeAttribute('aria-busy'); } } }, cv);
      grid.append(b); await new Promise((r) => setTimeout(r)); // 그리는 동안에도 화면이 멈추지 않게
    }
    note.remove(); if (over) p.stop();
  })().catch(() => { if (!over) set(note, '스티커를 만들지 못했어요. 창을 닫고 다시 열어 주세요.'); });
  return { el, stop: () => { over = true; press?.stop(); } };
}
