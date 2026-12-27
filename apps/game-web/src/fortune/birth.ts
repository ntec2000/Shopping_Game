/** 탄생석·탄생화: 달마다 정해 둔 표(birth.json)를 읽기만 한다. 태어난 달은 저장하지도 보내지도 않는다 */
import data from './birth.json' with { type: 'json' };
import { starSign } from './calc.ts';

export interface BirthMonth { stone: string; about: string; stones: string[]; flower: string; means: string; flowers: string[][] }
export const MONTHS: readonly BirthMonth[] = data.months;
/** 선물할 때 살필 꽃: [꽃, 아쉽게 읽는 책의 뜻]. 꽃말을 단정하지 않는다 */
export const GIFTS: readonly string[][] = data.gifts;
export const SOURCES = data.sources;
export const gemPic = (m: number) => `./birth/gem-${m}.svg`;
export const flowerPic = (m: number) => `./birth/flower-${m}.svg`;
/** 그 달 1일과 말일의 별자리 */
export const signsOf = (m: number): [string, string] => [starSign(m, 1).name, starSign(m, 31).name];
