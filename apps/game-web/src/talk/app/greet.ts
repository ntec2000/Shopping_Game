/** 축하 카드의 그림 틀과 글 꾸미기. 그림은 public/greet의 SVG(scripts/greet-art.py로 직접 그림), 색은 cheer.css */
import type { Design } from './anniv.ts';

/** [묶음, 이름, 옛 앱에서 보일 그림, 바로 쓰는 문구] */
export const TPL = {
  cake: ['생일', '생일 케이크', 'cake', ['생일 축하해요! 오늘 하루 마음껏 행복하세요.', '태어나 줘서 고마워요. 늘 건강하세요!']],
  balloon: ['생일', '풍선', 'balloon', ['생일 축하해! 올해는 바라는 일이 다 이루어지길.', '오늘의 주인공에게 축하를 보내요.']],
  party: ['생일', '생일 잔치', 'balloon', ['맛있는 것 먹고 신나게 보내는 날이에요. 축하해요!', '선물 같은 하루가 되길 바라요.']],
  heart: ['사랑·결혼', '하트', 'heart', ['우리의 오늘을 축하해. 앞으로도 함께하자!', '늘 곁에 있어 줘서 고마워.']],
  rose: ['사랑·결혼', '꽃다발', 'flower', ['오늘 같은 날 꽃 한 다발을 보내요.', '기념일 축하해요. 함께한 날들이 참 고마워요.']],
  ring: ['사랑·결혼', '결혼반지', 'ring', ['결혼을 진심으로 축하해요. 오래오래 행복하세요!', '결혼기념일 축하해요. 지금처럼 다정하게 지내세요.']],
  wedding: ['사랑·결혼', '결혼식', 'ring', ['두 분의 새로운 시작을 축하해요.', '결혼 축하해요! 웃을 일이 가득하길 바라요.']],
  baby: ['축하', '아기', 'baby', ['건강하고 밝게 자라길 바라요. 축하해요!', '아기의 첫돌을 진심으로 축하해요.']],
  trophy: ['축하', '합격·승진', 'trophy', ['그동안의 노력이 빛났어요. 정말 축하해요!', '승진 축하해요! 앞으로가 더 기대돼요.']],
  grad: ['축하', '입학·졸업', 'trophy', ['졸업 축하해요. 수고 많았어요!', '입학 축하해요. 즐거운 학교생활 하세요.']],
  house: ['축하', '이사·개업', 'clover', ['새 보금자리에서 좋은 일만 가득하세요.', '개업 축하해요! 손님이 끊이지 않길 바라요.']],
  plane: ['축하', '새 출발', 'clover', ['새로운 시작을 응원해요.', '첫 출근 축하해요. 잘할 거예요!']],
  carnation: ['감사', '카네이션', 'flower', ['낳아 주시고 길러 주셔서 감사합니다. 사랑해요.', '선생님, 가르쳐 주셔서 감사합니다.']],
  letter: ['감사', '마음 편지', 'heart', ['말로 다 못한 고마움을 적어 보내요.', '덕분에 힘이 났어요. 고마워요.']],
  coffee: ['감사', '따뜻한 차', 'flower', ['오늘도 수고했어요. 잠깐 쉬어 가요.', '도와줘서 고마워요. 다음에 차 한잔해요.']],
  sunrise: ['명절·계절', '새해 해돋이', 'star', ['새해 복 많이 받으세요. 올해도 건강하세요!', '한 해 동안 고마웠어요. 새해에도 잘 부탁해요.']],
  bok: ['명절·계절', '복주머니', 'clover', ['설 잘 보내시고 복 많이 받으세요.', '가족과 함께 따뜻한 설 보내세요.']],
  moon: ['명절·계절', '한가위 보름달', 'star', ['풍성한 한가위 보내세요.', '보름달 보며 소원 하나 빌어 보세요.']],
  xmas: ['명절·계절', '크리스마스', 'star', ['메리 크리스마스! 따뜻한 하루 보내세요.', '올해도 함께해서 즐거웠어요. 메리 크리스마스!']],
  snow: ['명절·계절', '눈사람', 'star', ['첫눈 오는 날 생각나서 보내요.', '추운 날 감기 조심하세요.']],
  sunflower: ['응원', '해바라기', 'flower', ['언제나 응원하고 있어요. 힘내요!', '오늘도 활짝 웃는 하루 보내세요.']],
  clover: ['응원', '네잎클로버', 'clover', ['행운이 함께하길 바라요.', '좋은 소식이 꼭 올 거예요.']],
  exam: ['응원', '시험 응원', 'clover', ['준비한 만큼 잘 볼 거예요. 응원할게요!', '떨지 말고 평소처럼 하고 와요.']],
  star: ['응원', '별밤', 'star', ['오늘 밤 좋은 꿈 꾸세요.', '당신의 소원이 이루어지길 바라요.']],
  rain: ['위로', '쾌유', 'flower', ['얼른 나아서 웃는 얼굴로 만나요.', '비 온 뒤에 날이 갤 거예요. 힘내요.']],
  candle: ['위로', '추모', 'candle', ['함께 기억하며 마음을 전합니다.', '고인의 평안을 빕니다.']],
  mum: ['위로', '조의', 'candle', ['삼가 고인의 명복을 빕니다.', '깊은 위로의 마음을 전합니다.']],
} as const satisfies Record<string, readonly [string, string, Design, readonly string[]]>;
export type Tpl = keyof typeof TPL;
export const TPLS = Object.keys(TPL) as Tpl[];
export const GROUPS = [...new Set(TPLS.map((k) => TPL[k][0]))];
/** 조용히 보여 줄 카드: 종이가루, 소리, 별 열기, 움직이는 글을 쓰지 않는다 */
export const quiet = (t: Tpl) => t === 'candle' || t === 'mum';
/** 예전 카드의 그림 이름을 새 틀로 */
export const fromDesign: Record<Design, Tpl> = { cake: 'cake', balloon: 'balloon', flower: 'rose', star: 'star', heart: 'heart', ring: 'ring', baby: 'baby', trophy: 'trophy', clover: 'clover', candle: 'candle' };

export const FACES = { '': '기본', gowun: '고운돋움', myeongjo: '나눔명조', jua: '주아', pen: '손글씨' } as const;
export const SIZES = { s: '작게', m: '보통', l: '크게' } as const;
export const INKS = { '': '기본', red: '빨강', green: '초록', brown: '갈색', violet: '보라' } as const;
export const ALIGNS = { center: '가운데', left: '왼쪽' } as const;
export const FX = { '': '없음', type: '한 글자씩', wave: '물결', pop: '통통', shine: '반짝임' } as const;
export interface Look { font: keyof typeof FACES; size: keyof typeof SIZES; ink: keyof typeof INKS; align: keyof typeof ALIGNS; fx: keyof typeof FX; bold: boolean }
export const PLAIN: Look = { font: '', size: 'm', ink: '', align: 'center', fx: '', bold: false };
const has = <T extends object>(o: T, k: unknown, d: keyof T): keyof T => typeof k === 'string' && Object.hasOwn(o, k) ? k as keyof T : d;
/** 받은 꾸밈은 정해진 것만 쓴다. 그대로 화면에 넣지 않는다 */
export function readLook(v: unknown, t: Tpl): Look {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { font: has(FACES, o.font, ''), size: has(SIZES, o.size, 'm'), ink: t === 'star' ? '' : has(INKS, o.ink, ''), align: has(ALIGNS, o.align, 'center'), fx: quiet(t) ? '' : has(FX, o.fx, ''), bold: o.bold === true };
}
export const kindTpl = { couple: 'heart', wedding: 'ring', baby: 'baby', birthday: 'cake', join: 'plane', club: 'party', home: 'house', friend: 'rose', memorial: 'candle', etc: 'balloon' } as const satisfies Record<string, Tpl>;
export const readTpl = (v: unknown, d: Design): Tpl => typeof v === 'string' && Object.hasOwn(TPL, v) ? v as Tpl : fromDesign[d];
