/** 3D 아바타에서 고를 수 있는 것과 저장 모양. 화면이 없어 시험하기 쉽다. 색은 물감 목록이라 여기에 모아 둔다 */
export const SKIN = ['#f3d5c3', '#ecc4a9', '#dfae8d', '#d69c74', '#b97c55', '#94593a', '#6b3f2a', '#452a1f'] as const;
export const HAIR_COLOR = ['#17130f', '#2b1c14', '#4a2f1f', '#734a2b', '#a3703f', '#d8b077', '#8a2f1c', '#77726e', '#d9d5cf', '#c9607f', '#6a56a8', '#2f6f96'] as const;
export const PAINT = ['#ebe9e4', '#1c1d1f', '#c9e34a', '#7b7f85', '#d8c6a6', '#a5774f', '#5c3a28', '#b8342f', '#e07a45', '#e6b53a', '#2f7d50', '#1d4a3c', '#8cbfd4', '#3b67a5', '#a08fcb', '#e29bb0'] as const;
export const LIP = ['#c9565c', '#b0233a', '#d8745c', '#8c2b3c', '#e07f98'] as const;
export const BACK = ['#e6eaec', '#e4f2a0', '#f6d9c8', '#f8e6ae', '#cfe8d6', '#d3e4f1', '#e2dbf2', '#f6d3dc', '#ffffff', '#2a2c30'] as const;
export const EYE = ['#3a2417', '#5d3a20', '#8a6433', '#4f7046', '#3f6f97', '#6d7a84'] as const;

/** [자료 이름, 화면 이름] */
export const HAIR = [['', '민머리'], ['short04', '넘긴 머리'], ['short01', '앞머리 내린 머리'], ['short02', '옆 가르마'], ['short03', '옆으로 넘긴 앞머리'], ['hair_05', '층 낸 커트'], ['short_messy_hair', '부스스한 머리'], ['afro01', '뽀글 파마'],
  ['bob01', '짧은 단발'], ['blunt_bob', '칼단발'], ['blunt_bob_with_bangs', '앞머리 단발'], ['curled_under_bob', '안으로 만 단발'], ['curled_under_bob_with_bangs', '앞머리 C컬 단발'], ['inverted_bob_with_bangs', '긴 단발'], ['bob02', '매끈한 단발'],
  ['straight_bangs', '층 낸 생머리'], ['strawberry_cloud_hair', '굵은 웨이브'], ['shaggy_green_hair', '긴 레이어드'], ['hair_1', '풀어 내린 머리'], ['long01', '긴 생머리'], ['ponytail01', '묶은 머리'], ['braid01', '땋은 머리']] as const;
export const BROW = ['002', '001', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012'].map((x) => 'eyebrow' + x);
export const BEARD = [['', '없음'], ['stubble', '까슬한 수염'], ['paint', '짧은 수염'], ['beard_goatee', '턱수염'], ['beard_short', '덥수룩한 수염']] as const;
export const GLASSES = [['', '없음'], ['glasses_frames_01', '뿔테'], ['glasses_01', '각진 테'], ['glasses_02', '얇은 테'], ['glasses_03', '반테'], ['round_glasses_leopard', '동그란 선글라스']] as const;
export const HAT = [['', '없음'], ['fedora01', '중절모'], ['cloche_hat', '벙거지'], ['xmas_cap', '산타 모자']] as const;
/** [이름, 화면 이름, 색을 바꿀 수 있나, 한 벌인가] */
export const TOP = [['crude_t_shirt_male', '반팔 티', 1, 0], ['basic_tucked_t_shirt', '라운드 티', 1, 0], ['male_polo_shirt', '카라 티', 1, 0], ['fisherman_sweater', '니트', 1, 0], ['male_elegantsuit01', '정장', 0, 1], ['female_elegantsuit01', '셔츠와 치마', 0, 1], ['male_casualsuit05', '재킷', 0, 1], ['male_casualsuit03', '줄무늬 셔츠', 0, 1], ['male_casualsuit01', '데님 셔츠', 0, 1],
  ['female_sportsuit01', '운동복', 0, 1], ['male_worksuit01', '멜빵바지', 0, 1], ['shift_dress', '민소매 원피스', 1, 1], ['camisole_dress_with_full_skirt', '꽃무늬 원피스', 0, 1]] as const;
export const BOTTOM = [['wool_pants', '슬랙스', 1], ['cargo_pants', '면바지', 1], ['jeans_shorts', '청 반바지', 0], ['long_full_skirt', '긴 치마', 0]] as const;
export const SHOES = [['shoes05', '운동화', 0], ['shoes01', '갈색 구두', 0], ['shoes04', '검은 구두', 0], ['ankle_boots_male', '부츠', 1], ['mj_cloth_shoes', '단화', 1]] as const;

/** 얼굴 막대: [묶음, 이름, 낮은 쪽, 높은 쪽]. 값은 -1~1 */
export const SHAPE = {
  faceW: ['얼굴', '얼굴 너비', '좁게', '넓게'], faceH: ['얼굴', '얼굴 길이', '짧게', '길게'], fat: ['얼굴', '볼살', '적게', '많이'], bone: ['얼굴', '광대', '밋밋하게', '도드라지게'], chinW: ['얼굴', '턱 너비', '갸름하게', '넓게'], chinH: ['얼굴', '턱 길이', '짧게', '길게'], chinZ: ['얼굴', '턱 끝', '들어가게', '나오게'], brow: ['얼굴', '이마', '좁게', '넓게'],
  eyeS: ['눈', '눈 크기', '작게', '크게'], eyeH: ['눈', '눈 뜬 정도', '가늘게', '동그랗게'], gap: ['눈', '눈 사이', '가깝게', '멀게'], eyeY: ['눈', '눈 높이', '낮게', '높게'], tilt: ['눈', '눈꼬리', '내리기', '올리기'], fold: ['눈', '쌍꺼풀', '홑꺼풀', '또렷하게'], epi: ['눈', '눈 안쪽', '트이게', '덮이게'], bag: ['눈', '애교 살', '없게', '도톰하게'],
  noseS: ['코', '코 크기', '작게', '크게'], noseW: ['코', '코 너비', '좁게', '넓게'], noseH: ['코', '코 길이', '짧게', '길게'], noseZ: ['코', '코 높이', '낮게', '오뚝하게'], tip: ['코', '코끝', '내리기', '올리기'], hump: ['코', '콧대 굴곡', '매끈하게', '굴곡 있게'], wing: ['코', '콧볼', '좁게', '넓게'],
  mouthW: ['입', '입 너비', '작게', '크게'], lips: ['입', '입술 두께', '얇게', '도톰하게'], mouthY: ['입', '입 높이', '낮게', '높게'], corner: ['입', '입꼬리', '내리기', '올리기'], laugh: ['입', '팔자 주름', '옅게', '깊게'], earS: ['귀', '귀 크기', '작게', '크게'], earW: ['귀', '귀 모양', '붙게', '서게'],
} as const;
export type ShapeKey = keyof typeof SHAPE;
export const FACE = [['oval', '달걀형'], ['round', '둥근형'], ['square', '각진형'], ['rect', '긴 네모형'], ['heart', '하트형'], ['diamond', '마름모형'], ['tri', '아래가 넓은형']] as const;

export interface Avatar3 {
  cute: boolean; gender: number; age: number; weight: number; muscle: number; mix: number; face: string; shape: Partial<Record<ShapeKey, number>>;
  skin: number; eye: number; hair: string; hairColor: number; brow: string; browY: number; beard: string; stache: boolean; glasses: string; hat: string; hatColor: number;
  top: string; topColor: number; bottom: string; bottomColor: number; shoes: string; shoesColor: number; lip: number; lipAmount: number; blush: number; shadow: number; back: number;
}
export const BASE: Avatar3 = {
  cute: false, gender: .5, age: 25, weight: .5, muscle: .5, mix: 0, face: 'oval', shape: {}, skin: 1, eye: 0, hair: 'short02', hairColor: 0, brow: 'eyebrow002', browY: .5, beard: '', stache: false, glasses: '', hat: '', hatColor: 1,
  top: 'crude_t_shirt_male', topColor: 0, bottom: 'wool_pants', bottomColor: 1, shoes: 'shoes05', shoesColor: 1, lip: 0, lipAmount: 0, blush: 0, shadow: 0, back: 0,
};
const RANGE = { gender: [0, 1], age: [20, 85], weight: [0, 1], muscle: [0, 1], browY: [-1, 2], lipAmount: [0, 1], blush: [0, 1], shadow: [0, 1] } as const;
const COUNT = { mix: 3, skin: SKIN.length, eye: EYE.length, hairColor: HAIR_COLOR.length, hatColor: PAINT.length, topColor: PAINT.length, bottomColor: PAINT.length, shoesColor: PAINT.length, lip: LIP.length, back: BACK.length } as const;
const ids = (l: readonly (readonly [string, ...unknown[]])[]) => l.map((x) => x[0]);
const LIST = { face: ids(FACE), hair: ids(HAIR), brow: BROW, beard: ids(BEARD), glasses: ids(GLASSES), hat: ids(HAT), top: ids(TOP), bottom: ids(BOTTOM), shoes: ids(SHOES) } as const;
/** 저장해 둔 값이나 밖에서 온 값을 안전하게. 모르는 값은 기본값, 막대는 끝에서 멈춘다 */
export function readAvatar(v: unknown): Avatar3 {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, o: Avatar3 = { ...BASE, shape: {} }, num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n), w = o as unknown as Record<string, unknown>;
  o.cute = x.cute === true; o.stache = x.stache === true;
  for (const [k, [a, b]] of Object.entries(RANGE)) if (num(x[k])) w[k] = Math.min(b, Math.max(a, x[k] as number));
  for (const [k, n] of Object.entries(COUNT)) if (Number.isInteger(x[k]) && (x[k] as number) >= 0 && (x[k] as number) < n) w[k] = x[k];
  for (const [k, l] of Object.entries(LIST)) if (typeof x[k] === 'string' && l.includes(x[k] as string)) w[k] = x[k];
  const s = x.shape && typeof x.shape === 'object' ? x.shape as Record<string, unknown> : {};
  for (const k of Object.keys(SHAPE) as ShapeKey[]) if (num(s[k])) o.shape[k] = Math.min(1, Math.max(-1, s[k]));
  return o;
}
/** 처음에 고르는 인물 40명(20~30대 남 20, 여 20). 이름은 겉모습만 말한다 */
const him = (o: Partial<Avatar3>): Partial<Avatar3> => ({ gender: 1, age: 27, brow: 'eyebrow001', weight: .36, muscle: .45, bottomColor: 1, ...o });
const her = (o: Partial<Avatar3>): Partial<Avatar3> => ({ gender: 0, age: 25, brow: 'eyebrow008', weight: .28, muscle: .35, bottomColor: 13, lipAmount: .45, blush: .3, ...o });
export const SAMPLES: readonly [string, Partial<Avatar3>][] = [
  ['층 낸 커트, 니트', him({ gender: .95, hair: 'hair_05', hairColor: 1, top: 'fisherman_sweater', topColor: 4, back: 5, shape: { chinW: -.2, eyeS: .3, noseZ: .2 } })],
  ['옆 가르마, 정장', him({ age: 32, hair: 'short02', top: 'male_elegantsuit01', shoes: 'shoes04', back: 0, face: 'square', shape: { chinW: -.3, noseZ: .3 } })],
  ['앞머리, 라운드 티', him({ age: 22, gender: .9, hair: 'short01', hairColor: 2, top: 'basic_tucked_t_shirt', topColor: 0, back: 1, blush: .15, face: 'heart', brow: 'eyebrow002', shape: { eyeS: .5, eyeH: .3, chinW: -.4 } })],
  ['부스스한 머리, 카라 티', him({ hair: 'short_messy_hair', hairColor: 0, top: 'male_polo_shirt', topColor: 10, back: 3, skin: 2, shape: { eyeH: -.2, tilt: .3, noseZ: .2 } })],
  ['뿔테 안경, 데님 셔츠', him({ age: 29, hair: 'short02', hairColor: 1, glasses: 'glasses_frames_01', top: 'male_casualsuit01', back: 4, face: 'rect', brow: 'eyebrow003', shape: { chinW: -.2, lips: .2 } })],
  ['넘긴 머리, 재킷', him({ age: 34, hair: 'short04', hairColor: 0, top: 'male_casualsuit05', beard: 'stubble', back: 2, face: 'square', skin: 2, brow: 'eyebrow003', shape: { bone: .3, tilt: .2, chinW: -.2 } })],
  ['갈색 커트, 티셔츠', him({ age: 23, gender: .9, hair: 'hair_05', hairColor: 3, top: 'crude_t_shirt_male', topColor: 13, back: 7, skin: 0, brow: 'eyebrow002', shape: { eyeS: .4, noseS: -.2, chinW: -.5, corner: .3 } })],
  ['뽀글 파마, 니트', him({ age: 26, hair: 'afro01', hairColor: 1, top: 'fisherman_sweater', topColor: 11, back: 3, face: 'round', shape: { eyeS: .2, chinW: -.2, corner: .3 } })],
  ['짧은 곱슬, 카라 티', him({ age: 28, mix: 2, skin: 6, hair: 'short_messy_hair', top: 'male_polo_shirt', topColor: 9, beard: 'stubble', brow: 'eyebrow003', back: 6 })],
  ['중절모, 줄무늬 셔츠', him({ age: 33, hair: 'short02', hairColor: 1, hat: 'fedora01', hatColor: 6, top: 'male_casualsuit03', back: 4, shape: { noseZ: .3, chinW: -.2 } })],
  ['부스스한 앞머리, 니트', him({ age: 24, gender: .92, hair: 'short_messy_hair', hairColor: 0, top: 'fisherman_sweater', topColor: 13, glasses: 'glasses_02', back: 5, shape: { eyeH: -.1, epi: .3, fold: -.5, chinW: -.3 } })],
  ['짧은 수염, 셔츠', him({ age: 36, mix: 1, skin: 1, hair: 'short04', hairColor: 3, beard: 'stubble', top: 'male_casualsuit01', back: 0, face: 'rect', eye: 4, shape: { noseZ: .4 } })],
  ['밝은 커트, 재킷', him({ age: 25, mix: 1, skin: 0, hair: 'hair_05', hairColor: 5, top: 'male_casualsuit05', back: 1, eye: 4, brow: 'eyebrow002', shape: { chinW: -.3, eyeS: .3 } })],
  ['멜빵바지', him({ age: 26, hair: 'short02', hairColor: 2, top: 'male_worksuit01', back: 1, skin: 2, face: 'round', shape: { fat: .2, corner: .4, eyeS: .2 } })],
  ['뒤로 묶은 머리', him({ age: 30, hair: 'ponytail01', hairColor: 0, top: 'crude_t_shirt_male', topColor: 1, beard: 'stubble', back: 6, face: 'diamond', brow: 'eyebrow003', shape: { bone: .2, chinW: -.2 } })],
  ['짧게 민 머리', him({ age: 31, mix: 2, skin: 5, hair: '', top: 'crude_t_shirt_male', topColor: 0, beard: 'paint', back: 8, brow: 'eyebrow003', shape: { chinW: -.1, lips: .2 } })],
  ['은빛 머리, 정장', him({ age: 27, gender: .93, hair: 'hair_05', hairColor: 8, top: 'male_elegantsuit01', shoes: 'shoes04', back: 6, skin: 0, brow: 'eyebrow002', shape: { chinW: -.5, eyeS: .3, tilt: .3, noseZ: .2 } })],
  ['벙거지, 라운드 티', him({ age: 23, hair: 'short01', hairColor: 1, hat: 'cloche_hat', hatColor: 1, top: 'basic_tucked_t_shirt', topColor: 9, back: 5, shape: { eyeS: .3, chinW: -.4, noseS: -.1 } })],
  ['단단한 체격', him({ age: 29, muscle: .8, weight: .42, hair: 'short04', hairColor: 1, top: 'crude_t_shirt_male', topColor: 11, back: 2, skin: 3, face: 'square', brow: 'eyebrow003', shape: { corner: .2, noseZ: .2 } })],
  ['반테 안경, 카라 티', him({ age: 35, hair: 'short02', hairColor: 2, glasses: 'glasses_03', top: 'male_polo_shirt', topColor: 15, back: 7, face: 'oval', shape: { chinW: -.3, corner: .3, eyeS: .2 } })],

  ['앞머리 단발, 흰 티', her({ hair: 'curled_under_bob_with_bangs', hairColor: 1, top: 'basic_tucked_t_shirt', topColor: 0, back: 7, shape: { eyeS: .5, chinW: -.4, eyeH: .2, lips: .1 } })],
  ['긴 생머리, 원피스', her({ age: 31, hair: 'long01', hairColor: 2, top: 'shift_dress', topColor: 11, lip: 1, lipAmount: .5, shadow: .25, blush: .15, brow: 'eyebrow005', back: 2, face: 'heart', shape: { eyeS: .25, noseW: -.2 } })],
  ['긴 머리, 꽃무늬', her({ age: 26, hair: 'long01', hairColor: 3, top: 'camisole_dress_with_full_skirt', lip: 4, back: 3, shape: { eyeS: .5, chinW: -.4, corner: .3 } })],
  ['칼단발, 정장 셔츠', her({ age: 33, hair: 'blunt_bob', hairColor: 0, top: 'female_elegantsuit01', shoes: 'shoes04', lip: 1, lipAmount: .6, shadow: .2, brow: 'eyebrow005', back: 0, face: 'oval', shape: { tilt: .3, eyeS: .2, noseZ: .2, chinW: -.3 } })],
  ['묶은 머리, 니트', her({ age: 24, hair: 'ponytail01', hairColor: 1, top: 'fisherman_sweater', topColor: 15, back: 5, blush: .4, face: 'heart', shape: { eyeS: .5, eyeH: .3, chinW: -.3, corner: .3 } })],
  ['땋은 머리, 멜빵바지', her({ age: 22, hair: 'braid01', hairColor: 3, top: 'male_worksuit01', back: 1, skin: 1, blush: .4, brow: 'eyebrow009', shape: { eyeS: .5, noseS: -.2, chinW: -.3 } })],
  ['층 낸 생머리, 카라 티', her({ age: 27, hair: 'straight_bangs', hairColor: 2, top: 'male_polo_shirt', topColor: 14, back: 6, shape: { eyeS: .4, chinW: -.5, lips: .2 } })],
  ['긴 레이어드, 데님', her({ age: 29, hair: 'shaggy_green_hair', hairColor: 1, top: 'male_casualsuit01', back: 4, skin: 2, brow: 'eyebrow005', face: 'diamond', shape: { eyeS: .3, tilt: .2, chinW: -.3, lips: .2 } })],
  ['뽀글 머리, 노란 니트', her({ age: 26, mix: 2, skin: 6, hair: 'afro01', hairColor: 0, top: 'fisherman_sweater', topColor: 9, lip: 3, lipAmount: .4, blush: .15, back: 2, brow: 'eyebrow005', shape: { eyeS: .4, chinW: -.3 } })],
  ['풀어 내린 머리, 티셔츠', her({ age: 23, hair: 'hair_1', hairColor: 4, top: 'basic_tucked_t_shirt', topColor: 12, back: 3, skin: 0, blush: .45, lip: 4, shape: { eyeS: .5, eyeH: .3, chinW: -.4, noseS: -.2 } })],
  ['안경 낀 단발, 니트', her({ age: 28, hair: 'curled_under_bob', hairColor: 0, glasses: 'glasses_02', top: 'fisherman_sweater', topColor: 0, back: 5, shape: { eyeS: .3, chinW: -.3, noseW: -.2 } })],
  ['붉은 단발, 원피스', her({ age: 27, mix: 1, skin: 0, hair: 'blunt_bob', hairColor: 6, eye: 3, top: 'shift_dress', topColor: 11, lip: 2, back: 4, shape: { eyeS: .4, chinW: -.4, noseZ: .1 } })],
  ['긴 단발, 셔츠', her({ age: 34, hair: 'inverted_bob_with_bangs', hairColor: 2, top: 'male_casualsuit03', back: 7, lip: 0, face: 'oval', brow: 'eyebrow010', shape: { eyeS: .3, chinW: -.2, corner: .3 } })],
  ['벙거지, 꽃무늬', her({ age: 25, hair: 'long01', hairColor: 3, hat: 'cloche_hat', hatColor: 4, top: 'camisole_dress_with_full_skirt', back: 1, blush: .4, shape: { eyeS: .4, chinW: -.4 } })],
  ['밝은 긴 머리, 니트', her({ age: 26, mix: 1, skin: 0, hair: 'long01', hairColor: 5, eye: 4, top: 'fisherman_sweater', topColor: 12, lip: 4, back: 6, shape: { eyeS: .3, chinW: -.4, noseS: -.2 } })],
  ['앞머리 칼단발, 검은 티', her({ age: 24, hair: 'blunt_bob_with_bangs', hairColor: 0, top: 'basic_tucked_t_shirt', topColor: 1, lip: 1, lipAmount: .65, back: 6, skin: 0, blush: .15, shape: { eyeS: .4, tilt: .4, chinW: -.4, lips: .2 } })],
  ['짧은 커트, 재킷', her({ age: 30, hair: 'short01', hairColor: 1, top: 'male_casualsuit05', back: 0, brow: 'eyebrow005', face: 'heart', shape: { eyeS: .4, chinW: -.3, noseZ: .2 } })],
  ['긴 땋은 머리, 초록 티', her({ age: 28, mix: 2, skin: 5, hair: 'braid01', hairColor: 0, top: 'basic_tucked_t_shirt', topColor: 10, lip: 3, back: 3, brow: 'eyebrow005', shape: { eyeS: .4, chinW: -.3 } })],
  ['장밋빛 머리, 원피스', her({ age: 23, hair: 'hair_1', hairColor: 9, top: 'shift_dress', topColor: 0, lip: 4, lipAmount: .5, back: 7, skin: 0, blush: .5, shape: { eyeS: .6, eyeH: .2, chinW: -.5, noseS: -.2 } })],
  ['단정하게 묶은 머리', her({ age: 36, hair: 'ponytail01', hairColor: 0, top: 'female_elegantsuit01', shoes: 'shoes04', lip: 0, back: 8, skin: 2, brow: 'eyebrow010', shape: { eyeS: .2, chinW: -.2, noseW: -.1, corner: .2 } })],
];
/** 견본에서 이 번호부터 여자 */
export const HER = 20;
export const sample = (i: number) => readAvatar({ ...BASE, ...SAMPLES[i]![1] });
export const oneSuit = (top: string) => TOP.find((x) => x[0] === top)?.[3] === 1;
/** 무작위. 20~30대 어른만, 어울리지 않는 짝은 고르지 않는다 */
export function randomAvatar(rnd: () => number = Math.random): Avatar3 {
  const pick = <T>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]!, a = readAvatar(BASE), n = (m: number) => Math.floor(rnd() * m);
  a.gender = rnd() < .5 ? rnd() * .15 : .85 + rnd() * .15; a.age = pick([20, 23, 26, 29, 32, 35, 38]); a.weight = .35 + rnd() * .35; a.mix = rnd() < .7 ? 0 : n(3); a.skin = a.mix === 2 ? 5 + n(3) : n(5);
  for (const k of ['face', 'hair', 'brow', 'top', 'bottom', 'shoes'] as const) a[k] = pick(LIST[k].filter((x) => x)); for (const k of ['topColor', 'bottomColor', 'back'] as const) a[k] = n(COUNT[k]);
  a.hairColor = rnd() < .8 ? n(4) : n(HAIR_COLOR.length); a.glasses = rnd() < .25 ? pick(LIST.glasses) : ''; a.beard = a.age > 24 && a.gender > .5 && rnd() < .3 ? pick(LIST.beard) : '';
  for (const k of Object.keys(SHAPE) as ShapeKey[]) if (k !== 'laugh') a.shape[k] = Math.round((rnd() - .5) * 60) / 100;
  return a;
}
/** 고르기 그림(pick.webp)의 칸 순서. 바꾸면 scripts/avatar3d-pick.mjs로 다시 그린다 */
export const PICKS: readonly (readonly [string, string])[] = [...SAMPLES.map((_, i) => ['sample', String(i)] as const), ...(['hair', 'brow', 'beard', 'glasses', 'hat', 'top', 'bottom', 'shoes', 'face'] as const).flatMap((k) => LIST[k].map((id) => [k, id] as const))];
const KEY = 'kkb-avatar3';
/** 만든 아바타는 이 기기에만 둔다 */
export function savedAvatar(): Avatar3 | null { try { const v = localStorage.getItem(KEY); return v ? readAvatar(JSON.parse(v)) : null; } catch { return null; } }
export function saveAvatar(a: Avatar3) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* 이번에만 쓴다 */ } }
