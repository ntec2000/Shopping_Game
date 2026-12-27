/** 방송과 영상 통화에 얹는 그림: 배경, 조명, 머리 소품, 떠다니는 효과, 잠깐 화면. 그림 파일 없이 직접 그린다 */
import { APP_FONT } from '../ui/font.ts';
import { drawAvatar, drawScene, isScene, type AvatarId, type Pose, type SceneId } from './avatar-art.ts';
import { INK } from './live-palette.ts';

type G = CanvasRenderingContext2D;
export const BACKS = { studio: '스튜디오', cafe: '창가', city: '밤 도시', sea: '바다', field: '꽃밭', space: '별밤' } as const;
export const LIGHTS = { '': '원래 조명', soft: '부드럽게', window: '창가 햇살', sunset: '노을', neon: '연두 네온', spot: '무대' } as const;
export const PROPS = { wreath: '화관', cat: '고양이 귀', bunny: '토끼 귀' } as const;
export const FLOATS = { '': '없음', hearts: '하트', sparkle: '반짝이', petals: '꽃잎', snow: '눈' } as const;
export const CARDS = { '': '방송 화면', soon: '곧 시작해요', back: '잠시 쉬어요', thanks: '봐 주셔서 고마워요' } as const;
export type BackId = keyof typeof BACKS; export type LightId = keyof typeof LIGHTS; export type PropId = keyof typeof PROPS; export type FloatId = keyof typeof FLOATS; export type CardId = keyof typeof CARDS;
export const isBack = (v: unknown): v is BackId => typeof v === 'string' && Object.hasOwn(BACKS, v);
export const isProp = (v: string): v is PropId => Object.hasOwn(PROPS, v);

/** 늘 같은 자리에 흩뿌리는 0~1 값 */
const at = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const wash = (g: G, w: number, h: number, ...c: readonly string[]) => { const s = g.createLinearGradient(0, 0, 0, h); c.forEach((x, i) => s.addColorStop(i / (c.length - 1), x)); g.fillStyle = s; g.fillRect(0, 0, w, h); };
const glow = (g: G, x: number, y: number, r: number, c: string, a = 1) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, c); s.addColorStop(1, `${c}00`); g.save(); g.globalAlpha *= a; g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); };
const dot = (g: G, x: number, y: number, r: number, c: string, a = 1) => { g.save(); g.globalAlpha *= a; g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); };
const flower = (g: G, x: number, y: number, r: number, c: string) => { for (let i = 0; i < 5; i++) dot(g, x + Math.cos(i * 1.257) * r * .62, y + Math.sin(i * 1.257) * r * .62, r * .5, c); dot(g, x, y, r * .34, INK.gold); };

const DRAW: Record<BackId, (g: G, w: number, h: number, u: number) => void> = {
  studio(g, w, h, u) { wash(g, w, h, ...INK.studio); glow(g, w * .5, h * .36, u * .8, INK.white, .9); g.save(); g.globalAlpha = .16; g.fillStyle = INK.deep; g.fillRect(0, h * .8, w, h * .2); g.restore(); },
  cafe(g, w, h, u) { wash(g, w, h, INK.cafe[0], INK.cafe[1]); g.fillStyle = INK.cafe[3]; g.fillRect(w * .1, h * .06, w * .8, h * .5); glow(g, w * .3, h * .2, u * .6, INK.white); for (let i = 0; i < 26; i++) dot(g, w * (.1 + at(i, 1) * .8), h * (.38 + at(i, 2) * .18), u * (.03 + at(i, 3) * .05), INK.cafe[4 + i % 2]!, .55); g.fillStyle = INK.cafe[2]; for (const x of [.09, .49, .89]) g.fillRect(w * x, h * .05, w * .02, h * .52); g.fillRect(w * .09, h * .05, w * .82, h * .015); g.fillRect(w * .05, h * .555, w * .9, h * .03); },
  city(g, w, h, u) { wash(g, w, h, ...INK.night); for (let i = 0; i < 46; i++) { const y = .3 + at(i, 2) * .6; dot(g, w * at(i, 1), h * y, u * (.015 + at(i, 3) * .055), INK.lamp[i % 4]!, .16 + at(i, 4) * .4); } },
  sea(g, w, h, u) { wash(g, w, h * .5, INK.sea[0], INK.sea[1]); glow(g, w * .72, h * .2, u * .4, INK.white); const s = g.createLinearGradient(0, h * .46, 0, h * .8); s.addColorStop(0, INK.sea[2]); s.addColorStop(1, INK.sea[3]); g.fillStyle = s; g.fillRect(0, h * .46, w, h * .36); for (let i = 0; i < 40; i++) { g.save(); g.globalAlpha = .35; g.fillStyle = INK.white; g.fillRect(w * at(i, 1), h * (.48 + at(i, 2) * .3), u * (.03 + at(i, 3) * .1), u * .004); g.restore(); } g.fillStyle = INK.sea[4]; g.beginPath(); g.ellipse(w * .5, h * 1.05, w * .9, h * .26, 0, 0, 7); g.fill(); },
  field(g, w, h, u) { wash(g, w, h * .6, INK.field[0], INK.field[1]); g.fillStyle = INK.field[2]; g.beginPath(); g.ellipse(w * .25, h * .95, w * .9, h * .5, 0, 0, 7); g.fill(); g.fillStyle = INK.field[3]; g.beginPath(); g.ellipse(w * .85, h * 1.1, w * .9, h * .5, 0, 0, 7); g.fill(); for (let i = 0; i < 60; i++) { const y = at(i, 2); flower(g, w * at(i, 1), h * (.62 + y * .4), u * (.012 + y * .03), INK.field[4 + i % 3]!); } },
  space(g, w, h, u) { wash(g, w, h, INK.space[0], INK.space[1]); for (let i = 0; i < 130; i++) dot(g, w * at(i, 1), h * at(i, 2), u * (.001 + at(i, 3) * .004), INK.space[2], .3 + at(i, 4) * .7); glow(g, w * .2, h * .25, u * .5, INK.lime, .14); },
};
let photo: HTMLCanvasElement | null = null; const kept = new Map<string, HTMLCanvasElement>();
/** 내 사진 배경. 앱을 닫으면 잊는다 */
export async function setPhoto(f: Blob) { const b = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); b.close(); photo = c; }
/** 배경을 그린다. 사진을 고르지 않았으면 false (흐리게로 대신한다) */
export function drawBack(g: G, id: BackId | SceneId | 'photo', w: number, h: number): boolean {
  if (id === 'photo') { if (!photo) return false; const k = Math.max(w / photo.width, h / photo.height); g.drawImage(photo, (w - photo.width * k) / 2, (h - photo.height * k) / 2, photo.width * k, photo.height * k); return true; }
  if (isScene(id)) { drawScene(g, id, w, h); return true; }
  const key = `${id} ${w} ${h}`; let c = kept.get(key); if (!c) { if (kept.size > 12) kept.clear(); c = document.createElement('canvas'); c.width = w; c.height = h; DRAW[id](c.getContext('2d')!, w, h, Math.min(w, h)); kept.set(key, c); } g.drawImage(c, 0, 0); return true;
}

export function drawLight(g: G, id: LightId, w: number, h: number) {
  if (!id) return; const u = Math.max(w, h); g.save(); g.globalCompositeOperation = 'soft-light';
  if (id === 'soft') { glow(g, w * .5, h * .3, u * .7, INK.white, .75); }
  if (id === 'window') { glow(g, w * .05, h * .1, u * .8, INK.lamp[1], 1); glow(g, w, h, u * .6, INK.deep, .5); }
  if (id === 'sunset') { glow(g, w, h * .3, u * .9, INK.lamp[0], 1); glow(g, 0, h, u * .7, INK.heart, .5); }
  if (id === 'neon') { glow(g, 0, h * .3, u * .6, INK.lime, 1); glow(g, w, h * .6, u * .6, INK.lamp[3], .9); }
  if (id === 'spot') { g.globalCompositeOperation = 'multiply'; const s = g.createRadialGradient(w * .5, h * .42, u * .22, w * .5, h * .42, u * .62); s.addColorStop(0, INK.white); s.addColorStop(1, INK.night[1]); g.fillStyle = s; g.fillRect(0, 0, w, h); }
  g.restore();
}
/** 이마 위가 (0, 0)이고 얼굴 너비가 k인 자리에 소품을 그린다 */
export function drawProp(g: G, id: PropId, k: number) {
  if (id === 'wreath') { for (let i = 0; i < 17; i++) { const a = Math.PI * (1.06 - i * .07), x = Math.cos(a) * .56 * k, y = (.2 - Math.sin(a) * .26) * k; g.save(); g.translate(x, y); g.rotate(-a + (i % 2 ? .7 : -.7)); g.fillStyle = INK.leaf[i % 2]!; g.beginPath(); g.ellipse(0, 0, .1 * k, .045 * k, 0, 0, 7); g.fill(); g.restore(); } for (let i = 0; i < 7; i++) { const a = Math.PI * (.98 - i * .16); flower(g, Math.cos(a) * .55 * k, (.19 - Math.sin(a) * .26) * k, (i % 2 ? .065 : .09) * k, INK.bloom[i % 2]!); } return; }
  for (const s of [-1, 1]) {
    if (id === 'cat') { const ear = (z: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(s * (.34 - .15 * z) * k, -.02 * k); g.quadraticCurveTo(s * .36 * k, (-.2 - .3 * z) * k, s * (.4 + .06 * z) * k, (-.16 - .3 * z) * k); g.quadraticCurveTo(s * (.42 + .16 * z) * k, -.16 * k, s * (.38 + .18 * z) * k, .1 * k); g.fill(); }; ear(1, INK.fur[0]); ear(.45, INK.fur[1]); }
    else { g.save(); g.translate(s * .24 * k, -.34 * k); g.rotate(s * .16); g.fillStyle = INK.fur[2]; g.beginPath(); g.ellipse(0, 0, .13 * k, .46 * k, 0, 0, 7); g.fill(); g.fillStyle = INK.fur[1]; g.beginPath(); g.ellipse(0, .03 * k, .065 * k, .33 * k, 0, 0, 7); g.fill(); g.restore(); }
  }
}
export function drawFloat(g: G, id: FloatId, w: number, h: number, t: number) {
  if (!id) return; const u = Math.min(w, h), n = id === 'snow' ? 60 : id === 'sparkle' ? 26 : 18;
  for (let i = 0; i < n; i++) {
    const life = (t * (.05 + at(i, 1) * .06) + at(i, 2)) % 1, x = w * (at(i, 3) + Math.sin(t * .8 + i) * .02), s = u * (.012 + at(i, 4) * .03), fade = Math.sin(life * Math.PI);
    g.save();
    if (id === 'snow') { g.translate(x, h * (life * 1.1 - .05)); dot(g, 0, 0, s * .4, INK.white, .85); }
    else if (id === 'petals') { g.translate(x + life * w * .1, h * (life * 1.1 - .05)); g.rotate(t + i); g.fillStyle = INK.petal; g.beginPath(); g.ellipse(0, 0, s, s * .55, 0, 0, 7); g.fill(); }
    else if (id === 'hearts') { g.globalAlpha = fade; g.translate(x, h * (1 - life)); g.fillStyle = INK.heart; g.beginPath(); g.moveTo(0, s); g.bezierCurveTo(-s * 1.9, -s * .3, -s * .8, -s * 1.5, 0, -s * .5); g.bezierCurveTo(s * .8, -s * 1.5, s * 1.9, -s * .3, 0, s); g.fill(); }
    else { const b = Math.abs(Math.sin(t * 1.6 + i * 2)); g.globalAlpha = b; g.translate(w * at(i, 3), h * at(i, 5)); g.fillStyle = i % 3 ? INK.white : INK.lime; g.beginPath(); for (let j = 0; j < 8; j++) { const q = j % 2 ? s * .22 : s * (.6 + b * .5), a = j * Math.PI / 4; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); }
    g.restore();
  }
}
/** 옆에 두는 캐릭터: 동그란 칸 안에서 내 말에 맞춰 입을 움직인다 */
export function drawBuddy(g: G, id: AvatarId, scene: SceneId, w: number, h: number, p: Pose) { const r = Math.min(w, h) * .13, x = w * .82, y = h * .56; g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.translate(x - r, y - r); drawScene(g, scene, r * 2, r * 2); drawAvatar(g, id, r, r * 1.12, r * .55, p); g.restore(); g.save(); g.lineWidth = r * .07; g.strokeStyle = INK.white; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.restore(); }
/** 잠깐 화면: 카메라 그림을 모두 덮는다 */
export function drawCard(g: G, id: CardId, w: number, h: number, t: number, words: string, say: string) {
  if (!id) return; const u = Math.min(w, h), x = w / 2; wash(g, w, h, INK.deep, INK.deep); glow(g, x + Math.sin(t * .5) * w * .15, h * .4, u * .8, INK.lime, .22); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK.white; g.font = `700 ${u * .095}px ${APP_FONT}`; g.fillText(words, x, h * .45, w * .86); if (say) { g.font = `600 ${u * .05}px ${APP_FONT}`; g.fillText(say, x, h * .54, w * .86); }
  for (let i = 0; i < 3; i++) dot(g, x + (i - 1) * u * .06, h * .63, u * .012, INK.lime, .35 + .65 * Math.max(0, Math.sin(t * 3 - i * .8)));
}
