/** 캐릭터 얼굴을 그린다. 그림 파일 없이 선과 면으로 직접 그려 저작권 걱정이 없다. 프로필 사진과 영상 통화가 함께 쓴다 */
export const AVATARS = { cat: '고양이', dog: '강아지', bear: '곰', rabbit: '토끼', panda: '판다', fox: '여우', robot: '로봇', bob: '단발머리 친구', cap: '모자 쓴 친구', curl: '곱슬머리 친구', gran: '안경 쓴 친구', star: '별 친구' } as const;
export type AvatarId = keyof typeof AVATARS;
export const isAvatar = (v: unknown): v is AvatarId => typeof v === 'string' && Object.hasOwn(AVATARS, v);
/** 배경 색 [위, 아래] */
export const SCENES = { peach: ['#ffd9c7', '#ff9f8a'], sky: ['#cfe8ff', '#7db4f5'], mint: ['#cdf5e4', '#63c7a4'], lilac: ['#e6dcff', '#a78bdf'], lemon: ['#fff3bf', '#f7c948'], night: ['#39406e', '#151a38'], rose: ['#ffd3e2', '#ee6f9b'], stone: ['#e6e8ee', '#9aa3b5'] } as const;
export type SceneId = keyof typeof SCENES;
export const isScene = (v: unknown): v is SceneId => typeof v === 'string' && Object.hasOwn(SCENES, v);
const SKIN = '#ffd9bd', INK = '#2b2233';
const TONE: Record<AvatarId, [main: string, light: string]> = { cat: ['#f6b25d', '#fff1d9'], dog: ['#c98d5a', '#fbe8d3'], bear: ['#9a6a48', '#e9cba9'], rabbit: ['#f7f1f4', '#ffd0dc'], panda: ['#ffffff', '#ffffff'], fox: ['#ef7f3c', '#fff4e8'], robot: ['#9fb4cc', '#dfe9f5'], bob: ['#3b2a2f', SKIN], cap: ['#5a3a26', SKIN], curl: ['#7a3e2a', SKIN], gran: ['#c9ccd6', SKIN], star: ['#ffd23f', '#fff1a8'] };
export interface Pose { mouth: number; blink: number; tilt: number; /** 고개 (-1~1). 없으면 정면 */ yaw?: number; pitch?: number }
export const STILL: Pose = { mouth: .15, blink: 0, tilt: 0 };

export function drawScene(g: CanvasRenderingContext2D, id: SceneId, w: number, h: number) { const [a, b] = SCENES[id], s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(0, 0, w, h); }
/** 가운데가 (cx, cy)이고 머리 반지름이 r인 얼굴 */
export function drawAvatar(g: CanvasRenderingContext2D, id: AvatarId, cx: number, cy: number, r: number, p: Pose) {
  const [main, light] = TONE[id], person = ['bob', 'cap', 'curl', 'gran'].includes(id);
  const oval = (x: number, y: number, a: number, b: number, c: string, turn = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x * r, y * r, a * r, b * r, turn, 0, 7); g.fill(); };
  const poly = (c: string, ...xy: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < xy.length; i += 2) g.lineTo(xy[i]! * r, xy[i + 1]! * r); g.closePath(); g.fill(); };
  const curve = (c: string, wide: number, x1: number, y1: number, mx: number, my: number, x2: number, y2: number) => { g.strokeStyle = c; g.lineWidth = wide * r; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1 * r, y1 * r); g.quadraticCurveTo(mx * r, my * r, x2 * r, y2 * r); g.stroke(); };
  g.save(); g.translate(cx, cy);
  oval(0, 1.75, 1.15, .95, person ? '#5b7fd1' : id === 'panda' ? '#2f2f38' : main); if (person) oval(0, .92, .3, .35, '#f2bf9d'); // 몸과 목
  g.rotate(p.tilt);
  // 뒤쪽 귀와 머리
  if (id === 'cat' || id === 'fox') for (const s of [-1, 1]) { poly(main, s * .95, -.35, s * .82, -1.32, s * .22, -.86); poly(id === 'fox' ? INK : '#ffb8a8', s * .82, -.62, s * .77, -1.1, s * .45, -.84); }
  if (id === 'dog') for (const s of [-1, 1]) oval(s * .95, -.2, .3, .68, '#8d5a34', -s * .25);
  if (id === 'bear' || id === 'panda') for (const s of [-1, 1]) { oval(s * .72, -.78, .34, .34, id === 'panda' ? '#2f2f38' : main); if (id === 'bear') oval(s * .72, -.78, .18, .18, light); }
  if (id === 'rabbit') for (const s of [-1, 1]) { oval(s * .42, -1.35, .24, .72, main, s * .12); oval(s * .42, -1.32, .12, .52, light, s * .12); }
  if (id === 'robot') { curve('#6b7f98', .07, 0, -.9, 0, -1.2, 0, -1.3); oval(0, -1.36, .13, .13, '#ff5d6c'); }
  if (id === 'bob') { oval(0, -.12, 1.16, 1.14, main); poly(main, -1.15, 0, 1.15, 0, 1.05, .85, -1.05, .85); }
  if (id === 'gran') { oval(0, -1.05, .42, .38, main); oval(0, -.18, 1.08, 1.02, main); }
  if (id === 'curl') for (let i = 0; i < 11; i++) { const a = Math.PI * (1.08 - i * .116) ; oval(Math.cos(a) * 1.02, -Math.sin(a) * .98, .34, .34, main); }
  if (id === 'star') { g.fillStyle = main; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = (i % 2 ? .82 : 1.42) * r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = .28 * r; g.strokeStyle = main; g.stroke(); g.fill(); }
  // 얼굴
  if (id === 'robot') { g.fillStyle = main; g.beginPath(); g.roundRect(-r, -.9 * r, 2 * r, 1.8 * r, .4 * r); g.fill(); g.fillStyle = '#26324a'; g.beginPath(); g.roundRect(-.78 * r, -.5 * r, 1.56 * r, 1.08 * r, .28 * r); g.fill(); }
  else if (id !== 'star') oval(0, 0, person ? .92 : 1, person ? .98 : .94, person ? light : main);
  // 눈, 코, 입은 고개를 따라 조금 움직인다
  g.translate((p.yaw ?? 0) * .3 * r, (p.pitch ?? 0) * .22 * r);
  if (id === 'fox') { oval(-.42, .32, .44, .4, light); oval(.42, .32, .44, .4, light); } if (id === 'dog' || id === 'bear' || id === 'cat') oval(0, .38, .46, .38, light);
  if (id === 'panda') for (const s of [-1, 1]) oval(s * .4, -.06, .25, .32, '#2f2f38', s * .5);
  const eye = id === 'robot' ? '#7df3ff' : id === 'panda' ? '#fff' : INK, open = Math.max(0, 1 - p.blink), ey = person ? .02 : -.06, ex = person ? .36 : .4;
  for (const s of [-1, 1]) { if (open < .25) curve(eye, .06, s * ex - .13, ey, s * ex, ey + .09, s * ex + .13, ey); else { oval(s * ex, ey, .11, .15 * open, eye); if (id !== 'robot') oval(s * ex + .04, ey - .05 * open, .04, .045 * open, id === 'panda' ? INK : '#fff'); } }
  if (person) for (const s of [-1, 1]) { curve(id === 'gran' ? '#a9adb9' : main, .06, s * .5, -.24, s * .36, -.33, s * .22, -.25); }
  if (id === 'gran') { for (const s of [-1, 1]) { g.strokeStyle = '#7a5cc4'; g.lineWidth = .05 * r; g.beginPath(); g.arc(s * .36 * r, .03 * r, .25 * r, 0, 7); g.stroke(); } curve('#7a5cc4', .05, -.11, .02, 0, -.04, .11, .02); }
  if (id !== 'robot') for (const s of [-1, 1]) oval(s * (person ? .56 : .66), .27, .15, .09, 'rgb(255 110 130 / .38)');
  if (person || id === 'star') oval(0, .2, .05, .04, 'rgb(190 110 80 / .55)'); else if (id !== 'robot') oval(0, .2, id === 'bear' || id === 'dog' ? .13 : .08, id === 'bear' || id === 'dog' ? .09 : .06, id === 'rabbit' ? '#f08aa2' : INK);
  if (id === 'cat') for (const s of [-1, 1]) { curve(INK, .025, s * .5, .32, s * .8, .28, s * 1.02, .24); curve(INK, .025, s * .5, .4, s * .8, .42, s * 1.0, .46); }
  const m = Math.min(1, Math.max(0, p.mouth)), my = person ? .5 : .42;
  if (id === 'robot') { g.fillStyle = eye; g.beginPath(); g.roundRect(-.26 * r, (.32 - m * .09) * r, .52 * r, (.05 + m * .18) * r, .04 * r); g.fill(); }
  else if (m < .12) curve(INK, .05, -.17, my, 0, my + .12, .17, my);
  else { oval(0, my + .05, .13 + m * .08, .05 + m * .2, '#8c2f3f'); g.save(); g.beginPath(); g.ellipse(0, (my + .05) * r, (.13 + m * .08) * r, (.05 + m * .2) * r, 0, 0, 7); g.clip(); oval(0, my + .14 + m * .14, .14, .1, '#ff8fa0'); g.restore(); }
  // 앞쪽 머리와 모자
  g.translate(-(p.yaw ?? 0) * .22 * r, -(p.pitch ?? 0) * .16 * r);
  if (id === 'bob') { g.fillStyle = main; g.beginPath(); g.ellipse(0, -.28 * r, .95 * r, .74 * r, 0, Math.PI, 0); g.quadraticCurveTo(.4 * r, -.32 * r, 0, -.36 * r); g.quadraticCurveTo(-.5 * r, -.3 * r, -.95 * r, -.28 * r); g.fill(); }
  if (id === 'gran' || id === 'curl') { g.fillStyle = main; g.beginPath(); g.ellipse(0, -.36 * r, .9 * r, .64 * r, 0, Math.PI, 0); g.quadraticCurveTo(.1 * r, -.78 * r, -.9 * r, -.36 * r); g.fill(); }
  if (id === 'cap') { for (const s of [-1, 1]) oval(s * .86, -.12, .14, .3, main); g.fillStyle = '#e5484d'; g.beginPath(); g.ellipse(0, -.4 * r, .98 * r, .72 * r, 0, Math.PI, 0); g.fill(); g.fillStyle = '#b9343a'; g.beginPath(); g.ellipse(.2 * r, -.4 * r, 1.05 * r, .13 * r, 0, 0, 7); g.fill(); oval(0, -1.1, .09, .06, '#ffd7d8'); }
  g.restore();
}
/** 프로필 사진으로 쓸 네모 그림 */
export function avatarJpeg(id: AvatarId, scene: SceneId, size = 512): string {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!; drawScene(g, scene, size, size); drawAvatar(g, id, size / 2, size * .53, size * .27, STILL); return c.toDataURL('image/jpeg', .9);
}
