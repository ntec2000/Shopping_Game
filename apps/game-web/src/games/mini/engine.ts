/**
 * Phaser 4 (https://phaser.io, MIT) 작은 묶음. 통째로 넣으면 압축 409KB라, 캔버스 그리기에 필요한 부품만 고른다(약 133KB).
 * 이 파일은 미니게임을 열 때만 내려받는다. 소리·입력·물리·WebGL은 넣지 않는다(소리는 ui/sfx.ts, 입력은 kit.ts를 쓴다).
 */
import { APP_FONT } from '../../ui/font.ts';
import Game from 'phaser-src/core/Game.js';
import Scene from 'phaser-src/scene/Scene.js';
import 'phaser-src/events/EventEmitter.js';
import 'phaser-src/cameras/2d/CameraManager.js';
import 'phaser-src/scene/ScenePlugin.js';
import 'phaser-src/gameobjects/DisplayList.js';
import 'phaser-src/gameobjects/UpdateList.js';
import 'phaser-src/gameobjects/GameObjectCreator.js';
import 'phaser-src/gameobjects/container/ContainerFactory.js';
import 'phaser-src/gameobjects/graphics/GraphicsFactory.js';
import 'phaser-src/gameobjects/image/ImageFactory.js';
import 'phaser-src/gameobjects/text/TextFactory.js';
import 'phaser-src/tweens/TweenManager.js';

export type G = Phaser.GameObjects.Graphics;
export type Img = Phaser.GameObjects.Image;
export type Box = Phaser.GameObjects.Container;
export const W = 360;

/** 3D 이모지 그림을 화면 크기에 맞게 곱게 줄여 캔버스로 만든다 */
async function icon(key: string, px: number): Promise<HTMLCanvasElement> {
  const im = new Image(); im.src = `./3d/${key}.webp`; await im.decode();
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const g = cv.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, px, px); return cv;
}

export class Pen {
  scene: Phaser.Scene; root: Box; dpr: number; ink: string;
  constructor(scene: Phaser.Scene, dpr: number, ink: string) { this.scene = scene; this.dpr = dpr; this.ink = ink; this.root = scene.add.container(0, 0).setScale(dpr); }
  graphics(into: Box = this.root): G { const g = this.scene.add.graphics(); into.add(g); return g; }
  image(key: string, x: number, y: number, size: number, into: Box = this.root): Img { const i = this.scene.add.image(x, y, key).setDisplaySize(size, size); into.add(i); return i; }
  box(x: number, y: number): Box { const b = this.scene.add.container(x, y); this.root.add(b); return b; }
  /** 떠오르며 사라지는 글자 */
  float(text: string, x: number, y: number) {
    const t = this.scene.add.text(Math.max(24, Math.min(W - 24, x)), y, text, { fontFamily: APP_FONT, fontSize: '20px', fontStyle: '700', color: this.ink, stroke: 'white', strokeThickness: 5 }).setOrigin(.5).setResolution(this.dpr);
    this.root.add(t); this.tween({ targets: t, y: y - 26, alpha: 0, duration: 700, ease: 'Cubic.Out', onComplete: () => t.destroy() });
  }
  tween(o: Phaser.Types.Tweens.TweenBuilderConfig) { return this.scene.tweens.add(o); }
}

export interface Hooks { height: number; icons: string[]; iconSize: number; background: number; label: string; ink: string; ready(p: Pen): void; frame(ticks: number): void }
/** 게임 하나를 연다. 돌려준 함수로 닫는다. ticks는 이번 화면에서 흘려야 할 박자(1초 60번) 수 */
export async function open(parent: HTMLElement, k: Hooks): Promise<() => void> {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const pics = await Promise.all(k.icons.map((i) => icon(i, Math.round(k.iconSize * dpr))));
  let acc = 0;
  class Play extends Scene {
    create() { pics.forEach((cv, i) => this.textures.addCanvas(k.icons[i]!, cv)); k.ready(new Pen(this, dpr, k.ink)); }
    // 끊긴 시간은 버린다: 서버는 실제로 흐른 시간보다 긴 판을 받지 않는다
    override update(_t: number, delta: number) { acc += Math.min(delta, 100); const n = Math.floor(acc * 60 / 1000); acc -= n * 1000 / 60; k.frame(n); }
  }
  const cv = document.createElement('canvas'); cv.className = 'gx-cv'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', k.label); cv.style.aspectRatio = `${W} / ${k.height}`;
  const game = new Game({
    type: 1 /* 캔버스 */, canvas: cv, width: W * dpr, height: k.height * dpr, parent, backgroundColor: k.background, banner: false, audio: { noAudio: true }, autoFocus: false,
    input: { keyboard: false, mouse: false, touch: false, gamepad: false }, scale: { mode: 0 as Phaser.Scale.ScaleModes }, scene: Play,
  });
  return () => game.destroy(true);
}
