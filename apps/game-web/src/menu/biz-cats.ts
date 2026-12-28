/** 홈과 업종 화면이 함께 쓰는 업종 열다섯. 세부 업종은 biz-subs.ts에서 나중에 받는다 */
import type { Cat } from '../talk/app/shop.ts';

/** cat: 가게가 고르는 종류(talk/app/shop.ts CATS)로 이어 주는 값. code: 가게의 상세 업종(talk/app/biz.ts) 앞머리. 있으면 이것까지 맞는 가게만 센다 */
export interface BizCat { id: string; name: string; em: string; cat: Cat; code?: string[]; /** 예약을 받는 업종 */ book?: boolean }
export const BIZ_CATS: BizCat[] = [
  { id: 'food', name: '음식점', em: '🍽️', cat: 'food', code: ['K01'], book: true },
  { id: 'cafe', name: '카페·디저트', em: '☕', cat: 'food', code: ['K02'] },
  { id: 'beauty', name: '이미용·뷰티', em: '💇', cat: 'beauty', book: true },
  { id: 'mart', name: '마트·장보기', em: '🛒', cat: 'etc', code: ['K03', 'K07'] },
  { id: 'shop', name: '쇼핑', em: '🛍️', cat: 'etc', code: ['K04', 'K05', 'K06', 'K08', 'K09', 'K10', 'K11', 'K12', 'K23'] },
  { id: 'stay', name: '숙박', em: '🏨', cat: 'stay', book: true },
  { id: 'leisure', name: '레저·놀이', em: '🎯', cat: 'sport', code: ['K19', 'K22'], book: true },
  { id: 'sport', name: '운동', em: '💪', cat: 'sport', code: ['K15'], book: true },
  { id: 'life', name: '생활서비스', em: '🧺', cat: 'repair', code: ['K17', 'K18', 'K21'] },
  { id: 'edu', name: '교육', em: '📚', cat: 'etc', code: ['K16'] },
  { id: 'pharmacy', name: '약국', em: '💊', cat: 'etc', code: ['K14'] },
  { id: 'hospital', name: '병원', em: '🏥', cat: 'etc', code: ['K14'], book: true },
  { id: 'vet', name: '동물병원', em: '🐾', cat: 'etc', code: ['K12'], book: true },
  { id: 'truck', name: '푸드트럭', em: '🚚', cat: 'truck' },
  { id: 'market', name: '전통시장', em: '🏪', cat: 'market' },
];
export const bizCat = (id: string) => BIZ_CATS.find((x) => x.id === id);
/** 이 업종에 드는 가게인지. 상세 업종을 고른 가게는 그것으로, 고르지 않은 가게는 종류로 본다 */
export const inBiz = (b: BizCat, s: { cat: string; biz?: string }) => s.biz && b.code ? b.code.includes(s.biz.split('.')[0]!) : s.cat === b.cat && (b.cat !== 'etc' || !b.code);
