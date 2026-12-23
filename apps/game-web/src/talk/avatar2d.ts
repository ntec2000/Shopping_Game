/** 2D 인물 60명(20~30대 남 30, 여 30). 얼굴은 Lorelei(Lisa Wischofsky, CC0) 공개 그림을 골라 맞추고, 색·머릿결·옷은 여기서 입힌다. 그림은 모두 기기 안에서 만든다 */
import { createAvatar } from '@dicebear/core';
import * as lorelei from '@dicebear/lorelei';

export const SKIN2 = ['fbe3d6', 'f6d3bd', 'eabf9f', 'c98f68', '8f5a3c'] as const;
/** [밝은 쪽, 어두운 쪽] */
export const HAIR2 = [['3b3338', '17141a'], ['5a4036', '2c1d19'], ['8a5c40', '4e3022'], ['b98253', '7a4c2c'], ['e3bd84', 'b0834c'], ['b5523f', '6e2a22'], ['8d8a96', '55525f'], ['d99aa5', 'a35d6d']] as const;
export const BACK2 = ['e4f2a0', 'f8dfd3', 'dbe9f4', 'e9e2f5', 'fbeebf', 'd5ecdd', 'f7d9e1', 'eceae4'] as const;
export const WEAR2 = ['round', 'shirt', 'suit', 'hood', 'neck', 'vneck', 'dress', 'stripe'] as const;
export const CLOTH2 = ['faf8f3', '23252b', '4d6b57', 'c9573f', 'e0ac3a', '7f9fc0', 'a78bbd', 'e08fa3', '8b6a4f', '35577d'] as const;
type Wear = typeof WEAR2[number];
/** 머리, 눈, 눈썹, 입, 코, 얼굴, 살색, 머리색, 옷, 옷색, 바탕, 안경, 귀걸이, 꽃 */
export interface Person2 { man: boolean; hair: number; eyes: number; brow: number; mouth: number; nose: number; head: number; skin: number; color: number; wear: Wear; cloth: number; back: number; glasses: number; ear: number; flower: boolean; /** 비니, 야구 모자, 헤드폰 */ hat: number }
const P = (man: boolean, [hair, eyes, brow, mouth, nose, head, skin, color, wear, cloth, back, glasses = 0, ear = 0, flower = 0, hat = 0]: readonly number[]): Person2 => ({ man, hair: hair!, eyes: eyes!, brow: brow!, mouth: mouth!, nose: nose!, head: head!, skin: skin!, color: color!, wear: WEAR2[wear!]!, cloth: cloth!, back: back!, glasses, ear, flower: !!flower, hat });
const MEN: readonly (readonly number[])[] = [
  [6, 4, 8, 1, 2, 1, 0, 0, 0, 0, 2], [8, 12, 1, 2, 1, 2, 0, 2, 2, 1, 7], [7, 11, 12, 4, 5, 3, 0, 1, 1, 5, 0], [12, 6, 8, 6, 2, 1, 0, 1, 3, 2, 4, 0, 0, 0, 1], [3, 8, 5, 1, 1, 4, 0, 0, 4, 1, 1], [11, 20, 12, 2, 3, 1, 1, 0, 0, 9, 5],
  [43, 2, 8, 1, 2, 2, 1, 0, 1, 0, 3, 4], [4, 4, 12, 5, 5, 1, 1, 1, 3, 4, 2], [5, 14, 8, 1, 2, 3, 1, 0, 0, 3, 7], [22, 12, 1, 6, 1, 1, 1, 0, 5, 0, 0], [9, 10, 5, 2, 2, 4, 1, 1, 4, 4, 5, 0, 0, 0, 3], [2, 6, 12, 1, 5, 2, 0, 0, 2, 9, 2],
  [39, 11, 8, 5, 1, 1, 4, 0, 3, 3, 4], [47, 8, 12, 2, 2, 3, 0, 1, 1, 1, 1, 3], [20, 20, 8, 4, 3, 1, 0, 1, 0, 1, 3], [1, 4, 12, 1, 1, 4, 1, 0, 4, 2, 7], [44, 14, 8, 6, 2, 1, 3, 1, 5, 9, 0], [8, 2, 1, 1, 5, 1, 0, 1, 3, 0, 5],
  [6, 23, 5, 2, 2, 2, 0, 0, 2, 1, 6], [36, 12, 8, 1, 1, 3, 1, 0, 7, 9, 4, 0, 0, 0, 2], [7, 9, 12, 5, 2, 1, 1, 0, 0, 6, 2, 1], [12, 11, 12, 2, 1, 4, 1, 1, 2, 8, 0], [43, 10, 8, 1, 3, 1, 0, 3, 4, 0, 3], [3, 20, 1, 6, 2, 2, 0, 2, 1, 2, 7, 5],
  [11, 6, 5, 1, 5, 3, 1, 1, 7, 1, 1, 0, 0, 0, 1], [4, 24, 8, 4, 1, 1, 0, 0, 1, 0, 5], [22, 8, 12, 2, 2, 1, 4, 0, 2, 4, 3], [38, 4, 12, 1, 1, 4, 1, 1, 5, 1, 4], [5, 11, 8, 6, 5, 2, 0, 1, 3, 9, 7], [2, 21, 1, 2, 2, 1, 0, 0, 3, 1, 2, 4]];
const WOMEN: readonly (readonly number[])[] = [
  [16, 9, 1, 1, 2, 1, 0, 0, 0, 0, 6, 0, 1], [19, 21, 2, 2, 5, 2, 0, 2, 4, 3, 1], [35, 23, 5, 1, 1, 1, 0, 1, 6, 2, 0, 0, 3], [13, 24, 1, 4, 2, 3, 0, 1, 1, 5, 2], [32, 14, 6, 6, 3, 1, 0, 0, 5, 4, 7, 0, 2, 0, 3], [33, 10, 2, 1, 2, 4, 1, 0, 2, 1, 5, 0, 1],
  [23, 2, 1, 2, 1, 1, 1, 0, 3, 6, 4], [15, 20, 5, 1, 5, 2, 1, 1, 0, 7, 3], [24, 21, 6, 5, 2, 1, 3, 0, 6, 4, 1, 0, 3], [10, 9, 2, 1, 3, 3, 1, 0, 7, 1, 2], [46, 23, 1, 2, 2, 1, 1, 1, 4, 0, 0, 0, 1], [18, 24, 5, 6, 1, 4, 0, 0, 0, 2, 6, 0, 0, 0, 2],
  [40, 9, 6, 1, 2, 1, 0, 2, 1, 0, 7], [31, 10, 2, 4, 5, 2, 0, 4, 5, 9, 2, 0, 2], [17, 21, 1, 1, 1, 1, 0, 1, 2, 7, 4, 1], [48, 14, 5, 2, 2, 3, 0, 0, 3, 4, 5], [21, 23, 2, 1, 3, 1, 2, 0, 0, 1, 0, 0, 3], [14, 2, 6, 5, 2, 1, 0, 1, 6, 3, 1],
  [37, 24, 1, 1, 1, 2, 0, 0, 5, 0, 3, 0, 1], [45, 20, 5, 2, 2, 1, 1, 0, 4, 8, 7], [16, 21, 2, 6, 5, 4, 1, 0, 7, 7, 4, 0, 0, 1, 1], [30, 9, 1, 1, 2, 1, 1, 1, 3, 7, 2], [42, 10, 6, 4, 3, 1, 0, 0, 0, 6, 6], [29, 23, 2, 1, 1, 3, 4, 0, 6, 0, 0, 0, 2],
  [19, 14, 5, 2, 2, 1, 1, 5, 1, 1, 5, 4], [35, 24, 1, 1, 5, 2, 0, 0, 2, 0, 1, 0, 3], [41, 2, 6, 5, 2, 1, 0, 2, 5, 3, 3, 0, 0, 0, 3], [13, 9, 2, 1, 1, 4, 0, 1, 4, 5, 7, 0, 1], [38, 21, 5, 2, 3, 1, 0, 1, 1, 7, 4, 0, 2], [32, 20, 1, 1, 2, 1, 0, 6, 6, 9, 6, 0, 0, 1]];
export const PEOPLE2: readonly Person2[] = [...MEN.map((x) => P(true, x)), ...WOMEN.map((x) => P(false, x))];

const v = (n: number) => `variant${String(n).padStart(2, '0')}` as 'variant01';
const L = 'stroke="#1c191f" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"';
/** 어깨에 걸치는 옷 (980칸 그림의 아래쪽) */
function wear(p: Person2): string {
  const c = '#' + CLOTH2[p.cloth]!, path = (d: string, fill = 'none', line = L) => `<path d="${d}" fill="${fill}" ${line}/>`, body = (neck: string) => path(`M120 1000C130 905 190 868 292 838${neck}C800 868 868 905 880 1000z`, c), white = '#fbfaf6', dark = p.cloth === 1 ? '#4a4d57' : '#1c191f';
  const fold = path('M232 1000c2-34 8-58 18-82M766 1000c-2-34-8-58-18-82', 'none', `stroke="${dark}" stroke-width="8" stroke-linecap="round" opacity=".45"`);
  if (p.wear === 'round') return body('C360 930 610 936 690 838') + path('M292 838C360 930 610 936 690 838l22 12C628 972 346 966 268 848z', c) + fold;
  if (p.wear === 'stripe') return body('C360 930 610 936 690 838') + ['M196 900c200 80 430 80 606 0', 'M150 950c220 80 500 80 700 0'].map((d) => path(d, 'none', 'stroke="#fbfaf6" stroke-width="16"')).join('');
  if (p.wear === 'neck') return body('L690 838') + path('M330 800c80 52 240 54 330 0l18 62c-90 62-280 60-366 0z', c) + fold;
  if (p.wear === 'vneck') return body('L488 985L690 838') + fold;
  if (p.wear === 'dress') return path('M214 1000c18-70 60-120 104-152 40 70 100 104 172 104s140-34 178-104c44 32 88 82 104 152z', c);
  if (p.wear === 'hood') return body('C360 960 610 966 690 838') + path('M292 838c-46 20-62 60-20 92 60 44 150 60 216 60s160-16 222-60c40-32 24-72-20-92-60 96-330 90-398 0z', c) + path('M420 962v40M560 962v40', 'none', `stroke="${white}" stroke-width="12" stroke-linecap="round"`);
  if (p.wear === 'shirt') return body('L490 960L690 838') + path('M310 822l-34 40 92 92 122-6zM676 822l38 40-96 92-128-6z', c) + path('M490 950v50', 'none', `stroke="${dark}" stroke-width="8"`) + fold;
  return path('M330 838L490 1000 660 838z', white) + path('M120 1000C130 905 190 868 300 832l170 168zM880 1000C868 905 800 868 684 832L520 1000z', c) + path('M300 832l-30 92 70 10-26 26 130 40zM684 832l34 92-72 10 28 26-134 40z', c) + (p.man ? path('M466 940h52l16 60h-84z', '#7f2f2a') : '');
}
/** 머리에 쓰는 것 */
function hat(p: Person2): string {
  const c = '#' + CLOTH2[(p.cloth + 3) % CLOTH2.length]!, path = (d: string, fill = 'none', line = L) => `<path d="${d}" fill="${fill}" ${line}/>`;
  if (p.hat === 1) return path('M206 338C196 120 330 40 480 40s290 80 280 298z', c) + path('M186 300c190-60 400-60 594 0l8 92c-200-56-412-56-610 0z', c) + path('M300 278l4 84M400 262l2 84M500 258v84M600 264l-2 84M690 280l-4 84', 'none', 'stroke="#1c191f" stroke-width="7" stroke-linecap="round" opacity=".35"');
  if (p.hat === 2) return path('M206 330C200 120 330 44 480 44s284 76 276 286c-180-46-370-46-550 0z', c) + path('M196 338c60-70 480-80 640 20 20 40-20 52-60 40-180-50-380-56-560 4-40 8-50-30-20-64z', c) + path('M480 44c-20 80-24 160-22 250', 'none', 'stroke="#1c191f" stroke-width="7" opacity=".35"');
  if (p.hat === 3) return path('M196 470C160 150 330 44 480 44s330 106 290 426', 'none', 'stroke="#1c191f" stroke-width="44" stroke-linecap="round"') + path('M196 470C160 150 330 44 480 44s330 106 290 426', 'none', `stroke="${c}" stroke-width="24" stroke-linecap="round"`) + [182, 784].map((x) => `<rect x="${x - 46}" y="424" width="92" height="170" rx="42" fill="${c}" ${L}/>`).join('');
  return '';
}
/** 인물 한 명의 SVG 글. lips를 주면 스티커용: 입 모양을 바꾸고 바탕을 비운다 */
export function draw2(p: Person2, lips?: string): string {
  const [hi, lo] = HAIR2[p.color]!, HAIR = '010203', skin = SKIN2[p.skin]!, lip = p.skin > 2 ? '7c2f2c' : p.man ? '8c4a44' : 'c23f55';
  let s = createAvatar(lorelei, { seed: 'k', hair: [v(p.hair)], eyes: [v(p.eyes)], eyebrows: [v(p.brow)], mouth: [(lips ?? `happy${String(p.mouth).padStart(2, '0')}`) as 'happy01'], nose: [v(p.nose)], head: [v(p.head)], glasses: p.glasses ? [v(p.glasses)] : [], glassesProbability: p.glasses ? 100 : 0, earrings: p.ear ? [v(p.ear)] : [], earringsProbability: p.ear ? 100 : 0, hairAccessories: ['flowers'], hairAccessoriesProbability: p.flower ? 100 : 0, beardProbability: 0, frecklesProbability: 0,
    skinColor: [skin], hairColor: [HAIR], eyebrowsColor: [lo], mouthColor: [lip], earringsColor: ['c79a3b'], hairAccessoriesColor: ['e0708a'], glassesColor: ['1c191f'], eyesColor: ['1c191f'], noseColor: ['5b2f2a'] }).toString();
  s = s.replaceAll('#' + HAIR, 'url(#kh)');
  return s.replace(/<svg([^>]*)>/, `<svg$1><defs><linearGradient id="kh" gradientUnits="userSpaceOnUse" x1="250" y1="60" x2="620" y2="760"><stop offset="0" stop-color="#${hi}"/><stop offset=".3" stop-color="#${hi}"/><stop offset=".75" stop-color="#${lo}"/></linearGradient></defs>${lips ? '' : `<rect width="980" height="980" fill="#${BACK2[p.back]!}"/>`}`).replace(/<\/svg>\s*$/, `${wear(p)}${hat(p)}</svg>`);
}
