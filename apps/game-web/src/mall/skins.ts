/**
 * 매장 스킨: 판매자가 고르는 가게 화면의 모양. 색만이 아니라 상품 배열(layout), 대표 사진 모양, 글자 느낌이 함께 바뀐다.
 * 판매자는 이 목록 안에서만 고른다(서버도 같은 이름만 받는다). CSS나 HTML을 직접 넣는 칸은 없다.
 * 색·모양을 변수 몇 개로 정하는 방식은 daisyUI의 테마 방식만 참고했다(설치하지 않음, MIT).
 */
import type { Shop } from './product.ts';

export const SKINS = [
  ['basic', '기본', 'grid', '깔끔한 흰 바탕, 사진 두 줄'],
  ['food', '음식점', 'menu', '메뉴판처럼 이름과 값을 한 줄씩, 큰 대표 사진 위에 가게 이름'],
  ['cafe', '카페', 'grid', '크림색 바탕, 둥근 큰 사진, 가벼운 글자'],
  ['fashion', '옷가게', 'gallery', '흰 바탕에 큰 세로 사진 한 줄에 하나, 반듯한 모서리'],
  ['beauty', '뷰티', 'grid', '연분홍 바탕, 부드러운 카드, 장밋빛 강조'],
  ['market', '전통시장', 'list', '간판 같은 머리, 값표처럼 큰 숫자'],
] as const satisfies readonly (readonly [string, string, NonNullable<Shop['layout']>, string])[];
export type SkinId = (typeof SKINS)[number][0];

export const isSkin = (v: unknown): v is SkinId => SKINS.some(([id]) => id === v);
export const skinOf = (s: Pick<Shop, 'skin'> | null | undefined): SkinId => (isSkin(s?.skin) ? s!.skin! : 'basic');
export const skinName = (id: SkinId) => SKINS.find(([k]) => k === id)![1];
export const skinLayout = (id: SkinId) => SKINS.find(([k]) => k === id)![2];
/** 가게 화면 맨 바깥에 붙이는 이름. 기본은 지금 모양 그대로 */
export const skinClass = (id: SkinId) => (id === 'basic' ? '' : ` ml-skin ml-skin--${id}`);
