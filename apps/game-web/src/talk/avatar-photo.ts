/** 몽타주 아바타(실사와 3D 카툰)에서 고를 수 있는 것. 머리·옷·모자의 차례는 두 화풍이 같고 얼굴 수와 전신만 다르다. 그림은 모두 가상 인물이다(출처: docs/아바타_자료_출처.md). 이어 붙이기는 face-mix.ts
 * 저장된 값이 번호라서 순서를 바꾸지 않는다. 새 그림은 끝에 더한다 */
/** 그림 폴더 세 곳(avatar-mix, avatar-toon, avatar-flat)의 내용에서 뽑은 값. 이름이 같은 그림을 고쳐도 휴대폰에 저장된 옛 그림 대신 새것을 받게 주소 뒤에 붙인다. 그림을 바꾸면 test/avatar.test.ts가 새 값을 알려 준다 */
export const ART = '?v=d96a62b2';
export const FACE_N = 49, TOON_N = 20;
export const faceN = (toon: boolean) => (toon ? TOON_N : FACE_N);
export const PHOTO_HAIR = { w: ['묶음 머리', '긴 생머리', '긴 웨이브', '앞머리 있는 생머리', '단발', '레이어드', 'C컬', '높은 포니테일', '낮은 묶음', '숏컷', '굵은 펌', '짧은 파마', '단발 웨이브', '반 묶음', '땋은 머리'], m: ['아주 짧은 머리', '댄디컷', '가르마', '올린 머리', '옆으로 내린 앞머리', '크롭컷', '곱슬 펌', '울프컷', '슬릭백', '옆 가르마', '긴 머리', '짧은 웨이브', '시스루 앞머리', '뒤로 묶은 머리', '긴 앞머리 웨이브'] } as const;
export const PHOTO_TOP = ['티셔츠', '니트', '셔츠', '정장', '청재킷', '한복', '운동복', '목폴라', '후드'] as const;
export const PHOTO_GLASSES = ['없음', '얇은 금테', '검은 사각테', '투명 테', '갈색 뿔테', '은색 반테', '선글라스', '둥근 검은 테', '캐츠아이', '보잉 선글라스', '무테', '갈색 선글라스'] as const;
export const PHOTO_HAT = { w: ['없음', '야구 모자', '버킷 모자', '비니', '베레모'], m: ['없음', '야구 모자', '버킷 모자', '비니'] } as const;
/** 전신 옷차림. 옷과 신발을 함께 고른다 */
export const PHOTO_BODY = {
  w: ['티셔츠와 청바지', '니트와 슬랙스', '셔츠와 긴 치마', '정장', '원피스', '트렌치코트', '한복', '운동복', '후드와 조거', '청재킷과 면바지', '패딩', '가디건과 주름치마', '이브닝드레스', '등산복', '샴페인 새틴 롱드레스', '꽃무늬 원피스', '린넨 원피스', '니트 원피스와 부츠', '벨벳 원피스', '비즈 드레스', '튤 드레스', '트위드 투피스', '실크 스카프와 와이드 슬랙스', '케이프 코트', '남색 수영복', '초록 수영복', '스포츠 수영복', '래시가드'],
  m: ['티셔츠와 청바지', '니트와 슬랙스', '셔츠와 면바지', '정장', '캐주얼 재킷', '코트', '한복', '운동복', '후드와 조거', '청재킷', '패딩', '폴로 셔츠와 반바지', '가디건', '턱시도', '등산복', '가을 트렌치코트', '파스텔 재킷', '린넨 셔츠와 반바지', '롱코트와 목도리', '벨벳 턱시도', '흰 디너 재킷', '스리피스 정장', '캐시미어 코트', '더블 재킷', '가죽 재킷', '남색 수영복', '청록 수영복', '올리브 수영복', '래시가드'],
} as const;
/** 수영복은 목록 맨 뒤에 있고 만 19세 이상에게만 보인다. 프로필 사진은 상체 옷으로 그려서 수영복이 나오지 않는다 */
export const WATER = { w: 24, m: 25 } as const;
export const bodiesOf = (man: boolean, adult: boolean): readonly string[] => (adult ? PHOTO_BODY[man ? 'm' : 'w'] : PHOTO_BODY[man ? 'm' : 'w'].slice(0, WATER[man ? 'm' : 'w']));
/** 상체 옷마다 어울리는 전신 옷차림. 상체와 전신을 오가도 같은 옷으로 보인다(목폴라는 남녀가 다르다) */
const OUTFIT = [0, 1, 2, 3, 9, 6, 7, -1, 8] as const;
export const bodyOf = (top: number, man: boolean) => (OUTFIT[top] === -1 ? (man ? 5 : 1) : OUTFIT[top]!);
export const topOf = (body: number) => { const i = OUTFIT.indexOf(body as 0); return i < 0 ? null : i; };
export const EAR_SHAPES = ['그대로', '둥근 귀', '갸름한 귀', '위가 뾰족한 귀', '귓불이 큰 귀', '붙은 귀', '나온 귀'] as const;
export const PHOTO_EAR = ['없음', '작은 금 귀걸이', '작은 은 귀걸이', '진주', '큐빅', '금 링', '은 링', '진주 드롭', '금 막대'] as const;
export const PHOTO_NECK = ['없음', '얇은 금줄', '얇은 은줄', '진주 목걸이', '하트 목걸이', '큐빅 목걸이', '검은 줄', '긴 금 목걸이'] as const;
export const PHOTO_NOSE = ['없음', '큐빅 코걸이', '금 코걸이', '은 코걸이', '금 코 링', '은 코 링'] as const;
export const TONES = ['#f5dac6', '#efcdb3', '#e3b897', '#d2a07b', '#b07c56', '#946748'] as const;
export const HAIR_TONES = ['#17120f', '#3a251b', '#5b3a26', '#85592f', '#b98a4e', '#6f2a22', '#8b8784', '#4a5568'] as const;
/** 점 자리: [기준 부위, 옆, 아래] (얼굴 너비의 반이 1). 주근깨는 따로 그린다 */
export const MOLES = [['눈 밑 왼쪽', 'eyeR', -.08, .24], ['눈 밑 오른쪽', 'eyeL', .08, .24], ['코 옆', 'nose', .34, .1], ['입가 왼쪽', 'mouth', -.46, -.1], ['입가 오른쪽', 'mouth', .46, .12], ['볼', 'nose', -.62, .12], ['턱', 'mouth', .16, .42]] as const;
export const LASHES = ['그대로', '자연스럽게', '길게', '풍성하게', '끝을 올려서', '아래까지', '눈꼬리 선만'] as const;
/** 미는 막대(-1~1). 단계마다 필요한 것만 보여 준다 */
export const SIZES = {
  face: [['faceW', '얼굴 너비'], ['chinL', '턱 길이']], bone: [['bone', '광대뼈'], ['cheek', '볼살'], ['jaw', '턱 너비']], ear: [['ear', '귀 크기']], body: [['tall', '키'], ['build', '체형']],
  brows: [['browY', '눈썹 높이'], ['browGap', '눈썹 사이'], ['browTilt', '눈썹 기울기'], ['browH', '눈썹 굵기']], eyes: [['eyeW', '눈 너비'], ['eyeH', '눈 높이'], ['gap', '눈 사이'], ['eyeY', '눈 자리'], ['tilt', '눈꼬리']],
  nose: [['noseW', '코 너비'], ['noseL', '코 길이'], ['noseY', '코 자리']], mouth: [['mouthW', '입 너비'], ['mouthH', '입술 두께'], ['mouthY', '입 높이'], ['smile', '입꼬리']],
} as const;
export type Size = (typeof SIZES)[keyof typeof SIZES][number][0];
/** 2D 평면 그림의 사람. 완성된 그림을 고르고 안경과 바탕만 바꾼다. back은 LINE_BACK의 차례 */
export interface Line { man: boolean; who: number; glasses: number; back: number }
export const LINE_N = 30;
/** 앞의 세 색은 그림에 맞춰 고른 바탕(FLAT_BG와 같다) */
export const LINE_BACK = ['#5fa4a0', '#e8d6b8', '#b2cd78', '#f1f1ee', '#cfe3f5', '#f6cfd3', '#d9d2ee', '#ffe08a', '#f3b48f', '#3f4a5a'] as const;
/** 안경을 쓴 채로 그린 사람. 안경을 덧씌우지 않는다 */
const WORN = { w: [11, 22, 26], m: [6, 18, 24] } as const;
export const worn = (l: Line) => (WORN[l.man ? 'm' : 'w'] as readonly number[]).includes(l.who);
export const line = (man: boolean, who: number): Line => ({ man, who, glasses: 0, back: (who + (man ? 2 : 0)) % 3 });
export function safeLine(x: unknown): Line {
  const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, int = (k: string, n: number) => (Number.isInteger(r[k]) && (r[k] as number) >= 0 && (r[k] as number) < n ? r[k] as number : 0), l: Line = { man: r.man === true, who: int('who', LINE_N), glasses: int('glasses', PHOTO_GLASSES.length), back: int('back', LINE_BACK.length) };
  if (worn(l)) l.glasses = 0; return l;
}
export const PIECES = [['face', '얼굴형'], ['brows', '눈썹'], ['eyes', '눈매'], ['nose', '코'], ['mouth', '입']] as const;
/** -1이면 아직 고르지 않음(얼굴형은 언제나 있다) */
export type Piece = (typeof PIECES)[number][0];
export interface Mix extends Record<Piece, number> { man: boolean; /** 화풍: 3D 카툰이면 참, 실사면 거짓. 카툰에는 전신 그림이 없다 */ toon: boolean; lash: number; hair: number; hairC: number; top: number; glasses: number; hat: number; /** 귀 모양, 귀걸이, 목걸이, 코걸이 */ lug: number; ring: number; neck: number; stud: number; /** 전신으로 보기와 전신 옷차림 */ full: boolean; body: number; tone: number; back: number; size: Partial<Record<Size, number>>; moles: number[]; freckle: boolean }

const mix = (man: boolean, [n, hair, hairC, top, glasses, hat, lash, back]: readonly number[], toon = false): Mix => ({ man, toon, face: n!, eyes: n!, brows: n!, nose: n!, mouth: n!, lash: lash!, hair: hair!, hairC: hairC!, top: top!, glasses: glasses!, hat: hat!, lug: 0, ring: 0, neck: 0, stud: 0, full: false, body: bodyOf(top!, man), tone: 1, back: back!, size: {}, moles: [], freckle: false });
/** 시작 인물: 얼굴, 머리, 머리 색, 옷, 안경, 모자, 속눈썹, 바탕 */
export const MIXES: readonly Mix[] = [
  ...[[0, 2, 1, 1, 0, 0, 1, 8], [2, 3, 1, 4, 0, 0, 1, 1], [3, 4, 0, 3, 0, 0, 0, 9], [1, 5, 2, 8, 1, 0, 0, 0], [8, 1, 0, 5, 0, 0, 0, 3], [4, 6, 2, 2, 0, 0, 0, 4], [6, 12, 1, 7, 3, 0, 0, 5], [7, 11, 0, 1, 0, 0, 0, 2], [24, 2, 1, 1, 0, 0, 1, 8], [25, 3, 0, 0, 0, 0, 0, 1], [26, 5, 2, 2, 1, 0, 1, 9], [27, 6, 0, 4, 0, 0, 0, 0], [28, 4, 1, 3, 0, 0, 0, 3], [29, 1, 3, 8, 0, 0, 1, 4], [30, 12, 0, 7, 7, 0, 0, 5], [31, 10, 1, 1, 0, 0, 1, 2], [32, 13, 0, 2, 0, 0, 0, 6], [33, 0, 2, 0, 2, 0, 0, 7], [34, 7, 0, 6, 0, 0, 1, 8], [35, 14, 1, 4, 0, 0, 0, 1], [36, 4, 0, 3, 5, 0, 1, 9], [37, 6, 1, 2, 0, 0, 0, 0], [38, 9, 0, 7, 0, 0, 0, 3], [39, 2, 2, 1, 1, 0, 1, 4], [40, 8, 0, 5, 0, 0, 0, 5], [41, 12, 1, 3, 0, 0, 1, 2], [42, 9, 0, 2, 4, 0, 0, 6], [43, 4, 1, 1, 0, 0, 0, 7], [44, 6, 0, 3, 1, 0, 1, 8], [45, 11, 6, 5, 0, 0, 0, 1], [46, 9, 0, 1, 3, 0, 1, 9], [47, 12, 6, 2, 0, 0, 0, 0], [48, 11, 1, 3, 1, 0, 0, 3]].map((v) => mix(false, v)),
  ...[[0, 1, 0, 1, 0, 0, 0, 8], [1, 3, 0, 3, 0, 0, 0, 9], [3, 6, 1, 8, 3, 0, 0, 3], [5, 2, 1, 2, 0, 0, 0, 5], [4, 9, 0, 4, 0, 0, 0, 0], [8, 4, 0, 5, 0, 0, 0, 6], [2, 9, 0, 7, 5, 0, 0, 4], [7, 11, 6, 2, 0, 0, 0, 2], [24, 1, 0, 1, 0, 0, 0, 8], [25, 2, 1, 2, 0, 0, 0, 1], [26, 12, 0, 0, 1, 0, 0, 9], [27, 4, 0, 6, 0, 0, 0, 0], [28, 6, 2, 4, 0, 0, 0, 3], [29, 14, 0, 3, 0, 0, 0, 4], [30, 3, 1, 2, 7, 0, 0, 5], [31, 7, 0, 7, 0, 0, 0, 2], [32, 9, 0, 1, 0, 0, 0, 6], [33, 5, 1, 5, 2, 0, 0, 7], [34, 11, 0, 3, 0, 0, 0, 8], [35, 1, 0, 2, 0, 0, 0, 1], [36, 8, 0, 1, 5, 0, 0, 9], [37, 3, 1, 3, 0, 0, 0, 0], [38, 9, 0, 5, 0, 0, 0, 3], [39, 2, 0, 1, 1, 0, 0, 4], [40, 1, 0, 2, 0, 0, 0, 5], [41, 5, 1, 3, 0, 0, 0, 2], [42, 3, 0, 1, 4, 0, 0, 6], [43, 9, 0, 0, 0, 0, 0, 7], [44, 8, 1, 2, 1, 0, 0, 8], [45, 0, 6, 4, 0, 0, 0, 1], [46, 3, 0, 3, 3, 0, 0, 9], [47, 9, 6, 8, 0, 0, 0, 0], [48, 8, 6, 7, 1, 0, 0, 3]].map((v) => mix(true, v)),
];
/** 3D 카툰의 시작 인물: 얼굴마다 하나. 머리, 머리 색, 옷, 안경, 모자, 속눈썹, 바탕 */
export const TOONS: readonly Mix[] = [
  ...[[2, 1, 1, 0, 0, 1, 8], [4, 2, 8, 0, 0, 1, 1], [1, 0, 3, 0, 0, 0, 9], [5, 1, 4, 0, 0, 0, 0], [6, 3, 7, 0, 0, 1, 3], [12, 1, 2, 3, 0, 0, 4], [3, 0, 1, 7, 0, 0, 5], [13, 2, 6, 0, 0, 0, 2], [10, 5, 4, 0, 0, 1, 6], [7, 0, 3, 0, 0, 2, 7], [8, 1, 2, 1, 0, 0, 8], [9, 3, 8, 0, 0, 0, 1], [14, 1, 1, 0, 0, 1, 4], [4, 0, 5, 0, 0, 0, 9], [11, 2, 0, 0, 0, 0, 3], [1, 4, 7, 0, 4, 1, 0], [6, 1, 3, 4, 0, 0, 5], [2, 5, 0, 0, 1, 1, 2], [8, 0, 5, 0, 0, 0, 6], [13, 3, 4, 0, 3, 1, 8]].map((v, i) => mix(false, [i, ...v], true)),
  ...[[1, 0, 1, 0, 0, 0, 8], [6, 1, 8, 0, 0, 0, 1], [2, 1, 2, 1, 0, 0, 9], [3, 0, 3, 0, 0, 0, 0], [12, 2, 0, 0, 0, 0, 3], [4, 0, 4, 0, 0, 0, 4], [5, 1, 6, 6, 0, 0, 5], [9, 0, 3, 5, 0, 0, 2], [8, 0, 7, 0, 0, 0, 6], [0, 2, 1, 0, 0, 0, 7], [10, 0, 2, 0, 0, 0, 8], [4, 1, 4, 0, 0, 0, 1], [7, 1, 8, 0, 0, 0, 4], [5, 0, 5, 0, 0, 0, 9], [14, 0, 7, 0, 0, 0, 3], [1, 3, 0, 0, 1, 0, 0], [10, 0, 5, 3, 0, 0, 5], [11, 0, 1, 0, 0, 0, 2], [9, 1, 6, 0, 0, 0, 6], [1, 6, 8, 0, 3, 0, 8]].map((v, i) => mix(true, [i, ...v], true)),
];
/** 같은 화풍, 같은 성별의 시작 인물 */
export const people = (toon: boolean, man: boolean) => (toon ? TOONS : MIXES).filter((x) => x.man === man);
/** 얼굴형만 있는 밑얼굴. 여기서부터 하나씩 더한다 */
export const blank = (man: boolean, face = 0, toon = false): Mix => ({ ...mix(man, [face, 0, 0, 0, 0, 0, 0, 8], toon), eyes: -1, brows: -1, nose: -1, mouth: -1 });
const RANGE = (man: boolean, n: number): Partial<Record<keyof Mix, number>> => ({ face: n, eyes: n, brows: n, nose: n, mouth: n, lash: LASHES.length, hair: PHOTO_HAIR[man ? 'm' : 'w'].length, hairC: HAIR_TONES.length, top: PHOTO_TOP.length, glasses: PHOTO_GLASSES.length, hat: PHOTO_HAT[man ? 'm' : 'w'].length, lug: EAR_SHAPES.length, ring: PHOTO_EAR.length, neck: PHOTO_NECK.length, stud: PHOTO_NOSE.length, body: PHOTO_BODY[man ? 'm' : 'w'].length, tone: TONES.length, back: 10 });
/** 저장된 값이 깨졌거나 옛것이어도 멈추지 않게 */
export function safeMix(x: unknown): Mix {
  const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, man = r.man === true, toon = r.toon === true, out = structuredClone(people(toon, man)[0]!) as Mix & Record<string, unknown>, z = (r.size && typeof r.size === 'object' ? r.size : {}) as Record<string, unknown>;
  for (const [k, n] of Object.entries(RANGE(man, faceN(toon)))) { const v = r[k]; if (Number.isInteger(v) && (v as number) >= (k === 'eyes' || k === 'brows' || k === 'nose' || k === 'mouth' ? -1 : 0) && (v as number) < n) out[k] = v; }
  if (!Number.isInteger(r.body)) out.body = bodyOf(out.top, man); // 전신이 생기기 전에 저장한 값
  for (const [k] of Object.values(SIZES).flat()) { const v = z[k]; if (typeof v === 'number' && v >= -1 && v <= 1 && v) out.size[k] = v; }
  out.moles = Array.isArray(r.moles) ? MOLES.map((_, i) => i).filter((i) => (r.moles as unknown[]).includes(i)) : []; out.freckle = r.freckle === true; out.full = r.full === true && !toon; return out;
}
