// 눈·코·입 자리와 얼굴 비율을 src/talk/face-toon-data.ts에 적는다. 모양은 face-mix-data.ts와 같다. 쓰기: node scripts/avatar-toon/data.mjs WORK
import { readFileSync, writeFileSync } from 'node:fs';
import { shapeOf } from '../../src/talk/app/look-alike.ts';
const work = process.argv[2], { F, HAIR_AT } = JSON.parse(readFileSync(`${work}/faces.json`)), LM = JSON.parse(readFileSync(`${work}/marks.json`));
const fmt = (o) => '{ ' + Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'object' ? fmt(v) : v}`).join(', ') + ' }';
const rows = (g) => F[g].map((f, i) => `    ${fmt({ ...f, shape: shapeOf(LM[g + (i + 1)]) })},`).join('\n');
writeFileSync(new URL('../../src/talk/face-toon-data.ts', import.meta.url), `/** 3D 카툰 그림(public/avatar-toon)마다 눈·눈썹·코·입이 있는 자리와 얼굴 비율. scripts/avatar-toon/data.mjs가 만든 값이니 손으로 고치지 않는다 */
import type { Face } from './face-mix-data.ts';
export const TOON_FACES: Record<'w' | 'm', readonly Face[]> = {\n  w: [\n${rows('w')}\n  ],\n  m: [\n${rows('m')}\n  ],\n};
/** 머리와 모자 그림을 만든 얼굴의 이마 끝과 눈썹 높이 */
export const TOON_HAIR_AT = ${fmt(HAIR_AT)};
`);
