/** 물고기 그림: 종류마다 몸 높이·색·무늬만 달리한 도형. 머리가 오른쪽(+x)을 보고, 가운데가 (0,0)이다 */
import type { Species } from './fish-rules.ts';
import { FISH, INK, PAPER, STRIPE } from './palette.ts';

type G2 = CanvasRenderingContext2D;
const back = (sp: Species) => FISH[sp.id]![0], belly = (sp: Species) => FISH[sp.id]![1];
/** solid를 주면 그 색 한 가지로만 칠한 그림자 */
export function drawFish(g: G2, sp: Species, len: number, solid = '', wag = 0) {
  g.save(); g.scale(len, len); const line = Math.max(1.4 / len, .007); g.lineWidth = line; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK;
  const fill = (c: string, stroke = true) => { g.fillStyle = solid || c; g.fill(); if (!solid && stroke) g.stroke(); };
  if (sp.shape === 'octopus') octopus(g, sp, solid, wag, fill); else if (sp.shape === 'flat') flat(g, sp, solid, fill); else body(g, sp, solid, wag, fill);
  g.restore();
}
function eye(g: G2, x: number, y: number, r: number) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = PAPER; g.fill(); g.stroke(); g.beginPath(); g.arc(x + r * .15, y, r * .5, 0, 7); g.fillStyle = INK; g.fill(); }
function outline(g: G2, t: number, ribbon: boolean) {
  g.beginPath(); g.moveTo(.5, .02 * t);
  if (ribbon) { g.bezierCurveTo(.44, -.06, .3, -t / 2, .1, -t / 2); g.bezierCurveTo(-.15, -t / 2, -.35, -.02, -.5, 0); g.bezierCurveTo(-.35, .03, -.15, t / 2, .1, t / 2); g.bezierCurveTo(.3, t / 2, .42, .05, .5, .02 * t); }
  else { g.bezierCurveTo(.42, -t * .34, .24, -t / 2, .06, -t / 2); g.bezierCurveTo(-.12, -t / 2, -.24, -t * .2, -.33, -t * .09); g.lineTo(-.33, t * .09); g.bezierCurveTo(-.24, t * .2, -.1, t / 2, .08, t / 2); g.bezierCurveTo(.26, t / 2, .42, t * .3, .5, .02 * t); }
  g.closePath();
}
function body(g: G2, sp: Species, solid: string, wag: number, fill: (c: string, s?: boolean) => void) {
  const t = sp.tall, ribbon = sp.shape === 'ribbon', w = wag * .035;
  if (!ribbon) {
    g.beginPath(); g.moveTo(-.31, 0); g.quadraticCurveTo(-.42, -t * .2, -.5, -t * .42 + w); g.quadraticCurveTo(-.43, w, -.5, t * .42 + w); g.quadraticCurveTo(-.42, t * .2, -.31, 0); g.closePath(); fill(back(sp));
    g.beginPath(); g.moveTo(.2, -t * .42); g.quadraticCurveTo(.08, -t * .8, -.06, -t * .62); g.lineTo(-.2, -t * .24); g.closePath(); fill(back(sp));
    g.beginPath(); g.moveTo(-.02, t * .42); g.lineTo(-.14, t * .72); g.lineTo(-.22, t * .2); g.closePath(); fill(back(sp));
  }
  outline(g, t, ribbon); fill(belly(sp), false); if (solid) return;
  g.save(); outline(g, t, ribbon); g.clip();
  g.fillStyle = back(sp); g.beginPath(); g.moveTo(-.5, -1); g.lineTo(.6, -1); g.lineTo(.6, -t * .04); g.quadraticCurveTo(.1, t * .12, -.5, 0); g.closePath(); g.fill();
  g.globalAlpha = .55; g.fillStyle = g.strokeStyle = INK;
  if (sp.mark === 'stripes') for (let i = 0; i < 5; i++) { g.globalAlpha = .28; g.fillRect(-.24 + i * .115, -t / 2, .042, t * .82); }
  else if (sp.mark === 'waves') { g.lineWidth = .014; for (let i = 0; i < 9; i++) { const x = -.28 + i * .062; g.beginPath(); g.moveTo(x, -t / 2); g.quadraticCurveTo(x + .03, -t * .3, x, -t * .18); g.quadraticCurveTo(x - .02, -t * .06, x + .01, t * .02); g.stroke(); } }
  else if (sp.mark === 'spots') { g.globalAlpha = .32; for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(-.27 + (i * .377 % .56), -t * .4 + (i * i * .173 % .62) * t, .011 + (i % 3) * .004, 0, 7); g.fill(); } }
  else if (sp.mark === 'line') { g.globalAlpha = 1; g.strokeStyle = STRIPE; g.lineWidth = .022; g.beginPath(); g.moveTo(.36, 0); g.quadraticCurveTo(0, t * .08, -.34, 0); g.stroke(); }
  g.restore();
  outline(g, t, ribbon); g.stroke();
  if (ribbon) { g.beginPath(); g.moveTo(.3, -t * .42); g.quadraticCurveTo(0, -t * .72, -.36, -.012); g.strokeStyle = back(sp); g.stroke(); g.strokeStyle = INK; }
  g.beginPath(); g.arc(.28 - t * .4, .01, t * .4, -.75, .75); g.globalAlpha = .5; g.stroke(); g.globalAlpha = 1;
  if (!ribbon) { g.beginPath(); g.moveTo(.19, t * .08); g.quadraticCurveTo(.06, t * .1, .04, t * .26); g.quadraticCurveTo(.15, t * .28, .19, t * .08); g.closePath(); fill(back(sp)); }
  eye(g, ribbon ? .4 : .385, -t * .1, ribbon ? .017 : .026); g.beginPath(); g.moveTo(.5, .02 * t); g.lineTo(.445, t * .06); g.stroke();
}
/** 위에서 본 광어: 둘레에 지느러미가 있고 두 눈이 한쪽에 있다 */
function flat(g: G2, sp: Species, solid: string, fill: (c: string, s?: boolean) => void) {
  const t = sp.tall; g.beginPath(); g.moveTo(-.33, 0); g.lineTo(-.5, -t * .28); g.quadraticCurveTo(-.45, 0, -.5, t * .28); g.closePath(); fill(belly(sp));
  g.beginPath(); g.ellipse(.03, 0, .4, t / 2, 0, 0, 7); fill(belly(sp)); g.beginPath(); g.ellipse(.07, 0, .42, t * .36, 0, 0, 7); fill(back(sp)); if (solid) return;
  g.globalAlpha = .4; g.fillStyle = INK; for (let i = 0; i < 18; i++) { g.beginPath(); g.arc(-.22 + (i * .173 % .5), -t * .24 + (i * .31 % .5) * t, .01 + (i % 3) * .006, 0, 7); g.fill(); } g.globalAlpha = 1;
  eye(g, .37, -t * .13, .025); eye(g, .33, t * .02, .025); g.beginPath(); g.moveTo(.485, 0); g.quadraticCurveTo(.44, t * .06, .42, t * .14); g.stroke();
}
function octopus(g: G2, sp: Species, solid: string, wag: number, fill: (c: string, s?: boolean) => void) {
  for (let i = 0; i < 6; i++) { // 다리는 아래로 굽이친다
    const x = -.16 + i * .064, e = -.36 + i * .144, s = Math.sin(wag + i) * .03; g.beginPath(); g.moveTo(x - .034, .04); g.bezierCurveTo(x - .06, .2, e - .08, .12 + s, e, .29 + s); g.quadraticCurveTo(e + .035, .32 + s, e + .05, .27 + s); g.bezierCurveTo(e + .02, .14 + s, x + .05, .2, x + .034, .04); g.closePath(); fill(i % 2 ? back(sp) : belly(sp));
  }
  g.beginPath(); g.ellipse(0, -.1, .19, .22, 0, 0, 7); fill(back(sp)); if (solid) return;
  g.globalAlpha = .3; g.fillStyle = INK; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(-.1 + (i * .083 % .2), -.27 + (i * .051 % .16), .012, 0, 7); g.fill(); } g.globalAlpha = 1;
  eye(g, -.07, -.02, .032); eye(g, .07, -.02, .032);
}
