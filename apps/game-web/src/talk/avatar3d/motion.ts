/** 아바타의 표정과 몸짓. 시간(초)을 넣으면 그 순간의 모습이 나온다. 화면이 없어 시험하기 쉽다 */
export type FaceKey = 'aa_02' | 'browDownLeft' | 'browDownRight' | 'browInnerUp' | 'browOuterUpLeft' | 'browOuterUpRight' | 'cheekSquintLeft' | 'cheekSquintRight' | 'eyeBlinkLeft' | 'eyeBlinkRight' | 'eyeSquintLeft' | 'eyeSquintRight' | 'eyeWideLeft' | 'eyeWideRight' | 'jawOpen' | 'mouthFrownLeft' | 'mouthFrownRight' | 'mouthPressLeft' | 'mouthPressRight' | 'mouthSmileLeft' | 'mouthSmileRight' | 'ow_08' | 'w_uw_07' | 'y_iy_ih_ix_06' | 'ey_eh_uh_04';
export type Face = Partial<Record<FaceKey, number>>;
type V3 = readonly [number, number, number];
/** 팔 하나. small은 머리가 큰 그림체에서 대신 쓰는 팔, touch는 얼굴에 대는 손이라 머리가 큰 그림체에서 자리를 옮긴다. to는 어깨에서 손목까지(팔 길이가 1, x는 바깥쪽), fingers는 손끝 방향, palm은 손바닥 방향, curl은 손가락을 굽힌 정도(엄지·검지·중지·약지·새끼) */
export interface Arm { small?: Arm; to: V3; touch?: boolean; pole?: V3; fingers: V3; palm: V3; curl?: number | readonly [number, number, number, number, number] }
/** 한 순간의 모습. bones는 뼈마다 [x, y, z] 회전(라디안, 세상 축) */
export interface Pose { face: Face; bones: Partial<Record<'pelvis' | 'spine_01' | 'spine_02' | 'spine_03' | 'neck_01' | 'head' | 'eye_l' | 'eye_r' | 'clavicle_l' | 'clavicle_r', V3>>; l?: Arm; r?: Arm; lift?: number }

/** 좌우가 같은 표정을 짧게 적는다 */
const both = (f: Record<string, number>): Face => { const o: Record<string, number> = {}; for (const [k, v] of Object.entries(f)) if (['browDown', 'browOuterUp', 'cheekSquint', 'eyeBlink', 'eyeSquint', 'eyeWide', 'mouthFrown', 'mouthPress', 'mouthSmile'].includes(k)) { o[k + 'Left'] = v; o[k + 'Right'] = v; } else o[k] = v; return o; };
const CALM = both({ mouthSmile: .62, browInnerUp: .28, cheekSquint: .22, eyeSquint: .08 }), SMILE = both({ mouthSmile: .75, cheekSquint: .5, eyeSquint: .25, browInnerUp: .2 });
const LAUGH = both({ mouthSmile: .95, cheekSquint: .9, eyeBlink: .88, jawOpen: .42, browInnerUp: .35 });
const DOWN: Arm = { to: [.22, -.95, .1], pole: [.6, 0, -1], fingers: [.02, -1, .12], palm: [-1, 0, .1], curl: .28 };
const wave = (t: number, hz: number, a = 1) => Math.sin(t * Math.PI * 2 * hz) * a, bump = (t: number, hz: number) => Math.abs(Math.sin(t * Math.PI * hz));
const FIST = [.7, 1, 1, 1, 1] as const, THUMB = [-.15, 1, 1, 1, 1] as const, PINCH = [.35, .62, 1, 1, 1] as const;

export const MOTIONS = {
  calm: ['기본', '', (): Pose => ({ face: CALM, bones: {} })],
  hello: ['인사', '안녕!', (t: number): Pose => ({ face: SMILE, bones: { head: [0, .05, -.1], spine_02: [0, 0, -.03] }, r: { to: [.12, .1, .45], pole: [.6, -1, 0], fingers: [.22 + wave(t, 1.6, .42), 1, .05], palm: [0, 0, 1], curl: .05 } })],
  laugh: ['웃기', 'ㅋㅋㅋ', (t: number): Pose => ({ face: { ...LAUGH, jawOpen: .36 + bump(t, 6) * .14 }, bones: { head: [-.14 + bump(t, 5) * .05, 0, .05], spine_02: [-.05 + bump(t, 5) * .03, 0, 0] } })],
  clap: ['박수', '짝짝짝', (t: number): Pose => { const g = .1 + bump(t, 3) * .22; return { face: { ...SMILE, jawOpen: .2 }, bones: { head: [.04, 0, wave(t, 1.5, .04)] }, l: { to: [-.36 + g * .5, -.28, .62], pole: [1, -1, 0], fingers: [-.1, .9, .5], palm: [-1, 0, 0], curl: .06 }, r: { to: [-.36 + g * .5, -.28, .62], pole: [1, -1, 0], fingers: [-.1, .9, .5], palm: [-1, 0, 0], curl: .06 } }; }],
  best: ['최고', '최고!', (t: number): Pose => ({ face: { ...SMILE, eyeBlinkLeft: .9 }, bones: { head: [0, .06, .1] }, r: { to: [-.02, -.12 + bump(t, 1.5) * .03, .62], pole: [1, -.8, 0], fingers: [-1, 0, .25], palm: [0, -.1, -1], curl: THUMB } })],
  heart: ['하트', '사랑해', (t: number): Pose => { const a: Arm = { to: [-.27, .9 + bump(t, 1.2) * .02, .16], small: { to: [-.27, -.2, .62], pole: [1, -.4, 0], fingers: [-.75, .75, .1], palm: [-.4, -.4, -.8], curl: .35 }, pole: [1, .15, -.1], fingers: [-.72, -.55, 0], palm: [0, -1, 0], curl: .25 }; return { face: SMILE, bones: { head: [.03, 0, wave(t, .8, .07)], spine_02: [0, 0, wave(t, .8, .03)] }, l: a, r: a }; }],
  finger: ['손하트', '좋아해', (t: number): Pose => ({ face: { ...SMILE, eyeBlinkRight: .95 }, bones: { head: [0, 0, -.1] }, r: { to: [.12, .06 + bump(t, 1.5) * .03, .55], pole: [1, -1, 0], fingers: [-.25, 1, .1], palm: [-.55, 0, -.8], curl: PINCH } })],
  cheer: ['응원', '파이팅!', (t: number): Pose => ({ face: { ...SMILE, jawOpen: .35 }, bones: { head: [-.05, 0, 0] }, l: { to: [.3, -.05 + bump(t, 2) * .14, .42], pole: [.7, -1, 0], fingers: [0, 1, 0], palm: [0, 0, -1], curl: FIST }, r: { to: [.3, -.05 + bump(t, 2) * .14, .42], pole: [.7, -1, 0], fingers: [0, 1, 0], palm: [0, 0, -1], curl: FIST } })],
  thanks: ['감사', '고마워요', (t: number): Pose => { const b = Math.max(0, wave(t, .5)) * .3, a: Arm = { to: [-.36, -.42, .52], pole: [1, -.6, 0], fingers: [-.15, 1, .1], palm: [-1, 0, 0], curl: .05 }; return { face: { ...SMILE, eyeBlinkLeft: .5 + b, eyeBlinkRight: .5 + b }, bones: { neck_01: [b * .5, 0, 0], head: [.08 + b * .6, 0, 0], spine_01: [b * .5, 0, 0], spine_02: [b * .4, 0, 0] }, l: a, r: a }; }],
  think: ['생각', '음…', (t: number): Pose => ({ face: { ...both({ browInnerUp: .4, mouthPress: .5, browDown: .15 }), browOuterUpLeft: .6 }, bones: { head: [-.03, -.18, .12], eye_l: [-.22, .3, 0], eye_r: [-.22, .3, 0] }, r: { touch: true, to: [-.2, .02 + wave(t, .5, .01), .5], pole: [.7, -1, 0], fingers: [-.35, .9, -.25], palm: [-.3, .1, -1], curl: [.2, .15, .95, 1, 1] } })],
  wow: ['놀람', '헉!', (t: number): Pose => { const a: Arm = { touch: true, to: [-.02, .12 + bump(t, 3) * .015, .4], pole: [1, -.6, 0], fingers: [-.18, 1, -.1], palm: [-.9, 0, -.35], curl: .08 }; return { face: both({ jawOpen: .55, eyeWide: .95, browInnerUp: .8, browOuterUp: .7, ow_08: .35 }), bones: { head: [-.07, 0, 0], spine_02: [-.05, 0, 0] }, l: a, r: a }; }],
  sad: ['슬픔', '힝…', (t: number): Pose => { const w = wave(t, 1, .03), a: Arm = { touch: true, to: [-.12, .1, .4], pole: [1, -.7, 0], fingers: [-.4, .8, -.35], palm: [-.3, 0, -1], curl: FIST }; return { face: both({ mouthFrown: .9, browInnerUp: 1, eyeBlink: .42, mouthPress: .3 }), bones: { head: [.16, 0, .08 + w], spine_02: [.06, 0, 0] }, l: a }; }],
  angry: ['화남', '흥!', (t: number): Pose => { const a: Arm = { to: [.24, -.62, -.02], pole: [1, 0, -.7], fingers: [-.75, -.55, .4], palm: [-.3, .3, -1], curl: FIST }; return { face: both({ browDown: 1, eyeSquint: .45, mouthFrown: .75, mouthPress: .5 }), bones: { head: [.05, -.12 + wave(t, 6, .012), 0], spine_02: [-.05, 0, 0] }, l: a, r: a }; }],
  sleepy: ['졸림', '잘 자요', (t: number): Pose => ({ face: both({ eyeBlink: 1, mouthSmile: .25, browInnerUp: .2 }), bones: { head: [.1 + wave(t, .4, .02), 0, .3], neck_01: [0, 0, .08] }, r: { touch: true, to: [-.08, .02, .32], pole: [1, -.9, 0], fingers: [-.05, 1, -.1], palm: [-1, .15, 0], curl: .08 } })],
  no: ['안 돼', '안 돼요', (t: number): Pose => { const a: Arm = { to: [-.42, .06, .46], pole: [1, -1, 0], fingers: [-.6, .85, 0], palm: [0, 0, 1], curl: .05 }; return { face: both({ browDown: .35, mouthPress: .6, mouthFrown: .3 }), bones: { head: [0, wave(t, 1.4, .16), 0] }, l: a, r: { ...a, to: [-.42, .06, .38] } }; }],
  shy: ['부끄', '부끄러워', (t: number): Pose => { const a: Arm = { touch: true, to: [-.02, .1, .4], pole: [1, -.8, 0], fingers: [-.25, 1, -.25], palm: [-.85, 0, -.5], curl: .15 }; return { face: { ...SMILE, eyeBlinkLeft: .75, eyeBlinkRight: .75 }, bones: { head: [.12, .1, wave(t, .7, .08)], spine_02: [0, wave(t, .7, .05), 0] }, l: a, r: a }; }],
} as const satisfies Record<string, readonly [string, string, (t: number) => Pose]>;
export type MotionKey = keyof typeof MOTIONS;
export const MOTION_KEYS = Object.keys(MOTIONS) as MotionKey[];

const mixV = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const five = (c: Arm['curl']) => (typeof c === 'number' || c === undefined ? [c ?? .2, c ?? .2, c ?? .2, c ?? .2, c ?? .2] : c) as readonly [number, number, number, number, number];
function mixArm(a: Arm, b: Arm, k: number): Arm {
  const x = five(a.curl), y = five(b.curl), to = mixV(a.to, b.to, k), z = Math.sin(k * Math.PI) * .18; // 옆구리를 뚫지 않게 앞으로 둥글게
  return { ...(b.small && { small: mixArm(a, b.small, k) }), touch: k > .5 ? b.touch : a.touch, to: [to[0], to[1], to[2] + z], pole: mixV(a.pole ?? [1, -1, 0], b.pole ?? [1, -1, 0], k), fingers: mixV(a.fingers, b.fingers, k), palm: mixV(a.palm, b.palm, k), curl: x.map((v, i) => v + (y[i]! - v) * k) as unknown as readonly [number, number, number, number, number] };
}
/** 몸짓 하나를 k(0~1)만큼 섞은 모습. 숨쉬기와 눈 깜박임은 늘 더한다 */
export function poseAt(key: MotionKey, t: number, k = 1, alive = true): Pose {
  const p = MOTIONS[key][2](t) as Pose, face: Face = {}, bones: Pose['bones'] = {}, breathe = alive ? wave(t, .24) : 0, blink = alive && !('eyeBlinkLeft' in p.face) ? Math.max(0, 1 - Math.abs(((t + .7) % 3.7) - .09) / .09) : 0;
  for (const f of new Set([...Object.keys(CALM), ...Object.keys(p.face)]) as Set<FaceKey>) face[f] = (CALM[f] ?? 0) * (1 - k) + (p.face[f] ?? 0) * k;
  if (blink) { face.eyeBlinkLeft = Math.max(face.eyeBlinkLeft ?? 0, blink); face.eyeBlinkRight = Math.max(face.eyeBlinkRight ?? 0, blink); }
  for (const [b, v] of Object.entries(p.bones)) bones[b as keyof Pose['bones']] = [v[0] * k, v[1] * k, v[2] * k];
  const add = (b: keyof Pose['bones'], x: number, y: number, z: number) => { const o = bones[b] ?? [0, 0, 0]; bones[b] = [o[0] + x, o[1] + y, o[2] + z]; };
  if (alive) { add('spine_02', breathe * .008, 0, 0); add('head', breathe * .008, wave(t, .11, .035), wave(t, .07, .02)); }
  return { face, bones, l: p.l ? mixArm(DOWN, p.l, k) : DOWN, r: p.r ? mixArm(DOWN, p.r, k) : DOWN, lift: (p.lift ?? 0) * k };
}
/** 얼굴 인식기의 표정 값(ARKit 이름)을 아바타 표정으로. 우리 모양에 없는 것은 비슷한 것으로 모은다 */
export function faceFrom(v: ReadonlyMap<string, number>): Face {
  const g = (k: string) => v.get(k) ?? 0, o: Face = {}, dead = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  for (const k of ['browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekSquintLeft', 'cheekSquintRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthPressLeft', 'mouthPressRight', 'mouthSmileLeft', 'mouthSmileRight'] as const) o[k] = g(k);
  o.eyeBlinkLeft = dead(g('eyeBlinkLeft'), .18, .62); o.eyeBlinkRight = dead(g('eyeBlinkRight'), .18, .62); o.jawOpen = Math.min(1, g('jawOpen') * 1.15); o.w_uw_07 = g('mouthPucker') * .8; o.ow_08 = g('mouthFunnel');
  return o;
}
/** 소리 크기(0~1)와 시간으로 입을 움직인다. 말소리를 밖으로 보내지 않고 기기 안의 크기만 쓴다 */
export function talkFace(level: number, t: number): Face {
  const l = Math.min(1, level), a = .5 + .5 * Math.sin(t * 13), b = .5 + .5 * Math.sin(t * 7.3 + 1); return { jawOpen: l * (.28 + .3 * a), aa_02: l * a * .5, ow_08: l * (1 - a) * b * .6, y_iy_ih_ix_06: l * (1 - b) * .45 };
}
