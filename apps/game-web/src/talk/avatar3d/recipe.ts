/** 3D 아바타 한 명의 고른 값과 고를 수 있는 것들. 색은 모두 여기에만 적는다 */
import type { DesignKey } from './paint.ts';
import type { HairKey } from './hair.ts';
import type { Figure, Shape } from './model.ts';

export type TopKey = DesignKey | 'hoodie' | 'vest';
export type InnerKey = '' | 'shirt' | 'turtle' | 'tee';
export type GlassKey = '' | 'round' | 'square' | 'half' | 'thin' | 'sun';
export type HatKey = '' | 'beanie' | 'cap' | 'bucket' | 'beret' | 'phones' | 'band' | 'pin';
export type EarKey = '' | 'stud' | 'ring' | 'drop';
export type MoodKey = keyof typeof MOODS;
export interface Avatar3 {
  man: boolean; /** 얼굴 바탕 0~4 */ base: number; shape: Partial<Record<Shape, number>>; body: Partial<Record<Figure, number>>;
  skin: number; hair: HairKey; hairC: number; eye: number; lip: number; lipAmount: number; blush: number; stubble: number;
  top: TopKey; topA: number; topB: number; inner: InnerKey; innerC: number; pants: number; shoes: number;
  glasses: GlassKey; hat: HatKey; hatC: number; ear: EarKey; mood: MoodKey; back: number;
}
/** 살색과 그늘 */
export const SKIN: readonly (readonly [string, string])[] = [['#fffaf6', '#f3cbc2'], ['#fff3ea', '#eec0b0'], ['#fde6d4', '#dfa68e'], ['#f3d3b8', '#cd9078'], ['#d9ab86', '#a8705a'], ['#a87450', '#74473a'], ['#74492f', '#4a2b22']];
/** 머리 색, 그늘, 윤기 */
export const HAIR_C: readonly (readonly [string, string, string])[] = [['#2a2325', '#6d6272', '#8f7f86'], ['#3a2a26', '#73605f', '#a5836f'], ['#553b2e', '#7d6158', '#c0977a'], ['#7a5338', '#8a665a', '#dfb288'], ['#a3764c', '#9a7263', '#f2cf9f'], ['#d9b27c', '#b3897a', '#fff0cc'], ['#8d8b93', '#7a7585', '#e6e6ee'], ['#7d3f3c', '#7c5560', '#dc9a8c'], ['#c98d9c', '#a3758c', '#ffdfe6'], ['#42526b', '#606480', '#a5bdd6']];
/** 눈동자 밝은 쪽과 어두운 쪽 */
export const EYE: readonly (readonly [string, string])[] = [['#7a5140', '#1c1110'], ['#a5683c', '#26130c'], ['#4d4348', '#120e11'], ['#8d7a52', '#241c10'], ['#5d8a63', '#13251a'], ['#5b86b4', '#121f33'], ['#8a8f9c', '#20222a']];
export const LIP = ['#dd6f6c', '#c9524f', '#e58a78', '#b85a63', '#d98a86', '#a8433f'] as const;
export const BACK = ['#e6f2d5', '#f8e4e2', '#dfecf3', '#fbeed2', '#e6e4ea', '#dcefe8', '#f3e3d3', '#cfe3a6', '#f1f1ef', '#c8d6e2'] as const;
/** 옷과 소품 색 */
export const DYE = ['#ffffff', '#f3ebdd', '#e3d2b8', '#c7a883', '#8c6547', '#4f3a30', '#26272b', '#55585f', '#a9adb4', '#a8d43a', '#5f7d4f', '#8fa68f', '#bcd7e8', '#6f97ba', '#3f5f86', '#e9b9bd', '#d47c80', '#a8383c', '#f0c75e', '#e58c4a', '#b7a3cc', '#7d5f8c', '#7fc4b4', '#f5a9a0'] as const;
export const TOPS: readonly [TopKey, string][] = [['tee', '티셔츠'], ['stripe', '줄무늬'], ['half', '배색 티'], ['shirt', '셔츠'], ['sweat', '맨투맨'], ['hoodie', '후드'], ['knit', '니트'], ['vest', '니트 조끼'], ['cardigan', '카디건'], ['jacket', '정장'], ['denim', '청재킷'], ['zip', '운동복'], ['hanbok', '한복']];
export const INNERS: readonly [InnerKey, string][] = [['', '없음'], ['tee', '티셔츠'], ['shirt', '셔츠 깃'], ['turtle', '목폴라']];
/** 안에 받쳐 입어야 하는 옷 */
export const OPEN: ReadonlySet<TopKey> = new Set<TopKey>(['cardigan', 'jacket', 'denim', 'zip', 'shirt']);
export const GLASSES: readonly [GlassKey, string][] = [['', '없음'], ['round', '동그란 테'], ['square', '네모 테'], ['half', '반테'], ['thin', '얇은 테'], ['sun', '선글라스']];
export const HATS: readonly [HatKey, string][] = [['', '없음'], ['beanie', '비니'], ['cap', '야구 모자'], ['bucket', '벙거지'], ['beret', '베레모'], ['phones', '헤드폰'], ['band', '머리띠'], ['pin', '머리핀']];
export const EARS: readonly [EarKey, string][] = [['', '없음'], ['stud', '작은 귀걸이'], ['ring', '링'], ['drop', '늘어지는 귀걸이']];
/** 표정. 값은 모델의 표정 이름 */
export const MOODS = {
  soft: ['미소', { MTH_Fun: .5, BRW_Fun: .4 }], grin: ['활짝', { MTH_Joy: .75, BRW_Joy: .6, EYE_Joy_L: .22, EYE_Joy_R: .22 }], laugh: ['웃음', { MTH_Joy: 1, EYE_Joy_L: 1, EYE_Joy_R: 1, BRW_Joy: .8 }],
  wink: ['윙크', { MTH_Joy: .55, EYE_Joy_L: 1, BRW_Fun: .6 }], wow: ['놀람', { MTH_O: .55, EYE_Surprised: .5, BRW_Surprised: .8 }], shy: ['수줍음', { MTH_Fun: .8, BRW_Sorrow: .45, EYE_Joy_L: .25, EYE_Joy_R: .25 }],
  cool: ['당당함', { MTH_Fun: .3, BRW_Angry: .3, EYE_Close_L: .14, EYE_Close_R: .14 }], pout: ['삐침', { MTH_U: .5, BRW_Angry: .45 }], plain: ['차분함', { MTH_Fun: .16 }],
} as const satisfies Record<string, readonly [string, Record<string, number>]>;
export const HAIRS: readonly [HairKey, string, 'f' | 'm' | 'a'][] = [
  ['straight', '긴 생머리', 'f'], ['wave', '긴 웨이브', 'f'], ['hime', '일자 앞머리', 'f'], ['curl', '굵은 펌', 'f'], ['mid', '중단발', 'f'], ['bob', '턱선 단발', 'f'], ['cbob', '웨이브 단발', 'f'], ['pony', '높은 묶음', 'f'], ['low', '낮은 묶음', 'f'], ['bun', '똥머리', 'f'], ['twin', '양 갈래', 'f'], ['pixie', '숏컷', 'a'],
  ['dandy', '댄디컷', 'm'], ['part', '가르마', 'm'], ['center', '가운데 가르마', 'm'], ['up', '올린 머리', 'm'], ['crop', '짧은 앞머리', 'm'], ['perm', '볼륨 펌', 'm'], ['side', '옆으로 넘긴 머리', 'm'], ['wolf', '긴 뒷머리', 'a'],
];
export const PLAIN: Avatar3 = { man: false, base: 0, shape: {}, body: {}, skin: 1, hair: 'straight', hairC: 0, eye: 0, lip: 0, lipAmount: .6, blush: .45, stubble: 0, top: 'knit', topA: 1, topB: 6, inner: '', innerC: 0, pants: 7, shoes: 0, glasses: '', hat: '', hatC: 6, ear: '', mood: 'soft', back: 0 };
export const make = (o: Partial<Avatar3>): Avatar3 => ({ ...PLAIN, ...(o.man && { hair: 'dandy' as const, lipAmount: .2, lip: 4, blush: .2 }), ...o, shape: { ...o.shape }, body: { ...o.body } });

/** 바로 고르는 20~30대 인물. 한국인 위주로 여자 20명, 남자 20명 */
const w = (o: Partial<Avatar3>) => make(o), n = (o: Partial<Avatar3>) => make({ man: true, ...o });
export const SAMPLES: readonly Avatar3[] = [
  w({ hair: 'straight', top: 'knit', topA: 1, ear: 'stud', skin: 0 }),
  w({ base: 1, shape: { jaw: -.4, tilt: .4, eyeH: -.2 }, hair: 'wave', hairC: 2, top: 'cardigan', topA: 15, topB: 1, inner: 'tee', mood: 'grin', back: 1 }),
  w({ base: 3, shape: { faceW: .5, chin: -.5 }, hair: 'low', top: 'hanbok', topA: 1, topB: 17, mood: 'shy', back: 3, skin: 0 }),
  w({ base: 2, shape: { eyeW: .3, jaw: -.2 }, hair: 'hime', hairC: 0, top: 'jacket', topA: 6, topB: 6, inner: 'shirt', ear: 'drop', mood: 'cool', lip: 1, lipAmount: .9, back: 4 }),
  w({ base: 4, shape: { gap: .4, chin: -.6 }, hair: 'bob', hairC: 1, top: 'hoodie', topA: 9, glasses: 'round', mood: 'grin', back: 8 }),
  w({ shape: { eyeH: .2, tilt: -.5, cheek: .5 }, hair: 'pony', hairC: 1, top: 'zip', topA: 14, topB: 0, inner: 'tee', mood: 'laugh', back: 2 }),
  w({ base: 1, shape: { faceW: -.3, chin: .5 }, hair: 'low', hairC: 0, top: 'jacket', topA: 2, topB: 4, inner: 'turtle', innerC: 0, ear: 'ring', mood: 'soft', back: 6, lip: 3 }),
  w({ base: 3, shape: { jaw: .3, tilt: .5 }, hair: 'cbob', hairC: 3, top: 'denim', topA: 13, topB: 18, inner: 'tee', mood: 'wink', back: 5, skin: 2 }),
  w({ base: 2, hair: 'bun', hairC: 1, top: 'stripe', topA: 0, topB: 14, ear: 'stud', mood: 'wow', back: 1, blush: .7 }),
  w({ base: 4, shape: { eyeW: .4, noseW: -.5 }, hair: 'curl', hairC: 3, top: 'knit', topA: 16, hat: 'beret', hatC: 17, mood: 'soft', back: 3 }),
  w({ shape: { gap: -.3, jaw: -.6, chin: .4 }, hair: 'straight', hairC: 6, top: 'jacket', topA: 7, topB: 6, inner: 'tee', innerC: 6, glasses: 'sun', mood: 'cool', lip: 5, lipAmount: 1, back: 9 }),
  w({ base: 3, shape: { faceW: .4, eyeW: -.5, mouthW: .8, chin: .3 }, hair: 'mid', hairC: 2, top: 'sweat', topA: 18, hat: 'band', hatC: 1, mood: 'laugh', back: 7 }),
  w({ base: 1, shape: { tilt: -.4, eyeH: .3 }, hair: 'pixie', hairC: 1, top: 'shirt', topA: 0, topB: 8, ear: 'ring', mood: 'grin', back: 2 }),
  w({ base: 2, shape: { faceW: .4, mouthW: .5 }, hair: 'mid', hairC: 0, top: 'tee', topA: 12, hat: 'cap', hatC: 14, mood: 'wink', back: 8 }),
  w({ base: 4, shape: { jaw: -.3 }, hair: 'wave', hairC: 0, top: 'vest', topA: 10, inner: 'shirt', innerC: 0, mood: 'shy', glasses: 'thin', back: 0 }),
  w({ base: 2, shape: { eyeW: -.3, chin: .3, tilt: .6 }, hair: 'bob', hairC: 7, top: 'hanbok', topA: 12, topB: 14, mood: 'soft', hat: 'pin', hatC: 1, back: 6 }),
  w({ base: 1, shape: { faceW: .3, eyeW: .5 }, hair: 'hime', hairC: 8, top: 'hoodie', topA: 20, hat: 'phones', hatC: 0, mood: 'pout', eye: 6, back: 4 }),
  w({ base: 3, hair: 'curl', hairC: 0, skin: 5, eye: 0, lip: 3, lipAmount: .8, blush: .2, top: 'cardigan', topA: 18, topB: 4, inner: 'tee', ear: 'ring', mood: 'grin', back: 5, shape: { mouthW: .7, noseW: .8 } }),
  w({ base: 1, hair: 'wave', hairC: 5, skin: 0, eye: 5, top: 'knit', topA: 13, mood: 'soft', back: 2, shape: { noseH: .8, chin: .4 } }),
  w({ base: 2, hair: 'low', hairC: 0, skin: 4, eye: 1, lip: 5, top: 'shirt', topA: 22, topB: 0, ear: 'drop', mood: 'laugh', back: 3, shape: { eyeW: .3, jaw: .2 } }),
  n({ hair: 'dandy', top: 'shirt', topA: 12, mood: 'soft', back: 2 }),
  n({ shape: { jaw: .7, chin: .5, eyeH: -.4 }, hair: 'part', hairC: 1, top: 'jacket', topA: 6, topB: 6, inner: 'shirt', glasses: 'square', mood: 'cool', back: 8 }),
  n({ shape: { jaw: -.5, chin: -.5, eyeW: .4, eyeH: .3 }, hair: 'perm', hairC: 2, top: 'hoodie', topA: 9, hat: 'phones', hatC: 0, mood: 'laugh', back: 5 }),
  n({ shape: { tilt: -.6, eyeH: .3, faceW: .3 }, hair: 'center', hairC: 1, top: 'knit', topA: 2, mood: 'grin', back: 1, skin: 0 }),
  n({ shape: { tilt: .6, jaw: .4, browY: -.5 }, hair: 'up', hairC: 0, top: 'jacket', topA: 14, topB: 5, inner: 'turtle', innerC: 0, mood: 'soft', back: 4 }),
  n({ shape: { chin: -.4, cheek: .5 }, hair: 'crop', hairC: 0, top: 'zip', topA: 6, topB: 0, inner: 'tee', mood: 'grin', back: 7, skin: 2 }),
  n({ shape: { eyeW: -.3, chin: .4 }, hair: 'side', hairC: 0, top: 'hanbok', topA: 14, topB: 0, mood: 'soft', back: 6 }),
  n({ shape: { gap: .4, eyeH: .4 }, hair: 'wolf', hairC: 3, top: 'denim', topA: 14, topB: 18, inner: 'tee', mood: 'wink', back: 3 }),
  n({ shape: { jaw: .5, mouthW: .5 }, hair: 'crop', hairC: 1, top: 'tee', topA: 0, hat: 'cap', hatC: 6, mood: 'grin', back: 9 }),
  n({ shape: { faceW: -.4, tilt: .3 }, hair: 'part', hairC: 0, top: 'cardigan', topA: 11, topB: 4, inner: 'shirt', innerC: 0, glasses: 'round', mood: 'shy', back: 0 }),
  n({ shape: { eyeW: .4, cheek: .4 }, hair: 'dandy', hairC: 3, top: 'stripe', topA: 0, topB: 6, hat: 'beanie', hatC: 17, mood: 'wow', back: 2 }),
  n({ shape: { jaw: .8, chin: .7, browY: -.4 }, hair: 'up', hairC: 1, top: 'shirt', topA: 6, topB: 7, stubble: .6, mood: 'cool', back: 6, skin: 2 }),
  n({ shape: { tilt: -.3 }, hair: 'perm', hairC: 0, top: 'sweat', topA: 13, glasses: 'thin', mood: 'soft', back: 3 }),
  n({ shape: { chin: -.7, eyeH: .5 }, hair: 'dandy', hairC: 2, top: 'vest', topA: 5, inner: 'shirt', innerC: 1, mood: 'laugh', back: 1 }),
  n({ shape: { eyeH: -.5, tilt: .8, jaw: -.3 }, hair: 'center', hairC: 6, top: 'jacket', topA: 6, topB: 8, inner: 'tee', innerC: 6, ear: 'stud', mood: 'cool', back: 8, eye: 6 }),
  n({ shape: { faceW: .5, mouthY: .4 }, hair: 'crop', hairC: 0, top: 'half', topA: 0, topB: 10, glasses: 'half', mood: 'grin', back: 5 }),
  n({ shape: { gap: -.3, chin: .3 }, hair: 'side', hairC: 1, top: 'hoodie', topA: 8, mood: 'pout', back: 7, hat: 'bucket', hatC: 3 }),
  n({ shape: { noseW: 1, mouthW: .6, jaw: .4 }, hair: 'crop', hairC: 0, skin: 6, top: 'knit', topA: 18, stubble: .4, mood: 'laugh', back: 2, lip: 3 }),
  n({ shape: { noseH: .8, jaw: .6 }, hair: 'side', hairC: 5, eye: 5, skin: 0, top: 'jacket', topA: 13, topB: 5, inner: 'shirt', mood: 'grin', back: 3 }),
  n({ shape: { eyeW: .3 }, hair: 'part', hairC: 0, skin: 4, eye: 1, top: 'denim', topA: 6, topB: 8, inner: 'tee', glasses: 'sun', mood: 'soft', back: 1, stubble: .7 }),
];

/** 얼굴 바탕: [남자인가, 번호] */
export const BASES: readonly (readonly [boolean, number])[] = [[false, 0], [false, 1], [false, 2], [false, 3], [false, 4], [true, 0]];
/** 고르기 그림(public/avatar3d/pick.webp)에서 묶음마다 시작하는 칸. 그림은 scripts/avatar3d-pick.mjs 가 이 순서대로 그린다 */
export const PICK = { people: 0, base: 40, hair: 46, top: 66, glasses: 79, hat: 85, ear: 93, mood: 97, motion: 106, cols: 11, rows: 12 } as const;
